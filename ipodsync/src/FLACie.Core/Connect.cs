using System.Net.WebSockets;
using System.Text;
using System.Text.Json.Nodes;

namespace FLACie.Core;

/// <summary>Another session of this user (or this one, <see cref="IsSelf"/>) and what it plays.</summary>
public sealed record ConnectSession(string Id, string Device, string Client, string User, bool IsSelf, bool Controllable,
    string? ItemId, string Title, string Artist, long PositionMs, long DurationMs, bool Paused, IReadOnlyList<string> Queue, string? ArtKey = null, string? DeviceId = null, DateTime? LastSeen = null);

/// <summary>
/// Connect, like Spotify Connect, on Jellyfin's own session API (the same calls as the Android app): this player reports
/// what it plays, accepts remote commands over Jellyfin's WebSocket, and can list, control, take over from and send to the
/// user's other sessions. Only songs Jellyfin has can travel; Jams (SyncPlay) listen on the same socket via <see cref="Message"/>.
/// </summary>
public sealed class Connect : IDisposable
{
    readonly JellyfinClient jf;
    readonly UserSession user;
    JellyfinAccount Account => user.Jellyfin!;
    CancellationTokenSource? cts;
    ClientWebSocket? ws;
    Timer? ticker;
    IPlayerHost? host;
    string? reportedItem;
    bool? lastPaused;
    long lastProgressAt, lastPosMs;
    /// <summary>The queue Jellyfin was told last: it keeps it, so it is sent again only when it changed (3y8).</summary>
    string? toldQueue;

    public bool Connected { get; private set; }
    public IReadOnlyList<ConnectSession> Sessions { get; private set; } = [];
    /// <summary>When <see cref="Sessions"/> was read, so a playing session's position can be carried forward between reads.</summary>
    public DateTime SessionsAsOf { get; private set; } = DateTime.UtcNow;
    public event Action? Changed;
    /// <summary>Every WebSocket message (MessageType, Data); Jams read SyncPlay from here.</summary>
    public event Action<string, JsonNode?>? Message;

    public Connect(JellyfinClient jf, UserSession user) { this.jf = jf; this.user = user; Interlocked.Increment(ref alive); }

    // once a minute in the server log: how many links to Jellyfin are open and what came down them (FLACie Web and Jellyfin used 1.5 cores
    // each with nothing playing; owner, 5 Nov). Remove once that is found.
    static int alive, open;
    static readonly System.Collections.Concurrent.ConcurrentDictionary<string, int> seen = new();
    static readonly Timer census = new(_ =>
    {
        var counts = string.Join(", ", seen.Select(kv => $"{kv.Key} {kv.Value}").OrderBy(x => x, StringComparer.Ordinal));
        seen.Clear();
        Console.WriteLine($"connect census: {Volatile.Read(ref alive)} alive, {Volatile.Read(ref open)} open; last minute: {(counts.Length > 0 ? counts : "nothing")}");
    }, null, 60_000, 60_000);

    public bool Available => user.Jellyfin is not null;
    public JellyfinClient Client => jf;
    public UserSession User => user;

    /// <summary>Another page answers for this account now (a reload, the playing tab closed).</summary>
    public event Action<IPlayerHost>? HostTaken;
    /// <summary>The live line to Jellyfin is open, the first time and after every break.</summary>
    public event Action? Linked;
    readonly List<IPlayerHost> pages = [];   // every page open on the account, in the order they came

    /// <summary>A page is open: it answers for this account when no other does, or the one that did has lost its line.</summary>
    public void Offer(IPlayerHost page)
    {
        lock (pages) if (!pages.Contains(page)) pages.Add(page);
        if (Host is null or { Away: true }) Host = page;
    }

    /// <summary>A page is gone: another one still open answers from now on (the newest), so music sent here still plays.</summary>
    public void Withdraw(IPlayerHost page)
    {
        IPlayerHost? next;
        lock (pages) { pages.Remove(page); next = pages.LastOrDefault(p => !p.Away); }
        if (ReferenceEquals(Host, page)) Host = next;
    }

    /// <summary>A song starts on this page: it is the player now. A song it reached by itself, one ending after another, takes nothing from another page that
    /// plays or is in a Jam (23 Dec): with two tabs open, the Jam started in the one went to the other as soon as that one's song ended, and fell silent.</summary>
    public void PlaysOn(IPlayerHost page, bool byItself)
    {
        if (byItself && Host is { Away: false } now && (now.Playing || now.Interceptor is not null)) return;
        Host = page;
    }

