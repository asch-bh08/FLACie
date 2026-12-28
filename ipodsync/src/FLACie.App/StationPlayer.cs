using System.Runtime.CompilerServices;
using FLACie.Core;

namespace FLACie.Server;

/// <summary>
/// Keeps one tab's player in step with a live station (owner, queue 1v1 and 1w2): it plays the station's song from the station's own second, moves on when
/// the station does, and hands Next to the others as a request. There is no seeking. Pause only stops this player; play joins again where the station is.
/// Playing anything else leaves the station.
/// </summary>
public sealed class StationPlayer : IPlayInterceptor
{
    static readonly ConditionalWeakTable<PlayerState, StationPlayer> all = [];
    /// <summary>The server's stations (one process, one shared place per station).</summary>
    public static LiveStations Stations { get; } = new();
    public static StationPlayer For(PlayerState p) => all.GetValue(p, x => new StationPlayer(x));
    public static string ServerOf(UserSession s) => s.Jellyfin?.Server ?? s.Id;
    public static long Clock() => DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();

    readonly PlayerState player;
    readonly SemaphoreSlim wake = new(0, 1);
    string Me => player.LiveKey;
    UserSession? session;
    LiveStation? station;
    CancellationTokenSource? run;
    string? loaded; int turn = -1; long loadedAt, fixedAt, leadMs = 300, quietSince, shownAsk, seenAt;
    bool ended, rejoin;

    StationPlayer(PlayerState p) => player = p;

    /// <summary>The station as it is now, or null when this player isn't on one.</summary>
    public StationNow? Now { get; private set; }
    public bool On => station is not null;
    public bool Paused { get; private set; }
    public event Action? Changed;
    public event Action<string>? Notice;

    /// <summary>Seconds until the asker may go ahead; -1 while the others' devices have not had the request (or someone said no).</summary>
    public int OverrideIn => Now?.Ask is not { OverrideInS: >= 0 } a ? -1 : Math.Max(0, a.OverrideInS - (int)((Clock() - seenAt) / 1000));

    /// <summary>False when that station isn't on (any more).</summary>
    public async Task<bool> JoinAsync(UserSession s, string id, bool alone = false)
    {
        var shared = Stations.Get(ServerOf(s), s.Library, id, Clock(), s.Id);
        if (shared is null) { Notice?.Invoke("That station isn't on just now"); return false; }
        await JoinAsync(s, alone ? shared.PrivateCopy(Clock()) : shared);
        return true;
    }

    async Task JoinAsync(UserSession s, LiveStation to)
    {
        Leave(false);
        session = s; station = to; turn = -1; loaded = null; Paused = false; ended = rejoin = false;
        player.StationAsk = Asked; player.Interceptor = this; player.OnAutoAdvance = () => { ended = true; Wake(); };
        player.Changed += PlayerChanged; to.Moved += Wake;
        var cts = run = new CancellationTokenSource();
        Seen(to.Beat(Me, Name, Clock()));
        OnNow.Set(s.Id, "station", to.Def.Id, to.Def.Name, Clock());   // for the DJ's "invite Dad" (2c6)
        await SyncAsync();
        Notice?.Invoke($"{to.Def.Name} is on");
        _ = Task.Run(() => LoopAsync(to, cts.Token));
    }

    /// <summary>The station the DJ was asked for: one of these, an endless mix, or DAB radio (owner, 17 Dec, 2b8).</summary>
    public static async Task Tune(PlayerState p, UserSession s, string kind, string id)
    {
        if (kind == "live") { await For(p).JoinAsync(s, id); return; }
        if (AppHost.Radio is not { } radio) return;
        if (kind == "dab")
        {
            if (radio.Known(id) is not { } st) return;
            // your other stations after it, so Next changes station as it does from the Radio page
            await p.Play([LiveRadio.AsTrack(st), .. radio.SavedFor(s).Concat(radio.FrequentFor(s, 10)).DistinctBy(x => x.Id).Where(x => x.Id != id).Take(30).Select(LiveRadio.AsTrack)], 0, "DAB radio");
            return;
        }
        var made = radio.Peek(id) is { Count: > 0 } kept ? kept : await radio.Themed(s, s.Library, id, CancellationToken.None);
        var q = made.Count > 0 ? RadioStations.Queue(made[0].Songs, (t, a) => s.Library.Find(t, a)) : [];
        if (q.Count > 0) await p.Play(q, 0, made[0].Name); else For(p).Notice?.Invoke($"No songs found for {id}");
    }

