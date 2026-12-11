using System.Collections.Concurrent;
using System.Text.Json.Nodes;
using FLACie.Core;

namespace FLACie.Server;

/// <summary>
/// Asks Jellyfin to scan for new files without ever cancelling a scan that is running. A full scan takes minutes, and a new /Library/Refresh cancels
/// the running one and starts again, so a busy run of downloads kept Jellyfin rescanning forever (9 Dec: 280% CPU, every library read 5-16 s).
/// Now: asks that come while a wait is on are folded into it; the wait lasts till Jellyfin's scan is over; then one scan covers everything that arrived.
/// </summary>
public sealed class LibraryScans(Func<JellyfinAccount, Task<bool>> running, Func<JellyfinAccount, Task> start, TimeSpan? settle = null, TimeSpan? poll = null, TimeSpan? minGap = null)
{
    sealed class Server { public int Waiting; public JellyfinAccount? Account; public long LastStart = long.MinValue / 2; }
    readonly ConcurrentDictionary<string, Server> servers = new();
    readonly TimeSpan settle = settle ?? TimeSpan.FromSeconds(15);   // as before: the file lands, then the scan is asked for
    readonly TimeSpan poll = poll ?? TimeSpan.FromSeconds(10);
    readonly TimeSpan minGap = minGap ?? TimeSpan.FromMinutes(1);   // never more often than before (once a minute), even when Jellyfin's tasks can't be read
    const int MaxPolls = 360;   // an hour: past it, scan anyway (a stuck task shouldn't keep songs out for good)

    /// <summary>The wait now running for a server, if any (tests).</summary>
    public Task? Last { get; private set; }

    public void Ask(JellyfinAccount a)
    {
        var s = servers.GetOrAdd(a.Server.TrimEnd('/'), _ => new Server());
        s.Account = a;
        if (Interlocked.Exchange(ref s.Waiting, 1) == 1) return;   // a wait is on: its scan will find this file too
        Last = Task.Run(() => Run(s));
    }

    async Task Run(Server s)
    {
        try
        {
            await Task.Delay(settle);
            for (var i = 0; i < MaxPolls; i++)
            {
                bool busy;
                try { busy = await running(s.Account!); } catch (Exception) { busy = false; }   // can't tell (not an administrator): ask, as before
                if (!busy) break;
                await Task.Delay(poll);
            }
            var since = Environment.TickCount64 - Interlocked.Read(ref s.LastStart);
            if (since < (long)minGap.TotalMilliseconds) await Task.Delay(TimeSpan.FromMilliseconds(minGap.TotalMilliseconds - since));
            Volatile.Write(ref s.Waiting, 0);   // files from here on wait for the next scan
            Interlocked.Exchange(ref s.LastStart, Environment.TickCount64);
            await start(s.Account!);
        }
        catch (Exception) { Volatile.Write(ref s.Waiting, 0); /* only administrators may start a scan; the next scheduled one still finds it */ }
    }

    /// <summary>Whether Jellyfin is scanning now (the library sync waits for it to finish).</summary>
    public Task<bool> RunningAsync(JellyfinAccount a) => running(a);

    /// <summary>Jellyfin's own "Scan Media Library" task is running.</summary>
    public static bool ScanRunning(JsonNode? tasks) =>
        tasks is JsonArray arr && arr.Any(t => t?["Key"]?.ToString() == "RefreshLibrary" && t["State"]?.ToString() == "Running");

    public static LibraryScans For(JellyfinClient jf) => new(
        async a => ScanRunning(await jf.GetAsync(a, "/ScheduledTasks?isHidden=false")),
        async a => await jf.PostAsync(a, "/Library/Refresh", null));
}
