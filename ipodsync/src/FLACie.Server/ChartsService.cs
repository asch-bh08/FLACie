using FLACie.Core;

namespace FLACie.Server;

/// <summary>
/// Once a day, for each signed-in account that turned it on: reads today's charts (Deezer) and downloads the songs the library doesn't have yet,
/// a few per chart, while the music storage has room. When space is tight it just doesn't download (nothing already on the storage is ever
/// deleted). The playlists "Charts: Top Songs" and so on are rebuilt from whatever of each chart is in the library.
/// </summary>
public sealed class ChartsService(SessionStore sessions, UserStateStore states, StorageGuard guard, DownloadManager downloads, WebCatalog catalog, JellyfinClient jf, ILogger<ChartsService> log, Notifier notify, ActivityLog activity) : BackgroundService
{
    public static readonly (int Id, string Name)[] Available = [(0, "Top Songs"), (132, "Pop"), (116, "Hip-Hop"), (152, "Rock"), (113, "Dance"), (165, "R&B"), (85, "Alternative"), (106, "Electronic")];

    // the copy inside the desktop app (FLACIE_PARENT_PID is set by it) leaves the daily download to the always-on server: two servers
    // racing on one library fetched the same songs twice. "Run now" on the Charts settings still works there.
    public static bool InDesktopShell => Environment.GetEnvironmentVariable("FLACIE_PARENT_PID") is { Length: > 0 };

    protected override async Task ExecuteAsync(CancellationToken stop)
    {
        if (InDesktopShell) return;
        using var prio = JellyfinGate.Use(GatePriority.Background);
        await Task.Delay(TimeSpan.FromSeconds(45), stop);
        // accounts that turned this on and signed in before this start: bring their sessions back so the daily download runs without a visit
        foreach (var j in states.Remembered()) { try { sessions.For(SessionStore.Principal(j, null)); } catch (Exception e) { log.LogWarning(e, "Restoring a remembered account failed"); } }
        while (!stop.IsCancellationRequested)
        {
            foreach (var s in sessions.Active.ToList())
            {
                try { RemoveChartPlaylists(s); await RunAsync(s, false, stop); }
                catch (OperationCanceledException) { }
                catch (Exception e) { log.LogWarning(e, "Charts run failed"); }
            }
            try { await Task.Delay(TimeSpan.FromMinutes(30), stop); } catch (OperationCanceledException) { }
        }
    }

    readonly System.Collections.Concurrent.ConcurrentDictionary<int, (DateTime At, List<CatalogSong> Songs)> cache = new();
    /// <summary>A chart for the Charts page (kept for half an hour).</summary>
    public async Task<List<CatalogSong>> ChartAsync(int id, CancellationToken ct = default)
    {
        if (cache.TryGetValue(id, out var c) && DateTime.UtcNow - c.At < TimeSpan.FromMinutes(30)) return c.Songs;
        var songs = await catalog.ChartAsync(id, 50, ct);
        if (songs.Count > 0) { cache[id] = (DateTime.UtcNow, songs); return songs; }
        return c.Songs ?? songs;   // the chart cannot be read now: the one from before, not an empty page
    }

    /// <summary>Charts used to be made into playlists; they have their own page now, so the old ones are taken out of the account.</summary>
    void RemoveChartPlaylists(UserSession s)
    {
        var old = s.Playlists.Where(p => p.Name.StartsWith("Charts: ", StringComparison.OrdinalIgnoreCase)).ToList();
        if (old.Count == 0) return;
        foreach (var p in old) s.DeletePlaylist(p.Id);
        _ = Task.Run(async () => { try { await s.SaveAsync(jf); } catch (Exception) { } });
    }

    /// <summary>Fetches from the top of a chart until [max] songs came: one nobody has does not take a place from the next, day after day, but at most three
    /// tries for each place (not a search through all fifty). NoRoom: the storage filled up on the way.</summary>
    public static async Task<(int Got, bool NoRoom)> TakeAsync(IReadOnlyList<CatalogSong> todo, int max, Func<bool> room, Func<CatalogSong, Task<bool>> fetch)
    {
        var got = 0;
        foreach (var c in todo.Take(Math.Max(0, max) * 3))
        {
            if (got >= max) break;
            if (!room()) return (got, true);
            if (await fetch(c)) got++;
        }
        return (got, false);
    }

