using FLACie.Core;

namespace FLACie.Server;

/// <summary>
/// Once a day, for each signed-in account that has it on (it is, unless turned off: owner, 1 Dec): the songs Home recommends that the library
/// lacks are downloaded, a few a day (ForYouSettings.PerDay), each tried once, only while the music storage has room (StorageGuard: nothing on it is
/// ever deleted to make room). The same rules as the daily charts (ChartsService), whose shape this follows.
/// </summary>
public sealed class ForYouService(SessionStore sessions, UserStateStore states, StorageGuard guard, DownloadManager downloads, JellyfinClient jf,
    ListenLogStore listens, VibeIndex vibes, RelatedCache related, ActivityLog activity, ILogger<ForYouService> log) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stop)
    {
        // the copy inside the desktop app leaves it to the always-on server (two servers on one library fetched songs twice: ChartsService)
        if (ChartsService.InDesktopShell) return;
        using var prio = JellyfinGate.Use(GatePriority.Background);
        try { await Task.Delay(TimeSpan.FromMinutes(2), stop); } catch (OperationCanceledException) { return; }
        while (!stop.IsCancellationRequested)
        {
            foreach (var s in sessions.Active.ToList())
            {
                try { await RunAsync(s, false, stop); }
                catch (OperationCanceledException) { }
                catch (Exception e) { log.LogWarning(e, "Fetching recommended songs failed"); }
            }
            try { await Task.Delay(TimeSpan.FromMinutes(30), stop); } catch (OperationCanceledException) { }
        }
    }

    readonly System.Collections.Concurrent.ConcurrentDictionary<string, bool> busy = new();

    /// <summary>One pass for one account; [force] ignores "already ran today". Returns how many were fetched.</summary>
    public async Task<int> RunAsync(UserSession s, bool force, CancellationToken ct)
    {
        var st = states.For(s); var cfg = st.ForYou;
        var today = DateTime.UtcNow.ToString("yyyy-MM-dd");
        if (!cfg.Enabled || (!force && cfg.LastRun == today) || s.Loading || s.LoadedAt == default) return 0;
        if (!busy.TryAdd(s.Id, true)) return 0;
        try
        {
            // downloads off on this server, or not set up for this account: nothing to do (and nothing to nag about)
            if (!downloads.Allowed || !s.Services.Any) return 0;
            var i = RecommendApi.InputsOf(s, listens, vibes, related)!;
            var shelves = HomeBuilder.Build(i.Lib, i.History, i.Favourites, i.Playlists, DateTime.UtcNow, i.Jellyfin, null, i.Events, i.Vibe, t => i.Related.Peek(t.Artist, t.Title));
            var todo = ForYouFetch.Pick(shelves.SelectMany(x => x.New), c => s.Library.Find(c.Title, c.Artist) is not null, st.ForYouSeen,
                c => downloads.RecentlyFailed(s, c.Artist, c.Title) || downloads.RecentlyFetched(s, c.Artist, c.Title), Math.Clamp(cfg.PerDay, 1, 50));
            int fetched = 0; var full = false;
            foreach (var c in todo)
            {
                ct.ThrowIfCancellationRequested();
                if (!guard.Ok(s)) { full = true; break; }
                st.ForYouSeen.Add(Matching.MatchKey(c.Title, c.Artist));
                // "Fetching for you": what the downloads list and the activity log call these (a person can tell them from their own downloads)
                var r = await downloads.FetchAsync(s, "Fetching for you", c.Artist, c.Title, c.Album, c.ArtUrl, c.DurationMs, ct, DownloadMode.HiRes);
                if (r.Ok) fetched++;
            }
            if (st.ForYouSeen.Count > 5000) st.ForYouSeen = st.ForYouSeen.Skip(2500).ToHashSet();
            cfg.LastRun = today;
            cfg.LastNote = full ? $"Low on free space: got {fetched} of {todo.Count}, the rest were skipped"
                : todo.Count == 0 ? "Nothing new to fetch today" : $"Fetched {fetched} of {todo.Count} recommended songs";
            if (todo.Count > 0) activity.Add("foryou", s.DisplayName, "Fetching for you: " + cfg.LastNote);
            states.Save(s);
            return fetched;
        }
        finally { busy.TryRemove(s.Id, out _); }
    }
}
