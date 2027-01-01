using System.Collections.Concurrent;
using System.Net.Sockets;
using FLACie.Core;

namespace FLACie.Server;

/// <summary>
/// Radio (owner, 12 Dec, queue 0s). Live stations come from radio-browser.info (free, no key; FLACIE_RADIO_DIRECTORY points elsewhere, as the
/// tests' stand-in) and play through this server; themed stations are made from the playlists found for a search (Spotify, Deezer, SoundCloud),
/// or from the library where no outside lists are found. Answers are kept a while: the directory is a volunteer service, asked gently.
/// </summary>
public sealed class RadioService(IHttpClientFactory hf, IConfiguration conf, ILogger<RadioService> log) : IRadio
{
    readonly ConcurrentDictionary<string, (DateTime At, IReadOnlyList<LiveRadio.Station> List)> live = new();
    readonly ConcurrentDictionary<string, LiveRadio.Station> known = new();
    readonly ConcurrentDictionary<string, (DateTime At, Task<IReadOnlyList<RadioStations.Station>> T)> themed = new();
    string Directory => (conf["FLACIE_RADIO_DIRECTORY"] is { Length: > 0 } d ? d : "https://all.api.radio-browser.info").TrimEnd('/');

    public Task<IReadOnlyList<LiveRadio.Station>> Live(string? country, string? tag, string? name, CancellationToken ct) => Live(country, tag, name, refresh: false, ct);

    /// <summary>A list asked for before shows at once, however old (a day at most); past an hour it is read again behind it for the next time. The
    /// directory takes about a second to answer, and the Radio page waited for it every hour (16 Dec, queue 1q4).</summary>
    IReadOnlyList<LiveRadio.Station>? Kept(string key, Func<Task> again)
    {
        if (!live.TryGetValue(key, out var c) || c.List.Count == 0 || Now() - c.At > TimeSpan.FromDays(1)) return null;
        if (Now() - c.At > TimeSpan.FromHours(1) && refreshing.TryAdd(key, true))
            _ = Task.Run(async () => { try { await again(); } catch (Exception e) { log.LogInformation("Radio: the station directory did not answer ({Msg})", e.Message); } finally { refreshing.TryRemove(key, out _); } });
        return c.List;
    }
    readonly ConcurrentDictionary<string, bool> refreshing = new();
    /// <summary>The clock, so a test can move it.</summary>
    public Func<DateTime> Now { get; init; } = () => DateTime.UtcNow;

    async Task<IReadOnlyList<LiveRadio.Station>> Live(string? country, string? tag, string? name, bool refresh, CancellationToken ct)
    {
        var key = $"{country}|{tag}|{name}".ToLowerInvariant();
        if (!refresh && Kept(key, () => Live(country, tag, name, refresh: true, CancellationToken.None)) is { } kept) return kept;
        live.TryGetValue(key, out var c);
        try
        {
            var http = hf.CreateClient("radio");
            var found = LiveRadio.Parse(await http.GetStringAsync(Directory + LiveRadio.SearchPath(country, tag, name), ct));
            // too few near you for a genre: the same search the world over, the near ones still first
            if (country is { Length: > 0 } && found.Count < 12 && (tag is { Length: > 0 } || name is { Length: > 0 }))
                found = [.. found, .. LiveRadio.Parse(await http.GetStringAsync(Directory + LiveRadio.SearchPath(null, tag, name, limit: 80), ct)).Where(x => found.All(f => f.Id != x.Id))];
            var list = LiveRadio.Order(found, country);
            foreach (var st in list) known[st.Id] = st;
            live[key] = (Now(), list);
            return list;
        }
        catch (Exception e) when (e is HttpRequestException or TaskCanceledException or System.Text.Json.JsonException)
        {
            log.LogInformation("Radio: the station directory did not answer ({Msg})", e.Message);
            return c.List ?? [];
        }
    }

    /// <summary>The live stations of a region (owner, 13 Dec: "…"): the country's most listened
    /// stations (up to 1500, kept an hour) that are local to it, most listened first.</summary>
    public async Task<IReadOnlyList<LiveRadio.Station>> Local(string? country, string? region, CancellationToken ct)
    {
        if (LiveRadio.Region(country, region) is not { } area) return [];
        var key = $"{country}|*all*".ToLowerInvariant();
        async Task<IReadOnlyList<LiveRadio.Station>> Read(CancellationToken t)
        {
            var all = LiveRadio.Parse(await hf.CreateClient("radio").GetStringAsync(Directory + LiveRadio.SearchPath(country, limit: 1500), t));
            foreach (var st in all) known[st.Id] = st;
            live[key] = (Now(), all);
            return all;
        }
        var list = Kept(key, () => Read(CancellationToken.None));
        if (list is null)
        {
            try { list = await Read(ct); }
            catch (Exception e) when (e is HttpRequestException or TaskCanceledException or System.Text.Json.JsonException)
            {
                log.LogInformation("Radio: the station directory did not answer ({Msg})", e.Message);
                return [];
            }
        }
        return [.. list.Where(st => LiveRadio.InRegion(st, area)).OrderByDescending(st => st.Votes)];
    }

    public LiveRadio.Station? Known(string id) => known.GetValueOrDefault(id);
    /// <summary>A station this account may play: one the directory gave since the start, or one it saved or has played before (after a restart
    /// the directory has not been asked again yet: owner, 16 Dec, "…").</summary>
    public LiveRadio.Station? Find(string user, string id)
    {
        if (Known(id) is { } k) return k;
        var st = (Saved?.For(user) ?? []).FirstOrDefault(x => x.Id == id) ?? (Plays?.Top(user, 200) ?? []).FirstOrDefault(x => x.Id == id);
        if (st is not null) known.TryAdd(st.Id, st);
        return st;
    }

