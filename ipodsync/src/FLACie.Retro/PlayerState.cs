using FLACie.Core;
using Microsoft.JSInterop;

namespace FLACie.Server;

/// <summary>The player for one browser tab: the queue lives here, the audio element in flacie.js plays it. Audio comes
/// from /stream on this server; covers from /art. It is also the <see cref="IPlayerHost"/> that Connect and Jams drive.</summary>
public sealed partial class PlayerState(IJSRuntime js, IPlayerOutput? output = null) : IPlayerHost, IAsyncDisposable
{
    /// <summary>What makes the sound: the page's audio element (flacie.js), or the host's own player (the Android app's media service).</summary>
    readonly IPlayerOutput audio = output ?? new PageOutput(js);

    public List<Track> Queue { get; private set; } = [];
    public int Index { get; private set; } = -1;
    public bool Playing { get; private set; }
    public double Position { get => position; private set { position = value; positionAt = System.Diagnostics.Stopwatch.GetTimestamp(); } }
    double position; long positionAt;
    /// <summary>Where the song is this moment: <see cref="Position"/> is told twice a second, and what follows the voice was that much late (4p2). The last
    /// one told when nothing was heard of the player for a while (stopped, loading, the line down).</summary>
    public double PositionNow => Playing && System.Diagnostics.Stopwatch.GetElapsedTime(positionAt).TotalSeconds is < 1.2 and var gone ? position + gone * Speed : position;
    public double Duration { get; private set; }
    public bool Shuffle { get; private set; }
    public int Repeat { get; private set; } // 0 off, 1 all, 2 one
    public double Volume { get; private set; } = 1;
    double lastVolume = 1;
    /// <summary>The stream of the song that comes after this one, which the page starts fetching once the current song plays, so skipping is instant.
    /// Not for repeat-one, for Apple Lossless (the server decodes it: not worth doing twice) or for formats Jellyfin has to convert.</summary>
    public string? PrefetchUrl()
    {
        if (Repeat == 2 || Index < 0) return null;
        var pos = order.IndexOf(Index);
        if (pos < 0 || pos + 1 >= order.Count) return null;
        var n = Queue[order[pos + 1]];
        var ext = MediaInfo.FromExtension(n.FilePath ?? "");
        if (ext is "m4a" or "alac" or "mp4" || MediaInfo.NotPlayableInBrowsers.Contains(ext) || RetroHost.KnownCodec?.Invoke(n) == "alac") return null;
        // a live station never ends: nothing to fetch ahead; a stream is fetched at its own address
        if (LiveRadio.IsLive(n)) return null;
        return StreamLabel.IsDirect(n) ? n.Path : "/stream?p=" + Uri.EscapeDataString(n.Path);
    }

    public async Task LoadVolumeAsync() { Volume = await audio.VolumeAsync(null); if (Volume > 0) lastVolume = Volume; Changed?.Invoke(); }
    public async Task SetVolumeAsync(double v) { Volume = await audio.VolumeAsync(Math.Clamp(v, 0, 1)); if (Volume > 0) lastVolume = Volume; Changed?.Invoke(); }
    public Task ToggleMuteAsync() => SetUserVolumeAsync(Volume > 0 ? 0 : lastVolume);
    /// <summary>A level from a button the person pressed (Mute, Max): applied even right after a drag of the bar.</summary>
    async Task SetUserVolumeAsync(double v) { Volume = await audio.UserVolumeAsync(Math.Clamp(v, 0, 1)); if (Volume > 0) lastVolume = Volume; Changed?.Invoke(); }
    double? beforeMax;
    /// <summary>The level Max will go back to (null when not at max, or after a reload).</summary>
    public double? BeforeMax => beforeMax;
    /// <summary>Max in one move, and back to where it was (FLACie.Core.VolumeMax): the bar's Max, a double click on the speaker, M+Shift.</summary>
    public Task ToggleMaxAsync() { var (v, before) = FLACie.Core.VolumeMax.Toggle(Volume, beforeMax); beforeMax = before; return SetUserVolumeAsync(v); }
    /// <summary>Where the queue came from ("Pop", an album, "Favourites"), shown as "Playing from".</summary>
    public string? Context { get; private set; }
    /// <summary>What is on was started from this list (an album's page, a playlist's): its Play pauses and goes on instead of starting again (4e9). By the
    /// song as well as the name: two albums can both be called "Greatest Hits".</summary>
    public bool PlaysFrom(IReadOnlyList<Track> list, string context, string? contextId = null) =>
        Current is { } now && Context == context && ContextId == contextId && list.Any(t => t.Path == now.Path);
    public bool Autoplay { get; private set; } = true;
    /// <summary>Songs that will be added when the queue runs out (similar to what is playing), and where the added ones start.</summary>
    public IReadOnlyList<Track> AutoplayNext => autoplayNext;
    public int AutoplayFrom { get; private set; } = -1;
    List<Track> autoplayNext = [];
    /// <summary>Songs disliked here, with the last list of suggestions that was begun before that.</summary>
    readonly Dictionary<string, long> dislikedAt = new(StringComparer.Ordinal);
    bool Gone(Track t, long turn) => dislikedAt.TryGetValue(t.Path, out var at) && turn <= at;   // refreshGate held
    long refreshTurn, refreshShown; readonly object refreshGate = new();   // which making of that list came last
    /// <summary>Suggestions for the song playing that are being downloaded right now and are not in the library yet: the queue lists them as "Downloading · ..." rows
    /// and they turn into ordinary rows (tagged "Recently downloaded") when they land.</summary>
    public IReadOnlyList<CatalogSong> AutoplayFetching
    {
        get
        {
            if (!Autoplay || planner is null || session is null || suggested.Count == 0 || library?.Invoke() is not { } lib) return [];
            return planner.Fetching(session, suggested).Where(f => lib.Find(f.Title, f.Artist) is null).ToList();
        }
    }
    Func<Library>? library;
    public void SetLibrary(Func<Library> f) => library = f;
    Func<Track, IReadOnlyList<Track>>? related;
    /// <summary>Songs that sit in the same playlists as the given one: the best hint of what goes with it.</summary>
    public void SetRelated(Func<Track, IReadOnlyList<Track>> f) => related = f;
    public async Task LoadAutoplayAsync() { try { Autoplay = await js.InvokeAsync<string?>("flacie.unstash", "flacie.autoplay") != "0"; } catch (Exception) { } RefreshSuggestions(); Changed?.Invoke(); }
    public async Task SetAutoplayAsync(bool on)
    {
        Autoplay = on; RefreshSuggestions(); DjAhead();
        try { await js.InvokeVoidAsync("flacie.stash", "flacie.autoplay", on ? "1" : "0"); } catch (Exception) { }
        Changed?.Invoke();
    }

    /// <summary>Songs that go with the one playing. First the ones the online lookup suggests and the library already has, then the library's own
    /// idea of what fits (same artist, shared playlists, same genre), then anything. Never a song already queued or played lately, and never
    /// the same song on another release (same title and lead artist counts as the same song).</summary>
    void RefreshSuggestions()
    {
        // (songs that land together each make the list again, on their own task: one that began before the last song was in the library and ended after the
        // others put its older list in place of theirs, and that song was in no list any more, 28 Dec)
        var turn = Interlocked.Increment(ref refreshTurn);
        void Put(List<Track> next, Dictionary<string, string>? why) { lock (refreshGate) { if (turn < refreshShown) return; refreshShown = turn; if (why is not null) autoplayWhy = why; autoplayNext = next.Any(t => Gone(t, turn)) ? next.Where(t => !Gone(t, turn)).ToList() : next; } }
        if (!Autoplay || Current is not { } cur || library?.Invoke() is not { } lib) { Put([], null); return; }
        var seen = Queue.Select(Matching.MatchKey).ToHashSet();
        seen.Add(Matching.MatchKey(cur)); seen.UnionWith(Never());
        if (session is not null) foreach (var h in session.History.Take(40)) seen.Add(Matching.MatchKey(h.Title, h.Artist));
        // another version of a song queued or heard is the same song (owner, 12 Nov: "Dreamer", its 7-inch Mix and its Janice Robinson Vocal in a row)
        var heardSongs = HeardSongs(cur);
        bool Fresh(Track t) => t.DurationMs is 0 or > 40_000 && !seen.Contains(Matching.MatchKey(t)) && !heardSongs.Contains(Matching.TuneKey(t));
        var res = new List<Track>(); var taken = new HashSet<string>();
        void Take(IEnumerable<Track> src, int max)
        {
            var n = 0;
            foreach (var t in src)
            {
                if (n >= max || res.Count >= 10) return;
                if (!Fresh(t) || !taken.Add(Matching.TuneKey(t))) continue;
                res.Add(t); n++;
            }
        }
        // what the person chose leads, not the Autoplay song playing (owner, 12 Nov): under Autoplay that is one of the songs their queue ended with
        var lead = LeadSeed() ?? cur;
        var artist = Matching.PrimaryArtist(lead.Artist);
        var rnd = Random.Shared;
        // suggestions from the lookup, in its order (the artist's own hits first, then similar artists'), if the library has them
        Take(suggested.Select(s => lib.Find(s.Title, s.Artist)).OfType<Track>(), 6);
        Take(lib.Songs.Where(t => Matching.PrimaryArtist(t.Artist) == artist).OrderBy(_ => rnd.Next()), 3);
        Take((related?.Invoke(lead) ?? []).OrderBy(_ => rnd.Next()), 4);
        if (lead.Genre.Length > 0) Take(lib.Songs.Where(t => t.Genre.Equals(lead.Genre, StringComparison.OrdinalIgnoreCase)).OrderBy(_ => rnd.Next()), 4);
        Take(lib.Songs.OrderBy(_ => rnd.Next()), 10);
        // (the old list stands until the new one is whole: a page or the end of a song on another task found nothing next while it was being made)
        var (next, why) = UseEngine(cur, seen, SpreadArtists(res, cur));
        Put(next, why);
    }

    /// <summary>The songs (any version: <see cref="Matching.TuneKey(string)"/>) queued, playing or heard lately: Autoplay plays none of them again.</summary>
    HashSet<string> HeardSongs(Track cur)
    {
        var keys = Queue.Select(Matching.TuneKey).ToHashSet();
        keys.Add(Matching.TuneKey(cur));
        if (session is not null) foreach (var h in session.History.Take(40)) keys.Add(Matching.TuneKey(h.Title));
        return keys;
    }

    string SeedArtist(Track cur) => (LeadSeed() ?? cur).Artist;
    /// <summary>The chosen song Autoplay goes by now (AutoplaySpread.Lead): the one playing in the person's own queue; under Autoplay, one of the songs
    /// their queue ended with (a playlist's last songs, or the one song they asked for or clicked), never one Autoplay picked itself.</summary>
    Track? LeadSeed() => AutoplaySpread.Lead(Queue, AutoplayFrom, Index);
    List<Track> SpreadArtists(IReadOnlyList<Track> list, Track cur)
    {
        // no caps on an artist (owner, 5 Dec): the songs keep the engine's order; a new one only steps past the artist just before it (the queue's last)
        var before = Queue.Count > 0 ? Queue[^1].Artist : SeedArtist(cur);
        return AutoplaySpread.Spread(list, t => t.Artist, before, t => session is { } s && (s.IsFavorite(t) || s.Rating(t) >= 4));
    }

    // ---- the listening log: how much of each song was really heard (a seek does not count as listening) ----

    Track? heardTrack; double heard, heardFrom; string? heardContext, listenContext;

    void CountHeard(double pos)
    {
        // a tick moves on by about a second while a song plays; a bigger jump is a seek, a backwards one a replay
        if (heardTrack is not null && pos > heardFrom && pos - heardFrom <= 3) heard += pos - heardFrom;
        heardFrom = pos;
    }

    /// <summary>Where a song at this queue place came from, for the log: Autoplay, the playlist (its id), the Home page or a search.</summary>
    string? ListenContextOf(int queueIndex)
    {
        if (AutoplayFrom >= 0 && queueIndex >= AutoplayFrom) return "autoplay";
        if (listenContext is { Length: > 0 }) return listenContext;
        if (Context is not { Length: > 0 } name) return null;
        if (session?.Playlists.FirstOrDefault(p => p.Name == name) is { } pl) return pl.Id;
        return name.StartsWith("Search", StringComparison.Ordinal) || name.StartsWith("Explore", StringComparison.Ordinal) ? "search" : null;
    }

    /// <summary>The song that was playing is over (or left): tells the log how long it was heard. [skipped]: it was left with Next, the only thing that is a skip (5a0).</summary>
    void FlushPlay(bool skipped = false)
    {
        try
        {
            if (heardTrack is { } t && session is { } s && heard >= 1 && (skipped || !PlayCounts.LooksSkipped(heard, t.DurationMs > 0 ? t.DurationMs / 1000.0 : Duration)))
                RetroHost.Listen?.Invoke(s, ListenEvent.Of(ListenKind.Play, t, Math.Round(heard, 1), t.DurationMs > 0 ? t.DurationMs / 1000.0 : Duration, heardContext));
        }
        catch (Exception) { }   // a log that fails must never stop the next song or the stop
        heardTrack = null; heard = 0;
    }

    // ---- Autoplay from the recommendation engine, where the host has one: it picks from what the person has played, hearted and skipped ----

    string? enginePath; List<(Track Track, string Why)>? enginePicks;
    Dictionary<string, string> autoplayWhy = [], addedWhy = [];
    readonly List<string> recent = [];
    readonly System.Collections.Concurrent.ConcurrentDictionary<string, byte> fetchedKeys = new();   // (added to while the list is being made)

    /// <summary>Songs this person said never to pick: not played by Autoplay, and not fetched for it.</summary>
    IReadOnlySet<string> Never() => NeverPick.Of(session is { } s ? RetroHost.ListenLog?.Invoke(s) : null);

