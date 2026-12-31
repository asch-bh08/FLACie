namespace FLACie.Core;

/// <summary>How a break on a station stands: over or not, how long it has been (or was), and how many seconds of the station wait to be heard after it.</summary>
public sealed record LiveBreak(bool Over, double Length, double Waiting);

/// <summary>
/// One listener's station, recorded as it comes in, so it can be left and come back to at the right place (owner, 17 Dec, 1x7: "…"). While a song of yours covers the adverts the station is still taken in here, and the way back begins at the first song after
/// them, at its start, however long your song was. Before, the station was hung up on and joined again wherever it had got to: in the adverts, or half
/// way through a song. What you are behind by then is made up at the next break, whose adverts are already partly past.
/// </summary>
public sealed class LiveTape(double perSec, string contentType, Func<LiveTimeline.Moment, string> kind, long most = 24_000_000)
{
    /// <summary>A song counts once it has been on this long: a name that flickers up between two adverts is no song.</summary>
    public const double SureSecs = 8;
    /// <summary>The sound always kept: a listener is at most a minute or two behind what they were sent (the player's own store).</summary>
    public const double AlwaysSecs = 300;
    readonly object gate = new();
    readonly List<(long At, byte[] Sound)> sound = [];
    readonly List<(long At, string Meta)> metas = [];
    readonly LiveTimeline said = new();
    byte[] head = [];
    // an Ogg station: its pages, and whether the names come with the stream as on other stations (then those in the sound are the same ones)
    readonly OggPages? ogg = contentType.Contains("ogg", StringComparison.OrdinalIgnoreCase) ? new() : null; bool named;
    /// <summary>Told each song an Ogg station names inside its sound.</summary>
    public Action<string>? OnName { get; set; }
    long end; bool done; int seen; readonly List<Reader> readers = [];
    /// <summary>The bytes of sound held just now.</summary>
    public long Held { get { lock (gate) return sound.Count == 0 ? 0 : end - sound[0].At; } }
    TaskCompletionSource more = new(TaskCreationOptions.RunContinuationsAsynchronously);

    public double PerSec => perSec;
    public string ContentType => contentType;
    public double Secs { get { lock (gate) return end / perSec; } }
    public bool Done { get { lock (gate) return done; } }
    /// <summary>The second the listener left at for a song of their own; null while they listen.</summary>
    public double? LeftAt { get; set; }
    /// <summary>When the last reader went, for the recording to end when nobody comes back.</summary>
    public DateTime Idle { get; private set; } = DateTime.UtcNow;

    readonly List<(DateTime From, DateTime To)> pauses = []; DateTime cameAt = DateTime.UtcNow;
    /// <summary>When the station sent nothing, the pause it may be in now too: for the cause of a silence ([LiveGap]).</summary>
    public List<(DateTime From, DateTime To)> Pauses(DateTime now) { lock (gate) return (now - cameAt).TotalSeconds >= LiveGap.PauseSecs ? [.. pauses, (cameAt, now)] : [.. pauses]; }

