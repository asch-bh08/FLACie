using System.Collections.Concurrent;
using System.Text.Json.Nodes;
using FLACie.Core;

namespace FLACie.Server;

/// <summary>
/// Asks Jellyfin to scan for new files without ever cancelling a scan that is running. A full scan takes minutes, and a new /Library/Refresh cancels
/// the running one and starts again, so a busy run of downloads kept Jellyfin rescanning forever (9 Dec: 280% CPU, every library read 5-16 s).
/// Now: asks that come while a wait is on are folded into it; the wait lasts till Jellyfin's scan is over; then one scan covers everything that arrived.
/// </summary>
public sealed class LibraryScans(Func<JellyfinAccount, Task<bool>> running, Func<JellyfinAccount, Task> start, TimeSpan? settle = null, TimeSpan? poll = null, TimeSpan? minGap = null,
    Func<JellyfinAccount, IReadOnlyCollection<string>, Task>? startFolders = null, Func<bool>? listening = null, TimeSpan? quiet = null, TimeSpan? maxHold = null)
{
    sealed class Server { public int Waiting; public JellyfinAccount? Account; public JellyfinAccount? Worked;   // the last account Jellyfin let start a scan
         public long LastStart = long.MinValue / 2, LastAsk; public bool Soon;
        // the folders the asks so far landed in; Whole once an ask came with none (then the whole library is scanned, as before)
        public readonly object Sync = new(); public HashSet<string> Folders = new(StringComparer.Ordinal); public bool Whole; }
    readonly ConcurrentDictionary<string, Server> servers = new();
    readonly TimeSpan settle = settle ?? TimeSpan.FromSeconds(15);   // as before: the file lands, then the scan is asked for
    readonly TimeSpan poll = poll ?? TimeSpan.FromSeconds(10);
    readonly TimeSpan minGap = minGap ?? TimeSpan.FromMinutes(1);   // never more often than before (once a minute), even when Jellyfin's tasks can't be read
    // a run of downloads is looked at once it is over, and not beside a song someone hears (27 Dec: 12 minutes of re-checks for about 50 songs, one a
    // minute). The songs are in their owner's library before that; it is never put off longer than this
    readonly TimeSpan quiet = quiet ?? TimeSpan.Zero, maxHold = maxHold ?? TimeSpan.FromMinutes(10);
    const int MaxPolls = 360;   // an hour: past it, scan anyway (a stuck task shouldn't keep songs out for good)

    /// <summary>The wait now running for a server, if any (tests).</summary>
    public Task? Last { get; private set; }

    /// <summary>A file landed (its path under the downloads share, e.g. "music/Artist/Song.flac"), or something changed somewhere (no file). <paramref name="soon"/>: a file was
    /// swapped for a better one, and Jellyfin still points at the old one: not held back.</summary>
    public void Ask(JellyfinAccount a, string? file = null, bool soon = false)
    {
        var s = servers.GetOrAdd(a.Server.TrimEnd('/'), _ => new Server());
        s.Account = a;
        Interlocked.Exchange(ref s.LastAsk, Environment.TickCount64);
        if (soon) Volatile.Write(ref s.Soon, true);
        lock (s.Sync) { if (FolderOf(file) is { } f) s.Folders.Add(f); else s.Whole = true; }
        if (Interlocked.Exchange(ref s.Waiting, 1) == 1) return;   // a wait is on: its scan will find this file too
        Last = Task.Run(() => Run(s));
    }

    /// <summary>How often a scan Jellyfin did not answer is asked for again (it was restarting, or too busy), a minute apart.</summary>
    const int MaxTries = 5;

    async Task Run(Server s, int tries = 0)
    {
        string[] folders = []; var whole = false;
        try
        {
            await Task.Delay(settle);
            var began = Environment.TickCount64;
            while (tries == 0 && !Volatile.Read(ref s.Soon) && Environment.TickCount64 - began < maxHold.TotalMilliseconds
                && (Environment.TickCount64 - Interlocked.Read(ref s.LastAsk) < quiet.TotalMilliseconds || listening?.Invoke() == true)) await Task.Delay(poll);
            for (var i = 0; i < MaxPolls; i++)
            {
                bool busy;
                try { busy = await running(s.Account!); } catch (Exception) { busy = false; }   // can't tell (not an administrator): ask, as before
                if (!busy) break;
                await Task.Delay(poll);
            }
            var since = Environment.TickCount64 - Interlocked.Read(ref s.LastStart);
            if (since < (long)minGap.TotalMilliseconds) await Task.Delay(TimeSpan.FromMilliseconds(minGap.TotalMilliseconds - since));
            Volatile.Write(ref s.Soon, false);
            Volatile.Write(ref s.Waiting, 0);   // files from here on wait for the next scan
            Interlocked.Exchange(ref s.LastStart, Environment.TickCount64);
            lock (s.Sync) { folders = [.. s.Folders]; whole = s.Whole || startFolders is null || folders.Length == 0; s.Folders.Clear(); s.Whole = false; }
            // only the new songs' folders: Jellyfin looks at those and nothing else (owner, 15 Dec: "…")
            var a = s.Account!;
            try { await Start(a); s.Worked = a; }
            // only administrators may start a scan: a song someone else asked for is scanned with the last account that could
            catch (HttpRequestException e) when (Refused(e) && s.Worked is { } w && w != a) { await Start(w); }
        }
        catch (Exception e)
        {
            Volatile.Write(ref s.Waiting, 0);
            // refused: the next scheduled scan still finds it. No answer: the same folders again in a while, or the songs stayed unseen until that scan
            if (e is HttpRequestException h && Refused(h) || tries + 1 >= MaxTries || folders.Length == 0 && !whole) return;
            lock (s.Sync) { s.Folders.UnionWith(folders); s.Whole |= whole; }
            if (Interlocked.Exchange(ref s.Waiting, 1) == 1) return;   // someone asked meanwhile: that scan takes these too
            await Task.Delay(minGap);
            await Run(s, tries + 1);
        }

        Task Start(JellyfinAccount a) => whole ? start(a) : startFolders!(a, folders);
        static bool Refused(HttpRequestException e) => e.StatusCode is System.Net.HttpStatusCode.Unauthorized or System.Net.HttpStatusCode.Forbidden;
    }

    /// <summary>The folder a file sits in ("music/Artist" for "music/Artist/Song.flac"); null when there is none.</summary>
    public static string? FolderOf(string? file)
    {
        if (string.IsNullOrWhiteSpace(file)) return null;
        var i = file.Replace('\\', '/').TrimEnd('/').LastIndexOf('/');
        return i > 0 ? file.Replace('\\', '/')[..i] : null;
    }

    /// <summary>Whether Jellyfin is scanning now (the library sync waits for it to finish).</summary>
    public Task<bool> RunningAsync(JellyfinAccount a) => running(a);

    /// <summary>Jellyfin's own "Scan Media Library" task is running.</summary>
    public static bool ScanRunning(JsonNode? tasks) =>
        tasks is JsonArray arr && arr.Any(t => t?["Key"]?.ToString() == "RefreshLibrary" && t["State"]?.ToString() == "Running");

    /// <summary>The downloads share's folders ("music/Artist") as Jellyfin's own paths: a library location whose last folder is the first
    /// part ("/media/Movies/music" for "music"), with the rest added. Folders no music library holds are left out.</summary>
    public static List<string> JellyfinPaths(JsonNode? virtualFolders, IEnumerable<string> folders)
    {
        var roots = (virtualFolders as JsonArray ?? []).Where(v => v?["CollectionType"]?.ToString() is "music" or null)
            .SelectMany(v => v?["Locations"] as JsonArray ?? []).Select(l => l?.ToString()?.TrimEnd('/')).OfType<string>().Where(l => l.Length > 0).ToList();
        var paths = new List<string>();
        foreach (var f in folders)
        {
            var cut = f.IndexOf('/'); if (cut <= 0) continue;
            var root = roots.FirstOrDefault(r => r[(r.LastIndexOf('/') + 1)..] == f[..cut]);
            if (root is not null) paths.Add(root + f[cut..]);
        }
        return paths;
    }

    public static LibraryScans For(JellyfinClient jf) => new(
        async a => ScanRunning(await jf.GetAsync(a, "/ScheduledTasks?isHidden=false")),
        async a => await jf.PostAsync(a, "/Library/Refresh", null),
        startFolders: async (a, folders) =>
        {
            // Jellyfin's "these paths changed": it scans just those folders (a whole scan also walks the films and series)
            var paths = JellyfinPaths(await jf.GetAsync(a, "/Library/VirtualFolders"), folders);
            if (paths.Count == 0) { await jf.PostAsync(a, "/Library/Refresh", null); return; }
            await jf.PostAsync(a, "/Library/Media/Updated", new JsonObject { ["Updates"] = new JsonArray([.. paths.Select(p => (JsonNode)new JsonObject { ["Path"] = p, ["UpdateType"] = "Created" })]) });
        },
        listening: () => PlaybackActivity.Current?.Busy == true, quiet: TimeSpan.FromSeconds(45));
}