    /// <summary>The player this account's remote commands drive (the tab that last played something).</summary>
    public IPlayerHost? Host
    {
        get => host;
        set
        {
            if (ReferenceEquals(host, value)) return;
            if (host is not null) host.Changed -= OnHostChanged;
            host = value;
            if (host is not null) host.Changed += OnHostChanged;
            OnHostChanged();
            if (host is not null) HostTaken?.Invoke(host);
        }
    }

    public void Start()
    {
        if (!Available || cts is not null) return;
        cts = new CancellationTokenSource();
        var ct = cts.Token;
        _ = Task.Run(() => Loop(ct));
        ticker = new Timer(_ => Report(true), null, 10_000, 10_000);
    }

    public void Stop() { cts?.Cancel(); cts = null; ticker?.Dispose(); ticker = null; try { ws?.Abort(); } catch { } SetConnected(false); Sessions = []; reportedItem = null; }
    public void Dispose() { var first = !disposed; if (first) { disposed = true; Interlocked.Decrement(ref alive); } Stop(); if (first) Closed?.Invoke(); }
    /// <summary>This link is over for good (signed out).</summary>
    public event Action? Closed;
    bool disposed;

    void SetConnected(bool c) { if (Connected == c) return; Connected = c; Changed?.Invoke(); }

    // ---- the live connection ----

    async Task Loop(CancellationToken ct)
    {
        var failures = 0;
        while (!ct.IsCancellationRequested)
        {
            var wasConnected = false;
            try
            {
                using var sock = new ClientWebSocket();
                ws = sock;
                await sock.ConnectAsync(jf.SocketUri(Account), ct);
                await PostSafe("/Sessions/Capabilities/Full", new JsonObject
                {
                    ["PlayableMediaTypes"] = new JsonArray("Audio"),
                    ["SupportedCommands"] = new JsonArray("SetVolume", "Mute", "Unmute", "DisplayMessage", "PlayState", "Play", "PlayNext", "PlayMediaSource"),
                    ["SupportsMediaControl"] = true, ["SupportsPersistentIdentifier"] = true,
                });
                Interlocked.Increment(ref open);
                reportedItem = null; SetConnected(true); wasConnected = true; Report(false); _ = LoadSessionsAsync(); Linked?.Invoke();
                var buf = new byte[16 * 1024];
                while (sock.State == WebSocketState.Open && !ct.IsCancellationRequested)
                {
                    var sb = new StringBuilder();
                    WebSocketReceiveResult r;
                    do { r = await sock.ReceiveAsync(buf, ct); if (r.MessageType == WebSocketMessageType.Close) break; sb.Append(Encoding.UTF8.GetString(buf, 0, r.Count)); } while (!r.EndOfMessage);
                    if (r.MessageType == WebSocketMessageType.Close) break;
                    var text = sb.ToString();
                    _ = Task.Run(() => OnMessage(text, sock));
                }
            }
            catch (OperationCanceledException) { }
            catch (Exception) { }
            if (wasConnected) Interlocked.Decrement(ref open);
            keepAlive?.Dispose(); keepAlive = null;
            SetConnected(false); ws = null;
            // a Jellyfin that is down is not asked every 5 seconds for ever: 5 s, 10 s, 20 s ... up to a minute, and back to 5 s after a connection that worked
            failures = wasConnected ? 0 : Math.Min(failures + 1, 4);
            try { await Task.Delay(TimeSpan.FromSeconds(Math.Min(60, 5 * Math.Pow(2, Math.Max(0, failures - 1)))), ct); } catch (OperationCanceledException) { }
        }
    }

    Timer? keepAlive;

    /// <summary>How often to send Jellyfin a KeepAlive: half the interval its ForceKeepAlive gives (30 s when none), at least every 5 s; null for any other
    /// message, Jellyfin's own KeepAlive included (answering those made an endless ping-pong; owner, 5 Nov).</summary>
    public static TimeSpan? KeepAliveEvery(string type, JsonNode? data)
    {
        if (type != "ForceKeepAlive") return null;
        var seconds = 30;
        try { if (data is JsonValue v && v.TryGetValue<int>(out var n) && n > 0) seconds = n; } catch { }
        return TimeSpan.FromSeconds(Math.Max(5, seconds / 2));
    }