    /// <summary>Why the song playing was picked, when Autoplay added it from the engine's picks; null otherwise.</summary>
    public string? WhyCurrent => Current is { } c && AutoplayFrom >= 0 && Index >= AutoplayFrom && addedWhy.TryGetValue(c.Path, out var w) ? w : null;

    /// <summary>Swaps the engine's picks in for the list above, but only when nothing the person chose is left to play (at most one song follows the current one).
    /// They are asked for once per song; until they arrive, or if the host has no engine or it fails, the list above stands.</summary>
    (List<Track> Next, Dictionary<string, string> Why) UseEngine(Track cur, HashSet<string> seen, List<Track> own)
    {
        var asIs = (own, new Dictionary<string, string>());
        if (RetroHost.RecommendNext is not { } ask || session is not { } s || UpNext(2).Count() > 1) return asIs;
        if (enginePath != cur.Path) { enginePath = cur.Path; enginePicks = null; _ = AskEngineAsync(ask, s, cur.Path); return asIs; }
        if (enginePicks is not { } engine) return asIs;
        var fresh = AutoplaySpread.OneVersion(engine.Where(p => !seen.Contains(Matching.MatchKey(p.Track))), p => p.Track.Title, HeardSongs(cur)).Take(10).ToList();
        if (fresh.Count == 0) return asIs;
        // songs fetched just now for this Autoplay stay at the front (they carry their "Recently downloaded" tag), the engine's picks follow
        var fetched = own.Where(t => fetchedKeys.ContainsKey(Matching.MatchKey(t))).ToList();
        fresh = fresh.Where(p => !fetched.Any(f => f.Path == p.Track.Path)).ToList();
        return (SpreadArtists(AutoplaySpread.OneVersion(fetched.Concat(fresh.Select(p => p.Track)), t => t.Title, []), cur).Take(10).ToList(),
            fresh.ToDictionary(p => p.Track.Path, p => p.Why, StringComparer.Ordinal));
    }

    async Task AskEngineAsync(Func<UserSession, IReadOnlyList<string>, int, IReadOnlyList<(Track Track, string Why)>?> ask, UserSession s, string path)
    {
        try
        {
            // the songs the person chose (their queue's last ones once Autoplay has taken over), not Autoplay's own: it kept drifting (owner, 12 Nov)
            var played = AutoplayFrom > 0 && Index >= AutoplayFrom ? AutoplaySpread.Seeds(Queue, AutoplayFrom, Index).Select(t => t.Path).ToList() : recent.ToList();
            // thirty, so after the songs already queued or heard are taken out there are still ten (owner, 25 Nov: when the engine ran short the player
            // filled up from its own list, and that list is mostly the seed artist's)
            var picks = await Task.Run(() => ask(s, played, 30));
            if (picks is null || enginePath != path) return;
            enginePicks = picks.ToList();
            RefreshSuggestions(); Changed?.Invoke();
        }
        catch (Exception) { }   // the library's own suggestions stay
    }

    // ---- looking ahead: what the lookup suggests, and fetching what the library lacks ----

    List<CatalogSong> suggested = [];
    UserSession? session;
    IAutoplayPlanner? planner;
    CancellationTokenSource? planning;
    public void SetPlanner(UserSession s, IAutoplayPlanner p) { session = s; planner = p; }
    PlayTracker? plays;
    /// <summary>Reports listening to the "music played" tracker (which only ever speaks for plays outside Jellyfin).</summary>
    public void SetPlays(PlayTracker p) => plays = p;
    void PlayTick() { if (plays is not null && session is not null && Current is { } c) plays.Tick(session.Id, c.Path, Playing); }

    async Task PlanAsync(Track seed)
    {
        planning?.Cancel(); var cts = planning = new CancellationTokenSource();
        if (!Autoplay || planner is null || session is null || library?.Invoke() is not { } lib) return;
        try
        {
            suggested = await planner.RelatedAsync(seed, cts.Token);
            if (cts.IsCancellationRequested) return;
            RefreshSuggestions(); DjAhead(); Changed?.Invoke();
            var s = session;
            // one version of a song only, and none of one already queued or heard (owner, 12 Nov: three Dreamers in a row)
            var never = Never();
            var missing = AutoplaySpread.Spread(AutoplaySpread.OneVersion(suggested.Where(x => lib.Find(x.Title, x.Artist) is null && !never.Contains(Matching.MatchKey(x.Title, x.Artist))), x => x.Title, HeardSongs(seed)),
                x => x.Artist, seed.Artist).Take(8).ToList();
            foreach (var m in missing) fetchedKeys[Matching.MatchKey(m.Title, m.Artist)] = 1;
            // the suggestions play after what is left of the queue: how many songs come first decides quick or Hi-Res for each (smart downloads)
            planner.Prefetch(s, missing, 5, () => { RefreshSuggestions(); Changed?.Invoke(); }, Math.Max(0, Queue.Count - 1 - Index));
        }
        catch (OperationCanceledException) { }
        catch (Exception) { }
    }

    public Track? Current => Index >= 0 && Index < Queue.Count ? Queue[Index] : null;

    /// <summary>Tap-to-ear: the lossless [file] takes over from the [stream] that plays, at the same moment (false when that song isn't playing any more).</summary>
    public async Task<bool> SwapAsync(Track stream, Track file, long offsetMs, double gain)
    {
        if (Current?.Path != stream.Path) return false;
        Queue[Index] = file;
        await audio.SwapAsync("/stream?p=" + Uri.EscapeDataString(file.Path), offsetMs / 1000.0, gain);
        Changed?.Invoke();
        return true;
    }
    public event Action? Changed;
    /// <summary>True while Changed is raised for a plain twice-a-second clock tick (only the time moved on): a page that shows no clock (a song list, Home,
    /// Search) need not be drawn again for it, so a long list is not rebuilt twice a second while music plays.</summary>
    public bool Ticking { get; private set; }
    /// <summary>Something the player shows changed from outside it (a chosen cover): draw it again now, paused or not.</summary>
    public void Redraw() { Redraws++; Changed?.Invoke(); }
    /// <summary>How many times <see cref="Redraw"/> was asked for: a view that otherwise skips player changes (the album grid) draws again when it moves.</summary>
    public int Redraws { get; private set; }
    /// <summary>A page that starts music asks the player bar to open the full-screen player.</summary>
    public event Action? FullScreenRequested;
    /// <summary>The song Listen found and where the music in the room had got to: Now Playing marks that place on the seek bar (owner, 15 Dec, 1q3).</summary>
    public (string Path, double At)? CarriedOn { get; set; }
    public void RequestFullScreen() => FullScreenRequested?.Invoke();
    /// <summary>A song began (for the play history).</summary>
    public event Action<Track>? Started;
    /// <summary>Repeat-one went round again: the same song from the start, counted as another play (the repeat line counts the rounds; 12 Dec).</summary>
    public event Action<Track>? Looped;
    public IPlayInterceptor? Interceptor { get; set; }
    /// <summary>What the page may do by itself the moment it is pressed, the server told after (4u1): "all" = play, pause, next and previous; "pause" = only
    /// pausing; null = nothing (a Jam decides for everyone; the Android app plays by its own player).</summary>
    public string? Here => audio is not PageOutput ? null : Interceptor is null ? "all" : Interceptor.OwnPause ? "pause" : null;
    public Action? OnAutoAdvance { get; set; }
    /// <summary>A live station is on (StationPlayer): it has its own DJ, and no songs are added after it.</summary>
    public bool OnStation { get; set; }
    /// <summary>The station's own presenter is heard (the DJ button turns it off for this player).</summary>
    public bool StationTalks { get; private set; } = true;
    /// <summary>On a station, what is asked of the DJ is asked of the station: the answer to say, or null when it is not about the station.</summary>
    public Func<string, string?>? StationAsk { get; set; }
    public void NameContext(string name) { Context = name; Changed?.Invoke(); }
    DotNetObjectReference<PlayerState>? self;
    List<int> order = [];
    /// <summary>The play order (play position → queue position): the queue as it will actually play, shuffle included.</summary>
    public IReadOnlyList<int> PlayOrder => order;
    Connect? connect;

    IReadOnlyList<Track> IPlayerHost.Queue => Queue;
    public long PositionMs => (long)(Position * 1000);

    // ---- remembering the queue across a reload (kept in this browser, per account) ----

    string? stashKey; long lastStash; string? stashedRest;
    public void SetStashKey(string key) => stashKey = "flacie.queue." + key;

    void Stash(bool force)
    {
        if (stashKey is null || Current is null) return;
        var now = Environment.TickCount64;
        if (!force && now - lastStash < 5_000) return;
        lastStash = now;
        // the songs in the order they will be reached (so a move or a removal in Up next, and a shuffle, come back as they were), a few before the current one and many after
        var seq = order.Count == Queue.Count ? order.Select(i => Queue[i]).ToList() : Queue;
        var at = Math.Max(0, order.Count == Queue.Count ? order.IndexOf(Index) : Index);
        // one of your songs over a station's adverts: what is carried on with later is the station, not that song (owner, 17 Dec, 2a8)
        var place = Position;
        if (BreakOn is { } over && seq.FindIndex(at, t => t.Path == over.Path) is > 0 and var st) { seq = [.. seq.Take(at), .. seq.Skip(st)]; place = 0; }
        var from = Math.Max(0, at - 50);
        // x: the playlist the queue came from, so its DJ switch still counts after the reload
        var rest = System.Text.Json.JsonSerializer.Serialize(new { q = seq.Skip(from).Take(300).Select(t => t.Path), i = at - from, s = Shuffle, r = Repeat, x = ContextId, c = Context });
        // while one song plays only the second it has reached changes: just that is sent, not the 300 songs again every 5 s (up to 30 KB each time)
        if (rest == stashedRest)
        {
            _ = js.InvokeAsync<bool>("flacie.stashPlace", stashKey, place, at - from, seq[at].Path).AsTask()
                .ContinueWith(t => { if (!t.IsCompletedSuccessfully || !t.Result) stashedRest = null; });
            return;
        }
        stashedRest = rest;
        var json = System.Text.Json.JsonSerializer.Serialize(new { q = seq.Skip(from).Take(300).Select(t => t.Path), i = at - from, p = place, s = Shuffle, r = Repeat, x = ContextId, c = Context });
        _ = js.InvokeVoidAsync("flacie.stash", stashKey, json).AsTask().ContinueWith(_ => { });
    }

    /// <summary>After a reload: puts the last queue back, paused at the second it was left, once the library has loaded.</summary>
    /// <param name="also">finds what the library does not have, such as a live radio station (the station over whose adverts one of your songs
    /// played is what comes back, owner 17 Dec, 2a8; without it the station was dropped from the list and that song came back instead)</param>
    public async Task RestoreAsync(UserSession s, Func<string, Track?>? also = null)
    {
        if (stashKey is null || Current is not null) return;
        string? json;
        try { json = await js.InvokeAsync<string?>("flacie.unstash", stashKey); } catch (Exception) { return; }
        if (string.IsNullOrEmpty(json)) return;
        // the page reloaded itself (flacie.recoverReload): the song is back at the second the browser had got to. Paused after a server restart (4j6); only a
        // page that broke while the server was there plays on
        string? recover = null;
        try { recover = await js.InvokeAsync<string?>("flacie.takeRecover"); } catch (Exception) { }
        for (var i = 0; i < 180 && s.Library.Songs.Count == 0; i++) await Task.Delay(500);
        if (Current is not null) return; // the user already picked something
        try
        {
            using var doc = System.Text.Json.JsonDocument.Parse(json);
            var r = doc.RootElement;
            var tracks = r.GetProperty("q").EnumerateArray().Select(e => e.GetString() ?? "").Select(p => s.FindByPath(p) ?? also?.Invoke(p)).OfType<Track>().ToList();
            if (tracks.Count == 0) return;
            Shuffle = r.TryGetProperty("s", out var sh) && sh.GetBoolean(); Repeat = r.TryGetProperty("r", out var rp) ? rp.GetInt32() : 0;
            // the list was saved in play order: it is played as it stands, not shuffled again
            var at = r.GetProperty("p").GetDouble(); var paused = true; var cut = false;
            if (!string.IsNullOrEmpty(recover))
            {
                using var rd = System.Text.Json.JsonDocument.Parse(recover);
                paused = !rd.RootElement.GetProperty("playing").GetBoolean();
                cut = rd.RootElement.TryGetProperty("cut", out var c) && c.GetBoolean();
                if (rd.RootElement.GetProperty("t").GetDouble() is var t0 && t0 > 0) at = t0;
            }
            // a station has no second to go back to: it is joined where it is now (asked for its 300th second, the browser waited for it in silence; 2c9)
            if (tracks[Math.Clamp(r.GetProperty("i").GetInt32(), 0, tracks.Count - 1)] is var was && LiveRadio.IsLive(was)) at = 0;
            var contextId = r.TryGetProperty("x", out var x) && x.ValueKind == System.Text.Json.JsonValueKind.String ? x.GetString() : null;
            await StartAsync(tracks, Math.Clamp(r.GetProperty("i").GetInt32(), 0, tracks.Count - 1), (long)(at * 1000), paused, r.TryGetProperty("c", out var from) && from.ValueKind == System.Text.Json.JsonValueKind.String ? from.GetString() : Context, contextId, keepOrder: true);
            // it played when the server went away: why it is quiet now, in the phone's words (ServerAway.SAYS)
            if (cut && paused && !Playing) Problem?.Invoke(AwaySays);
        }
        catch (Exception) { }
    }

    /// <summary>Joins this tab to the account's Connect: remote commands drive the tab that last played (or the first one open).</summary>
    public void Bind(Connect c) { connect = c; c.Offer(this); }
    public bool Away { get; set; }