    void Wake() { var m = more; more = new(TaskCreationOptions.RunContinuationsAsynchronously); m.TrySetResult(); }
    public void Add(ReadOnlySpan<byte> b)
    {
        if (b.Length == 0) return;
        lock (gate)
        {
            if (end == 0 && b.Length >= 44 && b[..4].SequenceEqual("RIFF"u8)) head = b[..44].ToArray();
            var now = DateTime.UtcNow; if ((now - cameAt).TotalSeconds >= LiveGap.PauseSecs) { pauses.Add((cameAt, now)); if (pauses.Count > 50) pauses.RemoveAt(0); }
            cameAt = now; Clock(b); sound.Add((end, b.ToArray())); end += b.Length;
            // all of [most] only while a song of the listener's own covers a break; else the last five minutes, and whatever a listener has yet to be sent
            var keep = LeftAt is not null ? most : Math.Clamp(end - (readers.Count > 0 ? readers.Min(x => x.At) : end), Math.Min(most, (long)(AlwaysSecs * perSec)), most);
            var old = 0; while (old < sound.Count - 1 && end - sound[old + 1].At >= keep) old++;
            if (old > 0) sound.RemoveRange(0, old);
            foreach (var s in ogg?.Feed(b) ?? [])
            {
                if (named) break;
                var name = s.Artist.Length > 0 ? $"{s.Artist} - {s.Title}" : s.Title; var meta = $"StreamTitle='{name}';";
                var at = Math.Max(s.At, metas.Count > 0 ? metas[^1].At : 0);
                metas.Add((at, meta)); said.Add(meta, at / perSec); OnName?.Invoke(name);
            }
            Wake();
        }
    }
    // How long the sound really lasts, counted by its frames: [clock] says at which byte which second begins. The rate a station gives for itself may be a few percent off, and a
    // player counts in real seconds: after some minutes its place then lay at the very end of the recording, with nothing in hand (31 Dec, 4t6)
    readonly List<(long At, double Secs)> clock = [(0, 0)]; byte[] rest = []; double real; long framed; bool inStep;
    void Clock(ReadOnlySpan<byte> b)
    {
        if (ogg is not null || head.Length > 0) return;
        byte[] all = [.. rest, .. b]; var at = end - rest.Length; var i = 0;
        while (i + 8 < all.Length)
        {
            var len = LiveEdge.Length(all, i);
            if (len > 0 && i + len + 8 >= all.Length) break;   // (the rest of it is still to come)
            if (len == 0 || !inStep && LiveEdge.Length(all, i + len) == 0) { inStep = false; i++; continue; }
            inStep = true; real += LiveEdge.FrameSecs(all, i); framed += len; i += len;
            if (real - clock[^1].Secs >= 2) clock.Add((at + i, real));
        }
        rest = all[i..];
    }
    /// <summary>The second of this recording that lies [secs] real seconds after its second [began].</summary>
    public double After(double began, double secs)
    {
        secs = Math.Max(0, secs);
        lock (gate)
        {
            // (another kind of sound, or a rate so far off that the frames were not understood: by the station's own rate)
            var (bytes, all) = clock[^1]; if (all < 10 || framed < end * 0.9 || bytes / all / perSec is < 0.5 or > 2) return began + secs;
            var i = clock.FindLastIndex(x => x.At <= began * perSec); var goal = Line(began * perSec, x => x.At, x => x.Secs, Math.Max(0, i)) + secs;
            return Line(goal, x => x.Secs, x => x.At, Math.Max(0, clock.FindLastIndex(x => x.Secs <= goal))) / perSec;
        }
        // between two of the clock's points, and past the last at the rate up to there
        double Line(double x, Func<(long At, double Secs), double> of, Func<(long At, double Secs), double> to, int i)
        {
            var (a, b) = i + 1 < clock.Count ? (clock[i], clock[i + 1]) : (clock[0], clock[^1]); var from = i + 1 < clock.Count ? a : b;
            return to(from) + (x - of(from)) * (to(b) - to(a)) / (of(b) - of(a));
        }
    }
    /// <summary>The last [secs] seconds once more, from a whole frame on, in place of as much sound that never came. Nothing for a kind of sound that can't be begun there.</summary>
    public void Repeat(double secs)
    {
        if (secs < 0.2) return;
        lock (gate)
        {
            if (ogg is not null || head.Length > 0 || sound.Count == 0) return;
            var at = Math.Max(sound[0].At, end - (long)(secs * perSec)); var b = Slice(at, (int)(end - at));
            if (LiveEdge.FrameFrom(b) is >= 0 and var i) Add(b.AsSpan(i));
        }
    }
    /// <summary>Where in [b], the start of a new connection to the same station, this recording left off: every connection is sent the same bytes. Null when it isn't in there.</summary>
    public int? Follows(byte[] b)
    {
        byte[] key; lock (gate) key = end < 600 ? [] : Slice(Math.Max(0, end - 600), 600);
        if (key.Length < 600 || key.AsSpan().IndexOfAnyExcept(key[0]) < 0) return null;
        var i = b.AsSpan().IndexOf(key); return i < 0 ? null : i + key.Length;
    }
    public void Say(string meta) { lock (gate) { if (IcyMetaReader.Title(meta).Length > 0) named = true; metas.Add((end, meta)); said.Add(meta, end / perSec); if (metas.Count > 2000) metas.RemoveRange(0, 500); } }
    public void Finish() { lock (gate) { done = true; Wake(); } }