    async Task OnMessage(string text, ClientWebSocket sock)
    {
        JsonNode? m; try { m = JsonNode.Parse(text); } catch { return; }
        var type = m?["MessageType"]?.GetValue<string>() ?? ""; var data = m?["Data"];
        seen.AddOrUpdate(type, 1, (_, n) => n + 1); _ = census;
        try
        {
            switch (type)
            {
                case "ForceKeepAlive":
                    // send our own KeepAlive on a timer; Jellyfin's KeepAlive (its answer to ours) is never answered back
                    if (KeepAliveEvery(type, data) is { } every)
                    {
                        keepAlive?.Dispose();
                        keepAlive = new Timer(_ => { try { _ = sock.SendAsync(Encoding.UTF8.GetBytes("""{"MessageType":"KeepAlive"}"""), WebSocketMessageType.Text, true, CancellationToken.None); } catch { } }, null, TimeSpan.Zero, every);
                    }
                    break;
                case "Playstate": await OnPlaystate(data); break;
                case "Play": await OnPlay(data); break;
                case "Sessions": _ = LoadSessionsAsync(); break;
            }
            Message?.Invoke(type, data);
        }
        catch (Exception) { }
    }

    async Task OnPlaystate(JsonNode? d)
    {
        if (host is not { } p) return;
        switch (d?["Command"]?.GetValue<string>())
        {
            case "PlayPause": await p.ToggleAsync(); break;
            case "Pause": case "Stop": await p.PauseAsync(); break;
            case "Unpause": await p.ResumeAsync(); break;
            case "NextTrack": await p.NextAsync(); break;
            case "PreviousTrack": await p.PrevAsync(); break;
            case "Seek": await p.SeekRawAsync((d["SeekPositionTicks"]?.GetValue<long>() ?? 0) / 10_000); break;
        }
    }

    async Task OnPlay(JsonNode? d)
    {
        if (host is not { } p || d?["ItemIds"] is not JsonArray arr) return;
        var tracks = (await ResolveManyAsync(arr.Where(i => i is not null).Select(i => i!.GetValue<string>()))).Select(x => x.Track).ToList();
        if (tracks.Count == 0) return;
        switch (d["PlayCommand"]?.GetValue<string>())
        {
            case "PlayNext": p.Together(() => { foreach (var t in Enumerable.Reverse(tracks)) p.AddNext(t); }); break;
            case "PlayLast": p.Together(() => { foreach (var t in tracks) p.AddLast(t); }); break;
            default: await p.PlayFromAsync(tracks, Math.Clamp(d["StartIndex"]?.GetValue<int>() ?? 0, 0, tracks.Count - 1), (d["StartPositionTicks"]?.GetValue<long>() ?? 0) / 10_000, false); break;
        }
    }

    /// <summary>Resolves many songs at once (a dozen at a time) and keeps their order; ones that can't be found are left out.</summary>
    public async Task<List<(string Id, Track Track)>> ResolveManyAsync(IEnumerable<string> ids)
    {
        using var gate = new SemaphoreSlim(12);
        var all = await Task.WhenAll(ids.Select(async id =>
        {
            await gate.WaitAsync();
            try { return (Id: id, Track: await ResolveAsync(id)); } finally { gate.Release(); }
        }));
        return all.Where(x => x.Track is not null).Select(x => (x.Id, x.Track!)).ToList();
    }

    /// <summary>A Jellyfin song from this library, or fetched by id and remembered so it can be streamed.</summary>
    public async Task<Track?> ResolveAsync(string id)
    {
        if (user.Library.ByJellyfinId(id) is { } t) return t;
        var path = Account.Server + "/Audio/" + id + "/stream?static=true";
        if (user.Extra.TryGetValue(path, out var known)) return known;
        var fetched = await jf.TrackAsync(Account, id);
        if (fetched is not null) user.Extra[fetched.Path] = fetched;
        return fetched;
    }

    // ---- reporting what this player plays ----

    void OnHostChanged() => Report(false);

