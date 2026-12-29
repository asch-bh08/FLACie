using System.Net.Sockets;

namespace FLACie.Core;

/// <summary>
/// Keeps a station coming in when its connection freezes or drops (owner, 17 Dec, 1z8: "…"). KISS's servers sometimes just
/// stop sending, with the line still open: nothing noticed until the listener's own cushion had run out, and then the station was joined again after a
/// silence. Here [Silence] without sound is enough: the station is asked again at once, and as it hands every new listener the last ten seconds or so, the
/// very place the old connection stopped is found in them and the sound goes on from there, with nothing missing and nothing heard twice.
/// </summary>
public static class LiveFeed
{
    /// <summary>Stations send a piece every 0.4 to 1.6 s; the listener has at least 5 s banked.</summary>
    public static readonly TimeSpan Silence = TimeSpan.FromSeconds(2.6);

    /// <summary>A station hands over its last ten seconds or so. Away for longer than this, the place it stopped at is not in them any more: it is looked for only
    /// briefly, not for the second and a half a first listener waits, all of it silence as the bank of sound ran out long before (24 Dec, 2c9). A browser has 8 to 10 s
    /// in hand (it plays whole blocks of 32 kB only), so from 9 s on; it was 15, and a station away for ten came back a second and a half late.</summary>
    public static readonly TimeSpan Beyond = TimeSpan.FromSeconds(9);

    /// <summary>The shortest silence that has the station asked again, on one whose pieces come close together ([Patience]).</summary>
    public static readonly TimeSpan Soonest = TimeSpan.FromSeconds(1.2);
    /// <summary>How long this station may be quiet before it is asked again: half as long again as the longest of its last pauses but one (one hiccup says nothing), [Silence] at most and until a few are known.
    /// All of that wait is lost for good on a station that hands a new listener little or no old sound (4t6).</summary>
    public static TimeSpan Patience(IReadOnlyCollection<double> pauses) => pauses.Count < 8 ? Silence : TimeSpan.FromSeconds(Math.Clamp(pauses.OrderDescending().ElementAt(1) * 1.5 + 0.3, Soonest.TotalSeconds, Silence.TotalSeconds));