    readonly System.Collections.Concurrent.ConcurrentDictionary<string, bool> busy = new();

    /// <summary>A pass for this account is under way.</summary>
    public bool Running(UserSession s) => busy.ContainsKey(s.Id);

    /// <summary>One pass for one account. [force] ignores "already ran today" (the Run now button).</summary>
    public async Task RunAsync(UserSession s, bool force, CancellationToken ct)
    {
        var st = states.For(s); var cfg = st.Charts;
        var today = DateTime.UtcNow.ToString("yyyy-MM-dd");
        if (!cfg.Enabled || (!force && cfg.LastRun == today) || s.Loading || s.LoadedAt == default) return;
        if (!busy.TryAdd(s.Id, true)) return;
        try
        {
            if (!downloads.Allowed) { cfg.LastNote = DownloadManager.OffMessage; states.Save(s); return; }
            if (!s.Services.Any) { cfg.LastNote = "Downloads aren't set up (Settings > Downloads)"; states.Save(s); return; }
            int fetched = 0, wanted = 0, read = 0; var skippedForSpace = false;
            foreach (var id in cfg.Lists.Distinct().ToList())   // a copy: a chart ticked on or off while this runs (minutes) ended the whole run (3v2, 22 Dec)
            {
                ct.ThrowIfCancellationRequested();
                var name = Available.FirstOrDefault(a => a.Id == id).Name ?? "Chart " + id;
                var chart = await catalog.ChartAsync(id, 50, ct);
                if (chart.Count == 0) continue;
                read++;
                var todo = chart.Where(c => s.Library.Find(c.Title, c.Artist) is null && !st.ChartSeen.Contains(Matching.MatchKey(c.Title, c.Artist)) && !downloads.RecentlyFailed(s, c.Artist, c.Title) && !downloads.RecentlyFetched(s, c.Artist, c.Title)).ToList();
                wanted += Math.Min(todo.Count, Math.Max(0, cfg.PerList));
                var (got, noRoom) = await TakeAsync(todo, cfg.PerList, () => guard.Ok(s), async c =>
                {
                    // nobody is waiting on a chart song this minute: Hi-Res where it exists (smart downloads), the quick way where it does not
                    var r = await downloads.FetchAsync(s, "Chart", c.Artist, c.Title, c.Album, c.ArtUrl, c.DurationMs, ct, DownloadMode.HiRes);
                    // seen once it is here: one that could not be fetched today is tried again on another day (it was never asked for again)
                    if (r.Ok) st.ChartSeen.Add(Matching.MatchKey(c.Title, c.Artist));
                    return r.Ok;
                });
                fetched += got; skippedForSpace = noRoom;
                if (skippedForSpace) break;
            }
            // no chart could be read at all: today is not done, it is tried again at the next look (it said "Nothing new today")
            if (read == 0 && cfg.Lists.Count > 0) { cfg.LastNote = "The charts could not be read; trying again soon"; states.Save(s); return; }
            if (st.ChartSeen.Count > 5000) st.ChartSeen = st.ChartSeen.Skip(2500).ToHashSet();
            cfg.LastRun = today;
            var summary = skippedForSpace ? $"Low on free space: got {fetched} of {wanted} new songs, the rest were skipped" : wanted == 0 ? "Nothing new today" : $"Downloaded {fetched} of {wanted} new songs";
            activity.Add("charts", s.DisplayName, "Daily charts: " + summary);
            if (skippedForSpace) _ = notify.NotifyAsync("space", "Music storage is nearly full", summary + $" ({s.DisplayName})", 4, "warning");
            else if (fetched > 0) _ = notify.NotifyAsync("charts", "Daily charts", summary + $" ({s.DisplayName})", 2, "musical_note");
            cfg.LastNote = summary;
            states.Save(s);
            try { await s.SaveAsync(jf, ct); } catch (Exception) { }
        }
        finally { busy.TryRemove(s.Id, out _); }
    }
}
