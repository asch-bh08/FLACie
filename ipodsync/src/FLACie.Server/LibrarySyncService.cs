using System.Collections.Concurrent;
using System.Text.Json.Nodes;
using FLACie.Core;

namespace FLACie.Server;

/// <summary>
/// When the library sync asks Jellyfin anything (11 Dec: the listing was asked 50 times in 2 hours at 6-12 s each, mostly during scans and after plays).
/// A delta only after a library change has settled and at most every <see cref="MinGap"/>; the song count every <see cref="CountEvery"/>; nothing at all
/// while Jellyfin is scanning (the changes wait, and one delta after the scan takes them all).
/// </summary>
public static class LibrarySyncPlan
{
    public enum Step { None, Delta, Count }
    public static readonly TimeSpan MinGap = TimeSpan.FromMinutes(3);
    public static readonly TimeSpan CountEvery = TimeSpan.FromMinutes(5);
    /// <summary>The ids are listed even with the count unchanged this often: a song removed while another arrived keeps the count equal (owner, 2 Nov).</summary>
    public static readonly TimeSpan IdsEvery = TimeSpan.FromHours(6);

    public static Step Decide(bool changed, TimeSpan sinceDelta, TimeSpan sinceCount, bool scanning) =>
        scanning ? Step.None : changed && sinceDelta >= MinGap ? Step.Delta : sinceCount >= CountEvery ? Step.Count : Step.None;

    /// <summary>Whether the count check goes on to list every id: the count differs from the songs known, or the ids were last listed long ago.</summary>
    public static bool ListIds(int count, int known, TimeSpan sinceIds) => count >= 0 && (count != known || sinceIds >= IdsEvery);
}

/// <summary>
/// Keeps each signed-in library current without listing it again: Jellyfin's WebSocket says when the library or play data changed (LibraryChanged,
/// UserDataChanged), and then only songs saved since the last sync are asked for (<see cref="UserSession.SyncDeltaAsync"/>, background priority), after a short
/// pause so a burst of messages is one request. Every few minutes Jellyfin's song count is checked against the songs this library knows, which catches removals
/// a message missed (<see cref="UserSession.ReconcileAsync"/>: the ids are listed only when the count differs, or every few hours). See <see cref="LibrarySyncPlan"/>.
/// The Windows app's copy reacts to socket messages only (no timer of its own).
/// </summary>
public sealed class LibrarySyncService(SessionStore sessions, JellyfinClient jf, ILogger<LibrarySyncService> log, LibraryScans? scans = null) : BackgroundService
{
    public static readonly TimeSpan Debounce = TimeSpan.FromSeconds(8);

    /// <summary>Which live connection this state is subscribed to: a user who signed out and in again has a new one, which must be listened to again.</summary>
    sealed class State
    {
        public object? Connection; public long DirtySince; public ConcurrentBag<string> Removed = [];
        public DateTime LastDelta = DateTime.MinValue, LastCount = DateTime.UtcNow, LastIds = DateTime.UtcNow;
    }
    readonly ConcurrentDictionary<string, State> states = new();

    /// <summary>The item ids a LibraryChanged message says were removed.</summary>
    public static List<string> ParseRemoved(JsonNode? data) =>
        (data?["ItemsRemoved"] as JsonArray ?? []).Select(n => n?.GetValue<string>() ?? "").Where(s => s.Length > 0).ToList();

    /// <summary>Handles one socket message; true when it should start a delta. Removed ids are handed to <paramref name="removed"/>. A play's UserDataChanged
    /// does not: play counts and hearts change no song's DateLastSaved, so its delta listed the whole library for nothing (11 Dec).</summary>
    public static bool Note(string type, JsonNode? data, Action<string> removed)
    {
        if (type is not "LibraryChanged") return false;
        foreach (var id in ParseRemoved(data)) removed(id);
        return true;
    }

    // whether Jellyfin's library scan is running, asked at most every 30 s per server
    readonly ConcurrentDictionary<string, (DateTime At, bool Running)> scanning = new();
    async Task<bool> ScanningAsync(UserSession s)
    {
        if (s.Jellyfin is not { } a) return false;
        var key = a.Server.TrimEnd('/');
        if (scanning.TryGetValue(key, out var k) && DateTime.UtcNow - k.At < TimeSpan.FromSeconds(30)) return k.Running;
        bool running;
        try { running = await (scans ?? LibraryScans.For(jf)).RunningAsync(a); } catch (Exception) { running = false; }   // can't tell (not an administrator): as before
        scanning[key] = (DateTime.UtcNow, running);
        return running;
    }