    /// <summary>How long a station that lost some of its sound is taken in over two lines, from the last time it did.</summary>
    public static readonly TimeSpan Beside = TimeSpan.FromMinutes(10);
    /// <summary>Takes [first] into [tape] until [ct] ends it or the station can't be had again for a minute. [again] asks the station once more. A line that goes quiet is
    /// not hung up on until another one has taken its place: a station that only held its sound back goes on where it was, and what a new line leaves out is not lost
    /// (4t6: with two seconds of old sound from the station, every pause of four took two out of what the listener has in hand, until it ran dry).
    /// A station whose new line did not hold the place the old one stopped at gets a second line beside the first for [Beside]: it has the sound of the last seconds
    /// ready when the first stops, so nothing is lost at the next stop.</summary>
    public static async Task RunAsync(LiveTape tape, IcyStream.Opened first, Func<CancellationToken, Task<IcyStream.Opened?>> again, Action<string, string> onTitle, Action<string>? log, CancellationToken ct,
        TimeSpan? silence = null, TimeSpan? beyond = null)
    {
        tape.OnName = t => onTitle(t, "");
        var ogg = tape.ContentType.Contains("ogg", StringComparison.OrdinalIgnoreCase); var pauses = new Queue<double>();
        // [now]: the line that is taken in, or a new one whose first sound is gathered; [old]: the quiet one before it; [lost]: when sound last came, while it is away
        Feed? now = new(first, tape, onTitle, fresh: false), old = null; DateTime? lost = null; var came = DateTime.UtcNow;
        Task<IcyStream.Opened?>? asking = null; CancellationTokenSource? stop = null;
        // [spare]: the second line, wanted until [twice]
        Feed? spare = null; var twice = DateTime.MinValue;
        void Ask(DateTime until) { stop = CancellationTokenSource.CreateLinkedTokenSource(ct); asking = AskOnAsync(again, until, stop.Token); }
        void Hush()
        {
            stop?.Cancel(); stop = null;
            asking?.ContinueWith(x => { if (x.Status == TaskStatus.RanToCompletion) x.Result?.Owner.Dispose(); else _ = x.Exception; }, TaskScheduler.Default); asking = null;
        }
        // the quiet line sends again: on with it, and whatever was asked meanwhile is hung up
        void Resumed(int n)
        {
            Hush(); now?.Dispose(); now = old; old = null; tape.Add(now!.Bytes(n)); came = DateTime.UtcNow;
            log?.Invoke($"paused for {(came - lost!.Value).TotalSeconds:0.0} s and went on by itself"); lost = null;
        }
        try
        {
            while (true)
            {
                ct.ThrowIfCancellationRequested();
                if (now is null)
                {
                    lost ??= DateTime.UtcNow;
                    if (spare is not null)
                    {
                        now = spare; spare = null; now.Since = DateTime.UtcNow;
                        if (tape.Follows(now.Held.ToArray()) is not null && !Join()) return;
                        continue;
                    }
                    if (asking is null) Ask(lost.Value + TimeSpan.FromSeconds(60));
                    if (old is not null && await Task.WhenAny(old.Next(ct), asking) != asking)
                    {
                        if (await old.TakenAsync(ct) is > 0 and var k) Resumed(k); else { old.Dispose(); old = null; }
                        continue;
                    }
                    var got = await asking; asking = null; stop = null;
                    if (got is null) return;
                    now = new(got, tape, onTitle, fresh: true);
                }
                var read = now.Next(ct);
                if (now.Early is null)
                {
                    var most = silence ?? Patience(pauses);
                    if (DateTime.UtcNow < twice && spare is null && asking is null) Ask(twice);
                    if (spare is not null && (DateTime.UtcNow >= twice || DateTime.UtcNow - spare.Last > Silence)) { spare.Dispose(); spare = null; continue; }
                    var quiet = came + most - DateTime.UtcNow; List<Task> on = [read, Task.Delay(quiet > TimeSpan.Zero ? quiet : TimeSpan.Zero, ct)];
                    if (spare is not null) on.Add(spare.Next(ct)); if (asking is not null) on.Add(asking);
                    var done1 = await Task.WhenAny(on); ct.ThrowIfCancellationRequested();
                    if (done1 == on[1]) { lost = came; old = now; now = null; continue; }
                    if (done1 == asking) { spare = await asking is { } two ? new(two, tape, onTitle, fresh: true) : null; asking = null; stop = null; continue; }
                    if (done1 != read)
                    {
                        if (await spare!.TakenAsync(ct) is > 0 and var k) spare.Keep(k, (int)(20 * tape.PerSec)); else { spare.Dispose(); spare = null; }
                        continue;
                    }
                    var n = await now.TakenAsync(ct);
                    if (n <= 0) { now.Dispose(); now = null; continue; }
                    tape.Add(now.Bytes(n));
                    var pause = (DateTime.UtcNow - came).TotalSeconds; came = DateTime.UtcNow;
                    if (pause > 0.05) { pauses.Enqueue(pause); if (pauses.Count > 40) pauses.Dequeue(); }
                    continue;
                }
                // a new line. While its old stretch comes in, a short pause says it is all here, or the time a first listener waits for it: a station that
                // sends its pieces close together never pauses, and the sound stayed away for 15 s with 10 in hand (22 Dec, 2c9)
                var left = now.Since is { } s0 ? s0 + now.Longest - DateTime.UtcNow : TimeSpan.Zero;
                var wait = Task.Delay(now.Held.Length == 0 ? silence ?? Silence : left < TimeSpan.Zero ? TimeSpan.Zero : left < now.Quiet ? left : now.Quiet, ct);
                var done = old is null ? await Task.WhenAny(read, wait) : await Task.WhenAny(read, old.Next(ct), wait);
                ct.ThrowIfCancellationRequested();
                if (done == wait)
                {
                    if (now.Held.Length == 0) { now.Dispose(); now = null; continue; }
                    if (!Join()) return;
                }
                else if (done != read)
                {
                    if (await old!.TakenAsync(ct) is > 0 and var k) Resumed(k); else { old.Dispose(); old = null; }
                }
                else
                {
                    var n = await now.TakenAsync(ct);
                    if (n <= 0) { if (now.Held.Length > 0 && !Join()) return; now.Dispose(); now = null; continue; }
                    now.Held.Write(now.Bytes(n));
                    if (now.Since is null) { now.Since = DateTime.UtcNow; if (now.Since - lost > (beyond ?? Beyond)) (now.Longest, now.Quiet) = (TimeSpan.FromMilliseconds(500), TimeSpan.FromMilliseconds(200)); }
                    // the very place is in it already: on from there at once
                    if ((now.Held.Length > 25 * tape.PerSec || tape.Follows(now.Held.ToArray()) is not null) && !Join()) return;
                }
            }
        }
        finally { Hush(); now?.Dispose(); old?.Dispose(); spare?.Dispose(); }

        // the new line's first sound, from the place the station stopped at; false: it can't go on from there
        bool Join()
        {
            var all = now!.Held.ToArray(); var gap = (DateTime.UtcNow - lost!.Value).TotalSeconds; var at = tape.Follows(all); var words = now.Early!; now.Early = null;
            // (Ogg goes on only from the very place: else it ends here, and the player joins the station again)
            if (ogg && at is null) return false;
            var from = at ?? LiveEdge.Cut(all, (int)Math.Min(all.Length, gap * tape.PerSec));
            log?.Invoke($"stopped sending; taken up again after {gap:0.0} s, " + (at is null ? "as near as could be" : "at the very place"));
            // the words said before that place were said already; the last of them still holds
            var i = words.FindLastIndex(w => w.At <= from); var p = from;
            foreach (var (wa, m) in words.Skip(Math.Max(0, i))) { if (wa > p) { tape.Add(all.AsSpan(p, (int)wa - p)); p = (int)wa; } tape.Say(m); }
            if (at is null || DateTime.UtcNow < twice) twice = DateTime.UtcNow + Beside;
            tape.Add(all.AsSpan(p)); old?.Dispose(); old = null; lost = null; came = DateTime.UtcNow; now.Held = new();
            return true;
        }
    }

