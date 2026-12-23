using System.Collections.Concurrent;

namespace FLACie.Core;

/// <summary>
/// 2e5 (owner, 18 Dec: "…"): a page's songs saved to the computer in one go. The page makes a link to the list of
/// songs here and the browser opens it (GET /api/save/{token}), which sends one zip of the original files in the page's order. A link is only for the
/// person who made it and lasts two hours, long enough for a slow download to start.
/// </summary>
public sealed class SaveLinks(Func<DateTime>? clock = null)
{
    public sealed record Link(string UserId, string Name, IReadOnlyList<string> Paths, DateTime Made);

    readonly ConcurrentDictionary<string, Link> links = new();
    readonly Func<DateTime> now = clock ?? (() => DateTime.UtcNow);
    static readonly TimeSpan Lasts = TimeSpan.FromHours(2);

    public string Make(string userId, string name, IReadOnlyList<string> paths)
    {
        foreach (var (k, l) in links) if (now() - l.Made > Lasts) links.TryRemove(k, out _);
        var token = Convert.ToHexString(System.Security.Cryptography.RandomNumberGenerator.GetBytes(16)).ToLowerInvariant();
        links[token] = new Link(userId, name, paths, now());
        return token;
    }

    public Link? Find(string token, string userId) =>
        links.TryGetValue(token, out var l) && l.UserId == userId && now() - l.Made <= Lasts ? l : null;


    /// <summary>"01 Artist - Title.flac": numbered so the folder keeps the page's order, as wide as the biggest number.</summary>
    public static string EntryName(int n, int of, Track t)
    {
        // one just downloaded plays from ".../file?path=Artist%2FSong.m4a": its file's name is in there
        var at = t.Path.IndexOf("/file?path=", StringComparison.Ordinal);
        var ext = MediaInfo.FromExtension(t.FilePath ?? (at < 0 ? t.Path : Uri.UnescapeDataString(t.Path[(at + "/file?path=".Length)..])));
        return n.ToString().PadLeft(Math.Max(2, of.ToString().Length), '0') + " " + FileNames.Clean($"{t.Artist} - {t.Title}") + (ext.Length > 0 ? "." + ext.ToLowerInvariant() : "");
    }

    public static string ZipName(string name) => (FileNames.Clean(name) is { Length: > 0 } s ? s : "FLACie") + ".zip";

    /// <summary>The header that names the zip: the real name for every browser of today (filename*), and one in plain letters beside it. The old way wrote a name
    /// with other letters as a mail header, which browsers save under a garbled name (3s4).</summary>
    public static string Attachment(string name)
    {
        var zip = ZipName(name);
        return $"attachment; filename=\"{string.Concat(zip.Select(c => c is < ' ' or > '~' or '"' or '\\' ? '_' : c))}\"; filename*=UTF-8''{Uri.EscapeDataString(zip)}";
    }

    /// <summary>What to ask for a song's own file: Jellyfin, or the file mover for one just downloaded that Jellyfin has not scanned in yet. Null for a song on
    /// the music drive (read directly) or one nobody can be asked for. Only the person's own file mover ever gets its key.</summary>
    public static HttpRequestMessage? RequestFor(UserSession s, Track t, JellyfinClient jf)
    {
        if (t.Source == TrackSource.Jellyfin && s.Jellyfin is { } a && t.JellyfinId is { } id) return jf.Authorized(a, jf.StreamUrl(a, id));
        if (t.Source != TrackSource.Cloud || s.Services is not { FileMoverUrl.Length: > 0 } svc || !t.Path.StartsWith(svc.FileMoverUrl.TrimEnd('/') + "/file?", StringComparison.Ordinal)) return null;
        var r = new HttpRequestMessage(HttpMethod.Get, t.Path);
        r.Headers.TryAddWithoutValidation("X-Api-Key", svc.FileMoverKey);
        return r;
    }
}
