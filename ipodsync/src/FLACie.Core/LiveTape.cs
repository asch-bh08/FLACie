namespace FLACie.Core;

/// <summary>How a break on a station stands: over or not, how long it has been (or was), and how many seconds of the station wait to be heard after it.</summary>
public sealed record LiveBreak(bool Over, double Length, double Waiting);

/// <summary>
/// One listener's station, recorded as it comes in, so it can be left and come back to at the right place (owner, 17 Dec, 1x7: "make it so a real radio song
/// never gets vutoff"). While a song of yours covers the adverts the station is still taken in here, and the way back begins at the first song after
/// them, at its start, however long your song was. Before, the station was hung up on and joined again wherever it had got to: in the adverts, or half
/// way through a song. What you are behind by then is made up at the next break, whose adverts are already partly past.
/// </summary>
public sealed class LiveTape(double perSec, string contentType, Func<LiveTimeline.Moment, string> kind, long most = 24_000_000)
{
    /// <summary>A song counts once it has been on this long: a name that flickers up between two adverts is no song.</summary>
    public const double SureSecs = 8;
    readonly object gate = new();
    readonly List<(long At, byte[] Sound)> sound = [];
    readonly List<(long At, string Meta)> metas = [];
    readonly LiveTimeline said = new();
    byte[] head = [];
    long end; bool done; int seen;
    TaskCompletionSource more = new(TaskCreationOptions.RunContinuationsAsynchronously);

    public double PerSec => perSec;
    public string ContentType => contentType;
    public double Secs { get { lock (gate) return end / perSec; } }
    public bool Done { get { lock (gate) return done; } }
    /// <summary>The second the listener left at for a song of their own; null while they listen.</summary>
    public double? LeftAt { get; set; }
    /// <summary>When the last reader went, for the recording to end when nobody comes back.</summary>
    public DateTime Idle { get; private set; } = DateTime.UtcNow;

    void Wake() { var m = more; more = new(TaskCreationOptions.RunContinuationsAsynchronously); m.TrySetResult(); }
    public void Add(ReadOnlySpan<byte> b)
    {
        if (b.Length == 0) return;
        lock (gate)
        {
            if (end == 0 && b.Length >= 44 && b[..4].SequenceEqual("RIFF"u8)) head = b[..44].ToArray();
            sound.Add((end, b.ToArray())); end += b.Length;
            while (sound.Count > 1 && end - sound[0].At > most) sound.RemoveAt(0);
            Wake();
        }
    }
    public void Say(string meta) { lock (gate) { metas.Add((end, meta)); said.Add(meta, end / perSec); if (metas.Count > 2000) metas.RemoveRange(0, 500); } }
    public void Finish() { lock (gate) { done = true; Wake(); } }

    /// <summary>The break heard at second [from]: over once a song has been on for a little, and then how much of the station waits from its start.</summary>
    public LiveBreak BreakAt(double from)
    {
        var now = Secs;
        return said.BackAfter(from, kind) is { } b && now - b.Named >= SureSecs ? new(true, Math.Max(0, b.At - from), Math.Max(0, now - b.At)) : new(false, Math.Max(0, now - from), 0);
    }

    /// <summary>From the start on, or, after a break, from the first song after it (a presenter talking into it is kept). Null when the break isn't
    /// over, or this kind of sound can't be begun in the middle (Ogg).</summary>
    public Reader? Open(Action<string, double> onMeta, double? leftAt = null)
    {
        lock (gate)
        {
            if (leftAt is not { } from) { seen++; return new(this, 0, [], onMeta); }
            if (said.BackAfter(from, kind) is not { } b || end / perSec - b.Named < SureSecs) return null;
            var at = (long)(b.At * perSec);
            if (sound.Count == 0 || at < sound[0].At) return null;
            if (head.Length > 0) at = Math.Max(44, at - (at - 44) % 4);
            else if (LiveEdge.FrameFrom(Slice(at, 16384)) is >= 0 and var skip) at += skip;
            else return null;
            seen++;
            return new(this, at, head, onMeta);
        }
    }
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
        internal Reader(LiveTape t, long from, byte[] head, Action<string, double> say)
        {
            (tape, this.from, at, lead, onMeta) = (t, from, from, head, say); lastMeta = from;
            // come back to: nothing is named until the station's own name for the song, so its start is known
            if (from > 0) say("StreamTitle='';", 0);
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
        protected override void Dispose(bool disposing) { if (disposing) lock (tape.gate) { tape.seen--; tape.Idle = DateTime.UtcNow; } base.Dispose(disposing); }
        public override int Read(byte[] b, int o, int c) => ReadAsync(b.AsMemory(o, c)).AsTask().GetAwaiter().GetResult();
        public override bool CanRead => true; public override bool CanSeek => false; public override bool CanWrite => false;
        public override long Length => throw new NotSupportedException(); public override long Position { get => throw new NotSupportedException(); set => throw new NotSupportedException(); }
        public override void Flush() { }
        public override long Seek(long offset, SeekOrigin origin) => throw new NotSupportedException();
        public override void SetLength(long value) => throw new NotSupportedException();
        public override void Write(byte[] buffer, int offset, int count) => throw new NotSupportedException();
    }
    /// <summary>Nobody is listening, and nobody will come back to it.</summary>
    public bool Unwanted(DateTime now) { lock (gate) return seen <= 0 && now - Idle > (LeftAt is null ? TimeSpan.FromSeconds(3) : TimeSpan.FromMinutes(20)); }
}

/// <summary>Which song covers a break, and how it ends with the break (owner, 17 Dec, 1x7).</summary>
public static class BreakSong
{
    /// <summary>Your song may play out when this little is left of it as the break ends.</summary>
    public const double PlaysOutSecs = 22;
    /// <summary>Shorter than this in, it just gives way to the station.</summary>
    public const double BarelyBegunSecs = 35;

    /// <summary>The song to play: by the artists heard on the station or like them, never one played or heard lately, the nearest in length to the break.</summary>
    public static Track? Pick(Library lib, IReadOnlyList<(string Artist, string Title)> heard, ISet<string> lately, double secs, Random? dice = null)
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
        // one of the few that fit best, not always the same one
        var near = pool.DistinctBy(t => Matching.MatchKey(t.Title, t.Artist)).OrderBy(t => Math.Abs(t.DurationMs / 1000.0 - secs)).Take(8).ToList();
        return near.Count == 0 ? null : near[(dice ?? Random.Shared).Next(near.Count)];
    }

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
