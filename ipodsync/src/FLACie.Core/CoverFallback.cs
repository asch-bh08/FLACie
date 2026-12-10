using System.Text.Json.Nodes;

namespace FLACie.Core;

/// <summary>
/// Where a cover comes from when the catalogs (Deezer, iTunes) have nothing for a song's tags (owner, 10 Dec: songs saved with an uploader's tags, such
/// as "Fancy by Iggy Azalea feat. Charli XCX" by "Matthew Ybarra 1", showed a made-up "MY" cover). One chain, asked in order, the first picture found wins
/// (the caller keeps it), so the sources never overlap: the catalogs again with the real artist and title read from the title (<see cref="TitleGuess"/>),
/// then MusicBrainz and the Cover Art Archive (the song's own album first, then its single or EP, never a compilation), then TheAudioDB. (Bandcamp was tried: it answers a server with a bot check, so it is not asked.)
/// </summary>
public sealed class CoverFallback(HttpClient http, MusicBrainzClient? mb, CoverArtArchiveClient? caa, string audioDbKey = "123")
{
    /// <summary>The catalogs' own lookup (artist, album, title): the picture or null.</summary>
    public delegate Task<byte[]?> Catalog(string artist, string album, string title, CancellationToken ct);

    /// <summary>The picture and the source that had it, or (null, null).</summary>
    public async Task<(byte[]? Bytes, string? Source)> FindAsync(string artist, string album, string title, Catalog catalog, CancellationToken ct)
    {
        var tags = (Clean(artist), Clean(title));
        var guesses = TitleGuess.Candidates(artist, title);
        // the catalogs, asked again with each guess read from the title (the tags themselves were asked already)
        foreach (var (a, t) in guesses)
        {
            if ((Clean(a), Clean(t)) == tags) continue;
            if (await catalog(a, "", t, ct) is { Length: > 0 } b) return (b, "catalog");
        }
        // the rest are asked with the best guess only: each costs a request or more, and MusicBrainz allows one a second
        if (guesses.Count == 0) return (null, null);
        var (ga, gt) = guesses[0];
        foreach (var (name, step) in new (string, Func<CancellationToken, Task<byte[]?>>)[]
                 { ("musicbrainz", c => MusicBrainzAsync(ga, gt, c)), ("theaudiodb", c => AudioDbAsync(ga, gt, c)) })
        {
            // each source has its own time limit: the server's client for these has none (it carries audio)
            using var limit = CancellationTokenSource.CreateLinkedTokenSource(ct); limit.CancelAfter(StepLimit);
            try { if (await step(limit.Token) is { Length: > 0 } b) return (b, name); }
            catch (OperationCanceledException) when (ct.IsCancellationRequested) { throw; }
            catch (Exception e) when (e is HttpRequestException or OperationCanceledException or System.Text.Json.JsonException or InvalidOperationException) { }
        }
        return (null, null);
    }

    /// <summary>How long one source may take.</summary>
    public static TimeSpan StepLimit { get; set; } = TimeSpan.FromSeconds(12);

    static string Clean(string s) => Matching.NormTitle(s);
    static bool Same(string a, string b) => Matching.NormTitle(a) == Matching.NormTitle(b);
    static bool SameArtist(string a, string b) => Matching.PrimaryArtist(a) == Matching.PrimaryArtist(b);

    /// <summary>How good a release is for a song's cover: its own album, then an EP or single, then anything else; a compilation, soundtrack or live
    /// album never (their covers are not the song's). Null: not used.</summary>
    public static int? ReleaseRank(string? type) => type switch
    {
        null or "" => 3,
        _ when type.Contains("Compilation") || type.Contains("Soundtrack") || type.Contains("Live") => null,
        "Album" => 0, "EP" => 1, "Single" => 2, _ => 3,
    };

    async Task<byte[]?> MusicBrainzAsync(string artist, string title, CancellationToken ct)
    {
        if (mb is null || caa is null) return null;
        var t = new Track("", title, artist, "", "", 0, 0, 0, 0, null, 0, TrackSource.Cloud);
        var found = await mb.SearchRecordingAsync(t, interactive: false, ct);
        var best = found.Where(c => c.ApiScore >= 80 && Same(c.Title, title) && SameArtist(c.Artist, artist) && ReleaseRank(c.ReleaseType) is not null)
            .OrderBy(c => ReleaseRank(c.ReleaseType)).ThenBy(c => c.Year ?? 9999).Take(2);
        foreach (var c in best)
        {
            var imgs = await caa.ListAsync(c.ReleaseMbid, c.ReleaseGroupMbid, ct);
            if (imgs.FirstOrDefault(i => i.Front) is { } img && await caa.FetchAsync(img.Thumb.Length > 0 ? img.Thumb : img.Full, ct) is { Length: > 0 } b) return b;
        }
        return null;
    }

    async Task<byte[]?> AudioDbAsync(string artist, string title, CancellationToken ct)
    {
        var j = JsonNode.Parse(await http.GetStringAsync($"https://www.theaudiodb.com/api/v1/json/{audioDbKey}/searchtrack.php?s={Uri.EscapeDataString(artist)}&t={Uri.EscapeDataString(title)}", ct));
        var track = (j?["track"] as JsonArray)?.OfType<JsonObject>().FirstOrDefault(x => Same(x["strTrack"]?.GetValue<string>() ?? "", title) && SameArtist(x["strArtist"]?.GetValue<string>() ?? "", artist));
        if (track is null) return null;
        string? thumb = Str(track["strTrackThumb"]);
        if (thumb is null && Str(track["idAlbum"]) is { } id)
        {
            var a = JsonNode.Parse(await http.GetStringAsync($"https://www.theaudiodb.com/api/v1/json/{audioDbKey}/album.php?m={Uri.EscapeDataString(id)}", ct));
            thumb = Str((a?["album"] as JsonArray)?.OfType<JsonObject>().FirstOrDefault()?["strAlbumThumb"]);
        }
        return thumb is null ? null : await Picture(thumb, ct);
    }

    static string? Str(JsonNode? n) => n is JsonValue v && v.TryGetValue<string>(out var s) && s.Length > 0 ? s : null;

    async Task<byte[]?> Picture(string url, CancellationToken ct)
    {
        using var res = await http.GetAsync(url, ct);
        if (!res.IsSuccessStatusCode) return null;
        var b = await res.Content.ReadAsByteArrayAsync(ct);
        return b.Length > 0 && CoverArtArchiveClient.Sniff(b) is not null ? b : null;
    }
}