    /// <summary>One line to the station: a read under way is never thrown away, so it can wait beside another line.</summary>
    sealed class Feed : IDisposable
    {
        readonly IcyStream.Opened line; readonly IcyMetaReader body; readonly byte[] buf = new byte[16 * 1024]; Task<int>? read;
        /// <summary>The station's words along a new line's first sound, until it is joined; null: they go straight on.</summary>
        public List<(long At, string Meta)>? Early;
        public MemoryStream Held = new(); public DateTime? Since; public TimeSpan Longest = LiveEdge.Longest, Quiet = LiveEdge.Quiet;
        public Feed(IcyStream.Opened line, LiveTape tape, Action<string, string> onTitle, bool fresh)
        {
            this.line = line; Early = fresh ? [] : null; IcyMetaReader? b = null;
            body = b = new(line.Body, line.MetaInt, t => onTitle(t, b!.LastUrl), m => { if (Early is not null) Early.Add((b!.AudioBytes - gone, m)); else tape.Say(m); });
        }
        /// <summary>When a second line last gave sound.</summary>
        public DateTime Last = DateTime.UtcNow;
        /// <summary>[n] bytes more of a second line's sound: the last [most] are kept, and the words along them.</summary>
        public void Keep(int n, int most)
        {
            Held.Write(Bytes(n)); Last = DateTime.UtcNow; if (Held.Length < 2 * most) return;
            var all = Held.ToArray(); var off = all.Length - most; Held = new(); Held.Write(all.AsSpan(off)); gone += off;
            var i = Early!.FindLastIndex(w => w.At <= off); Early = [.. Early.Skip(Math.Max(0, i)).Select(w => (Math.Max(0, w.At - off), w.Meta))];
        }
        long gone;
        public Task<int> Next(CancellationToken ct) => read ??= body.ReadAsync(buf, ct).AsTask();
        /// <summary>The bytes the read under way brought, 0 when the line ended or broke.</summary>
        public async Task<int> TakenAsync(CancellationToken ct)
        {
            var r = Next(ct); read = null;
            try { return await r; } catch (Exception e) when (!ct.IsCancellationRequested && e is IOException or SocketException or ObjectDisposedException) { return 0; }
        }
        public ReadOnlySpan<byte> Bytes(int n) => buf.AsSpan(0, n);
        public void Dispose() { read?.ContinueWith(x => _ = x.Exception, TaskScheduler.Default); line.Owner.Dispose(); }
    }

