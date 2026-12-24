using FLACie.Core;

namespace FLACie.Server;

public sealed record StorageReport(
    long DataBytes, IReadOnlyList<(string Name, long Bytes)> DataParts, long DiskFree, long DiskTotal,
    (long Free, long Total)? Music, int NasSongs, long NasBytes, int JellyfinSongs, long JellyfinBytes, string? Problem);

/// <summary>How much disk this server and the music library use: the server's own folder (cover cache, lyrics, keys, settings), the
/// disk it sits on, the music storage (the NAS share) with its free space, and the size of the library on each source.</summary>
public sealed class StorageService(DataPaths paths, StorageGuard guard, JellyfinClient jf, Func<DateTime>? clock = null)
{
    readonly Func<DateTime> now = clock ?? (() => DateTime.UtcNow);
    readonly object gate = new();
    (DateTime At, List<(string Name, long Bytes)> Parts)? measured;

    /// <summary>The server's folder by part, walked at most once a minute: it holds a file per cover, and Server admin asks again at every redraw.</summary>
    List<(string Name, long Bytes)> DataParts()
    {
        lock (gate)
        {
            if (measured is { } m && now() - m.At < TimeSpan.FromMinutes(1)) return m.Parts;
            string[] named = ["art", "lyrics", "users", "keys"];
            var parts = named.Select(n => (n, DirSize(Path.Combine(paths.Root, n)))).ToList();
            long other = 0;
            try
            {
                other = new DirectoryInfo(paths.Root).EnumerateFiles().Sum(f => f.Length)
                    + Directory.EnumerateDirectories(paths.Root).Where(d => !named.Contains(Path.GetFileName(d))).Sum(DirSize);
            }
            catch (Exception) { }
            parts.Add(("other", other));
            parts.RemoveAll(p => p.Item2 <= 0);
            measured = (now(), parts);
            return parts;
        }
    }

    static long DirSize(string dir)
    {
        try { return Directory.Exists(dir) ? new DirectoryInfo(dir).EnumerateFiles("*", SearchOption.AllDirectories).Sum(f => f.Length) : 0; }
        catch (Exception) { return 0; }
    }

    /// <summary>The cheap numbers, instantly: the server's folder, its disk, the NAS free space and the NAS file sizes already read by the scan.</summary>
    public StorageReport Quick(UserSession s)
    {
        var parts = DataParts();
        long free = 0, size = 0;
        try { var d = new DriveInfo(Path.GetPathRoot(Path.GetFullPath(paths.Root))!); free = d.AvailableFreeSpace; size = d.TotalSize; } catch (Exception) { }
        var nas = s.Library.Songs.Where(t => t.Source == TrackSource.Nas).ToList();
        return new(parts.Sum(p => p.Bytes), parts, free, size, guard.Space(s), nas.Count, nas.Sum(t => t.Size), 0, 0, null);
    }

    /// <summary>Adds the Jellyfin library's size, which Jellyfin only reports by listing every file's details (so it is a button, not automatic).</summary>
    public async Task<StorageReport> FullAsync(UserSession s, CancellationToken ct)
    {
        var q = Quick(s);
        if (s.Jellyfin is not { } a) return q;
        try { var (n, b) = await jf.LibrarySizeAsync(a, ct); return q with { JellyfinSongs = n, JellyfinBytes = b }; }
        catch (Exception e) { return q with { Problem = "Jellyfin: " + e.Message }; }
    }

    /// <summary>What to know about the music storage before a download fails on it (3s4, 24 Dec): that downloads by themselves have stopped below [minGb], or how many
    /// songs (30 MB each, a lossless one) are left until they do. Null with plenty of room.</summary>
    public static string? MusicLow(long free, int minGb)
    {
        var until = free - ((long)minGb << 30);
        if (free < 100L << 20) return "The music storage is full: no song can be saved until there is room.";
        if (until < 0) return $"Less than {minGb} GB free: songs are no longer downloaded by themselves. Make room, or lower the limit.";
        return until < 3L << 30 ? $"Nearly full: room for about {(until / (30L << 20) is > 1 and var n ? $"{n} more songs" : "one more song")} before downloads stop." : null;
    }
    /// <summary>The same for the server's own disk, where playlists, settings and covers are kept.</summary>
    public static string? DiskLow(long free, long total) => total > 0 && free < 1L << 30 ? $"Only {Bytes(free)} free: playlists, settings and covers may not be saved." : null;

    public static string Bytes(long b) =>
        b >= 1L << 40 ? $"{b / (double)(1L << 40):0.0} TB" : b >= 1L << 30 ? $"{b / (double)(1L << 30):0.0} GB" : b >= 1L << 20 ? $"{b / (double)(1L << 20):0} MB" : b >= 1L << 10 ? $"{b / 1024.0:0} KB" : $"{b} B";
}