    async Task Load(bool autoplay, double startAt = 0)
    {
        var t = Current;
        if (t is null) return;
        var djBefore = heardTrack;   // the song being left, for the DJ's line over a song reached by a skip
        var byNext = leftByNext; leftByNext = false;
        FlushPlay(byNext);
        connect?.PlaysOn(this, djAuto); // this tab is the one playing now
        // for the DJ: whether the player got here by itself (the last song ended), and whether the song before was skipped in its first 10 s
        var auto = djAuto; djAuto = false;
        var skipped = djSkip; djSkip = false;
        if (djFresh) djFresh = false; else { djSkips[1] = djSkips[0]; djSkips[0] = byNext && Position < 10; }
        // the DJ's answer about this song is taken now, before anything below can ask about the song after it (the Autoplay lookup answers at once
        // from its cache, and its DjAhead used to throw this answer away, so the listener never heard the DJ when a song ended by itself)
        var djCueNow = DjTake(t);
        self ??= DotNetObjectReference.Create(this);
        if (startAt <= 0) startAt = ResumeFor(t);   // a long item (audiobook, podcast, long mix) starts where it was left
        // (before the song is asked for: a player opened with the press must not show the time of the song before)
        Position = startAt; Duration = t.DurationMs / 1000.0;
        if (LiveRadio.IsLive(t)) await LoadCushionAsync();
        // a tap-to-ear song (not in the library yet) carries its stream address as its path
        await audio.LoadAsync(self, t, StreamLabel.IsDirect(t) ? LiveRadio.IsLive(t) ? t.Path + "?p=" + LiveKey : t.Path : "/stream?p=" + Uri.EscapeDataString(t.Path), t.Title, t.Artist, t.Album,
            t.ArtKey is null ? null : "/art/" + Uri.EscapeDataString(CoverOverrides.Map(t.ArtKey)!) + "?v=3", autoplay, t.DurationMs / 1000.0, startAt, PrefetchUrl());
        Position = startAt; Duration = t.DurationMs / 1000.0;
        heardTrack = t; heard = 0; heardFrom = startAt; heardContext = ListenContextOf(Index);
        recent.Add(t.Path); if (recent.Count > 5) recent.RemoveAt(0);
        await ApplyItemSpeedAsync(t);
        await ApplyLevelAsync(t);
        await ApplyFadeAsync(t);
        if (plays is not null && session is not null) plays.Begin(session.Id, session.DisplayName, t.Path, t.Title, t.Artist, "FLACie Web", Context);
        Stash(true);
        RefreshSuggestions(); _ = PlanAsync(LeadSeed() ?? t); Started?.Invoke(t);
        await DjStartedAsync(t, auto, skipped, byNext, djBefore, djCueNow);
        Changed?.Invoke();
    }

    /// <summary>Plays a list from a song. <paramref name="contextId"/>: the playlist it came from (its DJ key, <see cref="DjSwitches.KeyOf"/>), so its DJ switch counts.</summary>
    /// <param name="pressed">The song's own row was pressed: only then can a list's first song be one more song of the queue that plays; Play on a page starts the list over (5a1).</param>
    /// <param name="listenContext">Where the play came from for the listening log ("home"); otherwise it follows from the context (a playlist, a search).</param>
    public async Task Play(IReadOnlyList<Track> list, int index, string? context = null, string? contextId = null, string? listenContext = null, bool pressed = false)
    {
        if (list.Count == 0) return;
        // another song picked brings a bar closed with its ✕ back (owner, 7 Dec; the phone app the same)
        BarTucked = false;
        // something else was started by hand: an answer or a fetched song still on its way is dropped, as on the phone (4i7)
        if (!carryingOut) AskGate.Cancel();
        // a song pressed in a list: the songs before it still come, after it (4z9). In the list that is playing already, what has played stays played and the
        // order still to come stands, shuffled or not. Radio stations and spoken chapters keep the places they have in their list
        if ((index > 0 || pressed && index == 0) && index < list.Count && !mixAll && KeepsNoPlace(list[index]))
        {
            if (Interceptor is null && InThisQueue(list, index, context, contextId) is { } at) { this.listenContext = listenContext; await SkipTo(at); return; }
            if (Interceptor is not null || !Shuffle) { list = index == 0 ? list : QueueEdit.PressedFirst(list, index); index = 0; }
        }
        if (Interceptor?.Play(list, index) == true) return;
        await StartAsync(list, index, 0, false, context, contextId, listenContext: listenContext);
    }
    bool mixAll;   // Shuffle all picks where to start itself: nobody pressed that song
    static bool KeepsNoPlace(Track t) => !LiveRadio.IsLive(t) && !SpeedPolicy.IsSpoken(t.Genre);

    /// <summary>Where the pressed song stands in the queue that plays, when that queue was started from this very list and some of the list (the pressed song itself counts) is still to come; else null.</summary>
    int? InThisQueue(IReadOnlyList<Track> list, int index, string? context, string? contextId)
    {
        if (Current is null || Context != context || ContextId != contextId || order.Count != Queue.Count) return null;
        var own = AutoplayFrom >= 0 ? Math.Min(AutoplayFrom, Queue.Count) : Queue.Count;
        if (own < list.Count) return null;
        var at = Queue.FindIndex(0, own, t => t.Path == list[index].Path);
        if (at < 0 || !order.Skip(order.IndexOf(Index) + 1).Any(i => i < own)) return null;
        var have = Queue.Take(own).Select(t => t.Path).ToHashSet();
        if (index == 0 && order.IndexOf(at) <= order.IndexOf(Index)) return null;   // the list's first song, heard already: the list starts over. Still to come: what was heard does not come again (5a1)
        return list.All(t => have.Contains(t.Path)) ? at : null;
    }

    // a queue handed over (Connect, a Jam, Alexa, the phone app) or a lone song added to an empty player is a new queue that came from no playlist here: the
    // playlist's DJ switch of whatever played before must not follow it (StartAsync also puts "this queue" back to untouched, as for every new queue)
    public Task PlayFromAsync(IReadOnlyList<Track> list, int index, long positionMs, bool paused) => StartAsync(list, index, positionMs, paused, Context, contextId: null);
    /// <summary>Takes a queue exactly as it will play (another player's, already shuffled or arranged): it is not shuffled again.</summary>
    public Task AdoptAsync(IReadOnlyList<Track> list, int index, long positionMs, bool paused) => StartAsync(list, index, positionMs, paused, Context, contextId: null, keepOrder: true);
    /// <summary>Devices, "Where you were": a queue some device played earlier, in its play order, from that second, under the name it came from (owner, 25 Nov).</summary>
    public Task CarryOnAsync(IReadOnlyList<Track> list, int index, long positionMs, string? context) => StartAsync(list, index, positionMs, false, context, contextId: null, keepOrder: true);

    async Task StartAsync(IReadOnlyList<Track> list, int index, long positionMs, bool paused, string? context, string? contextId = null, bool keepOrder = false, string? listenContext = null)
    {
        if (list.Count == 0) return;
        Context = context; AutoplayFrom = -1; autoplayNext = []; addedWhy = []; enginePath = null; fetchedKeys.Clear(); this.listenContext = listenContext;
        // a new queue: the DJ's "this queue" switch starts untouched, and no skips are remembered
        pressed.Clear(); plainOrder = null;
        ContextId = contextId; QueueDj = null; djFresh = true; djSkips[0] = djSkips[1] = false;
        Queue = list.ToList(); Index = Math.Clamp(index, 0, Queue.Count - 1);
        if (keepOrder) order = Enumerable.Range(0, Queue.Count).ToList(); else Reorder();
        await Load(!paused, positionMs / 1000.0);
    }

    /// <summary>A page's Play button: the list in order from its first song, shuffle off (Shuffle beside it is <see cref="ShuffleAll"/>). With shuffle left on,
    /// Play played the playlist shuffled (owner, 6 Nov).</summary>
    public Task PlayInOrder(IReadOnlyList<Track> list, string? context = null, string? contextId = null)
    {
        if (Interceptor is null) Shuffle = false;
        return Play(list, 0, context, contextId);
    }

    public async Task ShuffleAll(IReadOnlyList<Track> list, string? context = null, string? contextId = null, string? listenContext = null)
    {
        Shuffle = true;
        if (list.Count == 0) return;
        mixAll = true;
        try { await Play(list, Random.Shared.Next(list.Count), context, contextId, listenContext); } finally { mixAll = false; }
        // shuffling a named playlist: the DJ says so over its first song (owner, 30 Oct: it never said anything). Only here, at the start of a queue: shuffle
        // toggled later (ToggleShuffle) is not a new queue. "Shuffle Songs" (no list) and the Retro car's stations say nothing.
        // F15: only with the person's "…" switch on (DJ settings)
        if (Interceptor is null && contextId is { Length: > 0 } && context is { Length: > 0 } && Current is { } first && dj is { } d && session is { } s && DjOn && d.Settings(s).FirstSong)
            _ = DjQueueStartAsync(d, s, first, context, djGen);
    }

    public async Task Toggle() { if (Interceptor?.Toggle() == true) return; await ToggleAsync(); }
    public async Task Seek(double seconds) { if (Interceptor?.Seek((long)(seconds * 1000)) == true) return; await SeekRawAsync((long)(seconds * 1000)); }

    public async Task ToggleAsync() { if (Current is null) return; if (Playing) await DjStopAsync(); await audio.ToggleAsync(); }
    public async Task PauseAsync() { await DjStopAsync(); await audio.PauseAsync(); }
    public async Task ResumeAsync() { if (Current is not null) await audio.PlayAsync(); }
    public async Task SeekRawAsync(long ms) { await DjStopAsync(); await audio.SeekAsync(ms / 1000.0); Position = ms / 1000.0; Changed?.Invoke(); }
    public async Task<bool> IsBufferedAsync() => await audio.ReadyAsync();
    public Task<(long PositionMs, long WaitedMs)?> PlaceNowAsync() => audio.PlaceNowAsync();

    public async Task Next() { if (Interceptor?.Next() == true) return; djSkip = true; try { await NextAsync(); } finally { djSkip = false; } }
    public async Task Prev() { if (Interceptor?.Prev() == true) return; await PrevAsync(); }

    public async Task NextAsync()
    {
        if (Queue.Count == 0) return;
        leftByNext = !djAuto;
        var pos = order.IndexOf(Index);
        if (pos + 1 < order.Count) Index = order[pos + 1];
        else if (Repeat == 1) { if (Shuffle) Reorder(); Index = order[0]; }   // (a shuffled queue is shuffled again; a queue the person arranged is played again as arranged)
        else if (Autoplay && autoplayNext.Count > 0)
        {
            // the queue ran out: carry on with songs like the last one, so the music never just stops
            AutoplayFrom = Queue.Count; var start = Queue.Count;
            Queue.AddRange(autoplayNext); autoplayNext = [];
            foreach (var w in autoplayWhy) addedWhy[w.Key] = w.Value;
            for (var i = start; i < Queue.Count; i++) order.Add(i);
            Index = start;
        }
        else { leftByNext = false; await audio.PauseAsync(); return; }
        await Load(true);
    }

    public async Task PrevAsync()
    {
        if (Queue.Count == 0) return;
        if (Position > 3) { await SeekRawAsync(0); return; }
        var pos = order.IndexOf(Index);
        if (pos > 0)
        {
            var back = order[pos - 1];
            if (order.Count == Queue.Count) order = QueueEdit.WentBack(order, Index, back, i => pressed.Contains(Queue[i].Path));
            Index = back;
        }
        await Load(true);
    }

    readonly HashSet<string> pressed = [];   // the songs of this queue that were pressed: Previous does not bring them round again (5a1)
    List<int>? plainOrder;   // the play order from before shuffle was turned on
    bool leftByNext;   // the song playing is being left with Next (here, on a remote or by the DJ): the one thing that counts as a skip (5a0)

    /// <summary>A song pressed in Up next (or under played): it plays now, and what was still to come stays to come, in its order (4z9, <see cref="QueueEdit.Pressed"/>).</summary>
    public async Task SkipTo(int index)
    {
        if (Interceptor?.SkipTo(index) == true) return;
        if (index >= 0 && index < Queue.Count && index != Index && order.Count == Queue.Count && KeepsNoPlace(Queue[index])) { order = QueueEdit.Pressed(order, Index, index); pressed.Add(Queue[index].Path); }
        await JumpTo(index);
    }

    /// <summary>To a song of the queue with the play order left as it is: a station on the dial, a new shuffle from its first song, following the app that plays.</summary>
    public async Task JumpTo(int index)
    {
        if (index >= 0 && index < Queue.Count) { Index = index; djSkip = true; try { await Load(true); } finally { djSkip = false; } }
    }

    /// <summary>Plays these songs of the queue (queue indices, e.g. one album in album order) one after another from here; then the play order carries on
    /// with what was still to come (a shuffle stays a shuffle). Remote-controlling another device: that device skips to the first of them.</summary>
    public async Task PlayRun(IReadOnlyList<int> run)
    {
        if (run.Count == 0) return;
        if (Interceptor is not null) { await SkipTo(run[0]); return; }
        if (order.Count != Queue.Count) Reorder();
        var next = QueueEdit.PlayRunNext(order, Index, run);
        var pos = next.IndexOf(Index);
        if (pos + 1 >= next.Count || !run.Contains(next[pos + 1])) return;
        order = next; Index = next[pos + 1];
        await Load(true);
    }

    // ---- editing Up next (see QueueEdit for the arithmetic) ----

    /// <summary>The queue can be edited here (not while another device is being remote-controlled).</summary>
    public bool CanEdit => Interceptor is null && Current is not null && order.Count == Queue.Count;

    /// <summary>Moves an upcoming song (by its queue index) one place up or down in Up next, or to the top ("Play next"). The current song, and what is playing, are untouched.</summary>
    public void MoveUpNext(int queueIndex, QueueEdit.Step step)
    {
        if (!CanEdit) return;
        if (QueueEdit.Reorder(order, Index, false, queueIndex, step) is not { } moved) return;
        order = moved;
        Stash(true); DjAhead(); Changed?.Invoke();
    }

