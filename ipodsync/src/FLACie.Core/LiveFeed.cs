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

    /// <summary>Takes [first] into [tape] until [ct] ends it or the station can't be had again for a minute. [again] asks the station once more.</summary>
    public static async Task RunAsync(LiveTape tape, IcyStream.Opened first, Func<CancellationToken, Task<IcyStream.Opened?>> again, Action<string, string> onTitle, Action<string>? log, CancellationToken ct,
        TimeSpan? silence = null, TimeSpan? beyond = null)
    {
        tape.OnName = t => onTitle(t, "");
        var ogg = tape.ContentType.Contains("ogg", StringComparison.OrdinalIgnoreCase); var over = false;
        var limit = silence ?? Silence; IcyStream.Opened? now = first; DateTime? lost = null; var tries = 0; var buf = new byte[16 * 1024];
        while (!ct.IsCancellationRequested)
        {
            if (now is null)
            {
                lost ??= DateTime.UtcNow;
                if (DateTime.UtcNow - lost > TimeSpan.FromSeconds(60)) return;
                now = await AskAsync(again, ct);
                if (now is null) { await Task.Delay(Math.Min(4000, 250 << Math.Min(4, tries++)), ct); continue; }
            }
            using (now.Owner)
            {
                IcyMetaReader? body = null; List<(long At, string Meta)>? early = lost is null ? null : []; var held = new MemoryStream(); DateTime? since = null;
                var (longest, quiet) = (LiveEdge.Longest, LiveEdge.Quiet);
                body = new IcyMetaReader(now.Body, now.MetaInt, t => onTitle(t, body!.LastUrl), m => { if (early is not null) early.Add((body!.AudioBytes, m)); else tape.Say(m); });
                try
                {
                    while (true)
                    {
                        var read = body.ReadAsync(buf, ct).AsTask();
                        // while the old stretch comes in, a short pause says it is all here, or the time a first listener waits for it: a station that
                        // sends its pieces close together never pauses, and the sound stayed away for 15 s with 10 in hand (22 Dec, 2c9)
                        var left = since is { } s0 ? s0 + longest - DateTime.UtcNow : TimeSpan.Zero;
                        if (await Task.WhenAny(read, Task.Delay(early is null || held.Length == 0 ? limit : left < TimeSpan.Zero ? TimeSpan.Zero : left < quiet ? left : quiet, ct)) != read)
                        {
                            _ = read.ContinueWith(x => _ = x.Exception, TaskScheduler.Default);
                            ct.ThrowIfCancellationRequested();
                            if (early is null || held.Length == 0) break;
                            Join(held, early); early = null; if (over) return;
                            var n0 = await Within(read, limit); if (n0 <= 0) break;
                            tape.Add(buf.AsSpan(0, n0)); continue;
                        }
                        var n = await read;
                        if (n <= 0) break;
                        if (early is null) { tape.Add(buf.AsSpan(0, n)); continue; }
                        held.Write(buf, 0, n);
                        if (since is null) { since = DateTime.UtcNow; if (since - lost + limit > (beyond ?? Beyond)) (longest, quiet) = (TimeSpan.FromMilliseconds(500), TimeSpan.FromMilliseconds(200)); }
                        // the very place is in it already: on from there at once
                        if (held.Length > 25 * tape.PerSec || tape.Follows(held.ToArray()) is not null) { Join(held, early); early = null; if (over) return; }
                    }
                    if (early is not null && held.Length > 0) Join(held, early);
                }
                catch (Exception e) when (!ct.IsCancellationRequested && e is IOException or SocketException or ObjectDisposedException) { }
                void Join(MemoryStream sound, List<(long At, string Meta)> words)
                {
                    var all = sound.ToArray(); var gap = (DateTime.UtcNow - lost!.Value).TotalSeconds; var at = tape.Follows(all);
                    // (Ogg goes on only from the very place: else it ends here, and the player joins the station again)
                    if (ogg && at is null) { over = true; return; }
                    var from = at ?? LiveEdge.Cut(all, (int)Math.Min(all.Length, (gap + limit.TotalSeconds) * tape.PerSec));
                    log?.Invoke($"stopped sending; taken up again after {gap + limit.TotalSeconds:0.0} s, " + (at is null ? "as near as could be" : "at the very place"));
                    // the words said before that place were said already; the last of them still holds
                    var i = words.FindLastIndex(w => w.At <= from); var p = from;
                    foreach (var (wa, m) in words.Skip(Math.Max(0, i))) { if (wa > p) { tape.Add(all.AsSpan(p, (int)wa - p)); p = (int)wa; } tape.Say(m); }
                    tape.Add(all.AsSpan(p)); lost = null; tries = 0;
                }
            }
            if (over) return;
            now = null; lost ??= DateTime.UtcNow;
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
    static async Task<int> Within(Task<int> read, TimeSpan limit) => await Task.WhenAny(read, Task.Delay(limit)) == read ? await read : 0;
}