    void Report(bool tick)
    {
        var p = host;
        // plain requests: they go on while the live link is down (a weak signal), so other devices still see what plays here (3k1)
        if (!Handover.ShouldReport(cts is not null, Connected)) return;
        var id = p?.Current?.JellyfinId;
        var paused = p is null || !p.Playing;
        var now = Environment.TickCount64;
        JsonObject? body = null; string? path = null; var queue = false;
        lock (this)
        {
            if (id is null) { if (reportedItem is { } old) { reportedItem = null; path = "/Sessions/Playing/Stopped"; body = new JsonObject { ["ItemId"] = old }; } }
            else if (id != reportedItem) { reportedItem = id; lastPaused = paused; lastProgressAt = now; lastPosMs = p!.PositionMs; path = "/Sessions/Playing"; toldQueue = null; body = PlayState(p!, id, paused, ref toldQueue, out queue); }
            else if (paused != lastPaused || (tick && !paused && now - lastProgressAt >= 9_000) || Math.Abs(p!.PositionMs - (lastPosMs + (lastPaused == true ? 0 : now - lastProgressAt))) > 3_000)
            {
                lastPaused = paused; lastProgressAt = now; lastPosMs = p!.PositionMs; path = "/Sessions/Playing/Progress";
                body = PlayState(p!, id, paused, ref toldQueue, out queue); body["EventName"] = tick ? "TimeUpdate" : paused ? "Pause" : "Unpause";
            }
        }
        if (path is not null) _ = TellAsync(path, body, queue);
    }
    /// <summary>A queue that never got there goes along with the next report.</summary>
    async Task TellAsync(string path, JsonObject? body, bool queue) { if (!await PostSafe(path, body) && queue) lock (this) toldQueue = null; }

    static JsonObject PlayState(IPlayerHost p, string itemId, bool paused, ref string? told, out bool queue)
    {
        // the queue travels as Jellyfin ids, so another device can take over the whole thing
        // a window around the song playing: a 5,000-song shuffle must not be cut at its first 200 songs and lose the current one
        var all = p.Queue.Select(t => t.JellyfinId).OfType<string>().ToList();
        var q = all.Skip(Math.Max(0, all.IndexOf(itemId) - 20)).Take(200).ToList();
        // Jellyfin looks up every song of a queue it is sent, and does that again each second until the next report: only a changed one goes along (3y8, 23 Dec)
        var mark = string.Join(',', q); queue = mark != told; told = mark;
        var o = new JsonObject
        {
            ["ItemId"] = itemId, ["PositionTicks"] = p.PositionMs * 10_000, ["IsPaused"] = paused, ["CanSeek"] = true, ["PlayMethod"] = "DirectPlay",
            ["RepeatMode"] = p.Repeat switch { 1 => "RepeatAll", 2 => "RepeatOne", _ => "RepeatNone" },
            ["PlaylistItemId"] = "q" + Math.Max(0, q.IndexOf(itemId)),
        };
        if (!queue) return o;
        var items = new JsonArray(); for (var i = 0; i < q.Count; i++) items.Add(new JsonObject { ["Id"] = q[i], ["PlaylistItemId"] = "q" + i });
        o["NowPlayingQueue"] = items; return o;
    }

    /// <summary>Whether what a session plays is a song (Jellyfin's Audio), not a film, an episode or a video.</summary>
    public static bool IsMusic(JsonNode? item) => item is not null &&
        (string.Equals(item["MediaType"]?.GetValue<string>(), "Audio", StringComparison.OrdinalIgnoreCase) || string.Equals(item["Type"]?.GetValue<string>(), "Audio", StringComparison.OrdinalIgnoreCase));

    // ---- the user's sessions ----

    DateTime lastSessionsAt = DateTime.MinValue;
    /// <summary>For pollers (the device pickers, several tabs of one user): reads the sessions unless they were read a moment ago, so two tabs cost Jellyfin one request.</summary>
    public Task RefreshSessionsAsync() => DateTime.UtcNow - lastSessionsAt < TimeSpan.FromMilliseconds(1500) ? Task.CompletedTask : LoadSessionsAsync();