    /// <summary>Your own copy from here on, or back to everyone's.</summary>
    public async Task SetPrivateAsync(bool alone)
    {
        if (station is not { } st || session is not { } s || st.Private == alone) return;
        if (alone) { var copy = st.PrivateCopy(Clock()); st.Leave(Me, Clock()); st.Moved -= Wake; copy.Moved += Wake; station = copy; run?.Cancel(); var cts = run = new(); Seen(copy.Beat(Me, Name, Clock())); turn = Now!.Turn; _ = Task.Run(() => LoopAsync(copy, cts.Token)); Changed?.Invoke(); }
        else await JoinAsync(s, st.Def.Id);
    }

    string Name => session?.DisplayName is { Length: > 0 } n ? n : "Someone";

    public void Leave(bool tell = true)
    {
        if (station is not { } st) return;
        station = null; Now = null; run?.Cancel(); st.Moved -= Wake; player.Changed -= PlayerChanged;
        if (session is { } was) OnNow.Clear(was.Id, "station", st.Def.Id);
        if (ReferenceEquals(player.Interceptor, this)) { player.Interceptor = null; player.OnAutoAdvance = null; }
        player.OnStation = false; player.StationAsk = null;
        st.Leave(Me, Clock());
        if (tell) Changed?.Invoke();
    }

    void Wake() { try { wake.Release(); } catch (SemaphoreFullException) { } }
    void Seen(StationNow n) { Now = n; seenAt = Clock(); }

    void PlayerChanged()
    {
        if (station is null || loaded is null) return;
        // something else was put on (another device's queue, a stop): that leaves the station
        if (player.Current?.Path != loaded) { Leave(); return; }
        var now = Clock();
        if (player.Playing)
        {
            quietSince = 0;
            if (Paused) { rejoin = true; Wake(); return; }
            // in step? measured as the player's own clock ticks, so the answer is fresh; put right when it is more than a second out
            if (player.Ticking && Now is { } n && n.Turn == turn && now - loadedAt > 2_500 && now - fixedAt > 6_000)
            {
                var off = n.PositionMs + (now - seenAt) - player.PositionMs;
                if (Math.Abs(off) > 1_000 && n.PositionMs + (now - seenAt) < n.Song.DurationMs - 4_000)
                {
                    fixedAt = now; leadMs = Math.Clamp(leadMs + off * 2 / 3, 0, 4_000);
                    _ = player.SeekRawAsync(player.PositionMs + off + Math.Min(leadMs, 400));
                }
            }
        }
        else if (quietSince == 0) quietSince = now;
    }

    async Task LoopAsync(LiveStation st, CancellationToken ct)
    {
        while (!ct.IsCancellationRequested)
        {
            try
            {
                var wait = 2_000L;
                if (Now is { } n) wait = Math.Clamp(n.Song.DurationMs - n.PositionMs - (Clock() - seenAt) + 60, 60, 2_000);   // there when the song turns over
                await wake.WaitAsync((int)wait, ct);
                if (ct.IsCancellationRequested || !ReferenceEquals(station, st)) return;
                var now = Clock();
                // the library may have changed since: a song with a better copy now, or one that is gone
                if (session is { } me) { if (st.Private) st.Follow(me.Library, now); else Stations.Get(ServerOf(me), me.Library, st.Def.Id, now, me.Id); }
                if (!Paused && !ended && quietSince > 0 && now - quietSince > 3_000 && now - loadedAt > 5_000) { Paused = true; st.Leave(Me, now); }
                if (Paused && !rejoin) { Seen(st.Look(Me, now)); Changed?.Invoke(); continue; }
                // only a device that answers counts as listening: a tab left open with no signal must not hold a vote up
                if (await AnswersAsync(ct)) Seen(st.Beat(Me, Name, Clock(), shownAsk));
                else Seen(st.Look(Me, Clock()));
                if (Now!.Turn != turn || rejoin) await SyncAsync();
                else ShowNext();
                await PresenterAsync(st);
                Changed?.Invoke();
                // drawn on this device by its next answer, which is what starts the asker's 20 seconds
                shownAsk = Now?.Ask?.Id ?? 0;
            }
            catch (OperationCanceledException) { return; }
            catch (Exception) { try { await Task.Delay(1_000, ct); } catch (OperationCanceledException) { return; } }
        }
    }

    async Task<bool> AnswersAsync(CancellationToken ct)
    {
        try { await player.IsBufferedAsync().WaitAsync(TimeSpan.FromSeconds(4), ct); return true; }
        catch (OperationCanceledException) { throw; }
        catch (Exception) { return false; }
    }

    /// <summary>A change the others agreed to is in Up next at once, not only when the next song starts.</summary>
    void ShowNext()
    {
        if (Now is not { } n || session is not { } s || player.Current?.Path != n.Song.Path || player.UpNext(8).Select(x => x.Item2.Path).SequenceEqual(n.Next.Select(t => t.Path))) return;
        foreach (var t in n.Next) if (s.FindByPath(t.Path) is null) s.Extra[t.Path] = t;
        player.SetUpNext(n.Next, true); linedUp = null;
    }

