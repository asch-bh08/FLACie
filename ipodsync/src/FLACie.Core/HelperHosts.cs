namespace FLACie.Core;

/// <summary>The download helpers (file mover, Soulseek, Lidarr) a person's profile points at. An admin's are remembered; anyone else's are used only
/// when they are those same helpers, so nobody signed in can point a helper at another address and have the server fetch it (security review,
/// 15 Dec, queue 1q5). While no admin's helpers are known yet (a one-person setup), everyone's are used as before.</summary>
public sealed class HelperHosts(string? file)
{
    readonly object gate = new();
    HashSet<string>? known;

    HashSet<string> Known()
    {
        if (known is not null) return known;
        known = new(StringComparer.OrdinalIgnoreCase);
        try { if (file is not null && File.Exists(file)) foreach (var l in File.ReadAllLines(file)) if (l.Trim().Length > 0) known.Add(l.Trim()); } catch (IOException) { }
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
                if (added && file is not null) try { File.WriteAllLines(file, k); } catch (IOException) { }
                return s;
            }
            if (k.Count == 0) return s;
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