    /// <summary>Each account's saved live stations (data/radio-saved). Set once at start.</summary>
    public SavedStations? Saved { get; set; }
    readonly System.Collections.Concurrent.ConcurrentDictionary<string, (string, IReadOnlyList<LiveRadio.Station>)> looks = new();
    public (string Country, IReadOnlyList<LiveRadio.Station> Popular)? LastLook(UserSession s) => looks.TryGetValue(s.Id, out var l) ? l : null;
    public void Looked(UserSession s, string country, IReadOnlyList<LiveRadio.Station> popular) { if (popular.Count > 0) looks[s.Id] = (country, popular); }
    public IReadOnlyList<LiveRadio.Station> SavedFor(UserSession s)
    {
        var list = Saved?.For(s.Id) ?? [];
        foreach (var st in list) known.TryAdd(st.Id, st);   // a saved station plays after a restart without the directory being asked again
        return list;
    }
    /// <summary>Each account's station plays (data/radio-plays). Set once at start.</summary>
    public StationPlays? Plays { get; set; }
    /// <summary>The radio's own lines (joined, ran dry, ended) also kept in data/radio-log.txt, which outlives a deploy (owner, 18 Dec, 2c9). Set once at start.</summary>
    public RollingNotes? Notes { get; set; }
    /// <summary>Silences are counted here for the watcher (4m7).</summary>
    public HeardHealth? Health { get; set; }
    static readonly DateTime upSince = System.Diagnostics.Process.GetCurrentProcess().StartTime.ToUniversalTime();
    /// <summary>A player was silent for [secs] seconds and plays again: written to the radio's log with its cause (1h4).</summary>
    public string Silent(string user, LiveRadio.Station st, string player, double secs, double at, string where)
    {
        var now = DateTime.UtcNow; var known = tapes.TryGetValue((user, st.Id, player), out var t);
        var cause = LiveGap.Cause(secs, now, upSince, known ? t.Tape.Pauses(now) : [], known); Health?.Silent(cause, where == "on the phone");
        var line = LiveGap.Line(st.Name, where, secs, at, cause);
        Notes?.Add($"{line} ({player})"); return line;
    }
    // each player's latest connection to each station, and what the station said along it (owner, 14 Dec: "…"; 16 Dec:
    // the next song's name and cover came up while the old one still played: the stream is ahead of the player, so it is asked by the player's position)
    sealed class Line(object conn) { public readonly object Conn = conn; public readonly LiveTimeline Said = new(); public readonly LiveSound Sound = new(); public readonly LiveEar Ear = new(); public int Matching; public object? Tape; public double Began; public Line? Before; public (string Raw, double Start)? Known; public double Secs; public DateTime At = DateTime.UtcNow; }
    readonly ConcurrentDictionary<(string User, string Id, string Player), Line> lines = new();
    // each player's recording of its station (LiveTape), so a break can be covered and the station come back to at its next song
    readonly ConcurrentDictionary<(string User, string Id, string Player), (LiveTape Tape, double Began)> tapes = new();
    // how long each station's last breaks were, so the song over the next one can be about that long
    readonly ConcurrentDictionary<string, List<double>> breaks = new();
    // 1w7: what is known of each browser's line (LiveCushion; a phone sends its own with the address), and when each station last sent nothing for so long that only the whole cushion covers it
    readonly ConcurrentDictionary<string, double> cushions = new(); readonly ConcurrentDictionary<string, DateTime> paused = new();
    /// <summary>A station that paused this long has the whole cushion for a day: each of its freezes can cost a second of what is in hand (LiveFeed.MakeUpSecs), and a few in a row add up.</summary>
    const double LongPause = LiveCushion.LongSecs;
    public void Cushion(string player, double keep) { if (cushions.Count > 2000) cushions.Clear(); cushions[player] = keep; }
    void Pausing(string id, LiveTape tape) { if (tape.Pauses(DateTime.UtcNow).Any(x => (x.To - x.From).TotalSeconds >= LongPause)) paused[id] = DateTime.UtcNow; }
    public double KeepFor(string id, string player, double? phone, double perSec)
    {
        foreach (var (k, v) in tapes) if (k.Id == id && !v.Tape.Done) Pausing(id, v.Tape);
        return LiveCushion.For(phone, cushions.TryGetValue(player, out var k2) ? k2 : null, perSec, paused.TryGetValue(id, out var at) && DateTime.UtcNow - at < TimeSpan.FromDays(1));
    }
    string KindOf(string id, LiveTimeline.Moment m)
    {
        var k = m.Ad ? "ad" : m.AdsEnd ? "talk" : m.Url.Length > 0 && events.TryGetValue(m.Url, out var e) ? LiveTimeline.Kind(e?.Type ?? "") : "";
        return m.Raw.Length == 0 && k is "" or "song" && m.Raw.Length == 0 && Marks(id, m.Url) ? "talk" : k;
    }
    bool Marks(string id, string url) => marks.ContainsKey(id) || PlanetRadio.IsNetwork(url) || Known(id)?.Url is { } su && su.Contains("sharp-stream.com", StringComparison.OrdinalIgnoreCase);
    LiveTape Record(string user, string id, string player, IcyStream.Opened o, LiveRadio.Station st, Uri url, ILogger log)
    {
        var type = o.ContentType is { } mt && mt.StartsWith("audio", StringComparison.OrdinalIgnoreCase) ? mt.Split(';')[0]
            : st.Codec.Contains("AAC", StringComparison.OrdinalIgnoreCase) ? "audio/aac" : st.Codec.Contains("OGG", StringComparison.OrdinalIgnoreCase) ? "audio/ogg" : "audio/mpeg";
        var tape = new LiveTape((o.Kbps > 0 ? o.Kbps : st.Bitrate > 0 ? st.Bitrate : 128) * 125.0, type, m => KindOf(id, m));
        foreach (var (k, v) in tapes) if (v.Tape.Done && v.Tape.Unwanted(DateTime.UtcNow)) tapes.TryRemove(new(k, v));
        tapes[(user, id, player)] = (tape, 0);
        _ = Task.Run(async () =>
        {
            using var stop = new CancellationTokenSource();
            // taken in until nobody listens and nobody is coming back
            using var watch = new Timer(_ => { if (tape.Unwanted(DateTime.UtcNow) || !tapes.Values.Any(x => x.Tape == tape)) try { stop.Cancel(); } catch (ObjectDisposedException) { } }, null, 2000, 2000);
            try
            {
                await LiveFeed.RunAsync(tape, o, ct => IcyStream.OpenAsync(url, ct), (t, u) => OnAir(id, t, u), s => { log.LogInformation("Radio: {Name} {What}", st.Name, s); Notes?.Add($"{st.Name} {s} ({player})"); }, stop.Token);
            }
            catch (Exception e) when (e is OperationCanceledException or IOException or SocketException or ObjectDisposedException) { }
            finally
            {
                Pausing(id, tape); tape.Finish();
                if (!Received(id)) had.Quiet(id, DateTime.UtcNow);   // (nobody has it on any more: what was on is known up to here)
                // (one left for a song is kept till then: what it holds is still heard, and the station asked again after it)
                if (tape.LeftAt is null) foreach (var (k, v) in tapes) if (v.Tape == tape) tapes.TryRemove(new(k, v));
            }
        });
        return tape;
    }
    void Listening(string user, string id, string player, double began)
    {
        if (!tapes.TryGetValue((user, id, player), out var t)) return;
        tapes[(user, id, player)] = (t.Tape, began);
        Took(user, id, player, t.Tape, began);
    }
    // the line dropped and was taken up on the same recording: where its songs began is still known, counted from this line's own start (4s1)
    public void Took(string user, string id, string player, object tape, double began)
    {
        if (!lines.TryGetValue((user, id, player), out var l)) return;
        l.Tape = tape; l.Began = began;
        if (l.Before is not { } b) return;
        l.Before = null;
        if (!ReferenceEquals(b.Tape, tape)) return;
        var shift = began - b.Began;
        l.Sound.From(b.Sound, shift); l.Ear.From(b.Ear, shift);
        if (b.Said.Heard(b.Secs) is { Raw.Length: > 0, Start: { } at } m) l.Known = (m.Raw, at - shift);
        else if (b.Known is { } k) l.Known = (k.Raw, k.Start - shift);
    }
    (LiveTape, LiveTape.Reader)? Resume(string user, string id, string player, Action<string, double> say)
    {
        if (!tapes.TryGetValue((user, id, player), out var t) || t.Tape.LeftAt is not { } left) return null;
        if (t.Tape.BreakAt(left) is { Over: true } b && t.Tape.Open(say, left) is { } r)
        {
            t.Tape.LeftAt = null;
            var list = breaks.GetOrAdd(id, _ => []); lock (list) { if (b.Length is > 15 and < 900) list.Add(b.Length); if (list.Count > 12) list.RemoveAt(0); }
            return (t.Tape, r);
        }
        // come back to before its song is on (the person chose to): the station as it is now
        tapes.TryRemove((user, id, player), out _);
        return null;
    }
    /// <summary>[player]'s line dropped at second [at] of what its connection [of] was sent (2c9; an older app doesn't say which, then the newest): on from there in the recording that went on meanwhile; null when there is none.</summary>
    (LiveTape, LiveTape.Reader)? Rejoin(string user, string id, string player, double at, string? of, Action<string, double> say)
    {
        if (player.Length == 0 || !double.IsFinite(at) || !tapes.TryGetValue((user, id, player), out var t) || t.Tape.LeftAt is not null) return null;
        return t.Tape.Rejoin(say, of is null ? t.Tape.After(t.Began, at) : t.Tape.HeardAt(of, at) ?? 0) is { } r ? (t.Tape, r) : null;
    }
    /// <summary>[player] leaves the station at [pos] seconds for a song of its own; false when the station can't be kept for it.</summary>
    public bool Leave(UserSession s, string id, string player, double pos)
    {
        if (!tapes.TryGetValue((s.Id, id, player), out var t) || t.Tape.Done) return false;
        t.Tape.LeftAt = t.Began + pos;
        return true;
    }
    public LiveBreak? BreakNow(UserSession s, string id, string player) => tapes.TryGetValue((s.Id, id, player), out var t) && t.Tape.LeftAt is { } left
        // a station that hung up meanwhile, or names nothing for twelve minutes: nothing to wait for, so it is joined again as it is
        && t.Tape.BreakAt(left) is var b && (b.Over || !t.Tape.Done && b.Length < 720) ? b : null;
    /// <summary>The seconds a break usually lasts on this station (the middle one of its last few); about three and a half minutes until one is known.</summary>
    public double UsualBreak(string id) { if (!breaks.TryGetValue(id, out var l)) return 210; lock (l) return l.Count == 0 ? 210 : l.Order().ElementAt(l.Count / 2); }
    // stations that mark their adverts (KISS and the rest of its network always do): on those, no song named and no advert marked is the presenter, a
    // jingle or the next songs being announced, which is the radio and never covered (owner, 17 Dec, 2a0)
    readonly ConcurrentDictionary<string, bool> marks = new();
    readonly ConcurrentDictionary<(string Server, string Id), BreakShare> shares = new();
    BreakShare Share(UserSession s, string id) => shares.GetOrAdd((s.Jellyfin?.Server ?? s.Id, id), _ => new());
    public (string Title, string Artist) BreakSongFor(UserSession s, string id, Track mine, (string Title, string Artist)? after) => Share(s, id).Choose(mine.Title, mine.Artist, mine.DurationMs / 1000.0, after, DateTime.UtcNow);
    public double BreakSongAt(UserSession s, string id, string title, string artist) => Share(s, id).Begin(title, artist, DateTime.UtcNow);
    public void Tuned(string user, string id, string player, object conn)
    {
        foreach (var (k, v) in lines) if (DateTime.UtcNow - v.At > TimeSpan.FromHours(6)) lines.TryRemove(k, out _);
        lines.TryGetValue((user, id, player), out var before);
        lines[(user, id, player)] = new(conn) { Before = before is null ? null : before.Tape is null ? before.Before : before };
    }
    public void Said(string user, string id, string player, object conn, string meta, double secs)
    {
        if (!lines.TryGetValue((user, id, player), out var l) || l.Conn != conn) return;
        l.Secs = secs; l.At = DateTime.UtcNow;
        l.Said.Add(meta, secs);
        if (l.Said.AdNext) marks[id] = true;
    }
    /// <summary>The sound that goes to one player, kept for a few seconds so its place in the song can be heard (LiveSound).</summary>
    public void Sounded(string user, string id, string player, object conn, ReadOnlySpan<byte> b, double perSec, double endSecs)
    {
        if (lines.TryGetValue((user, id, player), out var l) && l.Conn == conn) l.Sound.Keep(b, perSec, endSecs);
    }
    /// <summary>Matches a few seconds of sound to a song: its names and how far into it the clip begins. Set once at start; null: no matching.</summary>
    public Func<UserSession, byte[], Task<(string Artist, string Title, double At, string? Art)?>>? Matcher { get; set; }
    /// <summary>What is heard; with [words], while its lyrics are on show, the song's start is found by its sound (owner, 16 Dec, queue 1s7).</summary>
    public LiveHeard? Heard(UserSession s, string id, string player, double pos, bool words = false)
    {
        var h = Heard(s.Id, id, player, pos);
        if (Matcher is not { } match || !lines.TryGetValue((s.Id, id, player), out var l)) return h;
        // a song on and no name sent for it: what it is, by its sound (owner, 17 Dec, 2a9: "…"). Any station, also one that never names any
        var said = l.Said.Heard(l.Secs);
        if ((said is { Raw.Length: 0, Ad: false } ? said.QuietFrom : said is null && h is null ? 0 : null) is { } quiet && l.Ear.Due(quiet, l.Secs, DateTime.UtcNow)
            && l.Sound.Clip() is { } bit && Interlocked.Exchange(ref l.Matching, 1) == 0)
        {
            l.Ear.Trying(DateTime.UtcNow);
            _ = Task.Run(async () =>
            {
                try
                {
                    if (await match(s, bit.Sound) is { } got)
                    {
                        l.Ear.Placed(got.Artist, got.Title, got.Art, bit.From, got.At); songInQuiet[id] = DateTime.UtcNow;
                        log.LogInformation("Radio: a song the station didn't name, known by its sound, {Secs:0} s into it", got.At);
                    }
                }
                catch (Exception e) when (e is IOException or HttpRequestException or OperationCanceledException) { }
                finally { l.Ear.Tried(); Interlocked.Exchange(ref l.Matching, 0); }
            });
        }
        if ((h is null || h.Title.Length == 0 && h.On is "" or "talk" or "live") && l.Ear.At(pos) is { } by)
            return new(by.Artist, by.Title, by.Art, "song", by.Start, null, l.Said.AdNext, l.Said.NextAfter(pos));
        if (!words) return h;
        // the sound is a little ahead of the player, so the song there is matched: usually the same one, else the one about to be heard
        if (l.Said.Heard(l.Secs) is { Raw.Length: > 0 } edge && l.Sound.Due(edge.Raw, l.Secs, DateTime.UtcNow) && l.Sound.Clip() is { } clip
            && l.Said.Heard(clip.From + 1)?.Raw == edge.Raw && Interlocked.Exchange(ref l.Matching, 1) == 0)
        {
            l.Sound.Trying(edge.Raw, DateTime.UtcNow);
            _ = Task.Run(async () =>
            {
                try
                {
                    var named = Song(edge.Raw);
                    if (await match(s, clip.Sound) is { } got && LiveSound.Same((named.Artist, named.Title), (got.Artist, got.Title)))
                    {
                        l.Sound.Placed(edge.Raw, clip.From, got.At);
                        log.LogInformation("Radio: lyrics lined up by sound, {Secs:0} s into the song", got.At);
                    }
                }
                catch (Exception e) when (e is IOException or HttpRequestException or OperationCanceledException) { }
                finally { Interlocked.Exchange(ref l.Matching, 0); }
            });
        }
        if (h is not { On: "song", Title.Length: > 0 } || l.Said.Heard(pos) is not { Raw.Length: > 0 } now) return h;
        // until its sound has placed it the station's word stands: held back while the sound was looked at, words that ran in time went plain as Lyrics opened (4s1)
        return l.Sound.StartOf(now.Raw, pos) is { } start ? h with { SongAt = start } : h;
    }
    /// <summary>A stream that names its songs has done so by this second.</summary>
    public const double FirstWordSecs = 4;
    public LiveHeard? Heard(string user, string id, string player, double pos)
    {
        if (!lines.TryGetValue((user, id, player), out var l) || l.Said.Heard(pos) is not { } m)
            // the stream itself says nothing: its network's list, when that has the song (queue 1a9a)
            // (not in the first seconds: the stream's own word is on its way, and the list's song, up to a minute old, came up only to go again; 22 Dec, 1w9)
            return pos >= FirstWordSecs && NowOn(id) is { } n ? new(n.Artist, n.Title, NowArt(id), "song", null, null, false) : null;
        var ev = m.Url.Length > 0 && events.TryGetValue(m.Url, out var e) ? e : null;
        var kind = m.Ad ? "ad" : m.AdsEnd ? "live" : LiveTimeline.Kind(ev?.Type ?? "");
        if (m.Raw.Length == 0 && kind is "" or "song" && Marks(id, m.Url)) kind = "live";
        if (kind.Length == 0 && LiveTimeline.LongGap(m, pos)) kind = "ad";
        if (m.Raw.Length == 0 || kind is "ad" or "jingle" or "talk" or "live") return new("", "", null, m.Raw.Length == 0 && kind == "song" ? "" : kind, null, m.QuietFrom ?? m.Start, l.Said.AdNext, l.Said.NextAfter(pos));
        var (artist, title, art) = Song(m.Raw);
        if (StationWords(id, artist, title, art)) return new("", "", null, "live", null, null, l.Said.AdNext, l.Said.NextAfter(pos));
        return new(artist, title, art is { Length: > 0 } u ? Art.ExternalKey(u) : null, "song", m.Start ?? Start(id, l, ev) ?? (l.Known is { } k && k.Raw == m.Raw ? k.Start : null), null, l.Said.AdNext, l.Said.NextAfter(pos));
    }
    // a name the stream sent as a song: the right way round and with its cover once either is known
    (string Artist, string Title, string? Art) Song(string raw)
    {
        if (!oriented.TryGetValue(raw, out var o)) { var f = LiveRadio.Orient(LiveRadio.SplitOnAir(raw), []); o = (f.Artist, f.Title, null); }
        return o;
    }
    // Bauer's stations (KISS, Magic, Greatest Hits) give each song's start by their own clock, which is out by about the same each time (KISS DANCE 62 s,
    // KISS 18 s): how far is learned whenever a song begins while someone listens, and then tells where a song joined part way through began
    readonly ConcurrentDictionary<string, double> clockOut = new();
    double? Start(string id, Line l, PlanetRadio.Event? ev) =>
        ev?.StartUtc is { } at && clockOut.TryGetValue(id, out var outBy) && DateTime.UtcNow - l.At < TimeSpan.FromSeconds(30)
            ? l.Secs - (l.At - at.AddSeconds(-outBy)).TotalSeconds : null;
    public IReadOnlyList<LiveRadio.Station> FrequentFor(UserSession s, int n) => Plays?.Top(s.Id, n) ?? [];
    public void SetSaved(UserSession s, LiveRadio.Station st, bool on) { known.TryAdd(st.Id, st); Saved?.Set(s.Id, st, on); s.StationsChanged(); }