    /// <summary>The person does not want this song: it leaves Up next and the Autoplay list, and if it is playing now the next song starts.</summary>
    public async Task Dislike(string path)
    {
        // (a list being made on another task right now may still hold it: it is taken out of that one too, 31 Dec)
        lock (refreshGate) { dislikedAt[path] = Volatile.Read(ref refreshTurn); autoplayNext = autoplayNext.Where(t => t.Path != path).ToList(); }
        enginePicks = enginePicks?.Where(p => p.Track.Path != path).ToList();
        autoplayWhy.Remove(path);
        if (Queue.FirstOrDefault(t => t.Path == path) is { } gone) fetchedKeys.TryRemove(Matching.MatchKey(gone), out _);
        if (!CanEdit) { if (Current?.Path == path) await NextAsync(); return; }
        var playing = Current?.Path == path;
        // every other copy goes first (a guard keeps a surprise from looping for ever)
        for (var guard = Queue.Count + 1; guard > 0 && CanEdit; guard--)
        {
            var other = Enumerable.Range(0, Queue.Count).FirstOrDefault(i => i != Index && Queue[i].Path == path, -1);
            if (other < 0) break;
            await RemoveFromQueue(other);
        }
        if (!playing || Current?.Path != path) return;
        // the playing copy: what follows starts; with nothing to follow the player stops rather than pauses on it
        var follows = order.IndexOf(Index) + 1 < order.Count || (Repeat == 1 && Queue.Count > 1);
        if (follows) { await RemoveFromQueue(Index); return; }
        if (Autoplay && autoplayNext.Count > 0 && Repeat != 1)
        {
            await NextAsync();   // Autoplay carries on, then the disliked copy is taken out behind it
            var old = Queue.FindIndex(t => t.Path == path);
            if (old >= 0 && old != Index) await RemoveFromQueue(old);
            return;
        }
        await StopAsync();
    }

    /// <summary>Takes a song out of the queue. Another song than the playing one: nothing else changes. The playing one: the song that follows starts (it stays paused if
    /// playback was paused); with nothing after it the one before becomes current, paused. The last song out closes the player.</summary>
    public async Task RemoveFromQueue(int queueIndex)
    {
        if (!CanEdit || queueIndex < 0 || queueIndex >= Queue.Count) return;
        if (QueueEdit.Remove(order, Index, queueIndex, Repeat == 1) is not { } r) return;
        var wasPlaying = Playing;
        Queue.RemoveAt(queueIndex);
        if (AutoplayFrom >= 0) { if (queueIndex < AutoplayFrom) AutoplayFrom--; if (AutoplayFrom >= Queue.Count) AutoplayFrom = -1; }
        if (Queue.Count == 0 || r.Current < 0) { order = []; Index = -1; await StopAsync(); return; }
        order = r.Order; Index = r.Current;
        if (r.CurrentRemoved) { await Load(autoplay: !r.Stopped && wasPlaying); return; }
        RefreshSuggestions(); Stash(true); DjAhead(); Changed?.Invoke();
    }

    /// <summary>Puts a song back into Up next as its <paramref name="place"/>-th song (1 = straight after the current one): Undo after a removal.</summary>
    public void InsertUpNext(Track t, int place)
    {
        if (!CanEdit) { AddLast(t); return; }
        Queue.Add(t);
        var cur = order.IndexOf(Index);
        order.Insert(Math.Clamp(cur + place, cur + 1, order.Count), Queue.Count - 1);
        RefreshSuggestions(); Stash(true); DjAhead(); Changed?.Invoke();
    }

    int together; bool edited;
    /// <summary>Several edits as one: a playlist of 500 songs put in the queue is looked at and kept once, not 500 times.</summary>
    public void Together(Action edits)
    {
        together++;
        try { edits(); }
        finally { if (--together == 0 && edited) { edited = false; Edited(); } }
    }
    /// <summary>The queue was changed by hand: what Autoplay would add is worked out again (never a song just queued), and the queue is kept for a reload, paused or not.</summary>
    void Edited()
    {
        if (together > 0) { edited = true; return; }
        RefreshSuggestions(); Stash(true); DjAhead(); Changed?.Invoke();
    }

    public void PlayNext(Track t) { if (Interceptor?.Enqueue(t, true) == true) return; AddNext(t); }
    public void AddToQueue(Track t) { if (Interceptor?.Enqueue(t, false) == true) return; AddLast(t); }

    public void AddNext(Track t)
    {
        if (Current is null) { _ = PlayFromAsync([t], 0, 0, false); return; }
        if (order.Count != Queue.Count) Reorder();
        var at = Index + 1;
        Queue.Insert(at, t);
        // right after the current song in play order, whatever that order is (the queue's, a shuffle's, or one the person arranged); later indices shift up
        var (o, cur) = QueueEdit.InsertNext(order, Index, at);
        order = o; Index = cur;
        if (AutoplayFrom >= at) AutoplayFrom++;
        Edited();
    }
    public void AddLast(Track t) { if (Current is null) { _ = PlayFromAsync([t], 0, 0, false); return; } Queue.Add(t); order.Add(Queue.Count - 1); Edited(); }

    /// <summary>F13: on keeps everything up to the current song where it is and shuffles the rest; off puts the queue's own order back (QueueShuffle,
    /// as on the phone). "Shuffle all" stays as it is.</summary>
    /// <summary>When shuffle was last turned on by a press; a second press soon after is "shuffle from the start" (owner, 9 Dec).</summary>
    DateTime shuffleOnAt = DateTime.MinValue;
    /// <summary>How soon a second press counts as "from the start".</summary>
    public static readonly TimeSpan ShuffleTwice = TimeSpan.FromMilliseconds(1500);

    /// <summary>
    /// The shuffle button. Off to on: the song playing keeps playing and what comes after it is shuffled. Pressed again within [ShuffleTwice]:
    /// a new order from the first song (shuffle stays on). Pressed later: shuffle off.
    /// </summary>
    public void PressShuffle(DateTime? nowUtc = null)
    {
        var now = nowUtc ?? DateTime.UtcNow;
        if (Shuffle && now - shuffleOnAt <= ShuffleTwice) { shuffleOnAt = DateTime.MinValue; Reshuffle(fromStart: true); return; }
        ToggleShuffle();
        shuffleOnAt = Shuffle ? now : DateTime.MinValue;
    }

    public void ToggleShuffle()
    {
        Shuffle = !Shuffle;
        var pos = order.IndexOf(Index);
        if (Shuffle) plainOrder = order.Count == Queue.Count ? [.. order] : null;
        if (Shuffle) order = order.Count == Queue.Count && pos >= 0 ? [.. order.Take(pos + 1), .. Mix(order.Skip(pos + 1))] : [.. Enumerable.Range(0, Math.Max(0, Index + 1)), .. Mix(Enumerable.Range(Math.Max(0, Index + 1), Math.Max(0, Queue.Count - Index - 1)))];
        else order = QueueShuffle.Off(order, pos, plainOrder, i => KeepsNoPlace(Queue[i])).Order;
        Stash(true); DjAhead(); Changed?.Invoke();
    }
    /// <summary>
    /// "Shuffle again" (9 Dec): the same songs in a new order, nothing added or taken away. The song playing keeps playing and only what comes after it
    /// moves; [fromStart] ("shuffle from the beginning") starts a new order from its first song instead.
    /// </summary>
    public void Reshuffle(bool fromStart)
    {
        if (Queue.Count == 0) return;
        Shuffle = true;
        if (fromStart)
        {
            order = Mix(Enumerable.Range(0, Queue.Count));
            Stash(true); DjAhead(); Changed?.Invoke();
            _ = Interceptor?.SkipTo(order[0]) == true ? Task.CompletedTask : JumpTo(order[0]);
            return;
        }
        var pos = order.IndexOf(Index);
        order = pos < 0 ? Mix(Enumerable.Range(0, Queue.Count)) : [.. order.Take(pos + 1), .. Mix(order.Skip(pos + 1))];
        Stash(true); DjAhead(); Changed?.Invoke();
    }

    public void CycleRepeat() { Repeat = (Repeat + 1) % 3; Stash(true); DjAhead(); Changed?.Invoke(); }

    /// <summary>Queue indexes shuffled, leaning on the person's plays and skips (every song kept; see <see cref="ShuffleLean"/>).</summary>
    /// <summary>The shuffle rules this person told the DJ (favourites first, no artist twice in a row; queue item 14), or null for none.</summary>
    public Func<ShuffleRules>? ShuffleRulesOf { get; set; }

    List<int> Mix(IEnumerable<int> idx)
    {
        var w = ShuffleLean.From(session is { } s ? RetroHost.ListenLog?.Invoke(s) : null, DateTimeOffset.UtcNow.ToUnixTimeMilliseconds());
        var q = Queue;
        var mixed = ShuffleLean.Order(idx, i => i >= 0 && i < q.Count ? w(q[i]) : 1, Random.Shared);
        // the DJ's rules order the shuffle itself when there are any ("no shuffle" is the DJ's own queues only: the button still shuffles)
        if (ShuffleRulesOf?.Invoke() is { } rules && (rules.SpreadArtists || rules.FavouritesFirst))
            mixed = (rules with { NoShuffle = false }).Order(mixed, i => i >= 0 && i < q.Count ? q[i].Artist : "", i => i >= 0 && i < q.Count && session?.IsFavorite(q[i]) == true, Random.Shared);
        return mixed;
    }

    /// <summary>Play order: the queue as is, or shuffled with the current song first.</summary>
    void Reorder(bool keepCurrentFirst = true)
    {
        order = Enumerable.Range(0, Queue.Count).ToList();
        if (!Shuffle) return;
        var rest = Mix(order.Where(i => i != Index));
        order = keepCurrentFirst && Index >= 0 ? [Index, .. rest] : rest;
    }

    /// <summary>How many songs follow the current one in play order.</summary>
    public int UpNextCount { get { var pos = order.IndexOf(Index); return pos < 0 ? 0 : order.Count - pos - 1; } }

    /// <summary>The queue's songs before the current one in play order (the playlist's start, already played or skipped): Up next shows the whole playlist
    /// (owner, 12 Nov).</summary>
    public IEnumerable<(int Index, Track Track)> PlayedBefore()
    {
        var pos = order.IndexOf(Index);
        return pos <= 0 ? [] : order.Take(pos).Select(i => (i, Queue[i]));
    }

    public IEnumerable<(int Index, Track Track)> UpNext(int n)
    {
        var pos = order.IndexOf(Index);
        return order.Skip(pos + 1).Take(n).Select(i => (i, Queue[i]));
    }

    // ---- from flacie.js ----

