using System.Text.Json.Nodes;

namespace FLACie.Core;

public sealed record JamGroup(string Id, string Name, IReadOnlyList<string> People);

/// <summary>
/// Jams: listening together on Jellyfin's SyncPlay, same calls as the Android app. Everyone in the Jam hears the same song
/// at the same moment and anyone can play, pause, seek, skip or add to the queue. While in a Jam the player hands its
/// buttons to the group (<see cref="IPlayInterceptor"/>) and only plays what the group says, when it says. Only Jellyfin
/// songs can be shared. Jellyfin users need SyncPlay allowed (Dashboard > Users > the user > SyncPlay access).
/// </summary>
public sealed class Jam : IPlayInterceptor
{
    sealed record Entry(string ItemId, string PlaylistItemId);

    readonly Connect connect;
    readonly object gate = new();
    List<Entry> playlist = [];
    int playingIndex;
    bool playing;
    long leadMs = JamLead.Default;
    long offsetMs; // server clock minus this machine's clock, so "unpause at When" lands at the same instant everywhere
    CancellationTokenSource? clock, command;
    IPlayerHost? joinedHost;

    public IReadOnlyList<JamGroup> Groups { get; private set; } = [];
    public string? GroupId { get; private set; }
    public string GroupName { get; private set; } = "";
    public IReadOnlyList<string> People { get; private set; } = [];
    public string? Status { get; private set; }
    /// <summary>Asked to start a Jam, or to look for one, and no answer yet: the page's button says so and takes no second press.</summary>
    public bool Starting { get; private set; }
    public bool Looking { get; private set; }
    string? listProblem;   // what the last failed look said, so that one that works takes its own words away (the phone's JamStatus)
    public bool InJam => GroupId is not null;
    public event Action? Changed;
    /// <summary>A short message for the user ("Sam joined the Jam").</summary>
    public event Action<string>? Notice;

    public Jam(Connect connect) { this.connect = connect; connect.Message += OnMessage; connect.HostTaken += MoveTo; connect.Linked += BackInJam;
        connect.Closed += () => { if (InJam || joinedHost is not null) Left(); };   // signed out in a Jam: else its clock asked Jellyfin every minute for ever and the player's buttons stayed the group's
    }

    JellyfinAccount Account => connect.User.Jellyfin!;
    long ServerNow => DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() + Interlocked.Read(ref offsetMs);
    void SetStatus(string? s) { Status = s; Changed?.Invoke(); }

    // ---- joining ----

    public async Task LoadGroupsAsync()
    {
        if (Looking) return;
        Looking = true; Changed?.Invoke();
        try
        {
            var arr = await connect.Client.GetAsync(Account, "/SyncPlay/List") as JsonArray ?? [];
            Groups = arr.OfType<JsonObject>().Select(o => new JamGroup(o["GroupId"]?.GetValue<string>() ?? "", o["GroupName"]?.GetValue<string>() ?? "",
                (o["Participants"] as JsonArray)?.Select(x => x?.GetValue<string>() ?? "").ToList() ?? [])).ToList();
            if (Status == listProblem) Status = null;
            listProblem = null;
        }
        catch (Exception e) { Status = listProblem = Problem(e); }
        finally { Looking = false; Changed?.Invoke(); }
    }

    /// <summary>Starts a Jam with what plays here (if it's on Jellyfin), so the others hear it as soon as they join.</summary>
    public async Task StartAsync()
    {
        if (Starting) return;
        Starting = true; SetStatus(null);
        try { await StartOnce(); } finally { Starting = false; Changed?.Invoke(); }
    }

    async Task StartOnce()
    {
        // a group left over from an earlier try would make Jellyfin refuse a second one
        try { await Send("/SyncPlay/Leave", null); } catch { }
        try { await Send("/SyncPlay/New", new JsonObject { ["GroupName"] = $"{(Account.UserName.Length > 0 ? Account.UserName : "FLACie")}'s Jam" }); }
        catch (Exception e) { SetStatus(Problem(e)); return; }
        await Task.Delay(800);
        if (connect.Host is not { } p) return;
        var q = p.Queue.Select(t => t.JellyfinId).OfType<string>().ToList();
        if (q.Count == 0) return;
        var idx = Math.Max(0, q.IndexOf(p.Current?.JellyfinId ?? ""));
        try { await Send("/SyncPlay/SetNewQueue", new JsonObject { ["PlayingQueue"] = new JsonArray(q.Select(x => (JsonNode)x).ToArray()), ["PlayingItemPosition"] = idx, ["StartPositionTicks"] = p.PositionMs * 10_000 }); } catch { }
    }