    // the presenter's line over the next song, asked for while this one ends: only a station someone is on ever has one made, and the next person to hear
    // these two songs together hears the same clip
    (string Path, string Text, string Clip)? line; string? linedUp;
    async Task PresenterAsync(LiveStation st)
    {
        if (!player.StationTalks || Now is not { } n || n.Next.Count == 0 || n.Song.DurationMs - n.PositionMs > 45_000 || linedUp == n.Song.Path + n.Next[0].Path) return;
        linedUp = n.Song.Path + n.Next[0].Path; line = null;
        if (StationTalk.Over(st.Def, n.Song, n.Next[0]) is { } text && AppHost.DjLine?.Invoke(text) is { } clip) { line = (n.Next[0].Path, text, clip); await player.PreloadClipAsync(clip); }
    }

    /// <summary>The DJ was asked for something in words: a skip, a song, more or less of something. Others on the station are asked first.</summary>
    string? Asked(string words)
    {
        if (session is not { } s || StationWords.Read(words, s.Library.Songs) is not { } w) return null;
        if (w.Sorry is { } sorry) return sorry;
        if (w.Skip) AskSkip(); else Ask(w.What, w.Change!);
        return Now?.Ask is null ? w.Skip ? "Skipped." : w.What + ". Done, from the next song on." : "I've asked the others. " + (w.Skip ? "We skip if they agree." : "It changes if they agree.");
    }

    async Task SyncAsync()
    {
        if (Now is not { } n || session is not { } s) return;
        turn = n.Turn; ended = false; rejoin = false; Paused = false; quietSince = 0;
        var list = new[] { n.Song }.Concat(n.Next).ToList();
        foreach (var t in list) if (s.FindByPath(t.Path) is null) s.Extra[t.Path] = t;
        var pos = n.PositionMs + (Clock() - seenAt);
        // a song just starting is played from its start; joining part way allows for the time the sound takes to arrive
        var at = pos < 1_500 ? 0 : Math.Min(pos + leadMs, Math.Max(0, n.Song.DurationMs - 1_000));
        loaded = n.Song.Path; loadedAt = Clock(); fixedAt = 0;
        player.OnStation = true;
        await player.AdoptAsync(list, 0, at, false);
        player.NameContext(n.Name);
        if (at == 0 && line is { } l && l.Path == n.Song.Path && player.StationTalks) _ = player.SayClipAsync(l.Text, l.Clip);
        line = null;
        Changed?.Invoke();
    }

    /// <summary>Skips at once when alone, else asks the others.</summary>
    public void AskSkip()
    {
        if (station is not { } st) return;
        if (Paused) { Notice?.Invoke("Press play to rejoin first"); return; }
        Seen(st.Skip(Me, Name, Clock()));
        if (Now?.Ask is { ById: var by } && by == Me) Notice?.Invoke("Asked the others to skip");
        Wake(); Changed?.Invoke();
    }

    public void Ask(string what, Action<LiveStation.StationEditor> change)
    {
        if (station is not { } st) return;
        Seen(st.Change(Me, Name, what, change, Clock()));
        Notice?.Invoke(Now?.Ask is null ? what + ": done, after this song" : "Asked the others: " + what);
        Wake(); Changed?.Invoke();
    }

    public void Answer(bool yes) { if (station is { } st && Now?.Ask is { } a) { Seen(st.Answer(Me, a.Id, yes, Clock())); Wake(); Changed?.Invoke(); } }
    public void Override() { if (station is { } st && Now?.Ask is { } a) { Seen(st.Override(Me, a.Id, Clock())); Wake(); Changed?.Invoke(); } }
    public bool Mine(StationAsk a) => a.ById == Me;

    // ---- the player's own buttons ----

    public bool OwnPause => true;
    public bool Toggle()
    {
        if (player.Playing || !On) return false;   // pause is this player's own
        rejoin = true; Wake(); return true;
    }
    public bool Seek(long ms) { Notice?.Invoke("A live station can't be moved along"); return true; }
    public bool Next() { AskSkip(); return true; }
    public bool Prev() { Notice?.Invoke("A live station only goes forwards"); return true; }
    public bool SkipTo(int index) { Notice?.Invoke("The station picks the order. Skip asks for the next song"); return true; }
    public bool Play(IReadOnlyList<Track> list, int index) { Leave(); return false; }
    public bool Enqueue(Track t, bool next)
    {
        if (t.JellyfinId is null) { Notice?.Invoke("Only songs in the library can go on a station"); return true; }
        Ask($"Play {t.Title} by {t.Artist}", e => e.AddNext([t])); return true;
    }
}