    /// <summary>The break heard at second [from]: over once a song has been on for a little, and then how much of the station waits from its start.</summary>
    public LiveBreak BreakAt(double from)
    {
        var now = Secs;
        return said.BackAfter(from, kind, now) is { } b && now - b.Named >= SureSecs ? new(true, Math.Max(0, b.At - from), Math.Max(0, now - b.At)) : new(false, Math.Max(0, now - from), 0);
    }

    /// <summary>From the start on, or, after a break, from the first song after it (a presenter talking into it is kept). Null when the break isn't
    /// over, or this kind of sound can't be begun in the middle.</summary>
    public Reader? Open(Action<string, double> onMeta, double? leftAt = null)
    {
        lock (gate)
        {
            if (leftAt is not { } from) { seen++; return new(this, 0, [], onMeta); }
            if (said.BackAfter(from, kind, end / perSec) is not { } b || end / perSec - b.Named < SureSecs) return null;
            var at = (long)(b.At * perSec);
            if (sound.Count == 0 || at < sound[0].At) return null;
            var lead = head;
            if (ogg is not null) { if (ogg.From(at) is not { } o) return null; (at, lead) = o; }
            else if (head.Length > 0) at = Math.Max(44, at - (at - 44) % 4);
            else if (LiveEdge.FrameFrom(Slice(at, 16384)) is >= 0 and var skip) at += skip;
            else return null;
            seen++;
            return new(this, at, lead, onMeta);
        }
    }
    /// <summary>The listener's line dropped and is back (2c9, 23 Dec): on from second [from] of this recording, where their sound stopped, or from the last
    /// [LiveEdge.KeepSecs] when they missed more than that. The station isn't asked again, so it doesn't matter whether it answers just now. Null when this kind of
    /// sound can't be begun there.</summary>
    public Reader? Rejoin(Action<string, double> onMeta, double from)
    {
        lock (gate)
        {
            if (done || sound.Count == 0) return null;
            // past the end of what has come: the place was counted in another recording of the station. Taken for the newest sound there was never anything in hand, so it ran
            // dry and was asked for again, every ten seconds until this recording had grown past that second (4m0, 26 Dec). The last seconds, as for a new listener
            if (from > end / perSec + 1) from = 0;
            var at = Math.Clamp((long)(Math.Max(from, end / perSec - LiveEdge.KeepSecs) * perSec), sound[0].At, end); var lead = head;
            if (ogg is not null) { if (ogg.From(at) is not { } o) return null; (at, lead) = o; }
            else if (head.Length > 0) at = Math.Max(44, at - (at - 44) % 4);
            else
            {
                // a whole frame is looked for from a little before the place (there may be nothing after it yet): at most a third of a second is heard twice
                var b = Math.Max(sound[0].At, at - 6000);
                if (LiveEdge.FrameFrom(Slice(b, 16384)) is >= 0 and var skip) at = b + skip; else return null;
            }
            seen++;
            // what was said before this place, at the seconds it was said (below 0): the song on air began then, not now, and its lyrics go by that
            foreach (var (when, m) in metas.Where(m => m.At < at).TakeLast(60).ToList()) onMeta(m, (when - at) / perSec);
            return new(this, at, lead, onMeta, again: true);
        }
    }
    readonly List<(string Line, double Began)> lines = [];
    /// <summary>[line], one of the player's connections, was given this recording from second [began] on.</summary>
    public void Given(string line, double began) { lock (gate) { lines.RemoveAll(x => x.Line == line); lines.Add((line, began)); if (lines.Count > 60) lines.RemoveAt(0); } }
    /// <summary>The second of this recording that was heard: [at] seconds into [line], the connection that last gave the listener sound. That is not always the newest
    /// one: while a line is held several tries wait in it and all arrive at once, and counted from the newest, the place was too far on and nothing was left in hand
    /// (23 Dec, 5 s of silence at the next drop). Null when that connection had none of this recording.</summary>
    public double? HeardAt(string line, double at) { lock (gate) { var i = lines.FindLastIndex(x => x.Line == line); return i < 0 ? null : After(lines[i].Began, at); } }
    byte[] Slice(long at, int n)
    {
        var o = new MemoryStream();
        foreach (var (p, b) in sound) { if (p + b.Length <= at) continue; var i = (int)Math.Max(0, at - p); o.Write(b, i, Math.Min(b.Length - i, n - (int)o.Length)); if (o.Length >= n) break; }
        return o.ToArray();
    }

