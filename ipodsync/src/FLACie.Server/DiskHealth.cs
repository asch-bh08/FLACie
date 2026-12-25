using System.Diagnostics;
using System.Text;

namespace FLACie.Server;

/// <summary>Can this server still write to its disk? (4i9, 24 Dec) A frozen or read-only disk leaves pages in memory answering for a while, and the disk's own health score says nothing, so a tiny file is
/// really written and flushed. Asked by the watcher on another machine, never by this one: nothing here sends an alert.</summary>
public sealed class DiskHealth(string folder, TimeSpan? wait = null, TimeSpan? fresh = null, Action<string>? write = null)
{
    public sealed record Answer(string State, long Ms) { public bool Fine => State is "ok" or "slow"; }

    /// <summary>A small write this slow means the disk is struggling.</summary>
    public const int SlowMs = 2000;
    readonly TimeSpan wait = wait ?? TimeSpan.FromSeconds(6), fresh = fresh ?? TimeSpan.FromSeconds(10);
    readonly object gate = new();
    Task<Answer>? probe; long begun, ended;

    /// <summary>One write at a time and at most one per ten seconds, however often it is asked. A write that hangs is not joined by a second one: it is "stuck" until it comes back.</summary>
    public async Task<Answer> AskAsync()
    {
        Task<Answer> mine; long since;
        lock (gate)
        {
            if (probe is null || (probe.IsCompleted && Stopwatch.GetElapsedTime(Volatile.Read(ref ended)) >= fresh))
            {
                begun = Stopwatch.GetTimestamp();
                // its own thread: a frozen disk holds it for minutes, and the pool's threads serve the music
                probe = Task.Factory.StartNew(Probe, CancellationToken.None, TaskCreationOptions.LongRunning, TaskScheduler.Default);
            }
            mine = probe; since = begun;
        }
        var left = wait - Stopwatch.GetElapsedTime(since);
        if (!mine.IsCompleted) await Task.WhenAny(mine, Task.Delay(left > TimeSpan.Zero ? left : TimeSpan.Zero));
        return mine.IsCompleted ? await mine : new("stuck", (long)Stopwatch.GetElapsedTime(since).TotalMilliseconds);
    }

    Answer Probe()
    {
        var t = Stopwatch.GetTimestamp(); string state;
        try { (write ?? Write)(Path.Combine(folder, ".disk-check")); state = "ok"; }
        // read-only file system: errno 30 on Linux
        catch (Exception e) { state = e is UnauthorizedAccessException || (e.HResult & 0xFFFF) == 30 || e.Message.Contains("read-only", StringComparison.OrdinalIgnoreCase) ? "read-only" : (e.HResult & 0xFFFF) is 28 or 112 ? "full" : "failing"; }
        var ms = (long)Stopwatch.GetElapsedTime(t).TotalMilliseconds; Volatile.Write(ref ended, Stopwatch.GetTimestamp());
        return new(state == "ok" && ms >= SlowMs ? "slow" : state, ms);
    }

    static void Write(string file)
    {
        using var f = new FileStream(file, FileMode.Create, FileAccess.Write, FileShare.ReadWrite, 1);
        f.Write(Encoding.ASCII.GetBytes(DateTime.UtcNow.ToString("O"))); f.Flush(flushToDisk: true);
    }
}