    protected override async Task ExecuteAsync(CancellationToken ct)
    {
        using var prio = JellyfinGate.Use(GatePriority.Background);
        while (!ct.IsCancellationRequested)
        {
            try { await Task.Delay(TimeSpan.FromSeconds(3), ct); } catch (OperationCanceledException) { break; }
            foreach (var s in sessions.Active.ToList())
            {
                if (s.Kind != "jellyfin" || s.Jellyfin is null || s.Loading) continue;
                var st = states.GetOrAdd(s.Id, _ => new State());
                try
                {
                    if (sessions.LiveFor(s) is { } live && !ReferenceEquals(st.Connection, live.Connect))
                    {
                        st.Connection = live.Connect;
                        live.Connect.Linked += () => { s.HeartsMissed(); s.HeartsSoon(jf); };   // (what was hearted while the line was down)
                        live.Connect.Message += (type, data) =>
                        {
                            if (type == "UserDataChanged" && s.HeartHeard(data)) s.HeartsSoon(jf);   // (a heart given in another Jellyfin app: 4u8)
                            if (Note(type, data, st.Removed.Add)) Interlocked.CompareExchange(ref st.DirtySince, DateTime.UtcNow.Ticks, 0);
                        };
                    }
                    var now = DateTime.UtcNow;
                    var dirty = Interlocked.Read(ref st.DirtySince) is var d and > 0 && now - new DateTime(d, DateTimeKind.Utc) >= Debounce;
                    // the Windows app's copy reacts to socket messages only
                    var sinceCount = ChartsService.InDesktopShell ? TimeSpan.Zero : now - st.LastCount;
                    if (LibrarySyncPlan.Decide(dirty, now - st.LastDelta, sinceCount, false) == LibrarySyncPlan.Step.None) continue;
                    // Jellyfin is scanning: every listing takes 6-12 s then, and the scan's own messages would ask again and again; one delta after it
                    if (await ScanningAsync(s)) continue;
                    if (LibrarySyncPlan.Decide(dirty, now - st.LastDelta, sinceCount, false) == LibrarySyncPlan.Step.Delta)
                    {
                        Interlocked.Exchange(ref st.DirtySince, 0);
                        var removed = new List<string>(); while (st.Removed.TryTake(out var id)) removed.Add(id);
                        st.LastDelta = now;
                        int n;
                        try { n = await s.SyncDeltaAsync(jf, removed, ct); }
                        catch (Exception)
                        {
                            // Jellyfin did not answer: what it told us is not forgotten, the next round asks again (after LibrarySyncPlan.MinGap)
                            foreach (var id in removed) st.Removed.Add(id);
                            Interlocked.CompareExchange(ref st.DirtySince, now.Ticks, 0);
                            throw;
                        }
                        if (n > 0) log.LogInformation("library of {user}: {n} songs changed", s.DisplayName, n);
                        continue;
                    }
                    // the count every few minutes; the ids only when it differs, or now and then (a removal nobody told us about)
                    st.LastCount = now;
                    var count = await s.JellyfinSongCountAsync(jf, ct);
                    if (!LibrarySyncPlan.ListIds(count, s.KnownSongCount, now - st.LastIds)) continue;
                    st.LastIds = now;
                    var gone = await s.ReconcileAsync(jf, ct, count);
                    if (gone > 0) log.LogInformation("library of {user}: {n} songs are gone from Jellyfin", s.DisplayName, gone);
                    else if (gone < 0)
                    {
                        log.LogInformation("library of {user}: Jellyfin has songs this library never saw, listing again", s.DisplayName);
                        await s.LoadAsync(jf, ct);
                    }
                }
                catch (OperationCanceledException) when (ct.IsCancellationRequested) { throw; }
                catch (Exception e) { log.LogDebug(e, "library sync failed for {user}", s.DisplayName); }
            }
        }
    }
}