    // the song on air per station, as its stream last said, turned the right way round by the catalog, with its cover (owner, 13 Dec: live radio
    // shows the song's cover, title and lyrics; "…": KISS sends "Title - Artist")
    readonly ConcurrentDictionary<string, (string Raw, string Artist, string Title, string? Art, DateTime At)> onAir = new();
    readonly ConcurrentDictionary<string, (string Artist, string Title, string? Art)> oriented = new();
    public WebCatalog? Catalog { get; set; }
    // what each event of a station's network is (the song, or an advert, a jingle, talk), by its address
    readonly ConcurrentDictionary<string, PlanetRadio.Event?> events = new();
    // when each station went quiet (an empty song name after a song): a long quiet is an ad break (queue 1h2)
    readonly ConcurrentDictionary<string, DateTime> quietSince = new();
    /// <summary>What each station's quiets turned out to be, and so how long to wait before one is taken for adverts. Set once at start.</summary>
    public QuietHabit Quiets { get; set; } = new();
    readonly ConcurrentDictionary<string, DateTime> songInQuiet = new();
    public double AdWait(string id) => Quiets.Wait(id);
    /// <summary>Since when the station has named no song (null while one is on).</summary>
    public DateTime? QuietSince(string id) => quietSince.TryGetValue(id, out var t) ? t : null;
    public void OnAir(string id, string raw, string url = "")
    {
        if (LiveTimeline.NoName(raw)) return;
        if (raw.Length == 0 || LiveTimeline.IsAd(raw))
        {
            quietSince.TryAdd(id, DateTime.UtcNow); had.Quiet(id, DateTime.UtcNow);
            // a break can have its event too: what it is (an advert, talk), for "Ad break" and the rest
            if (PlanetRadio.IsEventUrl(url) && !events.ContainsKey(url)) _ = Task.Run(() => EventAsync(url));
            return;
        }
        if (quietSince.TryRemove(id, out var since)) Quiets.Ended(id, (DateTime.UtcNow - since).TotalSeconds, songInQuiet.TryGetValue(id, out var by) && by >= since);
        had.Named(id, raw, url, DateTime.UtcNow);
        if (onAir.TryGetValue(id, out var was) && was.Raw == raw) { onAir[id] = was with { At = DateTime.UtcNow }; return; }
        // a new song only when the one before was heard here moments ago: the first name at tuning in is a song already playing
        var named = DateTime.UtcNow; var changed = was.Raw is not null && named - was.At < TimeSpan.FromSeconds(60);
        var (a, b) = LiveRadio.SplitOnAir(raw);
        // the network's own record of this song (KISS: StreamUrl='.../eventdata/N'): its artist and title the right way round and its cover, at
        // once (the network's now-playing list moves on a minute later than the stream; owner, 14 Dec: "…", "…")
        if (PlanetRadio.IsEventUrl(url))
        {
            onAir[id] = (raw, LiveRadio.Orient((a, b), []).Artist, LiveRadio.Orient((a, b), []).Title, null, DateTime.UtcNow);
            _ = Task.Run(async () =>
            {
                if (await EventAsync(url) is not { } ev) return;
                if (changed && ev.StartUtc is { } began) clockOut[id] = (began - named).TotalSeconds;
                if (LiveTimeline.Kind(ev.Type) == "song" && ev.Title.Length > 0)
                {
                    var sent = LiveRadio.Orient((a, b), []);
                    oriented[raw] = (ev.Artist.Length > 0 ? ev.Artist : sent.Artist, ev.Title, ev.Image.Length > 0 ? ev.Image : null);
                    if (onAir.TryGetValue(id, out var cur) && cur.Raw == raw) { var r = oriented[raw]; onAir[id] = (raw, r.Artist, r.Title, r.Art, cur.At); }
                }
            });
            return;
        }
        if (oriented.TryGetValue(raw, out var o)) { onAir[id] = (raw, o.Artist, o.Title, o.Art, DateTime.UtcNow); return; }
        // turned round at once when only the second part has an artist credit ("Song - Artist ft. X"); the catalog may correct it below
        var first = LiveRadio.Orient((a, b), []);
        onAir[id] = (raw, first.Artist, first.Title, null, DateTime.UtcNow);
        if (a.Length == 0 || Catalog is not { } cat) return;
        _ = Task.Run(async () =>
        {
            try
            {
                using var soon = new CancellationTokenSource(TimeSpan.FromSeconds(8));
                var hits = await cat.SongsAsync(a + " " + b, 8, soon.Token);
                var r = LiveRadio.Orient((a, b), hits);
                oriented[raw] = r;
                if (onAir.TryGetValue(id, out var cur) && cur.Raw == raw) onAir[id] = (raw, r.Artist, r.Title, r.Art, cur.At);
            }
            catch (Exception e) when (e is HttpRequestException or OperationCanceledException or System.Text.Json.JsonException) { }
        });
    }
    async Task<PlanetRadio.Event?> EventAsync(string url)
    {
        if (events.TryGetValue(url, out var ev)) return ev;
        try
        {
            using var soon = new CancellationTokenSource(TimeSpan.FromSeconds(8));
            ev = PlanetRadio.ParseEvent(await hf.CreateClient("radio").GetStringAsync(url, soon.Token));
            if (events.Count > 500) events.Clear();
            return events[url] = ev;
        }
        catch (Exception e) when (e is HttpRequestException or OperationCanceledException or System.Text.Json.JsonException) { return null; }
    }
    /// <summary>The song on air (artist may be ""); null when the station hasn't said in the last 15 minutes. A station whose stream names nothing
    /// (KISS: StreamTitle='') takes its network's now-playing list instead, only while that song is on (queue 1a9a).</summary>
    public (string Artist, string Title)? NowOn(string id)
    {
        // the stream's words, turned round when the station's network names the same song the other way (KISS sends "Title - Artist"; owner, 14 Dec)
        if (onAir.TryGetValue(id, out var v) && DateTime.UtcNow - v.At < TimeSpan.FromMinutes(15))
            return LiveRadio.ByNetwork((v.Artist, v.Title), Network(id) is { } nw ? (nw.Artist, nw.Title) : null);
        if (Network(id) is not { } n) return null;
        NetworkNamed(id, n);
        return (n.Artist, n.Title);
    }
    /// <summary>The catalog's own address of that cover (the phone's lock screen and notification load it).</summary>
    public string? NowArtUrl(string id)
    {
        var nw = Network(id);
        if (onAir.TryGetValue(id, out var v) && DateTime.UtcNow - v.At < TimeSpan.FromMinutes(15))
            // the catalog's cover; when it found none, the station network's picture of the same song (owner, 14 Dec: "…")
            return v.Art is { Length: > 0 } u ? u : nw is { Image.Length: > 0 } n0 && LiveRadio.SameSong((v.Artist, v.Title), (n0.Artist, n0.Title)) ? n0.Image : null;
        return nw is { Image.Length: > 0 } n ? n.Image : null;
    }
    /// <summary>The cover of the song on air (an /art key); null until found.</summary>
    public string? NowArt(string id) => NowArtUrl(id) is { } u ? Art.ExternalKey(u) : null;

