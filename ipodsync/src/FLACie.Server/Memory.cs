using System.Runtime.InteropServices;

namespace FLACie.Server;

/// <summary>
/// Memory given back to the machine once a big piece of work is over. .NET keeps what it freed for later use, and a server with nobody on it makes so
/// little new that it never looks at it again: a job's few hundred MB stayed taken for days (3u5, 22 Dec).
/// </summary>
public static class Memory
{
    public static void GiveBack()
    {
        GC.Collect(2, GCCollectionMode.Aggressive, blocking: true, compacting: true);
        // the C library keeps what it freed as well (packed pages, encrypted connections); only the one Linux images ship has this
        if (OperatingSystem.IsLinux()) try { malloc_trim(0); } catch (Exception e) when (e is EntryPointNotFoundException or DllNotFoundException) { }
    }
    [DllImport("libc")] static extern int malloc_trim(nint keep);

    /// <summary>Not worth the pause below this.</summary>
    public const long Least = 300L << 20;
    public static readonly TimeSpan Between = TimeSpan.FromMinutes(5);

    /// <summary>Whether it is time to give memory back: what is held is half as much again as after the last time (a library read in, songs measured, pages
    /// closed). It stops everything for a moment (0.2 to 0.5 s with 30,000 songs), so while music plays or somebody is on a page only when it is three times as much.</summary>
    public static bool Due(long held, long afterLast, bool inUse, TimeSpan sinceLast)
    {
        var from = Math.Max(Least, afterLast);
        return sinceLast >= Between && held > (inUse ? from * 3 : from + from / 2);
    }
}

/// <summary>Whether somebody opened a page or pressed something just now: the pause to give memory back landed on whoever came by, and a page that takes
/// 0.01 s took 0.3 s, once in a while (4l1, 25 Dec).</summary>
public static class PageUse
{
    public static readonly TimeSpan Recent = TimeSpan.FromSeconds(30);
    static long last = -1;   // milliseconds of the server's own clock; -1 = never
    public static void Touch() => Touch(Environment.TickCount64);
    public static void Touch(long now) => Volatile.Write(ref last, now);
    public static bool Lately => LatelyAt(Environment.TickCount64);
    public static bool LatelyAt(long now) => Volatile.Read(ref last) is >= 0 and var at && now - at < Recent.TotalMilliseconds;
}

/// <summary>
/// Looks once a minute at what the server holds, whatever took it (3s4, 23 Dec: the first reading of a 30,000 song library left 970 MB taken, 250 were in use),
/// and lets go of the song starts nobody came for.
/// </summary>
public sealed class MemoryKeeper(PlaybackActivity activity, SongHeadCache heads, SongStarts starts, ILogger<MemoryKeeper> log) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stop)
    {
        long afterLast = 0; var waited = 0; var last = DateTime.UtcNow - Memory.Between;
        using var timer = new PeriodicTimer(TimeSpan.FromMinutes(1));
        try
        {
            while (await timer.WaitForNextTickAsync(stop))
            {
                heads.DropOld(); starts.Kept.DropOld();
                var held = GC.GetGCMemoryInfo(GCKind.Any).TotalCommittedBytes;
                // (a page left open that reports now and then does not hold it off for ever: a quarter of an hour at most)
                var since = DateTime.UtcNow - last; var due = Memory.Due(held, afterLast, activity.Busy, since);
                if (due && PageUse.Lately && waited < 15 && !Memory.Due(held, afterLast, true, since)) { waited++; continue; }
                if (!due) { waited = 0; continue; }
                waited = 0;
                Memory.GiveBack();
                last = DateTime.UtcNow; afterLast = GC.GetGCMemoryInfo(GCKind.Any).TotalCommittedBytes;
                log.LogInformation("memory given back: {Before} to {After} MB", held >> 20, afterLast >> 20);
            }
        }
        catch (OperationCanceledException) { }
    }
}
