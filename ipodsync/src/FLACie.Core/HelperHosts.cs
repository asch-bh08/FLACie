namespace FLACie.Core;

/// <summary>The download helpers (file mover, Soulseek, Lidarr) a person's profile points at. An admin's are remembered; anyone else's are used only
/// when they are those same helpers, so nobody signed in can point a helper at another address and have the server fetch it (security review,
/// 15 Dec, queue 1q5). While no admin's helpers are known yet (a one-person setup), everyone's are used as before.</summary>
public sealed class HelperHosts(string? file)
{
    readonly object gate = new();
    HashSet<string>? known;
    /// <summary>The list was there but could not be read, now or for good: nobody's helpers are taken on trust until an administrator's are known again (4k3).</summary>
    bool unsure, unread;

    HashSet<string> Known()
    {
        if (known is not null && !unread) return known;
        known ??= new(StringComparer.OrdinalIgnoreCase);
        if (file is null) return known;
        var (lines, state) = SafeFile.Load(file, s => s.Split('\n').Select(l => l.Trim('\0', ' ', '\r', '\t')).Where(l => l.Length > 0).ToList() is { Count: > 0 } l ? l : null);
        known.UnionWith(lines ?? []);
        unread = state == KeptState.Unreadable; unsure = lines is null && state != KeptState.New;
        return known;
    }

    static string? Origin(string url) =>
        Uri.TryCreate(url.Trim(), UriKind.Absolute, out var u) && (u.Scheme == Uri.UriSchemeHttp || u.Scheme == Uri.UriSchemeHttps) ? $"{u.Scheme}://{u.Host}:{u.Port}".ToLowerInvariant() : null;

    public bool Allows(string url) { lock (gate) { var o = Origin(url); return o is not null && Known().Contains(o); } }

    public DownloadServices Check(DownloadServices s, bool admin)
    {
        lock (gate)
        {
            var k = Known();
            if (admin)
            {
                var added = false;
                foreach (var u in new[] { s.FileMoverUrl, s.SlskdUrl, s.LidarrUrl }) if (u.Length > 0 && Origin(u) is { } o) added |= k.Add(o);
                if (added && file is not null && !unread) try { SafeFile.WriteKept(file, string.Concat(k.Select(l => l + "\n"))); } catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
                return s;
            }
            if (k.Count == 0 && !unsure) return s;
            bool Ok(string u) => u.Length > 0 && Origin(u) is { } o && k.Contains(o);
            return s with
            {
                FileMoverUrl = Ok(s.FileMoverUrl) ? s.FileMoverUrl : "", FileMoverKey = Ok(s.FileMoverUrl) ? s.FileMoverKey : "",
                SlskdUrl = Ok(s.SlskdUrl) ? s.SlskdUrl : "", SlskdKey = Ok(s.SlskdUrl) ? s.SlskdKey : "",
                LidarrUrl = Ok(s.LidarrUrl) ? s.LidarrUrl : "", LidarrKey = Ok(s.LidarrUrl) ? s.LidarrKey : "",
            };
        }
    }
}