    // ---- what each station plays, for whoever is choosing one, and what it had on (4l9) ----
    readonly StationHistory had = new();
    bool Received(string id) => tapes.Any(x => x.Key.Id == id && !x.Value.Tape.Done);
    bool StationWords(string id, string artist, string title, string? art) =>
        Known(id)?.Name is { Length: > 0 } station && LiveTimeline.IsStationWords(artist, title, station, art is { Length: > 0 });
    // a name that is a song: with an artist, and not what the network calls a jingle, talk or an advert
    StationSong? AsSong(string id, StationHistory.Entry e, DateTime now)
    {
        if (e.Url.Length > 0 && events.TryGetValue(e.Url, out var ev) && LiveTimeline.Kind(ev?.Type ?? "") is not ("" or "song")) return null;
        var (artist, title, art) = Song(e.Raw);
        return artist.Length == 0 || title.Length == 0 || StationWords(id, artist, title, art) ? null : new(artist, title, art is { Length: > 0 } u ? Art.ExternalKey(u) : null, e.Open ? 0 : (int)Math.Max(0, (now - e.Until).TotalMinutes));
    }
    StationSong? OfNetwork(string id) => Network(id) is { Artist.Length: > 0, Title.Length: > 0 } n ? new(n.Artist, n.Title, n.Image.Length > 0 ? Art.ExternalKey(n.Image) : null) : null;
    // a station heard whose stream names nothing: its network's list says what it has on, so that is what it had on later
    void NetworkNamed(string id, PlanetRadio.Song n)
    {
        if (n.Artist.Length == 0 || n.Title.Length == 0) return;
        var raw = n.Artist + " - " + n.Title;
        oriented.TryAdd(raw, (n.Artist, n.Title, n.Image.Length > 0 ? n.Image : null));
        had.Named(id, raw, "", DateTime.UtcNow, live: false);
    }
    /// <summary>What a station plays now, told without opening it: someone here has it on, or its network lists it. Null for every other one.</summary>
    public StationSong? PlayingNow(string id)
    {
        if (!Received(id)) return OfNetwork(id);
        if (had.On(id) is { } on) return AsSong(id, on, DateTime.UtcNow);
        return quietSince.ContainsKey(id) ? null : OfNetwork(id);   // (its adverts: the list is a minute behind and still has the song before them)
    }
    /// <summary>What [player]'s station had on before what it hears at [pos], the latest first, each song once.</summary>
    public IReadOnlyList<StationSong> WasOn(UserSession s, string id, string player, double pos)
    {
        var now = DateTime.UtcNow; var heard = now;
        // the player is behind what has come in: a song it has not got to the end of is not over for it
        if (tapes.TryGetValue((s.Id, id, player), out var t)) heard = now.AddSeconds(-Math.Max(0, t.Tape.Secs - (t.Tape.LeftAt ?? t.Began + pos)));
        var on = Heard(s.Id, id, player, t.Tape?.LeftAt is { } left ? left - t.Began : pos)?.Song;
        var list = new List<StationSong>();
        foreach (var e in had.Was(id, heard, now))
        {
            if (AsSong(id, e, now) is not { } x || LiveRadio.SameSong((x.Artist, x.Title), on) || list.Any(y => LiveRadio.SameSong((x.Artist, x.Title), (y.Artist, y.Title)))) continue;
            list.Add(x);
            if (list.Count == 8) break;
        }
        return list;
    }