    public async Task LoadSessionsAsync()
    {
        if (!Available) return;
        seen.AddOrUpdate("(sessions read)", 1, (_, n) => n + 1);
        JsonArray? arr;
        try { arr = await jf.GetAsync(Account, $"/Sessions?ControllableByUserId={Account.UserId}&ActiveWithinSeconds=600") as JsonArray; } catch { NoWord(); return; }
        if (arr is null) return;
        if (Environment.GetEnvironmentVariable("FLACIE_DEBUG") == "1") Console.WriteLine("SESSIONS " + arr.ToJsonString());
        var list = new List<ConnectSession>();
        foreach (var o in arr.OfType<JsonObject>())
        {
            // only this account's own devices: an administrator's token is shown everyone's sessions, and other people's playing must not look like
            // this account's (who is playing what, for everyone, is on the dashboard)
            if (!string.Equals(o["UserId"]?.GetValue<string>(), Account.UserId, StringComparison.OrdinalIgnoreCase)) continue;
            // only music counts as playing there: a film in Jellyfin's own player showed as "Listening on Chrome" (owner, 21 Dec, 3m5)
            var np = IsMusic(o["NowPlayingItem"]) ? o["NowPlayingItem"] : null; var ps = o["PlayState"];
            var q = (o["NowPlayingQueue"] as JsonArray)?.Select(x => x?["Id"]?.GetValue<string>() ?? "").ToList() ?? [];
            list.Add(new ConnectSession(
                o["Id"]?.GetValue<string>() ?? "", o["DeviceName"]?.GetValue<string>() ?? "", o["Client"]?.GetValue<string>() ?? "", o["UserName"]?.GetValue<string>() ?? "",
                o["DeviceId"]?.GetValue<string>() == jf.DeviceId, o["SupportsRemoteControl"]?.GetValue<bool>() == true,
                np?["Id"]?.GetValue<string>(), np?["Name"]?.GetValue<string>() ?? "",
                (np?["Artists"] as JsonArray)?.FirstOrDefault()?.GetValue<string>() ?? np?["AlbumArtist"]?.GetValue<string>() ?? "",
                (ps?["PositionTicks"]?.GetValue<long>() ?? 0) / 10_000, (np?["RunTimeTicks"]?.GetValue<long>() ?? 0) / 10_000, ps?["IsPaused"]?.GetValue<bool>() ?? true, q,
                JellyfinClient.ItemArtKey(np), o["DeviceId"]?.GetValue<string>(),
                // when the device last spoke to Jellyfin: the Devices page's "last seen"
                DateTime.TryParse(o["LastActivityDate"]?.GetValue<string>(), null, System.Globalization.DateTimeStyles.AdjustToUniversal | System.Globalization.DateTimeStyles.AssumeUniversal, out var seen) ? seen : null));
        }
        var (before, asOf) = (Sessions, SessionsAsOf);
        var now = DateTime.UtcNow;
        // a device just told something from here: an older report of it does not undo what is shown (3k1)
        if (hold is { } h && now < h.Until && before.FirstOrDefault(x => x.Id == h.Id) is { } shown)
        {
            var at = shown with { PositionMs = Handover.StartAt(shown.PositionMs, shown.Paused, Ms(asOf), Ms(now), shown.DurationMs) };
            list = list.Select(x => x.Id == h.Id ? Handover.Held(at, x) : x).ToList();
        }
        SessionsAsOf = lastSessionsAt = now;
        Sessions = list.OrderBy(s => !s.IsSelf).ThenBy(s => s.ItemId is null).ThenBy(s => s.Device).ToList();
        if (!first && Same(before, Sessions, SessionsAsOf - asOf)) return;
        first = false;
        Changed?.Invoke();
    }
    bool first = true;

    /// <summary>Whether a new reading of the devices says nothing new: the same devices on the same songs, each about where it would be by now. Everything on
    /// a page draws itself again on <see cref="Changed"/>, and the devices are read every four seconds while a page is open: a page of songs was sent to the
    /// browser again each time.</summary>
    public static bool Same(IReadOnlyList<ConnectSession> a, IReadOnlyList<ConnectSession> b, TimeSpan between)
    {
        if (a.Count != b.Count) return false;
        for (var i = 0; i < a.Count; i++)
        {
            var (x, y) = (a[i], b[i]);
            if (x with { PositionMs = 0, LastSeen = null, Queue = [] } != y with { PositionMs = 0, LastSeen = null, Queue = [] } || !x.Queue.SequenceEqual(y.Queue)) return false;
            // (this player's own place is on its own clock; the others report every few seconds, so a few seconds out is no news, and a seek is)
            if (!x.IsSelf && y.ItemId is not null && Math.Abs(y.PositionMs - x.PositionMs - (x.Paused ? 0 : between.TotalMilliseconds)) > 12_000) return false;
        }
        return true;
    }