    /// <summary>Asks to be let in; false when that could not be asked ([Status] says why).</summary>
    public async Task<bool> JoinAsync(JamGroup g)
    {
        Status = null;
        try { await Send("/SyncPlay/Join", new JsonObject { ["GroupId"] = g.Id }); return true; } catch (Exception e) { SetStatus(Problem(e)); return false; }
    }

    public async Task LeaveAsync() { try { await Send("/SyncPlay/Leave", null); } catch { } Left(); }

    /// <summary>The page the Jam played on was reloaded or closed, or another one took over: the Jam moves to the page that answers now. Joining the group one is
    /// already in makes Jellyfin tell its queue and place again, so the new page loads the song and falls in with the others.</summary>
    void MoveTo(IPlayerHost page)
    {
        if (GroupId is not { } id || joinedHost is null || ReferenceEquals(joinedHost, page)) return;
        var old = joinedHost;
        old.Interceptor = null; old.OnAutoAdvance = null; joinedHost = null;
        command?.Cancel();
        lock (gate) playlist = [];   // (nothing is loaded on the new page yet)
        _ = Task.Run(async () => { if (!old.Away) try { await old.PauseAsync(); } catch (Exception) { } await JoinAsync(new JamGroup(id, GroupName, People)); });
    }

    /// <summary>The line to Jellyfin broke and is back: what the group did meanwhile (a pause, another song) was not heard. Joining the group one is already in
    /// makes Jellyfin tell its queue and place again (22 Dec, 3h2); a Jam that ended meanwhile says so.</summary>
    void BackInJam()
    {
        if (GroupId is { } id && joinedHost is not null) _ = JoinAsync(new JamGroup(id, GroupName, People));
    }

    void Left()
    {
        GroupId = null; GroupName = ""; People = []; playlist = [];
        OnNow.Clear(connect.User.Id, "jam");
        if (joinedHost is { } h) { h.Interceptor = null; h.OnAutoAdvance = null; joinedHost = null; }
        clock?.Cancel(); command?.Cancel();
        Changed?.Invoke();
    }

    // ---- messages from the group ----

    void OnMessage(string type, JsonNode? d)
    {
        if (type == "SyncPlayGroupUpdate") OnGroupUpdate(d);
        else if (type == "SyncPlayCommand") OnCommand(d);
    }

    void OnGroupUpdate(JsonNode? d)
    {
        if (d is null) return;
        var data = d["Data"];
        switch (d["Type"]?.GetValue<string>())
        {
            case "GroupJoined":
                GroupId = d["GroupId"]?.GetValue<string>() ?? data?["GroupId"]?.GetValue<string>(); GroupName = data?["GroupName"]?.GetValue<string>() ?? "";
                People = (data?["Participants"] as JsonArray)?.Select(x => x?.GetValue<string>() ?? "").ToList() ?? [];
                if (GroupId is { } gid) OnNow.Set(connect.User.Id, "jam", gid, GroupName is { Length: > 0 } gn ? gn : "the Jam", DateTimeOffset.UtcNow.ToUnixTimeMilliseconds());
                if (connect.Host is { } h) { joinedHost = h; h.Interceptor = this; h.OnAutoAdvance = AutoAdvance; }
                SyncClock(); Status = null; Changed?.Invoke();
                break;
            case "UserJoined": if (data is JsonValue j1 && j1.TryGetValue<string>(out var n1) && n1.Length > 0) { People = People.Append(n1).Distinct().ToList(); Notice?.Invoke($"{n1} joined the Jam"); Changed?.Invoke(); } break;
            case "UserLeft": if (data is JsonValue j2 && j2.TryGetValue<string>(out var n2) && n2.Length > 0) { People = People.Where(x => x != n2).ToList(); Notice?.Invoke($"{n2} left the Jam"); Changed?.Invoke(); } break;
            case "GroupLeft": case "NotInGroup": Left(); break;
            // joined from an invite or a list a while old: said, else the page only showed "Start a Jam"
            case "GroupDoesNotExist": Left(); SetStatus("That Jam is over. Start one, or join another."); break;
            case "LibraryAccessDenied": SetStatus("Someone in the Jam can't access these songs in Jellyfin."); break;
            case "PlayQueue": if (data is JsonObject q) _ = OnPlayQueue(q); break;
        }
    }