    /// <summary>[AskAsync] again and again until [until], a little longer apart each time; null when the station gave nothing by then.</summary>
    static async Task<IcyStream.Opened?> AskOnAsync(Func<CancellationToken, Task<IcyStream.Opened?>> again, DateTime until, CancellationToken ct)
    {
        for (var tries = 0; DateTime.UtcNow <= until; tries++)
        {
            if (await AskAsync(again, ct) is { } o) return o;
            await Task.Delay(Math.Min(4000, 250 << Math.Min(4, tries)), ct);
        }
        return null;
    }
    /// <summary>The station once more: asked again every [Next] until one of the calls gives sound, the first that does is the one. In a bad spell its servers leave
    /// a call hanging, or answer it and send nothing: waited out one at a time, that was 11 and 15 s of a station whose next call would have been answered, with ten
    /// seconds in hand (28 Dec, 4t6). Null when nothing came within 6 s, or every call was turned away.</summary>
    static async Task<IcyStream.Opened?> AskAsync(Func<CancellationToken, Task<IcyStream.Opened?>> again, CancellationToken ct)
    {
        var calls = new List<(Task<IcyStream.Opened?> Call, CancellationTokenSource Stop)>(); var made = 0; var from = DateTime.UtcNow; IcyStream.Opened? won = null;
        try
        {
            while (true)
            {
                if (made < 5) { made++; var stop = CancellationTokenSource.CreateLinkedTokenSource(ct); calls.Add((One(stop.Token), stop)); }
                var left = from + TimeSpan.FromSeconds(6) - DateTime.UtcNow; if (left <= TimeSpan.Zero) return null;
                var wait = Task.Delay(made < 5 && left > Next ? Next : left, ct);
                while (calls.Count > 0 && await Task.WhenAny([.. calls.Select(x => (Task)x.Call), wait]) is var done && done != wait)
                {
                    var i = calls.FindIndex(x => x.Call == done); won = await calls[i].Call; calls.RemoveAt(i);
                    if (won is not null) return won;
                }
                ct.ThrowIfCancellationRequested();
                if (calls.Count == 0) return null;   // (turned away: the pause between tries is the caller's)
            }
        }
        finally { foreach (var (call, stop) in calls) { stop.Cancel(); _ = call.ContinueWith(x => { if (x.Status == TaskStatus.RanToCompletion) x.Result?.Owner.Dispose(); }, TaskScheduler.Default); } }

        async Task<IcyStream.Opened?> One(CancellationToken stop)
        {
            IcyStream.Opened? o = null;
            try
            {
                o = await again(stop); if (o is null) return null;
                var first = new byte[4096]; var n = await o.Body.ReadAsync(first, stop);
                if (n > 0) return o with { Body = new Begun(first.AsMemory(0, n), o.Body) };
            }
            catch (Exception e) when (e is OperationCanceledException or IOException or SocketException or ObjectDisposedException or System.Security.Authentication.AuthenticationException) { }
            o?.Owner.Dispose(); return null;
        }
    }
    /// <summary>How long a call to the station may give nothing before another is made beside it.</summary>
    static readonly TimeSpan Next = TimeSpan.FromSeconds(1);
    /// <summary>A stream whose first bytes were read already.</summary>
    sealed class Begun(Memory<byte> first, Stream rest) : Stream
    {
        public override ValueTask<int> ReadAsync(Memory<byte> to, CancellationToken ct = default)
        {
            if (first.Length == 0) return rest.ReadAsync(to, ct);
            var n = Math.Min(first.Length, to.Length); first[..n].CopyTo(to); first = first[n..]; return ValueTask.FromResult(n);
        }
        public override int Read(byte[] b, int o, int c) => throw new NotSupportedException();
        public override bool CanRead => true; public override bool CanSeek => false; public override bool CanWrite => false; public override long Length => throw new NotSupportedException();
        public override long Position { get => throw new NotSupportedException(); set => throw new NotSupportedException(); }
        public override void Flush() { } public override long Seek(long o, SeekOrigin s) => throw new NotSupportedException(); public override void SetLength(long v) => throw new NotSupportedException();
        public override void Write(byte[] b, int o, int c) => throw new NotSupportedException();
        protected override void Dispose(bool all) { if (all) rest.Dispose(); base.Dispose(all); }
    }
}
