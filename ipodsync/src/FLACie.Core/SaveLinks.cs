using System.Collections.Concurrent;

namespace FLACie.Core;

/// <summary>
/// 2e5 (owner, 18 Dec: "save whole palylsit save alubm ect"): a page's songs saved to the computer in one go. The page makes a link to the list of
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

    static string Safe(string s) => string.Concat(s.Select(c => Path.GetInvalidFileNameChars().Contains(c) || c is '/' or '\\' or ':' or '?' or '*' or '"' or '<' or '>' or '|' ? '_' : c)).Trim();

    /// <summary>"01 Artist - Title.flac": numbered so the folder keeps the page's order, as wide as the biggest number.</summary>
    public static string EntryName(int n, int of, Track t)
    {
        var ext = MediaInfo.FromExtension(t.FilePath ?? t.Path);
        return n.ToString().PadLeft(Math.Max(2, of.ToString().Length), '0') + " " + Safe($"{t.Artist} - {t.Title}") + (ext.Length > 0 ? "." + ext.ToLowerInvariant() : "");
    }

    public static string ZipName(string name) => (Safe(name) is { Length: > 0 } s ? s : "FLACie") + ".zip";
}