    /// <summary>The group's queue changed (new queue, song added, skip): load the group's song here, paused, and say when ready.</summary>
    async Task OnPlayQueue(JsonObject q)
    {
        var entries = (q["Playlist"] as JsonArray)?.OfType<JsonObject>().Select(o => new Entry(o["ItemId"]?.GetValue<string>() ?? "", o["PlaylistItemId"]?.GetValue<string>() ?? "")).ToList();
        if (entries is null) return;
        var idx = Math.Clamp(q["PlayingItemIndex"]?.GetValue<int>() ?? 0, 0, Math.Max(0, entries.Count - 1));
        var start = (q["StartPositionTicks"]?.GetValue<long>() ?? 0) / 10_000;
        bool same;
        lock (gate)
        {
            same = playlist.Count > 0 && entries.ElementAtOrDefault(idx)?.PlaylistItemId == playlist.ElementAtOrDefault(playingIndex)?.PlaylistItemId;
            playlist = entries; playingIndex = idx; playing = q["IsPlaying"]?.GetValue<bool>() ?? false;
        }
        if (connect.Host is not { } p) return;
        if (entries.Count == 0) { await p.PauseAsync(); return; }
        // a dozen at a time: one by one, a long queue of songs new to this library kept everyone waiting for this player
        var tracks = (await connect.ResolveManyAsync(entries.Select(e => e.ItemId))).Select(x => x.Track).ToList();
        // the queue changed again meanwhile (someone skipped): that one loads, not this older one
        lock (gate) if (!ReferenceEquals(playlist, entries)) return;
        if (tracks.Count < entries.Count) { SetStatus("A song in the Jam isn't on this server."); return; }
        if (!same || q["Reason"]?.GetValue<string>() == "NewPlaylist") await p.PlayFromAsync(tracks, idx, start, true);
        await ReportReady(start);
    }

    /// <summary>Waits until the song is buffered, then tells the group this player is ready (the group then unpauses everyone).</summary>
    async Task ReportReady(long posMs)
    {
        if (connect.Host is not { } p) return;
        for (var i = 0; i < 40 && !await p.IsBufferedAsync(); i++) await Task.Delay(250);
        Entry? e; bool isPlaying;
        lock (gate) { e = playlist.ElementAtOrDefault(playingIndex); isPlaying = playing; }
        if (e is null) return;
        try { await Send("/SyncPlay/Ready", new JsonObject { ["When"] = DateTimeOffset.FromUnixTimeMilliseconds(ServerNow).UtcDateTime.ToString("O"), ["PositionTicks"] = posMs * 10_000, ["IsPlaying"] = isPlaying, ["PlaylistItemId"] = e.PlaylistItemId }); } catch { }
    }

    /// <summary>Play, pause, seek at the server instant <c>When</c>, corrected for this machine's clock.</summary>
    void OnCommand(JsonNode? d)
    {
        if (d is null || connect.Host is not { } p) return;
        long whenMs;
        try { whenMs = DateTimeOffset.Parse(d["When"]!.GetValue<string>()).ToUnixTimeMilliseconds(); } catch { whenMs = ServerNow; }
        var posMs = (d["PositionTicks"]?.GetValue<long>() ?? 0) / 10_000;
        var cmd = d["Command"]?.GetValue<string>();
        command?.Cancel();
        var cts = command = new CancellationTokenSource();
        _ = Task.Run(async () =>
        {
            try
            {
                var wait = whenMs - ServerNow;
                if (wait > 0) await Task.Delay((int)Math.Min(wait, 30_000), cts.Token);
                var late = Math.Max(0, ServerNow - whenMs);
                switch (cmd)
                {
                    case "Unpause":
                        {
                            // ahead by what this player's seek and play take to arrive (JamLead), learned from this unpause for the next
                            playing = true; var lead = Interlocked.Read(ref leadMs); var t0 = ServerNow;
                            await p.SeekRawAsync(JamLead.Start(posMs, late, lead)); await p.ResumeAsync();
                            Interlocked.Exchange(ref leadMs, JamLead.Learn(lead, ServerNow - t0));
                            await KeepInLine(p, posMs, whenMs, lead / 2, cts.Token);
                            break;
                        }
                    case "Pause": case "Stop": playing = false; await p.PauseAsync(); await p.SeekRawAsync(posMs); break;
                    case "Seek": await p.PauseAsync(); await p.SeekRawAsync(posMs); await ReportReady(posMs); break;
                }
            }
            catch (OperationCanceledException) { }
        });
    }