    /// <summary>The recording read in order, waiting for more at its end; the station's words come as their place is passed, in seconds of what was read.</summary>
    public sealed class Reader : Stream
    {
        readonly LiveTape tape; readonly Action<string, double> onMeta; readonly long from; long at; byte[] lead; long lastMeta;
        /// <summary>Which second of the station's recording this reader's first sound is.</summary>
        public double Began => from / tape.PerSec;
        public long AudioBytes => at - from;
        internal long At => at;
        internal Reader(LiveTape t, long from, byte[] head, Action<string, double> say, bool again = false)
        {
            (tape, this.from, at, lead, onMeta) = (t, from, from, head, say); lastMeta = from; t.readers.Add(this);
            // come back to: nothing is named until the station's own name for the song, so its start is known
            if (from > 0 && !again) say("StreamTitle='';", 0);
        }
        public override async ValueTask<int> ReadAsync(Memory<byte> to, CancellationToken ct = default)
        {
            if (lead.Length > 0) { var h = Math.Min(lead.Length, to.Length); lead.AsMemory(0, h).CopyTo(to); lead = lead[h..]; return h; }
            while (true)
            {
                Task wait; var n = 0; List<(string, double)>? words = null;
                lock (tape.gate)
                {
                    if (tape.sound.Count > 0 && at < tape.end)
                    {
                        // (left behind by more than is kept, a long pause: on from the oldest there is)
                        if (at < tape.sound[0].At) at = tape.sound[0].At;
                        var i = tape.sound.FindLastIndex(x => x.At <= at); var (p, b) = tape.sound[i]; var o = (int)(at - p);
                        n = Math.Min(b.Length - o, to.Length); b.AsMemory(o, n).CopyTo(to); at += n;
                        foreach (var (m, text) in tape.metas) if (m >= lastMeta && m < at) (words ??= []).Add((text, (m - from) / tape.PerSec));
                        lastMeta = at;
                    }
                    wait = tape.more.Task;
                    if (n == 0 && tape.done) return 0;
                }
                if (n > 0) { foreach (var (text, secs) in words ?? []) onMeta(text, secs); return n; }
                await wait.WaitAsync(ct);
            }
        }
        protected override void Dispose(bool disposing) { if (disposing) lock (tape.gate) if (tape.readers.Remove(this)) { tape.seen--; tape.Idle = DateTime.UtcNow; } base.Dispose(disposing); }
        public override int Read(byte[] b, int o, int c) => ReadAsync(b.AsMemory(o, c)).AsTask().GetAwaiter().GetResult();
        public override bool CanRead => true; public override bool CanSeek => false; public override bool CanWrite => false;
        public override long Length => throw new NotSupportedException(); public override long Position { get => throw new NotSupportedException(); set => throw new NotSupportedException(); }
        public override void Flush() { }
        public override long Seek(long offset, SeekOrigin origin) => throw new NotSupportedException();
        public override void SetLength(long value) => throw new NotSupportedException();
        public override void Write(byte[] buffer, int offset, int count) => throw new NotSupportedException();
    }
    /// <summary>How long a station is taken in after its listener's line went, for them to come back to (a tunnel, Wi-Fi to mobile data).</summary>
    public static readonly TimeSpan Grace = TimeSpan.FromSeconds(30);
    /// <summary>Nobody is listening, and nobody will come back to it.</summary>
    public bool Unwanted(DateTime now) { lock (gate) return seen <= 0 && now - Idle > (LeftAt is null ? Grace : TimeSpan.FromMinutes(20)); }
}

