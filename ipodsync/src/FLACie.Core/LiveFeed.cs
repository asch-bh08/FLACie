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

    /// <summary>A connection that fell quiet is kept this much longer than [Silence] beside the new one, when the new one does not hold the place the sound stopped at: half of
    /// what a listener has in hand is still there then. A station that only paused sends all of it over the old line, with nothing missing (31 Dec, 4t6).</summary>
    static readonly TimeSpan Patient = TimeSpan.FromSeconds(2.4);
    /// <summary>The most that is heard twice to make up for sound that was lost: what a player wants in hand before it plays again.</summary>
    public const double MakeUpSecs = 4;

    /// <summary>One connection to the station. [Early]: the station's words while its old sound is still being compared, null once it is the one listened to.</summary>
    sealed class Line : IDisposable
    {
        readonly IcyStream.Opened opened;
        public readonly IcyMetaReader Body; public readonly byte[] Buf = new byte[16 * 1024]; public List<(long At, string Meta)>? Early; public Task<int>? Next;
        public Line(IcyStream.Opened o, bool again, LiveTape tape, Action<string, string> onTitle)
        {
            opened = o; Early = again ? [] : null; IcyMetaReader? b = null;
            b = new IcyMetaReader(o.Body, o.MetaInt, t => onTitle(t, b!.LastUrl), m => { if (Early is { } e) e.Add((b!.AudioBytes, m)); else tape.Say(m); }); Body = b;
        }
        public Task<int> Read(CancellationToken ct) => Next ??= Body.ReadAsync(Buf, ct).AsTask();
        public void Dispose() { _ = Next?.ContinueWith(x => _ = x.Exception, TaskScheduler.Default); opened.Owner.Dispose(); }
    }

    /// <summary>Takes [first] into [tape] until [ct] ends it or the station can't be had again for a minute. [again] asks the station once more.</summary>
    public static async Task RunAsync(LiveTape tape, IcyStream.Opened first, Func<CancellationToken, Task<IcyStream.Opened?>> again, Action<string, string> onTitle, Action<string>? log, CancellationToken ct,
        TimeSpan? silence = null, TimeSpan? beyond = null)
    {
        tape.OnName = t => onTitle(t, "");
        var ogg = tape.ContentType.Contains("ogg", StringComparison.OrdinalIgnoreCase); var over = false; var limit = silence ?? Silence; var tries = 0;
        // [cameAt]: when sound last came; [lost]: since when the station is asked for. [old]: a connection that fell quiet and may yet go on
        var cameAt = DateTime.UtcNow; DateTime? lost = null; Line? on = new(first, false, tape, onTitle), old = null;
        try
        {
            while (!ct.IsCancellationRequested)
            {
                if (on is null)
                {
                    lost ??= DateTime.UtcNow;
                    if (DateTime.UtcNow - lost > TimeSpan.FromSeconds(60)) return;
                    using var stop = CancellationTokenSource.CreateLinkedTokenSource(ct); var ask = AskAsync(again, stop.Token); var went = false;
                    while (!went && !ask.IsCompleted) went = await WentOnAsync(ask);
                    if (went) { stop.Cancel(); _ = ask.ContinueWith(x => { if (x.Status == TaskStatus.RanToCompletion) x.Result?.Owner.Dispose(); else _ = x.Exception; }, TaskScheduler.Default); GoOn(); continue; }
                    if (await ask is { } o) on = new(o, true, tape, onTitle);
                    // (a second at most: it was up to four, all of it silence once the station was there again)
                    else { if (await WentOnAsync(Task.Delay(Math.Min(1000, 250 << Math.Min(2, tries++)), ct))) GoOn(); ct.ThrowIfCancellationRequested(); continue; }
                }
                var line = on; var held = new MemoryStream(); DateTime? since = null; var (longest, quiet) = (LiveEdge.Longest, LiveEdge.Quiet); var (late, resumed, silent) = (false, false, false);
                try
                {
                    while (true)
                    {
                        var read = line.Read(ct); var now = DateTime.UtcNow;
                        // while the old stretch comes in, a short pause says it is all here, or the time a first listener waits for it: a station that
                        // sends its pieces close together never pauses, and the sound stayed away for 15 s with 10 in hand (22 Dec, 2c9)
                        var wait = line.Early is null || held.Length == 0 ? limit : late && old is not null ? cameAt + limit + Patient - now : since!.Value + longest - now is var left && left < quiet ? left : quiet;
                        using var enough = CancellationTokenSource.CreateLinkedTokenSource(ct); var pause = Task.Delay(wait < TimeSpan.Zero ? TimeSpan.Zero : wait, enough.Token);
                        if (await WentOnAsync(Task.WhenAny(read, pause))) { resumed = true; break; }
                        if (!read.IsCompleted)
                        {
                            ct.ThrowIfCancellationRequested();
                            if (!pause.IsCompleted) continue;   // (only the old connection ended)
                            if (line.Early is null) { silent = true; break; }
                            if (held.Length == 0) break;
                            // the place is not in it: a little longer for the old connection, unless what was in hand is gone by now
                            if (!late && old is not null && since - cameAt <= (beyond ?? Beyond) && DateTime.UtcNow < cameAt + limit + Patient) { late = true; continue; }
                            Join(); if (over) return;
                            continue;
                        }
                        enough.Cancel(); line.Next = null;
                        var n = await read;
                        if (n <= 0) break;
                        if (line.Early is null) { tape.Add(line.Buf.AsSpan(0, n)); cameAt = DateTime.UtcNow; lost = null; tries = 0; continue; }
                        held.Write(line.Buf, 0, n);
                        if (since is null) { since = DateTime.UtcNow; if (since - cameAt > (beyond ?? Beyond)) (longest, quiet) = (TimeSpan.FromMilliseconds(500), TimeSpan.FromMilliseconds(200)); }
                        // the very place is in it already: on from there at once
                        if (held.Length > 25 * tape.PerSec || tape.Follows(held.ToArray()) is not null) { Join(); if (over) return; }
                    }
                    if (!resumed && line.Early is not null && held.Length > 0) Join();
                }
                catch (Exception e) when (!ct.IsCancellationRequested && e is IOException or SocketException or ObjectDisposedException) { }
                if (over) return;
                on = null;
                if (silent) old = line; else line.Dispose();
                if (resumed) GoOn(); else lost ??= DateTime.UtcNow;

                void Join()
                {
                    var all = held.ToArray(); var words = line.Early!; var away = (DateTime.UtcNow - cameAt).TotalSeconds; var at = tape.Follows(all);
                    // (Ogg goes on only from the very place: else it ends here, and the player joins the station again)
                    if (ogg && at is null) { over = true; return; }
                    line.Early = null; old?.Dispose(); old = null;
                    var from = at ?? LiveEdge.Cut(all, (int)Math.Min(all.Length, Math.Max(1, away) * tape.PerSec));
                    // what was lost for good is made up for with the last sound again: skipped, each drop took that much from what the listener has in hand, and after a
                    // few of them, half a minute apart, nothing was left and every next one was a silence (31 Dec, 4t6)
                    if (at is null && (all.Length - from) / tape.PerSec is var got) tape.Repeat(Math.Min(away - got, away > Beyond.TotalSeconds ? MakeUpSecs - got : MakeUpSecs));
                    log?.Invoke($"stopped sending; taken up again after {away:0.0} s, " + (at is null ? "as near as could be" : "at the very place"));
                    // the words said before that place were said already; the last of them still holds
                    var i = words.FindLastIndex(w => w.At <= from); var p = from;
                    foreach (var (wa, m) in words.Skip(Math.Max(0, i))) { if (wa > p) { tape.Add(all.AsSpan(p, (int)wa - p)); p = (int)wa; } tape.Say(m); }
                    tape.Add(all.AsSpan(p)); if (all.Length > from) cameAt = DateTime.UtcNow; lost = null; tries = 0;
                }
            }
        }
        finally { on?.Dispose(); old?.Dispose(); }

        // the quiet connection sends again: on with it, nothing is missing
        void GoOn() { on = old; old = null; log?.Invoke($"paused for {(DateTime.UtcNow - cameAt).TotalSeconds:0.0} s, and went on"); }
        // waits for [other]; true when the connection that fell quiet gave sound before it, false too when that one ended
        async Task<bool> WentOnAsync(Task other)
        {
            if (old is not { } o) { await Task.WhenAny(other); return false; }
            var read = o.Read(ct);
            if (await Task.WhenAny(read, other) != read) return false;
            if (read.Status == TaskStatus.RanToCompletion && read.Result > 0) return true;
            o.Dispose(); old = null; return false;
        }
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