    // the network's list of every station's song on air (one answer for all of them), asked at most every 30 s and only while someone asks
    (DateTime At, IReadOnlyList<PlanetRadio.Station> List) planet = (DateTime.MinValue, []);
    int planetBusy;
    PlanetRadio.Song? Network(string id)
    {
        if (Known(id) is not { } st || !st.Url.Contains("sharp-stream.com", StringComparison.OrdinalIgnoreCase) && !st.Url.Contains("hellorayo", StringComparison.OrdinalIgnoreCase)
            && !st.Url.Contains("planetradio", StringComparison.OrdinalIgnoreCase) && !st.Url.Contains("bauer", StringComparison.OrdinalIgnoreCase)) return null;
        if (DateTime.UtcNow - planet.At > TimeSpan.FromSeconds(30) && Interlocked.Exchange(ref planetBusy, 1) == 0)
            _ = Task.Run(async () =>
            {
                try
                {
                    var url = conf["FLACIE_PLANET_RADIO"] is { Length: > 0 } p ? p : PlanetRadio.ListUrl;
                    using var soon = new CancellationTokenSource(TimeSpan.FromSeconds(10));
                    var list = PlanetRadio.Parse(await hf.CreateClient("radio").GetStringAsync(url, soon.Token));
                    planet = (DateTime.UtcNow, list.Count > 0 ? list : planet.List);
                }
                catch (Exception e) when (e is HttpRequestException or OperationCanceledException) { planet = (DateTime.UtcNow, planet.List); }
                finally { Interlocked.Exchange(ref planetBusy, 0); }
            });
        return PlanetRadio.Match(st.Url, planet.List)?.Now is { } s && PlanetRadio.IsCurrent(s, DateTime.UtcNow) ? s : null;
    }