/// <summary>
/// The songs played over one station's adverts, shared by everyone on it (owner, 17 Dec, 2a4: "…"). The first listener to reach the break names a song; whoever comes after hears that one, at the same place. Nothing to vote
/// on and nobody listed: it is just the radio.
/// </summary>
public sealed class BreakShare
{
    sealed class One { public string Title = "", Artist = ""; public double Secs; public DateTime Named; public DateTime? Began; }
    readonly List<One> list = [];
    static bool Alive(One o, DateTime now) => o.Began is { } b ? (now - b).TotalSeconds < o.Secs - 20 : (now - o.Named).TotalSeconds < 150;

    /// <summary>The song to play: the one the others have, else [title] by [artist], [secs] long. [after]: the song this listener has had already in this break.</summary>
    public (string Title, string Artist) Choose(string title, string artist, double secs, (string Title, string Artist)? after, DateTime now)
    {
        lock (list)
        {
            list.RemoveAll(o => (now - (o.Began ?? o.Named)).TotalSeconds > o.Secs + 300);
            var from = after is { } a ? list.FindLastIndex(o => (o.Title, o.Artist) == a) + 1 : 0;
            if (list.Skip(from).FirstOrDefault(o => Alive(o, now)) is { } one) return (one.Title, one.Artist);
            list.Add(new() { Title = title, Artist = artist, Secs = secs, Named = now }); return (title, artist);
        }
    }
    /// <summary>It starts for a listener now: how many seconds in the others are. A few seconds are nothing, so its start is heard.</summary>
    public double Begin(string title, string artist, DateTime now)
    {
        lock (list)
        {
            if (list.LastOrDefault(o => o.Title == title && o.Artist == artist) is not { } o) return 0;
            o.Began ??= now; var at = (now - o.Began.Value).TotalSeconds;
            return at < 6 || at > o.Secs - 15 ? 0 : at;
        }
    }
}

/// <summary>Which song covers a break, and how it ends with the break (owner, 17 Dec, 1x7).</summary>
public static class BreakSong
{
    /// <summary>Your song may play out when this little is left of it as the break ends.</summary>
    public const double PlaysOutSecs = 22;
    /// <summary>Shorter than this in, it just gives way to the station.</summary>
    public const double BarelyBegunSecs = 35;

    /// <summary>The song to play: by the artists heard on the station or like them, never one played or heard lately, the nearest in length to the break.
    /// <paramref name="kind"/>: the station's name and tags. With nothing heard yet, or nothing of yours like it (tuned in a minute ago), the kind of music it
    /// plays, then songs you play (<paramref name="played"/>, their paths), then any song: a break is never left to its adverts (owner, 17 Dec, 1z7).</summary>
    public static Track? Pick(Library lib, IReadOnlyList<(string Artist, string Title)> heard, ISet<string> lately, double secs, Random? dice = null, string? kind = null, ISet<string>? played = null)
    {
        var not = new HashSet<string>(lately.Concat(heard.Select(h => Matching.MatchKey(h.Title, h.Artist))));
        bool Free(Track t) => t.DurationMs is > 90_000 and < 480_000 && !not.Contains(Matching.MatchKey(t.Title, t.Artist));
        var artists = heard.Select(h => Matching.PrimaryArtist(h.Artist)).Where(a => a.Length > 1).ToHashSet();
        var pool = lib.Songs.Where(t => artists.Contains(Matching.PrimaryArtist(t.Artist)) && Free(t)).ToList();
        if (pool.Count < 3)
        {
            // few by those artists: the same kind of music as your copies of what was heard
            var genres = heard.Select(h => lib.Find(h.Title, h.Artist)?.Genre ?? "").Where(g => g.Length > 0).ToHashSet(StringComparer.OrdinalIgnoreCase);
            pool.AddRange(lib.Songs.Where(t => genres.Contains(t.Genre) && Free(t)).Take(2000));
        }
        if (pool.Count == 0 && kind is not null)
        {
            var kinds = Kinds(kind);
            pool = lib.Songs.Where(t => kinds.Any(k => t.Genre.Contains(k, StringComparison.OrdinalIgnoreCase)) && Free(t)).ToList();
            if (pool.Count == 0 && played is not null) pool = lib.Songs.Where(t => played.Contains(t.Path) && Free(t)).ToList();
            if (pool.Count == 0) pool = lib.Songs.Where(Free).ToList();
        }
        // one of the few that fit best, not always the same one
        var near = pool.DistinctBy(t => Matching.MatchKey(t.Title, t.Artist)).OrderBy(t => Math.Abs(t.DurationMs / 1000.0 - secs)).Take(8).ToList();
        return near.Count == 0 ? null : near[(dice ?? Random.Shared).Next(near.Count)];
    }