    [JSInvokable] public void OnTime(double pos, double dur) { if (Current is not { } on || !LiveRadio.IsLive(on)) RetroHost.Heartbeat?.Invoke(); CountHeard(pos); Position = pos; if (dur > 0 && !double.IsInfinity(dur)) Duration = dur; Stash(false); RememberPlace(); SleepTick(); PlayTick(); if (djFor is null && OwnDj && DjNearEnd()) DjAhead(); Ticking = true; try { Changed?.Invoke(); } finally { Ticking = false; } }
    /// <summary>On live radio: how many seconds behind the station's live sound this player is (its cushion and any gaps); the live lyrics allow for it.</summary>
    public double LiveBehind { get; private set; }
    /// <summary>This player's own name on a live station's stream: two devices of one account on the same station are each at their own moment of it.</summary>
    public string LiveKey { get; } = Guid.NewGuid().ToString("N")[..8];
    /// <summary>The station whose adverts the song playing now covers; null when it isn't covering any. Every screen says so (owner, 17 Dec, 1y0: "…"). [BreakEnding]: its music is back, and it is gone back to in a moment.</summary>
    public Track? BreakOn { get; private set; }
    public bool BreakEnding { get; private set; }
    public void SetBreak(Track? station, bool ending = false)
    {
        if (station?.Path == BreakOn?.Path && ending == BreakEnding) return;
        var other = station?.Path != BreakOn?.Path; (BreakOn, BreakEnding) = (station, ending); if (other) Stash(true); Changed?.Invoke();
    }
    /// <summary>The station heard now is on adverts and one of your songs can go over them (you went back to it early; owner, 17 Dec, 2a3); null otherwise.</summary>
    public Track? AdvertsOn { get; private set; }
    public void SetAdverts(Track? station) { if (station?.Path == AdvertsOn?.Path) return; AdvertsOn = station; Changed?.Invoke(); }
    /// <summary>Your songs over the station's adverts, the one on or about to be first; the second only when the break leaves time for it (4l9).</summary>
    public IReadOnlyList<Track> Over { get; private set; } = [];
    public void SetOver(IReadOnlyList<Track> songs) { if (songs.Select(x => x.Path).SequenceEqual(Over.Select(x => x.Path))) return; Over = songs; Changed?.Invoke(); }
    /// <summary>"Play a song instead" was pressed: the bar puts the break's song on again.</summary>
    public event Action? CoverAsked;
    public void AskCover() => CoverAsked?.Invoke();
    /// <summary>The song on air on the live station playing, with its cover, for the pages to show in place of the station; null when none is named.</summary>
    public Track? Air { get; private set; }
    public void SetAir(Track? song) { if (song?.Title == Air?.Title && song?.Artist == Air?.Artist && song?.ArtKey == Air?.ArtKey) return; Air = song; Changed?.Invoke(); }
    /// <summary>The browser ran out of live sound: written to the server's log, so a drop can be told from a station that stopped (owner, 17 Dec, 1z8).</summary>
    [JSInvokable] public void OnLiveDry(double at) { RetroHost.LiveDry?.Invoke(Current?.Title ?? "", at, LiveBehind); if (cushion.HeldUp()) KeepCushion(); }
    // (said twice a second while a station plays: a longer wait for it is the line, or the sound, being held up)
    [JSInvokable] public void OnLiveBehind(double secs) { LiveBehind = secs is >= 0 and < 600 ? secs : 0; if (cushion.Came(Environment.TickCount64 / 1000.0)) KeepCushion(); }
    // how near its live moment this browser's line lets a station be played (1w7), remembered in the browser
    LiveCushion cushion = new(); bool cushionLoaded;
    async Task LoadCushionAsync()
    {
        cushion.Rest(); if (cushionLoaded) return;
        cushionLoaded = true;
        try { cushion = LiveCushion.Decode(await js.InvokeAsync<string?>("flacie.unstash", "flacie.cushion")); } catch (Exception) { }
        RetroHost.LiveKeep?.Invoke(LiveKey, cushion.Keep);
    }
    void KeepCushion()
    {
        RetroHost.LiveKeep?.Invoke(LiveKey, cushion.Keep);
        _ = js.InvokeVoidAsync("flacie.stash", "flacie.cushion", cushion.Encode()).AsTask().ContinueWith(x => _ = x.Exception);
    }
    [JSInvokable] public void OnState(bool playing) { Playing = playing; if (!playing) cushion.Rest(); if (playing) { SleepRanOut(); ProblemOver?.Invoke(AwaySays); } PlayTick(); Changed?.Invoke(); }
    /// <summary>Said after a restart that stopped the music (4j6). Gone as soon as it plays: "press play" is not left standing once it was pressed.</summary>
    public const string AwaySays = "FLACie was away for a moment. Press play to go on.";
    const string SlowSays = "Weak signal: waiting for the music";
    public event Action<string>? ProblemOver;
    [JSInvokable] public async Task OnEnded()
    {
        if (SleepEndsHere()) { ClearPlace(); await SleepFireAsync(); return; }
        ClearPlace();
        if (OnAutoAdvance is { } hand) { hand(); return; }
        if (Repeat == 2) { await SeekRawAsync(0); await audio.PlayAsync(); if (Current is { } again) Looped?.Invoke(again); }
        else { djAuto = true; try { await NextAsync(); } finally { djAuto = false; } }   // (the DJ speaks only on a move the player made by itself)
    }
    /// <summary>Something the listener should be told about the music itself (Jellyfin not answering a song); the player bar shows it.</summary>
    public event Action<string>? Problem;
    /// <summary>flacie.js: a song failed because Jellyfin did not answer it in time (<paramref name="why"/> "jellyfin"). <paramref name="next"/> is what the
    /// page does about it: "retry" (once), "skip" (as any failed song: OnEnded), or "stop" (a second song in a row Jellyfin did not answer: the music stops
    /// rather than running down the whole queue; play asks for the song again).</summary>
    [JSInvokable] public async Task OnStreamProblem(string why, string next)
    {
        var title = Current?.Title;
        // (said until the sound is back: it stood there for its whole 8 s, over music that played; 4n1)
        if (why == "slow") { if (next == "over") ProblemOver?.Invoke(SlowSays); else if (Playing) Problem?.Invoke(SlowSays); return; }
        // a song that failed to load every time it was asked for (not a Jellyfin that went quiet): said, then skipped. It used to be skipped without a
        // word, so a song that never started looked like the player jumping ahead by itself (owner, 25 Nov)
        if (why == "play" && next == "skip") { Problem?.Invoke(title is null ? "A song wouldn't play, so it was skipped" : $"“{title}” wouldn't play, so it was skipped"); await OnEnded(); return; }
        if (why != "jellyfin") return;
        switch (next)
        {
            case "retry": Problem?.Invoke("Couldn't reach Jellyfin. Trying the song again…"); break;
            case "skip": Problem?.Invoke(title is null ? "Couldn't reach Jellyfin, so the song was skipped" : $"Couldn't reach Jellyfin, so “{title}” was skipped"); await OnEnded(); break;
            case "stop": Problem?.Invoke("Couldn't reach Jellyfin, so the music stopped. Press play to try again."); await PauseAsync(); Playing = false; Changed?.Invoke(); break;
        }
    }
    [JSInvokable] public Task OnNext() => Next();
    /// <summary>The page paused by itself: what the DJ was saying ends with it.</summary>
    [JSInvokable] public Task OnPaused() => DjStopAsync();
    /// <summary>The page put the song back to its start by itself.</summary>
    [JSInvokable] public async Task OnRestarted() { Position = 0; Changed?.Invoke(); await DjStopAsync(); }
    [JSInvokable] public Task OnPrev() => Prev();
    [JSInvokable] public Task OnMax() => ToggleMaxAsync();

    // ---- speed, long items and the sleep timer (the rules are in SleepAndSpeed.cs, shared with the Android app's behaviour) ----

    public double Speed { get; private set; } = 1;
    ItemMemory speedMem = new(), placeMem = new(100);
    double spokenSpeed = 1; bool memoryLoaded; long lastPlaceSave;

    /// <summary>Reads the remembered speeds and places kept in this browser (once).</summary>
    public async Task LoadSpeedMemoryAsync()
    {
        if (memoryLoaded) return;
        memoryLoaded = true;
        try
        {
            speedMem = ItemMemory.Decode(await js.InvokeAsync<string?>("flacie.unstash", "flacie.speeds"));
            placeMem = ItemMemory.Decode(await js.InvokeAsync<string?>("flacie.unstash", "flacie.places"), 100);
            if (double.TryParse(await js.InvokeAsync<string?>("flacie.unstash", "flacie.spokenspeed"), System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out var s)) spokenSpeed = SpeedPolicy.Clamp(s);
        }
        catch (Exception) { }
    }

    async Task ApplyItemSpeedAsync(Track t)
    {
        await LoadSpeedMemoryAsync();
        var saved = speedMem.Get(SpeedPolicy.KeyOf(t.Path));
        await ApplySpeedAsync(SpeedPolicy.StartSpeed(saved, t.Genre, t.DurationMs, spokenSpeed));
    }

    async Task ApplySpeedAsync(double s)
    {
        Speed = SpeedPolicy.Clamp(s);
        try { await audio.RateAsync(Speed); } catch (Exception) { }
    }

    /// <summary>Sets the speed (pitch kept) and remembers it for this item; on spoken word it is also the default for the next one.</summary>
    public async Task SetSpeedAsync(double s)
    {
        await LoadSpeedMemoryAsync();
        await ApplySpeedAsync(s);
        if (Current is { } t)
        {
            var spoken = SpeedPolicy.IsSpoken(t.Genre);
            speedMem.Set(SpeedPolicy.KeyOf(t.Path), SpeedPolicy.Remembers(t.Genre, t.DurationMs) && (spoken || Speed != 1) ? Speed : null);
            if (spoken) spokenSpeed = Speed;
            try
            {
                await js.InvokeVoidAsync("flacie.stash", "flacie.speeds", speedMem.Encode());
                if (spoken) await js.InvokeVoidAsync("flacie.stash", "flacie.spokenspeed", Speed.ToString("R", System.Globalization.CultureInfo.InvariantCulture));
            }
            catch (Exception) { }
        }
        Changed?.Invoke();
    }

    /// <summary>Skip back 10 s / forward 30 s inside the song.</summary>
    public Task SkipByAsync(double seconds) => Seek(Math.Clamp(Position + seconds, 0, Math.Max(0, Duration - 1)));

    double ResumeFor(Track t) => SpeedPolicy.ResumeAt(placeMem.Get(SpeedPolicy.KeyOf(t.Path)) is { } p ? (long)p : null, t.DurationMs) / 1000.0;

    void RememberPlace()
    {
        if (Current is not { } t || !SpeedPolicy.IsLong(t.DurationMs)) return;
        var now = Environment.TickCount64;
        if (now - lastPlaceSave < 5_000) return;
        lastPlaceSave = now;
        var ms = (long)(Position * 1000);
        if (SpeedPolicy.ShouldSavePlace(ms, t.DurationMs)) placeMem.Set(SpeedPolicy.KeyOf(t.Path), ms);
        else if (ms >= t.DurationMs - SpeedPolicy.FinishedMs) placeMem.Set(SpeedPolicy.KeyOf(t.Path), null);
        else return;
        _ = js.InvokeVoidAsync("flacie.stash", "flacie.places", placeMem.Encode()).AsTask().ContinueWith(_ => { });
    }

    void ClearPlace()
    {
        if (Current is not { } t || !SpeedPolicy.IsLong(t.DurationMs)) return;
        placeMem.Set(SpeedPolicy.KeyOf(t.Path), null);
        _ = js.InvokeVoidAsync("flacie.stash", "flacie.places", placeMem.Encode()).AsTask().ContinueWith(_ => { });
    }

    /// <summary>Even out volume: songs are turned up or down by the gain Jellyfin measured (kept in this browser; off by default).</summary>
    /// <summary>Even out volume: on unless switched off (owner, 21 Dec, 3m9: "…"; it was off by default).</summary>
    public bool LevelVolume { get; private set; } = true;
    /// <summary>The saved switch: on unless it was switched off ("0").</summary>
    public static bool LevelOn(string? stashed) => stashed != "0";
    bool levelLoaded;

    async Task LoadLevelAsync() { if (!levelLoaded) { levelLoaded = true; try { LevelVolume = LevelOn(await js.InvokeAsync<string?>("flacie.unstash", "flacie.level")); } catch (Exception) { } } }

    async Task ApplyLevelAsync(Track t)
    {
        await LoadLevelAsync();
        try { await audio.LoudAsync(Loudness.Factor(t.GainDb, LevelVolume)); } catch (Exception) { }
    }

    public async Task SetLevelVolumeAsync(bool on)
    {
        LevelVolume = on; levelLoaded = true;
        try { await js.InvokeVoidAsync("flacie.stash", "flacie.level", on ? "1" : "0"); } catch (Exception) { }
        if (Current is { } t) await ApplyLevelAsync(t);
        Changed?.Invoke();
    }

    /// <summary>Fade between songs, in seconds (0 = off; kept in this browser).</summary>
    public int FadeSecs { get; private set; }
    bool fadeLoaded;

    async Task LoadFadeAsync() { if (!fadeLoaded) { fadeLoaded = true; try { if (int.TryParse(await js.InvokeAsync<string?>("flacie.unstash", "flacie.fade"), out var n) && FadeBetween.Choices.Contains(n)) FadeSecs = n; } catch (Exception) { } } }

    /// <summary>Reads Even out volume and Fade between songs from this browser before a song has played (Settings shows them; the player reads them as a song starts).</summary>
    public async Task LoadSoundAsync()
    {
        bool was = levelLoaded && fadeLoaded;
        await LoadLevelAsync(); await LoadFadeAsync();
        if (!was) Changed?.Invoke();
    }

    async Task ApplyFadeAsync(Track t)
    {
        await LoadFadeAsync();
        var pos = order.IndexOf(Index);
        Track? prev = pos > 0 ? Queue[order[pos - 1]] : null, next = pos >= 0 && pos + 1 < order.Count ? Queue[order[pos + 1]] : null;
        var (fin, fout) = FadeBetween.Flags(prev, t, next);
        try { await audio.CrossfadeAsync(FadeSecs, fin, fout); } catch (Exception) { }
    }

    public async Task SetFadeSecsAsync(int secs)
    {
        FadeSecs = FadeBetween.Choices.Contains(secs) ? secs : 0; fadeLoaded = true;
        try { await js.InvokeVoidAsync("flacie.stash", "flacie.fade", FadeSecs.ToString()); } catch (Exception) { }
        if (Current is { } t) await ApplyFadeAsync(t);
        Changed?.Invoke();
    }

    public SleepMode SleepMode { get; private set; }
    DateTime sleepEndsUtc; string? sleepArmedPath; double fade = 1;

    List<Track> PlayOrderTracks() => order.Select(i => Queue[i]).ToList();

    /// <summary>Time left until the timer fires, in real time (a faster speed shortens what is left of a song); null when off or not known.</summary>
    public long? SleepRemainingMs()
    {
        var pos = (long)(Position * 1000);
        long? left = SleepMode switch
        {
            SleepMode.Minutes => Math.Max(0, (long)(sleepEndsUtc - DateTime.UtcNow).TotalMilliseconds),
            SleepMode.EndOfTrack => SleepPlan.TrackRemaining(pos, Current?.DurationMs ?? 0),
            SleepMode.EndOfAlbum => SleepPlan.AlbumRemaining(PlayOrderTracks(), order.IndexOf(Index), pos),
            _ => null,
        };
        return left is { } l && SleepMode != SleepMode.Minutes ? (long)(l / Speed) : left;
    }

    public string SleepStatus()
    {
        if (SleepMode == SleepMode.Off) return "Off";
        var left = SleepRemainingMs() is { } l ? SleepPlan.FormatLeft(l) : null;
        return SleepMode == SleepMode.Minutes ? left ?? "Timer" : SleepPlan.Label(SleepMode) + (left is null ? "" : $" ({left})");
    }

    public async Task SetSleepAsync(SleepMode mode, int minutes = 0)
    {
        SleepMode = mode; sleepArmedPath = mode == SleepMode.EndOfTrack ? Current?.Path : null;
        if (mode == SleepMode.Minutes) { sleepEndsUtc = DateTime.UtcNow.AddMinutes(minutes); SleepSetMinutes = Math.Max(1, minutes); }
        if (mode == SleepMode.Off) await SetFadeAsync(1);
        Changed?.Invoke();
    }

    /// <summary>What a minutes timer was set to, for the lists that tick it.</summary>
    public int SleepSetMinutes { get; private set; }
    /// <summary>When a minutes timer ends; null without one.</summary>
    public DateTime? SleepEndsUtc => SleepMode == SleepMode.Minutes ? sleepEndsUtc : null;