    /// <summary>Stations made before (data/radio-stations.json; owner, 13 Dec: "…"). Set once at start.</summary>
    public StationCache Made { get; set; } = new();
    readonly SemaphoreSlim building = new(2);

    public Task<IReadOnlyList<RadioStations.Station>> Themed(UserSession s, Library lib, string query, CancellationToken ct)
    {
        var key = string.Join(' ', SearchRank.Words(query));
        if (key.Length == 0) return Task.FromResult<IReadOnlyList<RadioStations.Station>>([]);
        // made before: shown at once; a copy older than 6 hours is remade behind it
        var (kept, fresh) = Made.Get(key, DateTime.UtcNow);
        if (kept is not null)
        {
            if (!fresh) _ = Remake(s, lib, query, key);
            return Task.FromResult(kept);
        }
        // looked a moment ago in this same library: nothing for it (every page asked again)
        if (nothing.TryGetValue((key, lib.Songs.Count), out var at) && DateTime.UtcNow - at < NothingFor) return Task.FromResult<IReadOnlyList<RadioStations.Station>>([]);
        return Remake(s, lib, query, key);
    }

    /// <summary>A station already made, without making it (for covers on tiles); null when it isn't.</summary>
    public IReadOnlyList<RadioStations.Station>? Peek(string query)
    {
        var key = string.Join(' ', SearchRank.Words(query));
        return key.Length == 0 ? null : Made.Get(key, DateTime.UtcNow).List;
    }

    /// <summary>Makes the stations for these searches ahead, two at a time, the ones made already skipped (Home and Radio call it as they open).</summary>
    public void Warm(UserSession s, Library lib, IEnumerable<string> queries)
    {
        foreach (var q in queries.Distinct(StringComparer.OrdinalIgnoreCase).ToList())
            if (Peek(q) is null) _ = Themed(s, lib, q, CancellationToken.None);
    }

    static readonly TimeSpan NothingFor = TimeSpan.FromMinutes(10);
    readonly ConcurrentDictionary<(string Key, int Songs), DateTime> nothing = new();
    Task<IReadOnlyList<RadioStations.Station>> Remake(UserSession s, Library lib, string query, string key)
    {
        if (themed.TryGetValue(key, out var c) && !c.T.IsCompleted) return c.T;   // already being made
        var t = Task.Run(async () =>
        {
            await building.WaitAsync();
            try
            {
                var got = await Build(s, lib, query);
                Made.Put(key, got, DateTime.UtcNow);
                if (got.Count == 0) { if (nothing.Count > 500) nothing.Clear(); nothing[(key, lib.Songs.Count)] = DateTime.UtcNow; }
                return got;
            }
            finally { building.Release(); }
        });
        themed[key] = (DateTime.UtcNow, t);
        return t;
    }