    /// <summary>"PlayPause", "Pause", "Unpause", "NextTrack", "PreviousTrack", "Stop".</summary>
    /// <returns>False when it never got there.</returns>
    public async Task<bool> CommandAsync(ConnectSession s, string cmd)
    {
        var was = Sessions.FirstOrDefault(x => x.Id == s.Id) ?? s;
        var turns = cmd == "PlayPause"; var mine = 0;
        // play and pause show at the press: a button that waits a second for the server feels broken (3k1), and it stays so until the server took it, however slow the line
        if (turns)
        {
            mine = ++press; hold = (s.Id, DateTime.UtcNow.AddSeconds(30));
            PausedHere = was.Paused ? null : (s.Id, Sessions.Where(x => !x.IsSelf && x.Id != s.Id && x.ItemId is not null && !x.Paused).Select(x => x.Id).ToHashSet());
            Show(was, !was.Paused);
        }
        // said as what is wanted, not as "the other way round": a second press on a slow line undid the first (24 Dec)
        var told = await PostSafe($"/Sessions/{s.Id}/Playing/{(turns ? Handover.Wanted(was.Paused) : cmd)}", null);
        if (turns && mine != press) return told;   // pressed again meanwhile: that press says what is shown
        if (turns) hold = told ? (s.Id, DateTime.UtcNow.AddSeconds(2.5)) : null;
        if (!told) { if (turns) { PausedHere = null; Show(Sessions.FirstOrDefault(x => x.Id == s.Id) ?? was, was.Paused); } return false; }
        // read again until the device has said what it plays now, three times at most
        foreach (var wait in (int[])[500, 900, 1600])
        {
            await Task.Delay(wait); await LoadSessionsAsync();
            if (cmd is not ("NextTrack" or "PreviousTrack") || Sessions.FirstOrDefault(x => x.Id == s.Id)?.ItemId != was.ItemId) break;
        }
        return true;
    }

    /// <summary>The device just told something from here, and until when what it was told counts for more than an older report of it.</summary>
    (string Id, DateTime Until)? hold;
    int press;
    /// <summary>The device paused from here and the ones that played beside it then: those do not take its strip away (24 Dec).</summary>
    public (string Id, IReadOnlySet<string> Beside)? PausedHere { get; private set; }
    static long Ms(DateTime t) => new DateTimeOffset(t).ToUnixTimeMilliseconds();
    void Show(ConnectSession s, bool paused)
    {
        var (asOf, now) = (Ms(SessionsAsOf), Ms(DateTime.UtcNow));
        var at = Handover.StartAt(s.PositionMs, s.Paused, asOf, now, s.DurationMs);
        // (a playing song's place is counted on from the last reading of all devices)
        Sessions = Sessions.Select(x => x.Id == s.Id ? s with { Paused = paused, PositionMs = paused ? at : at - Math.Max(0, now - asOf) } : x).ToList();
        Changed?.Invoke();
    }

    /// <summary>Jellyfin gave no word: after half a minute nobody knows whether another device still plays, so its strip goes; the device stays in the list (3k1).</summary>
    void NoWord()
    {
        if (DateTime.UtcNow - lastSessionsAt < Handover.Known || !Sessions.Any(s => !s.IsSelf && s.ItemId is not null)) return;
        Sessions = Handover.Unknown(Sessions); Changed?.Invoke();
    }

    public Task SeekAsync(ConnectSession s, long ms) => PostSafe($"/Sessions/{s.Id}/Playing/Seek?SeekPositionTicks={ms * 10_000}", null);

    /// <summary>Continues <paramref name="s"/>'s queue here from the same second, and stops it there.</summary>
    /// <returns>What to tell the listener, or null when all went well.</returns>
    /// <param name="slow">Called when finding the songs takes over half a second, so the press is not left without an answer.</param>
    public async Task<string?> TakeOverAsync(ConnectSession s, Action? slow = null)
    {
        if (host is not { } p) return null;
        // a second press while the songs are being found is the same wish, not another one
        if (Interlocked.Exchange(ref taking, 1) == 1) return null;
        try { return await TakeAsync(p, s, slow); } finally { Volatile.Write(ref taking, 0); }
    }
    int taking;