    /// <summary>Takes over the timer of the player that really plays (the phone app's, 3t9): its kind and what is left of it.</summary>
    public async Task FollowSleepAsync(SleepMode mode, long leftMs)
    {
        await SetSleepAsync(mode, (int)Math.Ceiling((leftMs - 3000) / 60_000.0));
        if (mode == SleepMode.Minutes) { sleepEndsUtc = DateTime.UtcNow.AddMilliseconds(leftMs); Changed?.Invoke(); }
    }

    /// <summary>Adds the extend minutes to what is left (a song or album timer becomes a minutes timer).</summary>
    public async Task ExtendSleepAsync()
    {
        if (SleepMode == SleepMode.Off) return;
        var now = DateTime.UtcNow;
        var left = SleepRemainingMs() ?? 0;
        sleepEndsUtc = SleepPlan.Extend(now.AddMilliseconds(left), now); SleepMode = SleepMode.Minutes; sleepArmedPath = null;
        await SetFadeAsync(1);
        Changed?.Invoke();
    }

    async Task SetFadeAsync(double g) { fade = g; try { await audio.FadeAsync(g); } catch (Exception) { } }

    bool SleepEndsHere() => SleepMode switch
    {
        SleepMode.EndOfTrack => true,
        SleepMode.EndOfAlbum => SleepPlan.AlbumEndsAfter(PlayOrderTracks(), order.IndexOf(Index)),
        _ => false,
    };

    async Task SleepFireAsync()
    {
        SleepMode = SleepMode.Off; sleepArmedPath = null;
        await SetFadeAsync(1);
        try { await audio.PauseAsync(); } catch (Exception) { }
        Changed?.Invoke();
    }

    /// <summary>A timer that ran out while the music was already paused has nothing left to stop: it is off, at full volume, when the music is played again (3v2, 22 Dec:
    /// the next morning's first song was paused at once). Half a minute's room, so one that runs out as the next song loads still stops it.</summary>
    void SleepRanOut()
    {
        if (SleepMode != SleepMode.Minutes || DateTime.UtcNow - sleepEndsUtc < TimeSpan.FromSeconds(30)) return;
        SleepMode = SleepMode.Off; _ = SetFadeAsync(1);
    }

    void SleepTick()
    {
        if (SleepMode == SleepMode.Off) return;
        // "end of this song": a different song has started (a skip): the moment has passed
        if (SleepMode == SleepMode.EndOfTrack && sleepArmedPath is not null && Current?.Path != sleepArmedPath) { _ = SleepFireAsync(); return; }
        var left = SleepRemainingMs();
        if (left is { } l && l <= (SleepMode == SleepMode.Minutes ? 0 : 250)) { _ = SleepFireAsync(); return; }
        var g = left is { } r ? SleepPlan.FadeGain(r) : 1;
        if (Math.Abs(g - fade) > 0.01) _ = SetFadeAsync(g);
    }

    // ---- the AI DJ (docs/spec/ai-dj.md): when a song starts, the DJ is asked about the next one in play order; when the player reaches that song by
    // itself (the last one ended: never a skip, Previous or a new queue), the DJ's clip plays over its start, or the device says the line when no clip
    // could be made. A skip, a seek, a pause or a new queue stops it at once. The clip is never a queue item and never counted as a play. ----

    IDjService? dj;
    /// <summary>The DJ, when the host has one (the server); null in the phone app, where every DJ control stays hidden.</summary>
    public IDjService? Dj => dj;
    /// <summary>Where this player is, for the DJ's "Where" ticks: the web or the Windows app.</summary>
    public DjSurface DjSurface { get; private set; } = DjSurface.Web;
    public void SetDj(IDjService d, DjSurface surface) { dj = d; DjSurface = surface; }
    /// <summary>The Now Playing "DJ for this queue" switch: null until it is touched. Every new queue starts untouched.</summary>
    public bool? QueueDj { get; private set; }
    /// <summary>The playlist the queue came from (its DJ key), when it came from one.</summary>
    public string? ContextId { get; private set; }
    /// <summary>The DJ speaks on this queue, by the switches in their order (this queue, the playlist, On/Off with this device's tick).</summary>
    // live radio has its own presenters: the DJ never talks over a station (owner, 13 Dec: "…")
    public bool DjOn => OnStation ? dj is not null && StationTalks : OwnDj;
    /// <summary>The DJ's own lines between songs; a live station has its presenter instead.</summary>
    bool OwnDj => !OnStation && !(Current is { } liveNow && FLACie.Core.LiveRadio.IsLive(liveNow)) && dj is not null && session is not null && DjRules.EffectiveOn(dj.Settings(session), DjSurface, ContextId, QueueDj);

    /// <summary>The DJ panel is showing (the DJ button in the player bar and Now Playing opens it; it holds the on/off switch and every DJ setting).</summary>
    /// <summary>The player bar was closed with its ✕: the song is a cover in the tab bar until another song is picked or the page is opened again (not saved).</summary>
    public bool BarTucked { get; private set; }
    /// <summary>The More panel's "Player as a cover": the cover always, never the bar (kept in the browser, flacie.dock).</summary>
    public bool BarCoverOnly { get; private set; }
    public bool BarDocked => BarTucked || BarCoverOnly;
    public void TuckBar(bool v) { if (BarTucked == v) return; BarTucked = v; Changed?.Invoke(); }
    public void SetBarCoverOnly(bool v) { BarCoverOnly = v; if (!v) BarTucked = false; Changed?.Invoke(); }

    public bool DjPanelOpen { get; private set; }
    public void ToggleDjPanel() { DjPanelOpen = !DjPanelOpen; Changed?.Invoke(); }
    public void CloseDjPanel() { if (!DjPanelOpen) return; DjPanelOpen = false; Changed?.Invoke(); }

    /// <summary>The iPods' Playback row (and the DJ panel's own switch): turns the DJ the other way for this queue only.</summary>
    public async Task ToggleDjAsync()
    {
        if (dj is null) return;
        if (OnStation) StationTalks = !StationTalks; else QueueDj = !DjOn;
        await DjRefreshAsync();
        Changed?.Invoke();
    }

    /// <summary>The DJ's settings changed (Settings, a playlist's switch, this queue's): the next song is asked about again, and a clip stops if the DJ is now off.</summary>
    public async Task DjRefreshAsync()
    {
        djAsking?.Cancel(); djFor = null; djCue = null;
        if (!DjOn) await DjStopAsync();
        DjAhead();
    }

    CancellationTokenSource? djAsking;
    string? djFor;              // the song (path) the DJ was last asked about
    DjCue? djCue;               // and what it answered (null: stays quiet, or no answer yet)
    bool djAnswered;            // the answer about djFor has come (djCue null then means the DJ chose to stay quiet)
    bool djAuto, djFresh;       // the song being loaded was reached by itself; the queue is new (no song before it in this queue)
    bool djSkip;                // the song being loaded was reached by Next or a tap in Up next (it may bring a line when "Talk after skips" is on)
    bool djActive;              // a clip or a line may still be playing
    readonly bool[] djSkips = [false, false];   // the last two song changes: was the song before skipped in its first 10 s

    /// <summary>The song the player moves to by itself when this one ends (what NextAsync would pick); null on repeat-one, at the very end, or when it isn't known yet (a shuffle about to be shuffled again).</summary>
    Track? DjNext()
    {
        if (Repeat == 2 || Index < 0) return null;
        var pos = order.IndexOf(Index);
        if (pos < 0) return null;
        if (pos + 1 < order.Count) return Queue[order[pos + 1]];
        if (Repeat == 1) return Shuffle || order[0] == Index ? null : Queue[order[0]];
        return Autoplay ? autoplayNext.FirstOrDefault() : null;   // (one read: it is replaced from other tasks)
    }

    /// <summary>What the player knows for certain: a favourite is loved. (Whether a song was never played is the server's to say, from the whole account's listening.)</summary>
    static DjBond BondOf(UserSession s, Track t) => s.IsFavorite(t) ? DjBond.Loved : DjBond.Unknown;

    static DjSong SongOf(Track t) => new(t.Title, t.Artist, t.Album, t.AlbumArtist, t.Year, t.Genre, t.DurationMs, t.Path, t.JellyfinId, t.TrackNo, t.DiscNo);

    /// <summary>Asks the DJ about the song that comes next, once per song (the next song changing, after an edit of Up next, cancels the ask before it).
    /// Nothing is asked while the DJ is off for this queue. A clip in the answer is fetched ahead.</summary>
    void DjAhead()
    {
        if (dj is not { } d || session is not { } s) return;
        var cur = Current; var next = cur is null ? null : DjNext();
        if (cur is null || next is null || !OwnDj) { djAsking?.Cancel(); djFor = null; djCue = null; return; }
        if (djFor == next.Path) return;
        // not yet: asked in the song's last [DjAskLead] (OnTime), so a song skipped before then costs nothing (the owner's DJ used its daily share on
        // lines for songs that were skipped: 115 clips made, 40 said). An answer kept about a song no longer next goes.
        if (!DjNearEnd()) { if (djFor is not null) { djAsking?.Cancel(); djFor = null; djCue = null; } return; }
        djAsking?.Cancel(); var cts = djAsking = new CancellationTokenSource();
        djFor = next.Path; djCue = null; djAnswered = false;
        var req = new DjRequest(DjSurface, SongOf(next), SongOf(cur), PrevPlayedOut: true, SkippedRecently: djSkips[0] || djSkips[1],
            PlaylistId: ContextId, QueueDj: QueueDj, Bond: BondOf(s, next));
        _ = DjAskAsync(d, s, req, next.Path, cts);
    }

    // the browser's distance from UTC in minutes (Date.getTimezoneOffset), read once per tab: this server's own clock is the container's (usually UTC), not the listener's
    int? tzOffset; bool tzKnown;
    async Task<int?> BrowserOffsetAsync()
    {
        if (tzKnown) return tzOffset;
        try { tzOffset = await js.InvokeAsync<int?>("flacie.utcOffset"); tzKnown = true; }
        catch (Exception) { }   // (not read: asked again next time, and this server's clock meanwhile)
        return tzOffset;
    }

    async Task DjAskAsync(IDjService d, UserSession s, DjRequest req, string path, CancellationTokenSource cts)
    {
        try
        {
            // the time where the listener is, for "good morning" and "happy Friday"
            var (hour, weekday) = DjSwitches.LocalTime(DateTime.UtcNow, await BrowserOffsetAsync());
            if (cts.IsCancellationRequested || djFor != path) return;
            req = req with { LocalHour = hour, Weekday = weekday };
            var cue = await d.PrepareAsync(s, req, cts.Token);
            if (cts.IsCancellationRequested || djFor != path) return;
            djCue = cue; djAnswered = true;
            if (cue?.ClipUrl is { Length: > 0 } url) await audio.DjPreloadAsync(url);
        }
        catch (OperationCanceledException) { }
        catch (Exception e) { try { RetroHost.DjFailed?.Invoke(e); } catch (Exception) { } }
    }

    /// <summary>How long before the end of a song the DJ is asked about the next one (writing the line and making its clip take a few seconds);
    /// null: as the song starts, as it was before.</summary>
    public TimeSpan? DjAskLead { get; set; } = DefaultDjAskLead;
    public static readonly TimeSpan DefaultDjAskLead = TimeSpan.FromSeconds(30);
    bool DjNearEnd() => DjAskLead is not { } lead || Duration <= 0 || Duration - Position <= lead.TotalSeconds;

    /// <summary>The answer kept about [t], the song now starting (null: none, or still on its way, which is then dropped so it is never played late).</summary>
    DjCue? DjTake(Track t)
    {
        if (djFor != t.Path) return null;
        var cue = djCue;
        if (!djAnswered && dj is { } d && session is { } s) Note(d, s, t, "timing: the DJ's answer had not come when the song started");
        djAsking?.Cancel(); djFor = null; djCue = null; djAnswered = false;
        return cue;
    }

    /// <summary>How long a song reached by a skip waits for a line asked for only then: later than this, the listener is into the song and the DJ keeps quiet.</summary>
    public static readonly TimeSpan DjSkipWait = TimeSpan.FromSeconds(5);   // 3 s was too short on a weak signal (owner, 1 Nov), as on Android
    int djGen;                  // goes up with every song start, pause and seek: a line asked for before it is never said after it

    /// <summary>A song started: the DJ speaks before it if [cue] (taken by <see cref="DjTake"/>) is about this very song and the player got here by itself, or by
    /// Next or a tap in Up next while "Talk after skips" is on. A skip with no answer kept asks now, and the line is said if it comes within <see cref="DjSkipWait"/>.
    /// Anything else stops the DJ. Then the next song is asked about.</summary>
    async Task DjStartedAsync(Track t, bool auto, bool skipped, bool byNext, Track? before, DjCue? cue)
    {
        if (dj is not { } d) return;
        await DjStopAsync();
        var gen = djGen;
        var talk = OwnDj && (auto || (skipped && session is { } s0 && d.Settings(s0).TalkAfterSkips));
        if (talk && cue is not null) await DjSayCueAsync(cue);
        else if (cue is not null && session is { } sq)
            Note(d, sq, t, !OwnDj ? "the DJ was turned off here" : skipped ? "the song was reached by a skip (Talk after skips is off)" : "the song was not reached by itself");
        else if (talk && skipped && session is { } s) _ = DjAskNowAsync(d, s, t, byNext ? before : null, byNext, gen);
        DjAhead();
    }

