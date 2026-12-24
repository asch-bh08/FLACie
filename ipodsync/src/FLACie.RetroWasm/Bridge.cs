using System.Globalization;
using System.Security.Claims;
using System.Text.Json;
using FLACie.Core;
using FLACie.Server;
using Microsoft.AspNetCore.Components.Authorization;
using Microsoft.JSInterop;

namespace FLACie.RetroWasm;

/// <summary>Calls into the Android app: window.flacieAndroid.call (bridge.js) over the app's FLACieAndroid interface, which answers at once.</summary>
public static class AppBridge
{
    public static string Call(IJSRuntime js, string name, string arg = "")
    {
        try { return ((IJSInProcessRuntime)js).Invoke<string>("flacieAndroid.call", name, arg) ?? ""; } catch (Exception) { return ""; }
    }
    public static string Version(IServiceProvider sp) => Call(sp.GetRequiredService<IJSRuntime>(), "version");
}

/// <summary>
/// Web requests the page makes (the lyrics from lrclib.net, the catalog) go through the app: a WebView's own fetch to another site gets no answer there.
/// The app starts the request and is asked every 100 ms whether it is done, so the page never stops while it waits.
/// </summary>
public sealed class AppHttp(IJSRuntime js) : HttpMessageHandler
{
    protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
    {
        var id = AppBridge.Call(js, "fetch", request.RequestUri?.ToString() ?? "");
        if (id.Length == 0) return new HttpResponseMessage(System.Net.HttpStatusCode.BadGateway);
        for (var i = 0; i < 200; i++)
        {
            await Task.Delay(100, ct);
            var r = AppBridge.Call(js, "fetched", id);
            if (r.Length == 0) continue;
            // "<status>\n<body>"
            var nl = r.IndexOf('\n');
            var code = int.TryParse(nl < 0 ? r : r[..nl], out var c) ? c : 502;
            return new HttpResponseMessage((System.Net.HttpStatusCode)code) { Content = new StringContent(nl < 0 ? "" : r[(nl + 1)..]) };
        }
        return new HttpResponseMessage(System.Net.HttpStatusCode.GatewayTimeout);
    }
}

/// <summary>The app's own lyrics for a song (RetroActivity's "lyrics"): asked for once, then every 100 ms whether they are there.</summary>
public static class AppLyrics
{
    sealed record Said(string src, bool synced, List<Line> lines);
    sealed record Line(long ms, string t);

    public static async Task<(bool Known, Lyrics? Lyrics)> Get(IJSRuntime js, Track t, CancellationToken ct)
    {
        var id = AppBridge.Call(js, "lyrics", t.Path);
        if (id.Length == 0) return (false, null);
        for (var i = 0; i < 300; i++)
        {
            await Task.Delay(100, ct);
            var r = AppBridge.Call(js, "fetched", id);
            if (r.Length > 0) return Read(r);
        }
        return (false, null);
    }

    /// <summary>"200\n{json}", "404\n" for a song without lyrics; anything else is no answer.</summary>
    static (bool, Lyrics?) Read(string r)
    {
        if (r.StartsWith("404")) return (true, null);
        if (!r.StartsWith("200\n")) return (false, null);
        try { return JsonSerializer.Deserialize<Said>(r[4..]) is { lines.Count: > 0 } s ? (true, new Lyrics(s.lines.Select(l => new LyricLine(l.ms, l.t)).ToList(), s.synced, s.src)) : (true, null); }
        catch (JsonException) { return (false, null); }
    }
}

/// <summary>A song of the app's library, as the app sends it (short names: the whole library comes in one go).</summary>
public sealed record AppTrack(string p, string t, string a, string al, string aa, string g, int n, int d, long ms, int y, string? art, long add, long sz, string f);

/// <summary>The one person using the phone: a session whose library is the app's (every source it has: this phone, Jellyfin, Plex, the NAS).</summary>
public sealed class AppSession(IJSRuntime js)
{
    public UserSession Session { get; } = new("local", null, null) { Id = "android" };

    /// <summary>Whether the app had any songs to give: one still loading its library is asked again (<see cref="AppOutput"/>).</summary>
    public bool Loaded { get; private set; }

    public void Load()
    {
        var json = AppBridge.Call(js, "library");
        if (json.Length == 0) return;
        var list = JsonSerializer.Deserialize<List<AppTrack>>(json) ?? [];
        if (list.Count == 0) return;
        Loaded = true;
        Session.AddDownloaded(list.Select(ToTrack));
        LoadLists();
    }