    async Task<string?> TakeAsync(IPlayerHost p, ConnectSession s, Action? slow)
    {
        // the reading of now: the button was drawn from an older one, and the time since would be counted from the newest (it began up to 4 s behind)
        var asOf = SessionsAsOf;
        if (Sessions.FirstOrDefault(x => x.Id == s.Id && x.ItemId == s.ItemId) is { } read) s = read;
        var ids = s.Queue.Count > 0 ? s.Queue.ToList() : s.ItemId is { } one ? [one] : [];
        if (s.ItemId is { } now && !ids.Contains(now)) ids.Insert(0, now);
        var began = DateTime.UtcNow; var finding = ResolveManyAsync(ids);
        if (slow is not null && await Task.WhenAny(finding, Task.Delay(500)) != finding) slow();
        var resolved = await finding; var tracks = resolved.Select(x => x.Track).ToList(); var kept = resolved.Select(x => x.Id).ToList();
        if (tracks.Count == 0 && !await AnswersAsync()) return $"Couldn’t reach your music server, so {s.Device} keeps playing";
        if (tracks.Count == 0) return $"“{s.Title}” isn't in this library, so it can't play here";
        // the other device may have gone to its next song meanwhile: the old one began here again at its last second (24 Dec). Asked again only when that can be
        if (DateTime.UtcNow - began > TimeSpan.FromSeconds(1) || s.DurationMs > 0 && Handover.StartAt(s.PositionMs, s.Paused, Ms(asOf), Ms(DateTime.UtcNow), s.DurationMs) >= s.DurationMs)
            await Task.WhenAny(LoadSessionsAsync(), Task.Delay(1500));
        var latest = Handover.NowThere(s, Sessions.FirstOrDefault(x => x.Id == s.Id), kept);
        if (!ReferenceEquals(latest, s)) { s = latest; asOf = SessionsAsOf; }
        var idx = Handover.Place(ids, kept, s.ItemId ?? "");
        // (no answer about the very song that plays: another one began in its place, and the music there was stopped, 24 Dec)
        if (kept[idx] != s.ItemId && !await AnswersAsync()) return $"Couldn’t reach your music server, so {s.Device} keeps playing";
        // where the other device is now, not where it was at its last report, nor before finding the songs took its time (3k1: "10s behind")
        var at = Handover.StartAt(s.PositionMs, s.Paused, Ms(asOf), DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(), s.DurationMs);
        await p.PlayFromAsync(tracks, idx, kept[idx] == s.ItemId ? at : 0, false);
        // asked again when it did not get through, or both would play on (as the phone does)
        var stopped = false;
        foreach (var wait in (int[])[500, 1500, 4000, 0]) { if (stopped = await PostSafe($"/Sessions/{s.Id}/Playing/Stop", null)) break; await Task.Delay(wait); }
        if (!stopped) return $"Couldn’t reach {s.Device}. It may still be playing there.";
        await Task.Delay(800); await LoadSessionsAsync();
        return kept[idx] == s.ItemId ? null : $"“{s.Title}” isn't in this library, so another song of that queue plays";
    }

    /// <summary>Sends what plays here to <paramref name="s"/> (same song, same second) and pauses it here. False when it could not be sent: it plays on here.</summary>
    public async Task<bool> SendToAsync(ConnectSession s)
    {
        if (host is not { } p || p.Current?.JellyfinId is not { } cur) return false;
        var every = p.Queue.Select(t => t.JellyfinId).OfType<string>().ToList();
        // the ids travel in the URL: a window around the current song, not a whole shuffled library
        var ids = every.Skip(Math.Max(0, every.IndexOf(cur) - 5)).Take(100).ToList();
        var sent = await PostSafe($"/Sessions/{s.Id}/Playing?PlayCommand=PlayNow&ItemIds={string.Join(",", ids)}&StartIndex={Math.Max(0, ids.IndexOf(cur))}&StartPositionTicks={p.PositionMs * 10_000}", null);
        if (sent) { await p.PauseAsync(); await Task.Delay(1200); }
        await LoadSessionsAsync();
        return sent;
    }