    async Task DjSayCueAsync(DjCue cue)
    {
        try
        {
            var captions = false;
            if (dj is { } d && session is { } s && (cue.ClipUrl is { Length: > 0 } || cue.Backup))
            {
                var st = d.Settings(s);
                captions = st.Captions;
                await audio.DjLevelsAsync(DjRules.Clamp(st.Volume), DjRules.Clamp(st.Duck));
                await audio.DjCueAsync(st.Cue);
            }
            var words = cue.Caption.Length > 0 ? cue.Caption : cue.Text;
            djCaptionDue = null;
            if (cue.ClipUrl is { Length: > 0 } url)
            {
                // timed to the song's intro when the server knows it: the clip's own length when the page has it, else a guess from its words
                var plan = DjTimingPlan.Now;
                int? clipMs = null;
                try { clipMs = await audio.DjClipMsAsync(url); } catch (Exception) { }
                var length = clipMs is > 0 ? clipMs.Value : DjTiming.EstimateMs(cue.Text);
                if (dj is { } d2 && session is { } s2 && d2.Settings(s2).Before) plan = DjTiming.Before(length);
                else if (cue.IntroMs is { } intro) plan = DjTiming.Plan(intro, length);
                // a line that comes once the song is under way (after a skip) talks over it: the song is not silenced and started again
                plan = DjTiming.Started(plan, PositionMs);
                await audio.DjPlayAsync(url, cue.Text, cue.Backup, plan.ClipAtMs, plan.SongDelayMs); djActive = true;
                // F17: the caption shows when the voice is really heard (the page says so: OnDjSpeaking), not when the clip was asked for
                if (captions) djCaptionDue = (words, length);
            }
            else if (cue.Backup && cue.Text.Length > 0)
            {
                await audio.DjSayAsync(cue.Text); djActive = true;
                if (captions) djCaptionDue = (words, DjTiming.EstimateMs(cue.Text));
            }
        }
        catch (Exception) { }
    }

    /// <summary>A song reached by a skip that nobody asked about: the DJ is asked now, and its line is said only while this is still the song that started
    /// (a quicker skip, a pause or a seek since then drops it, so lines never pile up) and only within <see cref="DjSkipWait"/>.</summary>
    async Task DjAskNowAsync(IDjService d, UserSession s, Track t, Track? before, bool byNext, int gen)
    {
        try
        {
            var (hour, weekday) = DjSwitches.LocalTime(DateTime.UtcNow, await BrowserOffsetAsync());
            var req = new DjRequest(DjSurface, SongOf(t), before is null ? null : SongOf(before), PrevPlayedOut: !byNext, SkippedRecently: byNext || djSkips[0] || djSkips[1],
                PlaylistId: ContextId, QueueDj: QueueDj, LocalHour: hour, Weekday: weekday, Bond: BondOf(s, t));
            using var cts = new CancellationTokenSource(DjSkipWait);
            var cue = await d.PrepareAsync(s, req, cts.Token).WaitAsync(cts.Token);
            if (cue is null) return;
            if (gen != djGen || Current?.Path != t.Path || !OwnDj) { Note(d, s, t, "timing: the song moved on before the line came"); return; }
            await DjSayCueAsync(cue);
        }
        catch (OperationCanceledException) { Note(d, s, t, $"timing: no line within {DjSkipWait.TotalSeconds:0} s of the skip"); }
        catch (TimeoutException) { Note(d, s, t, $"timing: no line within {DjSkipWait.TotalSeconds:0} s of the skip"); }
        catch (Exception e) { try { RetroHost.DjFailed?.Invoke(e); } catch (Exception) { } }
    }

    /// <summary>How long a queue start's line may take to come (the model, then the clip); later the song is too far on and the DJ stays quiet. Longer than
    /// <see cref="DjSkipWait"/>: the listener has just pressed shuffle and is waiting for something.</summary>
    public static readonly TimeSpan DjQueueWait = TimeSpan.FromSeconds(6);

    /// <summary>A queue has just started on shuffle from the playlist [name] with [first] playing: the DJ is asked about it, "Shuffling Pop... starting with
    /// Firework, Katy Perry", said only while this is still the song playing and the song has not been paused or sought since ([gen]).</summary>
    async Task DjQueueStartAsync(IDjService d, UserSession s, Track first, string name, int gen)
    {
        try
        {
            var (hour, weekday) = DjSwitches.LocalTime(DateTime.UtcNow, await BrowserOffsetAsync());
            var req = new DjRequest(DjSurface, SongOf(first), null, PlaylistId: ContextId, QueueDj: QueueDj, LocalHour: hour, Weekday: weekday, Bond: BondOf(s, first),
                QueueStart: true, QueueName: name, Shuffled: true);
            using var cts = new CancellationTokenSource(DjQueueWait);
            var cue = await d.PrepareAsync(s, req, cts.Token).WaitAsync(cts.Token);
            if (cue is null) return;
            if (gen != djGen || Current?.Path != first.Path || !DjOn) { Note(d, s, first, "timing: the song moved on before the queue's line came"); return; }
            await DjSayCueAsync(cue);
        }
        catch (OperationCanceledException) { Note(d, s, first, $"timing: no line within {DjQueueWait.TotalSeconds:0} s of the queue starting"); }
        catch (TimeoutException) { Note(d, s, first, $"timing: no line within {DjQueueWait.TotalSeconds:0} s of the queue starting"); }
        catch (Exception e) { try { RetroHost.DjFailed?.Invoke(e); } catch (Exception) { } }
    }

    static void Note(IDjService d, UserSession s, Track t, string why) { try { d.NotSaid(s, t.Title, why); } catch (Exception) { } }

    /// <summary>The DJ's words showing now (the "Captions" switch), or null: Now Playing shows them over the lyrics or cover, the player bar as a line.</summary>
    public string? DjCaption { get; private set; }
    /// <summary>How the captions wait for their next phrase (a test makes it step by hand).</summary>
    public Func<int, CancellationToken, Task> DjWait { get; set; } = (ms, ct) => Task.Delay(ms, ct);
    CancellationTokenSource? djCaptionCts;
    /// <summary>The line waiting for its voice to be heard, and how long the voice is (F17).</summary>
    (string Words, int ClipMs)? djCaptionDue;

    /// <summary>The page: the DJ's voice has just started playing (the clip's first sound, after the cue; or the device's voice starting to speak).</summary>
    [JSInvokable] public void OnDjSpeaking()
    {
        if (djCaptionDue is not { } due) return;
        djCaptionDue = null;
        _ = DjCaptionsAsync(due.Words, 0, due.ClipMs);
    }

    /// <summary>Shows [text] in time with the clip: from [startInMs] (the clip's own start), phrase by phrase (<see cref="DjCaptions.Plan"/>), gone a moment
    /// after the clip's [clipMs]. A skip, a pause or a seek (<see cref="DjStopAsync"/>) takes it away at once.</summary>
    async Task DjCaptionsAsync(string text, int startInMs, int clipMs)
    {
        djCaptionCts?.Cancel();
        var cts = djCaptionCts = new CancellationTokenSource();
        var plan = DjCaptions.Plan(text, clipMs);
        if (plan.Count == 0) return;
        try
        {
            if (startInMs > 0) await DjWait(startInMs, cts.Token);
            var at = 0;
            foreach (var p in plan)
            {
                if (p.AtMs > at) await DjWait(p.AtMs - at, cts.Token);
                if (cts.IsCancellationRequested) return;
                at = p.AtMs; DjCaption = p.Text; Changed?.Invoke();
            }
            await DjWait(plan[^1].UntilMs - at, cts.Token);
        }
        catch (OperationCanceledException) { return; }
        if (cts.IsCancellationRequested || djCaptionCts != cts) return;
        DjCaption = null; Changed?.Invoke();
    }

    void DjCaptionOff()
    {
        djCaptionDue = null;
        djCaptionCts?.Cancel(); djCaptionCts = null;
        if (DjCaption is null) return;
        DjCaption = null; Changed?.Invoke();
    }

    async Task DjStopAsync()
    {
        djGen++;
        if (DjReply is not null) { ReplyOff(); Changed?.Invoke(); }
        DjCaptionOff();
        if (!djActive) return;
        djActive = false;
        try { await audio.DjStopAsync(); } catch (Exception) { }
    }

    // ---- "talk to the DJ" (the mic button): the recognised words go to the server's request reader (RetroHost.DjAsk), the answer is carried out here
    // (DjAskRunner) and said in the DJ's voice at the DJ volume. Only words come here, never sound, and they are not kept. ----

    /// <summary>The mic button can be offered: the host reads requests and someone is signed in.</summary>
    public bool CanAskDj => RetroHost.DjAsk is not null && session is not null;
    /// <summary>A line that comes later (a song asked for has landed and is playing): the page shows it as a toast.</summary>
    public event Action<string>? DjAskSaid;

    /// <summary>One request at a time, answered once and in time (<see cref="DjAskGate"/>); a test gives it its own clock.</summary>
    public DjAskGate AskGate { get; set; } = new();
    /// <summary>An answer is being carried out: its own new queue is not "something else was started".</summary>
    bool carryingOut;

    /// <summary>The answer to [text], carried out; null when there is nobody to ask, or when it came too late or something else was asked or started meanwhile (nothing is done then).</summary>
    public async Task<DjAskAnswer?> AskDjAsync(string text, CancellationToken ct = default)
    {
        if (RetroHost.DjAsk is not { } ask || session is not { } s || string.IsNullOrWhiteSpace(text)) return null;
        if (OnStation && StationAsks.Read(text) is null && DjControls.Read(text) is null && StationAsk?.Invoke(text) is { } said) { var sa = DjAskAnswer.Said(said); await DjAnswerAsync(s, sa); if (sa.Say.Length > 0) _ = ShowReplyAsync(sa.Say); return sa; }
        // the listener's hour and this player, as the phone sends them: "good evening", night-time requests and car requests read the same on both
        int? hour = null;
        try { hour = DjSwitches.LocalTime(DateTime.UtcNow, await BrowserOffsetAsync()).Hour; } catch (Exception) { }
        var ticket = AskGate.Begin();
        var a = await ask(s, text, Current?.Path, recent.ToList(), new DjAskPlace(hour, DjSurface, SceneNow()), ct);
        if (!AskGate.Answer(ticket)) return null;
        var hands = new AskPlayer(this, s); MovedAway = false;
        carryingOut = true;
        var before = TakeBefore(s, a);
        try { await DjAskRunner.RunAsync(hands, a); } finally { carryingOut = false; }
        KeepBefore(s, before, a);
        // what only this player knows (the next song, the speaker it found) is said with the rest
        if (hands.Said.Count > 0) { a = a with { Say = string.Join(" ", hands.Said.Prepend(a.Say).Where(x => x.Length > 0)) }; a = RetroHost.DjVoice?.Invoke(s, a) ?? a; }
        await DjAnswerAsync(s, a);
        if (a.Say.Length > 0) _ = ShowReplyAsync(a.Say);
        // a question in the steps that the answer's own line did not say: shown, as the phone says it in its own voice
        if (a.AllSteps.FirstOrDefault(x => x.Do == DjAskDo.Ask)?.Say is { Length: > 0 } q && !q.Trim().Equals(a.Say.Trim(), StringComparison.OrdinalIgnoreCase)) DjAskSaid?.Invoke(q);
        if (a.Wait is { } w) _ = WaitForDownloadAsync(s, w, ticket);
        return a;
    }

    /// <summary>Says one ready line over the music at the person's own DJ volume (a live station's presenter).</summary>
    public Task SayClipAsync(string text, string clip) => session is { } s ? DjAnswerAsync(s, DjAskAnswer.Said(text) with { Clip = clip }) : Task.CompletedTask;
    public async Task PreloadClipAsync(string clip) { try { await audio.DjPreloadAsync(clip); } catch (Exception) { } }

    async Task DjAnswerAsync(UserSession s, DjAskAnswer a)
    {
        if (a.Say.Length == 0) return;
        // one voice at a time: a line still being made for the song or the queue is not said over the answer, or after it (4i7)
        djGen++; DjCaptionOff();
        try
        {
            var captions = false;
            if (dj is { } d) { var st = d.Settings(s); captions = st.Captions; await audio.DjLevelsAsync(DjRules.Clamp(st.Volume), DjRules.Clamp(st.Duck)); }
            // F26.5: the answer's words show in the DJ bar when its voice is heard (F17's timing: OnDjSpeaking)
            if (captions && (a.Clip is { Length: > 0 } || a.DeviceVoice)) djCaptionDue = (a.Say, DjTiming.EstimateMs(a.Say));
            if (a.Clip is { Length: > 0 } url) { await audio.DjPlayAsync(url, a.Say, false, 0, 0); djActive = true; return; }
            if (a.DeviceVoice)
            {
                await audio.DjSayAsync(a.Say); djActive = true;
                // a browser with no voices never starts speaking: its words show anyway after a moment
                var due = djCaptionDue;
                if (due is not null) _ = Task.Run(async () => { try { await DjWait(1500, CancellationToken.None); } catch (Exception) { } if (djCaptionDue == due) OnDjSpeaking(); });
                return;
            }
        }
        catch (Exception) { }
    }