    sealed record AppList(string n, string[] p);
    sealed record AppStars(string p, int r);
    sealed record AppPlay(string p, long w);
    sealed record AppLists(AppList[]? pl, string[]? fav, AppStars[]? stars = null, AppPlay[]? hist = null);

    /// <summary>The app's playlists and favourites, so the iPods' Playlists menu lists them.</summary>
    void LoadLists()
    {
        var json = AppBridge.Call(js, "lists");
        if (json.Length == 0) return;
        var l = JsonSerializer.Deserialize<AppLists>(json);
        if (l is null) return;
        foreach (var pl in l.pl ?? [])
        {
            var tracks = pl.p.Select(Session.FindByPath).OfType<Track>().ToList();
            if (tracks.Count == 0) continue;
            Session.ReplacePlaylistTracks(Session.PlaylistNamed(pl.n).Id, tracks);
        }
        var fav = new System.Text.Json.Nodes.JsonArray();
        foreach (var t in (l.fav ?? []).Select(Session.FindByPath).OfType<Track>()) fav.Add(new System.Text.Json.Nodes.JsonObject { ["p"] = t.Path, ["t"] = t.Title, ["a"] = t.Artist });
        Session.Profile["favorites"] = fav;
        // the stars and the last played songs, newest first, as the app keeps them (3t9)
        var stars = new System.Text.Json.Nodes.JsonArray(); var hist = new System.Text.Json.Nodes.JsonArray();
        foreach (var x in l.stars ?? []) if (Session.FindByPath(x.p) is { } t) stars.Add(new System.Text.Json.Nodes.JsonObject { ["p"] = t.Path, ["t"] = t.Title, ["a"] = t.Artist, ["r"] = x.r, ["w"] = 0L });
        foreach (var x in l.hist ?? []) if (Session.FindByPath(x.p) is { } t) hist.Add(new System.Text.Json.Nodes.JsonObject { ["p"] = t.Path, ["t"] = t.Title, ["a"] = t.Artist, ["w"] = x.w });
        Session.Profile["ratings"] = stars; Session.Profile["history"] = hist;
    }

    public static Track ToTrack(AppTrack x) =>
        new(x.p, x.t, x.a, x.al, x.aa, x.n, x.d, x.ms, x.y, x.art, x.add, TrackSource.Local, x.f.Length > 0 ? x.f : x.p, null, x.g, x.sz);
}

public sealed class AppSessions(AppSession s) : ISessionStore
{
    public UserSession For(ClaimsPrincipal p) => s.Session;
    public Live? LiveFor(UserSession s) => null;
}

/// <summary>Always signed in: whoever holds the phone (the app has its own accounts).</summary>
public sealed class AppAuth : AuthenticationStateProvider
{
    static readonly AuthenticationState State = new(new ClaimsPrincipal(new ClaimsIdentity([new Claim(ClaimTypes.Name, "android"), new Claim("kind", "local")], "flacie")));
    public override Task<AuthenticationState> GetAuthenticationStateAsync() => Task.FromResult(State);
}

/// <summary>The app runs its own autoplay: nothing is suggested from here.</summary>
public sealed class NoAutoplay : IAutoplayPlanner
{
    public Task<List<CatalogSong>> RelatedAsync(Track seed, CancellationToken ct = default) => Task.FromResult(new List<CatalogSong>());
    public IReadOnlyList<CatalogSong> Fetching(UserSession s, IEnumerable<CatalogSong> suggested) => [];
    public void Prefetch(UserSession s, IEnumerable<CatalogSong> wanted, int max, Action onEach) { }
}

/// <summary>What a file is: as the app's player read it (codec, rate, depth) when it has, else from its name.</summary>
public sealed class AppTrackInfo(IJSRuntime js) : ITrackInfo
{
    readonly Dictionary<string, MediaInfo> cache = [];
    public bool IsCached(Track t) => cache.ContainsKey(t.Path);
    public Task<MediaInfo> GetAsync(UserSession s, Track t, bool retry = true, CancellationToken ct = default)
    {
        if (cache.TryGetValue(t.Path, out var have)) return Task.FromResult(have);
        var ext = MediaInfo.FromExtension(t.FilePath ?? t.Path);
        var info = new MediaInfo(ext, ext, 0, 0, 0, 0, t.Size, t.DurationMs, t.FilePath ?? "", "FLACie");
        try
        {
            var json = AppBridge.Call(js, "facts", t.Path);
            if (json.Length > 0)
            {
                using var d = JsonDocument.Parse(json);
                var r = d.RootElement;
                string S(string k) => r.TryGetProperty(k, out var v) ? v.GetString() ?? "" : "";
                int I(string k) => r.TryGetProperty(k, out var v) ? v.GetInt32() : 0;
                var codec = S("codec");
                info = info with { Codec = codec.Length > 0 ? codec : info.Codec, BitrateKbps = I("kbps"), SampleRateHz = I("rate"), BitDepth = I("bits"), Channels = I("ch") };
            }
        }
        catch (Exception) { }
        if (info.Codec.Length == 0) info = info with { Codec = ext };
        if (info.SampleRateHz > 0) cache[t.Path] = info;
        return Task.FromResult(info with { Origin = "library" });
    }
}