    /// <summary>[Pick], not one played in the last hours either ([lately]); few songs, and every one played in those hours: one of them, rather than the adverts (26 Dec). Never one of [covered].</summary>
    public static Track? PickFresh(Library lib, IReadOnlyList<(string Artist, string Title)> heard, ISet<string> covered, ISet<string> lately, double secs, string? kind = null, ISet<string>? played = null) =>
        Pick(lib, heard, new HashSet<string>(covered.Concat(lately)), secs, kind: kind, played: played) ?? Pick(lib, heard, covered, secs, kind: kind, played: played);

    static readonly (string Word, string[] Genres)[] kindWords =
    [
        ("dance", ["dance", "house", "edm", "electro"]), ("house", ["house"]), ("trance", ["trance"]), ("techno", ["techno"]), ("electronic", ["electro", "dance"]), ("hip hop", ["hip hop", "hip-hop", "rap"]), ("hiphop", ["hip hop", "hip-hop", "rap"]),
        ("rap", ["rap", "hip hop", "hip-hop"]), ("r&b", ["r&b", "soul"]), ("rnb", ["r&b", "soul"]), ("soul", ["soul"]), ("jazz", ["jazz"]), ("classic rock", ["rock"]), ("classical", ["classical"]), ("rock", ["rock"]), ("metal", ["metal"]),
        ("indie", ["indie", "alternative"]), ("country", ["country"]), ("reggae", ["reggae"]), ("folk", ["folk"]), ("chill", ["chill", "ambient"]), ("pop", ["pop"]), ("hits", ["pop"]), ("top 40", ["pop"]), ("charts", ["pop"]),
    ];
    /// <summary>The genres a station's name and tags point to ("KISS DANCE UK", "top 40").</summary>
    public static List<string> Kinds(string words) => [.. kindWords.Where(k => System.Text.RegularExpressions.Regex.IsMatch(words, @"(?<!\w)" + System.Text.RegularExpressions.Regex.Escape(k.Word) + @"(?!\w)", System.Text.RegularExpressions.RegexOptions.IgnoreCase)).SelectMany(k => k.Genres).Distinct()];

    /// <summary>The break is over with your song [at] seconds in: null, it may play out; else the second to go on from, a whole number of bars further so the
    /// beat runs on (a middle verse and chorus left out, the ending kept). [toStation]: it had barely begun, so straight to the station.</summary>
    public static double? Shorten(double at, double length, double bpm, out bool toStation)
    {
        toStation = false;
        if (length - at <= PlaysOutSecs) return null;
        if (at < BarelyBegunSecs) { toStation = true; return null; }
        var by = length - PlaysOutSecs + 4 - at;
        if (bpm is > 50 and < 220) { var bar = 240 / bpm; by = Math.Round(by / bar) * bar; }
        return by < 8 ? null : at + by;
    }
}