    /// <summary>A song fetched for a request (looked for every 5 s, for 10 minutes at most): played when it lands soon, put up next when it took longer, and left alone
    /// once something else was asked for or started (4i7: it used to cut into whatever was playing by then). A playlist it was asked into gets it all the same.</summary>
    async Task WaitForDownloadAsync(UserSession s, DjAskWait w, int ticket)
    {
        SetDjState(DjBarState.Downloading, doing: $"Downloading {w.Title}…");
        try
        {
            for (var i = 0; i < 120; i++)
            {
                await DjWait(5000, CancellationToken.None);
                if (AskGate.OnLanded(ticket) == DjAskGate.Landed.Drop && w.AddTo is not { Length: > 0 }) return;
                if (RetroHost.DjLanded?.Invoke(s, w.Artist, w.Title) is { } path && s.FindByPath(path) is { } t)
                {
                    var how = AskGate.OnLanded(ticket);
                    var now = how == DjAskGate.Landed.PlayNow || how == DjAskGate.Landed.UpNext && Current is null;
                    // "... and add it to pop (and shuffle pop)": added now it is here, then that playlist shuffled with it first
                    if (w.AddTo is { Length: > 0 } list)
                    {
                        var ask = new AskPlayer(this, s);
                        await ask.AddToPlaylistAsync(list, [t.Path]);
                        if (now && w.Shuffle && s.Playlists.FirstOrDefault(x => x.Name.Equals(list, StringComparison.OrdinalIgnoreCase)) is { } pl)
                        {
                            var rest = pl.Entries.Select(e => s.FindByPath(e.Path)).OfType<Track>().Where(x => x.Path != t.Path).OrderBy(_ => Random.Shared.Next());
                            await ByAnswer(() => Play([t, .. rest], 0, pl.Name));
                            DjAskSaid?.Invoke($"Here it is: {t.Title}, by {t.Artist}, in {pl.Name}.");
                            return;
                        }
                    }
                    var into = w.AddTo is { Length: > 0 } l ? $" It's in {l}." : "";
                    if (now) { await ByAnswer(() => Play([t], 0, t.Title)); DjAskSaid?.Invoke($"Here it is: {t.Title}, by {t.Artist}.{into}"); }
                    else if (how == DjAskGate.Landed.UpNext) { SetUpNext([t], false); DjAskSaid?.Invoke($"{t.Title} is here. It's up next.{into}"); }
                    else DjAskSaid?.Invoke($"{t.Title} is here.{into}");
                    return;
                }
            }
            // ten minutes and still not here: said, rather than the DJ going quiet about it (owner, 12 Nov)
            DjAskSaid?.Invoke($"Couldn't get {w.Title} in time, sorry. If it comes in later it'll be in your library.");
        }
        finally { if (DjState == DjBarState.Downloading) SetDjState(DjBarState.None); }

        async Task ByAnswer(Func<Task> play) { carryingOut = true; try { await play(); } finally { carryingOut = false; } }
    }

    // ---- F26.5: what the DJ is doing, for the bar above the player: listening, what it heard, thinking, finding, downloading ----
    public DjBarState DjState { get; private set; }
    /// <summary>The words the DJ heard last (shown while it thinks), and what it is doing in words ("Finding your favourites…").</summary>
    public string? DjHeard { get; private set; }
    public string? DjDoing { get; private set; }
    public void SetDjState(DjBarState state, string? heard = null, string? doing = null)
    {
        DjState = state;
        // a new turn starts with no words of the last one (4w8)
        if (state == DjBarState.Listening && heard is null) { DjHeard = null; ReplyOff(); }
        if (state == DjBarState.None) { DjHeard = null; DjDoing = null; }
        else { if (heard is not null) DjHeard = heard; DjDoing = doing; }
        Changed?.Invoke();
    }

    // ---- the talk bar (4w8): the player itself shows the words while the mic is talked to, then the DJ's answer
    /// <summary>The DJ's answer to what was said, for as long as it takes to say; a skip or a pause takes it away.</summary>
    public string? DjReply { get; private set; }
    /// <summary>Whose words the player shows now: "you", "dj" or "" (nobody is talking).</summary>
    public string TalkWho => DjReply is not null ? "dj" : DjState is DjBarState.Listening or DjBarState.Thinking ? "you" : DjCaption is not null ? "dj" : "";   // (a line between songs too, as its voice says it: 4z3)
    public string TalkText => DjReply ?? (TalkWho == "you" ? DjHeard ?? "" : DjCaption ?? "");
    /// <summary>The words so far, while the person is still talking.</summary>
    public void DjHearing(string words)
    {
        if (DjState != DjBarState.Listening || words == DjHeard) return;
        DjHeard = words; Changed?.Invoke();
    }
    CancellationTokenSource? replyCts;
    void ReplyOff() { replyCts?.Cancel(); replyCts = null; DjReply = null; }
    async Task ShowReplyAsync(string say)
    {
        ReplyOff();
        var cts = replyCts = new CancellationTokenSource();
        DjReply = say; Changed?.Invoke();
        try { await DjWait(DjTiming.EstimateMs(say) + 1700, cts.Token); } catch (OperationCanceledException) { return; }
        if (cts.IsCancellationRequested || replyCts != cts) return;
        DjReply = null; Changed?.Invoke();
    }

    /// <summary>Puts [tracks] after the song playing; with [replace], instead of what was coming up.</summary>
    public void SetUpNext(IReadOnlyList<Track> tracks, bool replace)
    {
        if (tracks.Count == 0) return;
        if (Current is null) { _ = Play(tracks, 0); return; }
        if (!replace) { for (var i = tracks.Count - 1; i >= 0; i--) AddNext(tracks[i]); return; }
        if (order.Count != Queue.Count) Reorder();
        var pos = Math.Max(0, order.IndexOf(Index));
        var kept = order.Take(pos + 1).Select(i => Queue[i]).ToList();
        Queue = [.. kept, .. tracks]; order = Enumerable.Range(0, Queue.Count).ToList(); Index = kept.Count - 1; AutoplayFrom = -1;
        RefreshSuggestions(); Stash(true); DjAhead(); Changed?.Invoke();
    }

    /// <summary>The controls that live on the page rather than in the player: its pages, devices, Jams, sharing (PlayerBar sets it).</summary>
    public Func<string, string, Task<string?>>? PageControl { get; set; }
    /// <summary>The DJ just moved the music to another device: the song the mic paused stays paused here.</summary>
    public bool MovedAway { get; set; }

    /// <summary>Works one of the player's controls for the DJ (<see cref="DjControls"/>); the answer is what to say besides the DJ's own line, or null.</summary>
    public async Task<string?> ControlAsync(UserSession s, string what, string arg)
    {
        double.TryParse(arg, System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out var n);
        var live = Current is { } on && (LiveRadio.IsLive(on) || OnStation);
        switch (what)
        {
            case "sleep": await SetSleepAsync(arg switch { "off" => SleepMode.Off, "song" => SleepMode.EndOfTrack, "album" => SleepMode.EndOfAlbum, _ => SleepMode.Minutes }, (int)n); return null;
            case "speed" when live: return "That only works on a song: this is live.";
            case "speed": await SetSpeedAsync(arg switch { "+" => Speed + 0.25, "-" => Speed - 0.25, _ => n }); return null;
            case "volume": await SetUserVolumeAsync(arg == "back" ? (Volume > 0 ? Volume : lastVolume) : n / 100); return null;
            case "seek" or "skip" when live: return "This is live, so it can’t be moved along.";
            case "seek" or "skip" or "rate" or "whatsnext" when Current is null: return "Nothing’s playing.";
            case "seek": await Seek(Math.Clamp(n, 0, Math.Max(0, Duration > 1 ? Duration - 1 : n))); return null;
            case "skip": await SkipByAsync(n); return null;
            case "previous": if (Position > 3) Position = 0; await Prev(); return null;
            case "whatsnext": return UpNext(1).Select(x => x.Track).Concat(AutoplayNext).FirstOrDefault() is { } nx ? $"Next is {nx.Title}, by {nx.Artist}." : "Nothing’s lined up after this.";
            case "clearqueue": ClearUpNext(); return null;
            case "autoplay": await SetAutoplayAsync(arg == "on"); return null;
            case "fade": await SetFadeSecsAsync((int)n); return null;
            case "private": s.GoPrivate(arg == "on"); return null;
            case "level": await SetLevelVolumeAsync(arg == "on"); return null;
            case "eq":
                int[]? now = null; try { now = await js.InvokeAsync<int[]>("flacie.eqGet"); } catch (Exception) { }
                try { await js.InvokeAsync<int[]>("flacie.eq", DjControls.Bands(arg, now)); } catch (Exception) { return "The equaliser isn’t working in this browser."; }
                return null;
            case "captions" when dj is { } d:
                var c = DjSwitches.Copy(d.Settings(s)); c.Captions = arg == "on"; d.Save(s, c); await DjRefreshAsync(); return null;
            case "deleteplaylist":
                if (s.Playlists.FirstOrDefault(x => x.Name.Equals(arg, StringComparison.OrdinalIgnoreCase)) is { } gone) s.DeletePlaylist(gone.Id);
                return null;
            case DjQueueWords.Remove: return await QueueRemoveAsync(arg);
            case DjQueueWords.Move: return QueueMove(arg);
            case DjQueueWords.Undo: return await UndoAsync(s);
            default: return PageControl is { } page ? await page(what, arg) : "I can’t do that one here.";
        }
    }

    /// <summary>Takes everything after the song playing out of the queue (it plays on; Autoplay then carries on as it is set).</summary>
    public void ClearUpNext()
    {
        if (Current is null) return;
        if (order.Count != Queue.Count) Reorder();
        Queue = order.Take(Math.Max(0, order.IndexOf(Index)) + 1).Select(i => Queue[i]).ToList(); order = Enumerable.Range(0, Queue.Count).ToList(); Index = Queue.Count - 1; AutoplayFrom = -1;
        RefreshSuggestions(); Stash(true); DjAhead(); Changed?.Invoke();
    }

    sealed class AskPlayer(PlayerState p, UserSession s) : IDjAskPlayer
    {
        List<Track> Tracks(IReadOnlyList<string> paths) => paths.Select(s.FindByPath).OfType<Track>().ToList();
        public Task PlayAsync(IReadOnlyList<string> paths, string title, bool shuffle) =>
            shuffle ? p.ShuffleAll(Tracks(paths), title) : p.Play(Tracks(paths), 0, title);
        public Task UpNextAsync(IReadOnlyList<string> paths, bool replace) { p.SetUpNext(Tracks(paths), replace); return Task.CompletedTask; }
        public Task NextAsync() => p.Next();
        public Task PauseAsync() => p.PauseAsync();
        public Task ResumeAsync() => p.ResumeAsync();
        public Task NudgeVolumeAsync(double delta) => p.SetVolumeAsync(p.Volume + delta);
        public async Task SetDjAsync(bool on) { if (p.dj is null) return; if (p.OnStation) p.StationTalks = on; else p.QueueDj = on; await p.DjRefreshAsync(); p.Changed?.Invoke(); }
        public Task AddToPlaylistAsync(string playlist, IReadOnlyList<string> paths)
        {
            var id = s.PlaylistNamed(playlist).Id;
            foreach (var t in Tracks(paths)) s.AddToPlaylist(id, t);
            return Task.CompletedTask;
        }
        public Task RemoveFromPlaylistAsync(string playlist, IReadOnlyList<string> paths)
        {
            if (s.Playlists.FirstOrDefault(x => x.Name.Equals(playlist, StringComparison.OrdinalIgnoreCase)) is { } pl)
                foreach (var t in Tracks(paths)) s.RemoveFromPlaylist(pl.Id, t);
            return Task.CompletedTask;
        }
        public Task CreatePlaylistAsync(string name, IReadOnlyList<string> paths) { s.ReplacePlaylistTracks(s.PlaylistNamed(name).Id, Tracks(paths)); return Task.CompletedTask; }
        // the question is the answer's own line (said by DjAnswerAsync); the mic's conversation loop opens again for the reply (DjConversation.AskedBack)
        public Task AskAsync(string question) => Task.CompletedTask;
        public Task ShuffleAsync(bool on) { if (p.Shuffle != on) p.ToggleShuffle(); return Task.CompletedTask; }
        public Task FavouriteAsync(IReadOnlyList<string> paths, bool on)
        {
            foreach (var t in Tracks(paths))
            {
                if (s.IsFavorite(t) == on) continue;
                s.ToggleFavorite(t);
                // the listening log is told, as the heart button does (Feedback.Heart), so a song liked by asking counts too
                try { RetroHost.Listen?.Invoke(s, ListenEvent.Of(on ? ListenKind.Heart : ListenKind.Unheart, t)); } catch (Exception) { }
            }
            p.Changed?.Invoke();
            return Task.CompletedTask;
        }
        public Task StationAsync(string kind, string id) => RetroHost.Station?.Invoke(p, s, kind, id) ?? Task.CompletedTask;
        public Task RepeatAsync(string mode) { p.Repeat = mode switch { "one" => 2, "off" => 0, _ => 1 }; p.DjAhead(); p.Changed?.Invoke(); return Task.CompletedTask; }
        public Task ReshuffleAsync(bool fromStart) { p.Reshuffle(fromStart); return Task.CompletedTask; }
        public List<string> Said { get; } = [];
        public async Task<string?> ControlAsync(string what, string arg)
        {
            var say = await p.ControlAsync(s, what, arg);
            if (say is { Length: > 0 }) Said.Add(say);
            return say;
        }
        public Task RenamePlaylistAsync(string playlist, string name)
        {
            if (s.Playlists.FirstOrDefault(x => x.Name.Equals(playlist, StringComparison.OrdinalIgnoreCase)) is { } pl) s.RenamePlaylist(pl.Id, name);
            return Task.CompletedTask;
        }
    }

    /// <summary>Stops the music and closes the player: the queue is emptied and the bar goes away. It is what the X on the bar does.</summary>
    public async Task StopAsync()
    {
        planning?.Cancel();
        FlushPlay();
        await DjStopAsync(); djAsking?.Cancel(); djFor = null; djCue = null; QueueDj = null; ContextId = null;
        try { await audio.StopAsync(); } catch (Exception) { }
        Queue = []; order = []; Index = -1; Playing = false; Position = 0; Duration = 0; autoplayNext = []; suggested = []; AutoplayFrom = -1; Context = null;
        if (stashKey is not null) { try { await js.InvokeVoidAsync("flacie.stash", stashKey, ""); } catch (Exception) { } }
        Changed?.Invoke();
    }

    public ValueTask DisposeAsync()
    {
        FlushPlay();   // the tab was closed: what was heard of the song playing still counts
        connect?.Withdraw(this);
        self?.Dispose();
        return ValueTask.CompletedTask;
    }
}

/// <summary>F26.5: what the DJ is doing, for the bar above the player.</summary>
public enum DjBarState { None, Listening, Thinking, Downloading }