    async Task<bool> AnswersAsync() { try { await jf.GetAsync(Account, "/Users/Me"); return true; } catch { return false; } }

    /// <summary>True when Jellyfin took it.</summary>
    public async Task<bool> PostSafe(string path, JsonNode? body) { try { await jf.PostAsync(Account, path, body); return true; } catch { return false; } }
}

/// <summary>The cover for another device's song: the one this library shows for that Jellyfin item, else Jellyfin's own picture (owner, 13 Dec, 1b3: one cover per song).</summary>
public static class ConnectCover
{
    public static string? For(ConnectSession s, Library lib) => s.ItemId is { Length: > 0 } id && lib.ByJellyfinId(id) is { } t ? Art.KeyFor(t) : s.ArtKey;
}

/// <summary>Taking the music over from another device (owner, 20 Dec, 3k1: "…"). The phone's
/// Handover has the same rules.</summary>
public static class Handover
{
    /// <summary>Where the song <paramref name="item"/> of a queue is among those found here; when it isn't, the one that came after it (else the last). -1: none found.</summary>
    public static int Place(IReadOnlyList<string> ids, IReadOnlyList<string> found, string item)
    {
        if (found.Count == 0) return -1;
        for (var i = 0; i < found.Count; i++) if (found[i] == item) return i;
        var here = found.ToHashSet();
        return Math.Min(ids.TakeWhile(x => x != item).Count(here.Contains), found.Count - 1);
    }

    /// <summary>What a press on play or pause asks for.</summary>
    public static string Wanted(bool paused) => paused ? "Unpause" : "Pause";

    /// <summary>The device as it is when its songs have been found: on the next song it is that one that goes on here, when it was found too.</summary>
    public static ConnectSession NowThere(ConnectSession pressed, ConnectSession? latest, IReadOnlyCollection<string> found) =>
        latest?.ItemId is { } now && (now == pressed.ItemId || found.Contains(now)) ? latest : pressed;

    /// <summary>Where the other device is now: its last reported second plus the time since, unless paused; never past the song's end.</summary>
    public static long StartAt(long posMs, bool paused, long asOfMs, long nowMs, long durationMs)
    {
        var at = posMs + (paused ? 0 : Math.Max(0, nowMs - asOfMs));
        return durationMs > 0 ? Math.Min(at, durationMs) : at;
    }

    /// <summary>The device a moment of "Where you were" comes from, when it is playing right now: carrying on from there pauses it, so the music is in one place.</summary>
    public static ConnectSession? StillPlaying(IReadOnlyList<ConnectSession> sessions, string? deviceId) =>
        deviceId is null ? null : sessions.FirstOrDefault(s => !s.IsSelf && s.ItemId is not null && !s.Paused && s.DeviceId == deviceId);

    /// <summary>Where a moment carries on: where the device is now when it still plays that song and the moment is its newest, else the moment's own second.</summary>
    public static long CarryOnAt(long momentMs, string? momentItem, bool newest, ConnectSession? playing, long asOfMs, long nowMs) =>
        newest && playing is { } s && s.ItemId == momentItem ? StartAt(s.PositionMs, s.Paused, asOfMs, nowMs, s.DurationMs) : momentMs;

    /// <summary>How long the last word about another device counts when Jellyfin says nothing more.</summary>
    public static readonly TimeSpan Known = TimeSpan.FromSeconds(30);

    /// <summary>Just after a press: what is shown stays while the reading is still the old state of the same song. Both places are of the same moment.</summary>
    public static ConnectSession Held(ConnectSession shown, ConnectSession read) =>
        read.ItemId == shown.ItemId && (read.Paused != shown.Paused || Math.Abs(read.PositionMs - shown.PositionMs) > 5_000) ? shown : read;

    /// <summary>The devices when Jellyfin has been silent too long: still there, but nobody knows what they play.</summary>
    public static IReadOnlyList<ConnectSession> Unknown(IReadOnlyList<ConnectSession> all) =>
        all.Select(s => s.IsSelf ? s : s with { ItemId = null, Title = "", Artist = "", Paused = true, Queue = [], ArtKey = null }).ToList();

    /// <summary>A started player reports what it plays whether or not its live link is up: the reports are plain requests.</summary>
    public static bool ShouldReport(bool started, bool linkUp) => started;
}
