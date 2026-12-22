using System.Text.Json.Nodes;

namespace FLACie.Core;

/// <summary>
/// F18.1: NetEase Cloud Music as the second lyrics source, after LRCLIB (its public web API, no key). Asked only when LRCLIB has no synced lyrics for a song;
/// a result counts only when its artist matches and its length is within <see cref="Tolerance"/> seconds, so a radio edit or album version still matches
/// and another recording does not.
/// </summary>
public static class LyricsNetease
{
    public const string Api = "https://music.163.com/api";
    public const int Tolerance = 8;

    /// <summary>The NetEase song id of the best match in a search answer, or null.</summary>
    public static long? Pick(JsonNode search, Track t) => Picks(search, t, Tolerance) is [var id, ..] ? id : null;

    /// <summary>The songs of a search answer that can be this recording, nearest in length first: the same title and artist, at most [within] s apart.</summary>
    public static List<long> Picks(JsonNode search, Track t, double within)
    {
        if (search["result"]?["songs"] is not JsonArray songs) return [];
        var title = Matching.NormTitle(WebCatalog.BaseTitle(t.Title)); var lead = Matching.PrimaryArtist(t.Artist);
        if (title.Length == 0 || lead.Length == 0) return [];
        return [.. songs.OfType<JsonObject>()
            .Where(s => Matching.NormTitle(WebCatalog.BaseTitle(Str(s["name"]))) == title)
            .Where(s => s["artists"] is JsonArray a && a.Any(x => Matching.PrimaryArtist(Str(x?["name"])) is { Length: > 0 } n && (n == lead || n.Contains(lead) || lead.Contains(n))))
            .Select(s => (s, off: t.DurationMs > 0 ? Math.Abs(Num(s["duration"]) - t.DurationMs) / 1000.0 : 0))
            .Where(x => x.off <= within)
            .OrderBy(x => x.off).Select(x => (long)Num(x.s["id"]))];
    }

    public static string SearchUrl(Track t) =>
        $"{Api}/search/get?type=1&limit=20&s={Uri.EscapeDataString(WebCatalog.BaseTitle(t.Title) + " " + Matching.PrimaryArtist(t.Artist))}";
    public static string LyricUrl(long id) => $"{Api}/song/lyric?lv=1&id={id}";

    /// <summary>Whether NetEase really answered: "asked too often" comes as a good answer with another code in it.</summary>
    public static bool Answered(JsonNode answer) => answer["code"] is null || Num(answer["code"]) == 200;

    /// <summary>The same song's lyrics with a time for every word ("yrc"), which a good part of the well-known songs have.</summary>
    public static string WordsUrl(long id) => $"{Api}/song/lyric/v1?id={id}&cp=false&lv=0&kv=0&tv=0&rv=0&yv=0&ytv=0&yrv=0";
    public static string? Yrc(JsonNode answer) => Str(answer["yrc"]?["lyric"]) is { Length: > 0 } s ? s : null;

    /// <summary>The synced LRC text of a lyric answer, or null when it has none.</summary>
    public static string? Lrc(JsonNode answer) => Str(answer["lrc"]?["lyric"]) is { Length: > 0 } s && s.Contains('[') ? s : null;

    static string Str(JsonNode? n) => n is JsonValue v && v.TryGetValue<string>(out var s) ? s : "";
    static double Num(JsonNode? n) => n is JsonValue v && v.TryGetValue<double>(out var d) ? d : 0;
}