    async Task<IReadOnlyList<RadioStations.Station>> Build(UserSession s, Library lib, string query)
    {
        var res = new List<RadioStations.Station>();
        if (AppHost.WebPlaylists is { } w)
        {
            using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(40));
            try
            {
                var lists = (await w.ForSearchAsync(s, query, cts.Token)).Where(l => l.Source != "own").Take(12).ToList();
                // the songs of each list (a list found by name has none yet), three at a time
                using var gate = new SemaphoreSlim(3);
                var filled = await Task.WhenAll(lists.Select(async l =>
                {
                    if (l.Tracks.Count > 0) return l;
                    await gate.WaitAsync(cts.Token);
                    try { return await w.FillAsync(s, l, cts.Token); } catch (Exception) { return l; } finally { gate.Release(); }
                }));
                res.AddRange(RadioStations.For(query, filled, (t, a) => lib.Find(t, a) is not null));
            }
            catch (Exception e) when (e is OperationCanceledException or HttpRequestException) { log.LogInformation("Radio: lists for {Q} took too long", query); }
        }
        if (res.Count == 0 && RadioStations.FromLibrary(query, lib.Songs) is { } mine) res.Add(mine);
        return res;
    }

    /// <summary>GET /api/radio/live?country&amp;tag&amp;q (the stations, for the phone); GET /api/radio/live/{id} (a station's sound, through this server).</summary>
    static object Told(StationSong x) => new { artist = x.Artist, title = x.Title, art = x.Art is { } k ? "/art/" + k : null, artUrl = x.Art is { } u ? Art.ExternalUrl(u) : null, ago = x.Ago };
    public static void Map(WebApplication app)
    {
        // a country's regions for local radio, and which one a place is in (for the phone; the place is not kept)
        app.MapGet("/api/radio/regions", (string? country, double? lat, double? lon) =>
            Results.Json(new { regions = LiveRadio.Regions(country).Select(r => r.Name), near = lat is { } la && lon is { } lo ? LiveRadio.NearestRegion(country, la, lo)?.Name : null }));
        app.MapGet("/api/radio/live", async (HttpContext ctx, string? country, string? tag, string? q, string? region, SessionStore store, JellyfinClient jf, RadioService radio) =>
        {
            if (await ApiEndpoints.CallerAsync(ctx, store, jf) is null) return Results.Unauthorized();
            var list = region is { Length: > 0 } ? await radio.Local(country, region, ctx.RequestAborted) : await radio.Live(country, tag, q, ctx.RequestAborted);
            return Results.Json(list.Take(100).Select(x => new { id = x.Id, name = x.Name, url = x.Url, favicon = x.Favicon, tags = x.Tags, country = x.Country, countryCode = x.CountryCode, language = x.Language, quality = x.Quality }));
        });
        // the themed stations for a search, for the phone (it plays the library's songs from its own copy and streams the rest)
        app.MapGet("/api/radio/stations", async (HttpContext ctx, string? q, SessionStore store, JellyfinClient jf, RadioService radio) =>
        {
            if (await ApiEndpoints.CallerAsync(ctx, store, jf) is not { } s) return Results.Unauthorized();
            var list = await radio.Themed(s, s.Library, q ?? "", ctx.RequestAborted);
            return Results.Json(list.Select(x => new { id = x.Id, name = x.Name, lists = x.Lists, songs = x.Songs.Take(300).Select(w => new { title = w.Title, artist = w.Artist, durationMs = w.DurationMs }) }));
        });
        // the song on air on a live station (its stream must be playing through this server): {artist, title}, or 204 when it hasn't said
        // the account's saved live stations (the phone's "Your stations"); POST ?on=1|0 saves or takes off one it has listed
        app.MapGet("/api/radio/saved", async (HttpContext ctx, SessionStore store, JellyfinClient jf, RadioService radio) =>
            await ApiEndpoints.CallerAsync(ctx, store, jf) is { } s ? Results.Json(radio.SavedFor(s)) : Results.Unauthorized());
        // the account's most played live stations (the phone's "Frequently played"; owner, 14 Dec)
        app.MapGet("/api/radio/frequent", async (HttpContext ctx, SessionStore store, JellyfinClient jf, RadioService radio) =>
            await ApiEndpoints.CallerAsync(ctx, store, jf) is { } s ? Results.Json(radio.FrequentFor(s, 12)) : Results.Unauthorized());
        app.MapPost("/api/radio/saved/{id}", async (HttpContext ctx, string id, bool on, SessionStore store, JellyfinClient jf, RadioService radio) =>
        {
            if (await ApiEndpoints.CallerAsync(ctx, store, jf) is not { } s) return Results.Unauthorized();
            var st = radio.Find(s.Id, id);
            if (st is null) return Results.NotFound();
            radio.SetSaved(s, st, on);
            return Results.NoContent();
        });
        app.MapGet("/api/radio/live/{id}/now", async (HttpContext ctx, string id, string? p, double? pos, int? words, SessionStore store, JellyfinClient jf, RadioService radio) =>
        {
            if (await ApiEndpoints.CallerAsync(ctx, store, jf) is not { } who) return Results.Unauthorized();
            // asked with the player's own name (p) and position: what it hears. on: song, ad, jingle, talk; songAt / quietAt: the second of its stream the song
            // began / the naming stopped
            if (pos is { } at && radio.Heard(who, id, p ?? "", at, words == 1) is { } h)
                return Results.Json(new { artist = h.Artist, title = h.Title, art = h.Art is { } hk ? "/art/" + hk : null, artUrl = h.Art is { } hu ? Art.ExternalUrl(hu) : null, on = h.On == "live" ? "talk" : h.On, songAt = h.SongAt, quietAt = h.QuietFrom, adNext = h.AdNext, nextAt = h.NextAt, wait = radio.AdWait(id) });
            return (pos is null or >= RadioService.FirstWordSecs) && radio.NowOn(id) is { } n ? Results.Json(new { artist = n.Artist, title = n.Title, art = radio.NowArt(id) is { } k ? "/art/" + k : null, artUrl = radio.NowArtUrl(id) }) : Results.NoContent();
        });
        // what these stations play now (4l9), those that can be told without opening one; the others are left out
        app.MapGet("/api/radio/playing", async (HttpContext ctx, string? ids, SessionStore store, JellyfinClient jf, RadioService radio) =>
            await ApiEndpoints.CallerAsync(ctx, store, jf) is null ? Results.Unauthorized() : Results.Json((ids ?? "").Split(',', StringSplitOptions.RemoveEmptyEntries).Distinct().Take(80)
                .Select(x => (Id: x, On: radio.PlayingNow(x))).Where(x => x.On is not null).ToDictionary(x => x.Id, x => Told(x.On!))));
        // what the player's station had on before what it hears now, the latest first
        app.MapGet("/api/radio/live/{id}/was", async (HttpContext ctx, string id, string? p, double? pos, SessionStore store, JellyfinClient jf, RadioService radio) =>
            await ApiEndpoints.CallerAsync(ctx, store, jf) is not { } who ? Results.Unauthorized() : Results.Json(radio.WasOn(who, id, p ?? "", pos is { } at && double.IsFinite(at) ? at : 0).Select(Told)));
        // the phone's ad break: the DJ's words over it and for the way back, with their clips (asked for now, so they are ready when the break is heard)
        app.MapGet("/api/radio/live/{id}/break", async (HttpContext ctx, string id, string? title, string? artist, SessionStore store, JellyfinClient jf, RadioService radio) =>
        {
            if (await ApiEndpoints.CallerAsync(ctx, store, jf) is not { } who) return Results.Unauthorized();
            if (radio.Find(who.Id, id) is not { } st) return Results.NotFound();
            if (title is not { Length: > 0 and <= 200 } || artist is not { Length: > 0 and <= 200 }) return Results.BadRequest();
            string text = LiveRadio.BreakLine(st.Name, title, artist), back = LiveRadio.BackLine(st.Name);
            return Results.Json(new { text, clip = AppHost.DjLine?.Invoke(text), back, backClip = AppHost.DjLine?.Invoke(back) });
        });
        // the phone's: the station is left for a song over the adverts ([pos]: where the player was), how that break stands, and how long they last there
        // a silence that is over, told by the player that had it: how long, how far in, and on which kind of player
        app.MapPost("/api/radio/live/{id}/silent", async (HttpContext ctx, string id, string? p, double secs, double at, string? on, SessionStore store, JellyfinClient jf, RadioService radio, ILogger<RadioService> log) =>
        {
            if (await ApiEndpoints.CallerAsync(ctx, store, jf) is not { } who) return Results.Unauthorized();
            if (radio.Find(who.Id, id) is not { } st) return Results.NotFound();
            if (!(secs is > 0 and < 86400 && at is >= 0 and < 1e7) || p is not { Length: > 0 and <= 40 } || !p.All(char.IsLetterOrDigit)) return Results.BadRequest();
            log.LogInformation("Radio: {Line}", radio.Silent(who.Id, st, p, secs, at, on == "phone" ? "on the phone" : "in the browser")); return Results.NoContent();
        });
        app.MapPost("/api/radio/live/{id}/leave", async (HttpContext ctx, string id, string? p, double pos, SessionStore store, JellyfinClient jf, RadioService radio) =>
            await ApiEndpoints.CallerAsync(ctx, store, jf) is not { } who ? Results.Unauthorized() : Results.Json(new { kept = radio.Leave(who, id, p ?? "", pos), usual = radio.UsualBreak(id) }));
        // the phone's song over the adverts, shared with everyone on the station: it names its own pick and is told which to play; then, as it starts, how far in
        app.MapPost("/api/radio/live/{id}/cover", async (HttpContext ctx, string id, string title, string artist, double secs, string? afterTitle, string? afterArtist, SessionStore store, JellyfinClient jf, RadioService radio) =>
        {
            if (await ApiEndpoints.CallerAsync(ctx, store, jf) is not { } who) return Results.Unauthorized();
            if (title.Length is 0 or > 300 || artist.Length > 300 || secs is < 30 or > 900 || radio.Known(id) is null) return Results.BadRequest();
            var r = radio.Share(who, id).Choose(title, artist, secs, afterTitle is null ? null : (afterTitle, afterArtist ?? ""), DateTime.UtcNow);
            return Results.Json(new { title = r.Title, artist = r.Artist });
        });
        app.MapPost("/api/radio/live/{id}/cover/began", async (HttpContext ctx, string id, string title, string artist, SessionStore store, JellyfinClient jf, RadioService radio) =>
            await ApiEndpoints.CallerAsync(ctx, store, jf) is not { } who ? Results.Unauthorized() : // (its beat, so a player that leaves part of it out leaves out whole bars: the phone has no measure of its own)
                Results.Json(new { at = radio.BreakSongAt(who, id, title, artist), bpm = who.Library.Find(title, artist) is { } mine ? AppHost.Vibe?.Invoke(mine)?.Bpm ?? 0 : 0 }));
        // the catalog's facts of a song on air, for the phone's Info (the web asks SongFacts itself)
        app.MapGet("/api/radio/song", async (HttpContext ctx, string title, string artist, SessionStore store, JellyfinClient jf) =>
            await ApiEndpoints.CallerAsync(ctx, store, jf) is null ? Results.Unauthorized() : artist.Length > 0 && AppHost.SongFacts is { } ask && await ask(artist, title) is { } f
                ? Results.Json(new { album = f.Song.Album, albumArtist = f.Song.AlbumArtist, genre = f.Song.Genre, trackNo = f.Song.TrackNo, discNo = f.Song.DiscNo, durationMs = f.Song.DurationMs, year = f.Song.Year,
                    released = f.Tags.Released, composers = f.Tags.Composers, lyricists = f.Tags.Lyricists, producers = f.Tags.Producers, labels = f.Tags.Labels, artists = f.Tags.Artists }) : Results.NoContent());
        app.MapGet("/api/radio/live/{id}/waiting", async (HttpContext ctx, string id, string? p, SessionStore store, JellyfinClient jf, RadioService radio) =>
            await ApiEndpoints.CallerAsync(ctx, store, jf) is not { } who ? Results.Unauthorized() : radio.BreakNow(who, id, p ?? "") is { } b ? Results.Json(new { over = b.Over, length = b.Length, waiting = b.Waiting }) : Results.NoContent());
        app.MapGet("/api/radio/live/{id}", async (HttpContext ctx, string id, string? p, double? at, string? r, string? of, double? keep, SessionStore store, JellyfinClient jf, RadioService radio, IHttpClientFactory hf, ILogger<RadioService> log) =>
        {
            if (await ApiEndpoints.CallerAsync(ctx, store, jf) is not { } who) { ctx.Response.StatusCode = 401; return; }
            // only an address the directory gave: this is never a way to fetch any page through the server
            if (radio.Find(who.Id, id) is not { } st) { ctx.Response.StatusCode = 404; return; }
            // the browser's own second try after a dropped line asks for the rest of the file, which a station has not got. It was given a new recording, and the one the player was
            // about to come back to was thrown away: silence once what was in hand had run out (23 Dec, 2c9). Refused, the player itself asks, with the second it was heard to
            if (ctx.Request.GetTypedHeaders().Range is { } rest && rest.Ranges.Any(x => x.From > 0)) { ctx.Response.StatusCode = 416; return; }
            // a play, for Frequently played (a reconnect within half an hour is the same listen)
            try { radio.Plays?.Played(who.Id, st, DateTime.UtcNow); } catch (IOException) { }
            try
            {
                // read over a plain socket: old Shoutcast servers answer "ICY 200 OK", which the HTTP client refuses (owner, 13 Dec: "…"); the song names the station sends inside the sound are taken out and kept for /now
                if (!Uri.TryCreate(st.Url, UriKind.Absolute, out var url)) { ctx.Response.StatusCode = 502; return; }
                double perSec = 16000;
                var conn = new object(); var player = p is { Length: > 0 and <= 40 } ? p : "";
                // back from a song that covered the adverts: on from the start of the first song after them; else a new recording of the station
                long dropped = 0; List<(string Said, double At)>? early = [];
                void Say(string m, double secs)
                {
                    // until it is known how much of the start is left out, the station's words wait; their seconds count from what the player gets
                    lock (conn) { if (early is not null) { early.Add((m, secs)); return; } }
                    radio.Said(who.Id, id, player, conn, m, secs - dropped / perSec);
                }
                LiveTape? tape = null; LiveTape.Reader? body = null;
                if (radio.Resume(who.Id, id, player, Say) is { } had) (tape, body) = had;
                var back = tape is not null; var again = false;
                if (tape is null && at is { } stopped && radio.Rejoin(who.Id, id, player, stopped, of, Say) is { } on) { (tape, body) = on; back = again = true; }
                if (tape is null)
                {
                    // a station that takes the call and says nothing is not waited for: the player says so, or tries again
                    using var slow = CancellationTokenSource.CreateLinkedTokenSource(ctx.RequestAborted); slow.CancelAfter(TimeSpan.FromSeconds(12));
                    IcyStream.Opened? o = null;
                    try { o = await IcyStream.OpenAsync(url, slow.Token); } catch (OperationCanceledException) when (!ctx.RequestAborted.IsCancellationRequested) { }
                    if (o is null) { log.LogInformation("Radio: {Name} did not answer with sound", st.Name); radio.Notes?.Add($"{st.Name} did not answer with sound"); ctx.Response.StatusCode = 502; return; }
                    tape = radio.Record(who.Id, id, player, o, st, url, log);
                    body = tape.Open(Say)!;
                }
                perSec = tape.PerSec; using var reading = body!;
                ctx.Response.ContentType = tape.ContentType;
                ctx.Response.Headers.CacheControl = "no-store";
                radio.Tuned(who.Id, id, player, conn);
                // the drops (queue 1h4/1i1, owner: "…"): copy by hand and note every wait for sound from the station, so each
                // listen's log line says whether the station paused (long waits) or the listener went away (the copy to them failed or was cancelled)
                var buf = new byte[16 * 1024]; var started = DateTime.UtcNow; long sent = 0; double longest = 0; int waits = 0; var endedBy = "the station";
                try
                {
                    // near the live moment, not at the start of the old sound the station hands over (owner, 17 Dec, 1w7)
                    var join = back ? new LiveEdge.Start([], 0, null!, buf) : await LiveEdge.JoinAsync(body!, perSec, ctx.RequestAborted, keep: radio.KeepFor(id, player, keep, perSec));
                    lock (conn) { dropped = join.Dropped; foreach (var (m, when) in early!) radio.Said(who.Id, id, player, conn, m, when - dropped / perSec); early = null; }
                    radio.Listening(who.Id, id, player, body!.Began + dropped / perSec); tape.Given(r is { Length: <= 40 } ? r : "", body!.Began + dropped / perSec);
                    if (join.Sound.Length > 0)
                    {
                        try { await ctx.Response.Body.WriteAsync(join.Sound, ctx.RequestAborted); } catch { endedBy = "the listener"; throw; }
                        sent += join.Sound.Length;
                        radio.Sounded(who.Id, id, player, conn, join.Sound, perSec, join.Sound.Length / perSec);
                    }
                    if (again) log.LogInformation("Radio: {Name} joined again after a dropped line, {Behind:0.0} s in hand", st.Name, tape.Secs - body!.Began);
                    else if (back) log.LogInformation("Radio: {Name} back after a break, at the start of its song, {Behind:0} s behind", st.Name, tape.Secs - body!.Began);
                    else log.LogInformation("Radio: {Name} joined, {Old:0.0} s of old sound left out, {Kept:0.0} s kept", st.Name, dropped / perSec, join.Sound.Length / perSec);
                    radio.Notes?.Add(again ? $"{st.Name} joined again after a dropped line at {at:0.0} s, {tape.Secs - body!.Began:0.0} s in hand ({player})" : back ? $"{st.Name} back after a break ({player})" : $"{st.Name} joined, {join.Sound.Length / perSec:0.0} s kept ({player})");
                    var next = join.Next; buf = join.Buffer;
                    while (true)
                    {
                        var t0 = DateTime.UtcNow;
                        var n = next is { } first ? await first : await body!.ReadAsync(buf, ctx.RequestAborted); next = null;
                        var waited = (DateTime.UtcNow - t0).TotalSeconds;
                        if (waited > longest) longest = waited;
                        if (waited > 2) waits++;
                        if (n <= 0) break;
                        try { await ctx.Response.Body.WriteAsync(buf.AsMemory(0, n), ctx.RequestAborted); } catch { endedBy = "the listener"; throw; }
                        sent += n;
                        radio.Sounded(who.Id, id, player, conn, buf.AsSpan(0, n), perSec, sent / perSec);
                    }
                }
                catch (OperationCanceledException) { endedBy = "the listener"; throw; }
                finally
                {
                    log.LogInformation("Radio: {Name} ended by {By} after {Min:0.0} min, {MB:0.0} MB, longest wait for sound {Longest:0.0} s, {Waits} waits over 2 s",
                        st.Name, endedBy, (DateTime.UtcNow - started).TotalMinutes, sent / 1e6, longest, waits);
                    radio.Notes?.Add($"{st.Name} ended by {endedBy} after {(DateTime.UtcNow - started).TotalMinutes:0.0} min, longest wait for sound {longest:0.0} s, {waits} waits over 2 s ({player})");
                }
            }
            catch (OperationCanceledException) { }
            catch (Exception e) when (e is IOException or SocketException or System.Security.Authentication.AuthenticationException)
            { log.LogInformation("Radio: {Name} did not play ({Msg})", st.Name, e.Message); radio.Notes?.Add($"{st.Name} did not play ({e.Message})"); if (!ctx.Response.HasStarted) ctx.Response.StatusCode = 502; }
        });
    }
}