    /// <summary>
    /// After the group unpauses, until its next command: this player is asked where its sound is, a second on, a few seconds on and then now and again, and put
    /// back into line when it is off (a start that landed late, a stall in the middle of a song: owner, 20 Dec, 3h2). Each seek teaches the next one how far
    /// ahead to aim. A player that will not be lined up is left alone after three tries in a row: a skip every few seconds is worse to listen to.
    /// </summary>
    async Task KeepInLine(IPlayerHost p, long posMs, long whenMs, long aim, CancellationToken ct)
    {
        var line = new JamAim(aim);
        for (var round = 0; ; round++)
        {
            await Task.Delay(JamDrift.CheckAfterMs(round, line.Tries), ct);
            if (!playing || !p.Playing) continue;
            var t0 = ServerNow;
            var place = await p.PlaceNowAsync();
            var t1 = ServerNow;
            ct.ThrowIfCancellationRequested();
            long ahead;
            if (place is { PositionMs: < 0 }) { round = Math.Max(-1, round - 1); continue; }   // still buffering: looked at again soon
            if (place is { } at)
            {
                var trip = Math.Max(0, t1 - t0 - at.WaitedMs);
                if (trip > 600) continue;   // a slow answer says too little about when it was true
                if (line.Seek(JamDrift.Expected(posMs, whenMs, t1 - trip / 2) - at.PositionMs) is not { } by) continue;
                ahead = by;
            }
            // a player that can't be asked: its last report, a few hundred ms old at most, hence the wider tolerance, and once only
            else if (round > 0 || JamDrift.Fix(JamDrift.Expected(posMs, whenMs, ServerNow), p.PositionMs, JamDrift.WebToleranceMs) is null) continue;
            else ahead = aim;
            var to = JamDrift.Expected(posMs, whenMs, ServerNow) + ahead;
            if (p.Current is { DurationMs: > 0 } song && to > song.DurationMs - 1500) continue;   // the song is all but over
            await p.SeekRawAsync(to);
        }
    }

    /// <summary>A song ended here: ask the group to move on. Every player asks; the group moves once (later asks name an old song).</summary>
    void AutoAdvance()
    {
        _ = connect.Host?.PauseAsync();
        Entry? e; lock (gate) e = playlist.ElementAtOrDefault(playingIndex);
        if (e is null) return;
        _ = SendQuiet("/SyncPlay/NextItem", new JsonObject { ["PlaylistItemId"] = e.PlaylistItemId });
    }

    // ---- this player's buttons go to the group ----

    Entry? Cur() { lock (gate) return playlist.ElementAtOrDefault(playingIndex); }

    public bool Toggle() { _ = SendQuiet(connect.Host?.Playing == true ? "/SyncPlay/Pause" : "/SyncPlay/Unpause", null); return true; }
    public bool Seek(long ms) { _ = SendQuiet("/SyncPlay/Seek", new JsonObject { ["PositionTicks"] = ms * 10_000 }); return true; }
    public bool Next() { if (Cur() is { } e) _ = SendQuiet("/SyncPlay/NextItem", new JsonObject { ["PlaylistItemId"] = e.PlaylistItemId }); return true; }
    public bool Prev() { if (Cur() is { } e) _ = SendQuiet("/SyncPlay/PreviousItem", new JsonObject { ["PlaylistItemId"] = e.PlaylistItemId }); return true; }
    public bool SkipTo(int index) { Entry? e; lock (gate) e = playlist.ElementAtOrDefault(index); if (e is not null) _ = SendQuiet("/SyncPlay/SetPlaylistItem", new JsonObject { ["PlaylistItemId"] = e.PlaylistItemId }); return true; }

    public bool Play(IReadOnlyList<Track> list, int index)
    {
        var picked = list.ElementAtOrDefault(index)?.JellyfinId;
        var shared = list.Select(t => t.JellyfinId).OfType<string>().ToList();
        if (picked is null || shared.Count == 0) { Notice?.Invoke("Only songs on Jellyfin can play in a Jam"); return true; }
        _ = SendQuiet("/SyncPlay/SetNewQueue", new JsonObject { ["PlayingQueue"] = new JsonArray(shared.Select(x => (JsonNode)x).ToArray()), ["PlayingItemPosition"] = shared.IndexOf(picked), ["StartPositionTicks"] = 0 });
        return true;
    }

    public bool Enqueue(Track t, bool next)
    {
        if (t.JellyfinId is not { } id) { Notice?.Invoke("Only songs on Jellyfin can join a Jam's queue"); return true; }
        _ = SendQuiet("/SyncPlay/Queue", new JsonObject { ["ItemIds"] = new JsonArray(id), ["Mode"] = next ? "QueueNext" : "Queue" });
        Notice?.Invoke(next ? "Playing next in the Jam" : "Added to the Jam");
        return true;
    }

    // ---- clock ----