/// <summary>
/// The app's player plays the songs. <see cref="PlayerState"/> still chooses them (the iPods' menus, the desk, the scenes) and each choice goes to the
/// app, which keeps the queue. The app is the one that knows: on opening, Retro takes the app's queue and song, and four times a second it reads back
/// what the app plays (a song ended and the next began, a pause from the notification or headphones, a skip on the lock screen).
/// </summary>
public sealed class AppOutput(IJSRuntime js) : IPlayerOutput
{
    string Call(string name, string arg = "") => AppBridge.Call(js, name, arg);

    PlayerState? player;
    UserSession? session;
    AppSession? app;
    bool adopted;

    public void Start(IServiceProvider sp)
    {
        player = sp.GetRequiredService<PlayerState>();
        app = sp.GetRequiredService<AppSession>();
        session = app.Session;
        _ = Loop();
    }

    async Task Loop()
    {
        await Task.Delay(200);
        for (var n = 0; ; n++)
        {
            // the app was still loading its library when Retro opened: ask again every two seconds until it has songs
            if (app is { Loaded: false } && n % 8 == 0) { try { app.Load(); } catch (Exception) { } }
            try { await Sync(); } catch (Exception e) { Console.WriteLine("FLACie retro sync: " + e.Message); }
            await Task.Delay(250);
        }
    }

    sealed record AppState(string? p, bool pl, long pos, long dur, string[]? q, int i, bool? sh = null, int? rp = null, int? qr = null, string? sm = null, long? sl = null);

    // the app's queue as Retro last took it (its revision): when the app's changes (Play next from a notification, Autoplay adding songs, an edit in
    // the app's Up next), Retro takes it again, in the app's order. Taking it never sends a different queue back (the app keeps its own when the song
    // playing is the same), so the two cannot chase each other.
    int? queueRev;

    // shuffle and repeat as they were last agreed with the app: a change on one side is sent to (or taken from) the other
    bool? agreedShuffle; int? agreedRepeat;

    void SyncModes(AppState s)
    {
        if (player is null || s.sh is not { } appSh || s.rp is not { } appRp) return;
        if (agreedShuffle is null) { agreedShuffle = appSh; agreedRepeat = appRp; }
        if (player.Shuffle != agreedShuffle || player.Repeat != agreedRepeat)
        {
            // changed here (an iPod's Shuffle or Repeat): the app takes it
            agreedShuffle = player.Shuffle; agreedRepeat = player.Repeat;
            Call("modes", (player.Shuffle ? "1" : "0") + "," + player.Repeat.ToString(CultureInfo.InvariantCulture));
            return;
        }
        // changed in the app (its player, the notification): Retro follows
        if (appSh != player.Shuffle) player.ToggleShuffle();
        for (var n = 0; n < 3 && player.Repeat != appRp; n++) player.CycleRepeat();
        agreedShuffle = player.Shuffle; agreedRepeat = player.Repeat;
    }

    // the sleep timer as last agreed with the app, which is the one that stops the music (this page may sleep itself): its kind, and when it ends
    SleepMode? agreedSleep; DateTime? agreedEnds;
    static readonly (string Name, SleepMode Mode)[] Sleeps = [("off", SleepMode.Off), ("min", SleepMode.Minutes), ("song", SleepMode.EndOfTrack), ("album", SleepMode.EndOfAlbum)];

    async Task SyncSleep(AppState s)
    {
        if (player is null || s.sm is not { } sm || Array.FindIndex(Sleeps, x => x.Name == sm) is not (>= 0 and var at)) return;
        var app = Sleeps[at].Mode;
        if (agreedSleep is { } had && (player.SleepMode != had || player.SleepEndsUtc != agreedEnds))
        {
            // set on an iPod: the app's timer
            agreedSleep = player.SleepMode; agreedEnds = player.SleepEndsUtc;
            Call("sleep", player.SleepMode == SleepMode.Minutes ? Math.Max(1, (int)Math.Round((player.SleepRemainingMs() ?? 0) / 60_000.0)).ToString(CultureInfo.InvariantCulture) : Sleeps.First(x => x.Mode == player.SleepMode).Name);
            return;
        }
        // set, made longer or run out in the app: Retro follows (a second or two apart is the same timer)
        if (app != player.SleepMode || app == SleepMode.Minutes && Math.Abs((player.SleepRemainingMs() ?? 0) - (s.sl ?? 0)) > 3000) await player.FollowSleepAsync(app, s.sl ?? 0);
        agreedSleep = player.SleepMode; agreedEnds = player.SleepEndsUtc;
    }

