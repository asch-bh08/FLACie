using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace FLACie.Core;

/// <summary>
/// Remixes, flips and edits from SoundCloud in search (owner, 6 Dec: "why do we not have remixes at all, like from SoundCloud? they should be under
/// the song when you search it normally, and the top result when you search for them"). The tracks come from flacie-ytdl's /find-tracks (yt-dlp's
/// SoundCloud search, the owner's pick: "use yt-dlp if it gets the same results"); <see cref="IsRemix"/> says which titles are someone's version of a
/// song and <see cref="AskedFor"/> whether the search names one (then they lead the results).
/// </summary>
public static partial class Remixes
{
    /// <summary>One SoundCloud track: [Url] is its page, which a download fetches (DownloadManager.StartLink).</summary>
    public sealed record Track(string Title, string Artist, string Url, string? ArtUrl, long DurationMs, long Plays, string Genre);

    [GeneratedRegex(@"\b(remix|flip|edit|bootleg|rework|vip|mashup|mash-up|hoodtrap|jerk|jersey|sped\s*up|slowed|nightcore|phonk|refix|re-?edit|bass\s*boosted|amapiano|drill|garage|dnb|d&b|drum\s*(?:and|&|n)\s*bass)\b", RegexOptions.IgnoreCase)]
    private static partial Regex VersionWord();

    /// <summary>Someone's version of a song: a remix, a flip, an edit, sped up, a hoodtrap or jersey version…</summary>
    public static bool IsRemix(string title) => VersionWord().IsMatch(title);

    /// <summary>The search names a version ("fancy hoodtrap", "gold dust remix"): the remixes then lead the results.</summary>
    public static bool AskedFor(string query) => VersionWord().IsMatch(query);

    /// <summary>flacie-ytdl's {tracks: [{title, uploader, url, duration (s), art, plays, genre}]}: SoundCloud pages only, full songs (previews of
    /// 30 s or less left out), the ones holding every typed word first (in the title or the uploader's name), then by plays.</summary>
    public static List<Track> Parse(JsonNode? json, string query)
    {
        var words = Words(query);
        var list = new List<Track>();
        foreach (var o in (json?["tracks"] as JsonArray ?? []).OfType<JsonObject>())
        {
            var title = S(o, "title"); var url = S(o, "url");
            if (title.Length == 0 || !url.StartsWith("https://soundcloud.com/", StringComparison.Ordinal)) continue;
            var ms = (long)(D(o, "duration") * 1000);
            if (ms is > 0 and <= 31_000) continue;
            list.Add(new(title, S(o, "uploader"), url, S(o, "art") is { Length: > 0 } a ? a : null, ms, (long)D(o, "plays"), S(o, "genre")));
        }
        bool All(Track t) { var have = Words(t.Title + " " + t.Artist + " " + t.Genre); return words.All(w => have.Any(x => x.StartsWith(w, StringComparison.Ordinal))); }
        return [.. list.OrderByDescending(All).ThenByDescending(t => t.Plays)];
    }

    /// <summary>What search shows: only someone's versions of the song when searched normally; with a search that names a version, the matches
    /// holding every typed word.</summary>
    public static List<Track> Shown(List<Track> found, string query)
    {
        var words = Words(query);
        bool All(Track t) { var have = Words(t.Title + " " + t.Artist + " " + t.Genre); return words.All(w => have.Any(x => x.StartsWith(w, StringComparison.Ordinal))); }
        return AskedFor(query) ? [.. found.Where(All)] : [.. found.Where(t => IsRemix(t.Title) && Words(query).Where(w => !VersionWord().IsMatch(w)).All(w => Words(t.Title).Any(x => x.StartsWith(w, StringComparison.Ordinal))))];
    }

    static List<string> Words(string s) => [.. Regex.Split(s.ToLowerInvariant(), @"[^\p{L}\p{N}]+").Where(w => w.Length > 0)];
    static string S(JsonObject o, string k) => o[k] is JsonValue v && v.TryGetValue<string>(out var s) ? s : "";
    static double D(JsonObject o, string k) => o[k] is JsonValue v && v.TryGetValue<double>(out var d) ? d : 0;
}

/// <summary>Finds SoundCloud's tracks for a search (FLACie Web's RemixSearch); the web's Search page asks it through this.</summary>
public interface IRemixSearch
{
    Task<List<Remixes.Track>> Search(UserSession s, string q, CancellationToken ct);
    /// <summary>The next page of the same search, from SoundCloud's [offset]-th match on, as the list is scrolled (owner, 10 Dec: "don't cap it, make it
    /// how a real music service would"); empty at the end.</summary>
    Task<List<Remixes.Track>> Page(UserSession s, string q, int offset, CancellationToken ct) => Task.FromResult(new List<Remixes.Track>());
}