    /// <summary>NTP-style: three samples of the server's clock, keeping the one with the shortest round trip; again each minute.</summary>
    void SyncClock()
    {
        clock?.Cancel();
        var cts = clock = new CancellationTokenSource();
        _ = Task.Run(async () =>
        {
            while (!cts.IsCancellationRequested)
            {
                (double rtt, long off)? best = null;
                for (var i = 0; i < 3; i++)
                {
                    try
                    {
                        var t0 = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
                        var o = await connect.Client.GetAsync(Account, "/GetUtcTime", cts.Token);
                        var t3 = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
                        var t1 = DateTimeOffset.Parse(o!["RequestReceptionTime"]!.GetValue<string>()).ToUnixTimeMilliseconds();
                        var t2 = DateTimeOffset.Parse(o["ResponseTransmissionTime"]!.GetValue<string>()).ToUnixTimeMilliseconds();
                        var rtt = (t3 - t0) - (t2 - t1); var off = ((t1 - t0) + (t2 - t3)) / 2;
                        if (best is null || rtt < best.Value.rtt) best = (rtt, off);
                    }
                    catch (OperationCanceledException) { return; }
                    catch { }
                }
                if (best is { } b) Interlocked.Exchange(ref offsetMs, b.off);
                try { await Task.Delay(60_000, cts.Token); } catch (OperationCanceledException) { return; }
            }
        });
    }

    // ---- plumbing ----

    Task Send(string path, JsonNode? body) => connect.Client.PostAsync(Account, path, body);
    async Task SendQuiet(string path, JsonNode? body) { try { await Send(path, body); } catch (Exception e) { SetStatus(Problem(e)); } }
    static string Problem(Exception e) => e.Message.Contains("403") ? "Your Jellyfin user isn't allowed to use SyncPlay. An admin can turn it on in Dashboard > Users." : $"Jam failed: {e.Message}";
}

/// <summary>
/// How far ahead a player starts when the group unpauses: the seek and the play reach a browser over its own connection, so without a lead each player
/// started behind the group by that trip (owner, 29 Nov). Learned from each unpause (about three quarters of what seek-and-play took: the sound starts
/// when the play arrives, half way through its trip), smoothed and capped so one stalled call cannot throw it out.
/// </summary>
/// <summary>After the group unpauses: where the group is now, and the seek that puts a player back in line when it is off by more than a little
/// (owner, 20 Dec, 3h2: "…"). The phone's JamDrift has the same numbers.</summary>
public static class JamDrift
{
    public const long WebToleranceMs = 300, PhoneToleranceMs = 150, LiveToleranceMs = 80, StallMs = 800;
    /// <summary>When to look next: soon after a start or a seek, then every 15 seconds.</summary>
    public static int CheckAfterMs(int round, int tries) => round <= 0 || tries is > 0 and < 3 ? 1200 : round < 3 ? 3000 : 15_000;
    public static long Expected(long groupPosMs, long whenMs, long nowMs) => groupPosMs + Math.Max(0, nowMs - whenMs);
    public static long? Fix(long expectedMs, long actualMs, long toleranceMs) => Math.Abs(expectedMs - actualMs) > toleranceMs ? expectedMs : null;
}

/// <summary>One stretch of playing: how far ahead the next seek aims, and when a player is left alone. A miss of a seek teaches the next one; a big jump that
/// comes by itself is a stall, not a miss (taken for one, the next seek overshot by the whole stall, the three tries ran out and the player stayed that far
/// off for the rest of the song: 3h2, 23 Dec). The phone's JamLine does the same.</summary>
public sealed class JamAim(long aim)
{
    bool far;
    public int Tries { get; private set; }

    /// <summary><paramref name="behindMs"/>: how far behind the group the player is. The aim to seek with, or null to leave it.</summary>
    public long? Seek(long behindMs)
    {
        if (Math.Abs(behindMs) <= JamDrift.LiveToleranceMs) { Tries = 0; far = false; return null; }
        var jumped = Math.Abs(behindMs) > JamDrift.StallMs;
        if (jumped && !far) Tries = 0;
        var stall = jumped && !far;
        far = jumped;
        if (Tries >= 3) return null;
        if (Tries++ > 0 && !stall) aim = Math.Clamp(aim + behindMs, 0, JamLead.Max);   // still off after a seek: that seek's aim was off by this much
        return aim;
    }
}

public static class JamLead
{
    public const long Default = 150, Max = 1500;
    public static long Learn(long lead, long spentMs) => Math.Clamp((lead * 2 + Math.Clamp(spentMs, 0, Max * 2) * 3 / 4) / 3, 0, Max);
    public static long Start(long groupPosMs, long lateMs, long lead) => groupPosMs + Math.Max(0, lateMs) + lead;
}