    async Task Sync()
    {
        if (player is null || session is null) return;
        var json = Call("state", adopted ? "" : "queue");
        if (json.Length == 0) return;
        var s = JsonSerializer.Deserialize<AppState>(json);
        if (s is null) return;
        if (adopted && s.qr is { } qr && queueRev is { } had && qr != had && player.Current?.Path == s.p) { adopted = false; queueRev = qr; return; }
        if (!adopted)
        {
            adopted = true; queueRev = s.qr;
            // the song the app plays (or left paused) and its queue: Retro carries on from there
            if (s.q is { Length: > 0 } q)
            {
                var tracks = q.Select(session.FindByPath).ToList();
                var idx = Math.Clamp(s.i, 0, q.Length - 1);
                var list = tracks.OfType<Track>().ToList();
                var at = tracks.Take(idx).Count(t => t is not null);
                if (list.Count > 0) await player.AdoptAsync(list, Math.Clamp(at, 0, list.Count - 1), s.pos, !s.pl);
            }
        }
        else if (s.p is { } path && player.Current?.Path != path)
        {
            // the app moved on (a song ended, or Next on the notification): follow it
            var idx = player.Queue.FindIndex(t => t.Path == path);
            if (idx >= 0) await player.SkipTo(idx);
            else { adopted = false; return; }
        }
        SyncModes(s);
        await SyncSleep(s);
        if (player.Current is null) return;
        player.OnTime(s.pos / 1000.0, s.dur / 1000.0);
        if (player.Playing != s.pl) player.OnState(s.pl);
    }

    public Task LoadAsync(DotNetObjectReference<PlayerState> p, Track track, string url, string title, string artist, string album, string? art, bool autoplay, double durationSecs, double startAt, string? nextUrl)
    {
        var pl = p.Value;
        // the queue in the order it will play, and the chosen song's place in it
        var seq = pl.PlayOrder.Count == pl.Queue.Count ? pl.PlayOrder.Select(i => pl.Queue[i]).ToList() : pl.Queue;
        var at = seq.FindIndex(t => t.Path == track.Path);
        Call("load", JsonSerializer.Serialize(new { q = seq.Select(t => t.Path), i = Math.Max(0, at), play = autoplay, ms = (long)(startAt * 1000) }));
        return Task.CompletedTask;
    }

    public Task ToggleAsync() { Call("toggle"); return Task.CompletedTask; }
    public Task PlayAsync() { Call("play"); return Task.CompletedTask; }
    public Task PauseAsync() { Call("pause"); return Task.CompletedTask; }
    public Task SeekAsync(double seconds) { Call("seek", ((long)(seconds * 1000)).ToString(CultureInfo.InvariantCulture)); return Task.CompletedTask; }
    public Task<bool> ReadyAsync() => Task.FromResult(Call("ready") == "1");
    public Task<double> VolumeAsync(double? volume)
    {
        var r = Call("volume", volume is { } v ? Math.Clamp(v, 0, 1).ToString(CultureInfo.InvariantCulture) : "");
        return Task.FromResult(double.TryParse(r, CultureInfo.InvariantCulture, out var x) ? x : 1);
    }
    public Task RateAsync(double speed) { Call("speed", speed.ToString(CultureInfo.InvariantCulture)); return Task.CompletedTask; }
    // the app evens out volume, fades between songs and runs its sleep timer itself (its own settings)
    public Task LoudAsync(double factor) => Task.CompletedTask;
    public Task CrossfadeAsync(int seconds, bool fadeIn, bool fadeOut) => Task.CompletedTask;
    public Task FadeAsync(double gain) => Task.CompletedTask;
    public Task StopAsync() { Call("pause"); return Task.CompletedTask; }
    // no DJ in Retro inside the app: the app's own player has its own DJ
    public Task DjPreloadAsync(string url) => Task.CompletedTask;
    public Task DjPlayAsync(string url, string text, bool backup, int clipAtMs, int songDelayMs) => Task.CompletedTask;
    public Task<int?> DjClipMsAsync(string url) => Task.FromResult<int?>(null);
    public Task DjSayAsync(string text) => Task.CompletedTask;
    public Task DjStopAsync() => Task.CompletedTask;
}
