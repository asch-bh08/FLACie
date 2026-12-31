using System.Collections.Concurrent;

namespace FLACie.Server;

/// <summary>
/// One press on play, timed on the server: how long until the first bytes of sound left, and what was waited for on the way. One line per press, in the
/// server's log and in the timing file (<see cref="TapTimingLog"/>). Only a clock is read: nothing is asked for and nothing waits for it.
/// </summary>
public sealed class PlayTiming
{
    readonly Func<long> now;
    readonly long start;
    readonly List<(string What, long Ms)> waits = [];
    (string What, long At)? open;
    bool told;

    public PlayTiming(Func<long>? clockMs = null)
    {
        now = clockMs ?? (() => Environment.TickCount64);
        start = now();
    }

    /// <summary>A wait begins (one already open ends here).</summary>
    public void Begin(string what) { lock (waits) { Close(); open = (what, now()); } }
    public void End() { lock (waits) Close(); }

    void Close()
    {
        if (open is not var (what, at)) return;
        open = null;
        var ms = now() - at;
        var i = waits.FindIndex(w => w.What == what);
        if (i < 0) waits.Add((what, ms)); else waits[i] = (what, waits[i].Ms + ms);
    }

    /// <summary>The press's line, once: null every time after the first.</summary>
    /// <param name="gaveUp">The browser left before any sound was sent.</param>
    public string? Line(string song, int status, bool gaveUp = false)
    {
        lock (waits)
        {
            if (told) return null;
            told = true;
            Close();
            var ms = now() - start;
            var head = gaveUp ? $"given up after {ms} ms" : status >= 400 ? $"failed ({status}) after {ms} ms" : $"first bytes after {ms} ms";
            var on = string.Join(", ", waits.Where(w => w.Ms > 0).Select(w => $"{w.What} {w.Ms} ms"));
            return $"Play: {head} for {song}; waited for {(on.Length > 0 ? on : "nothing")}";
        }
    }

    /// <summary>A request that stands for a press: from the start of the song. Safari asks for the first two bytes and then for the song: the second ask
    /// within three seconds is the same press (<paramref name="recent"/> remembers).</summary>
    public static bool IsPress(ConcurrentDictionary<string, long> recent, string key, string? range, long atMs)
    {
        if (range is { Length: > 0 } && !range.StartsWith("bytes=0-", StringComparison.OrdinalIgnoreCase)) return false;
        if (recent.TryGetValue(key, out var last) && atMs - last < 3000) return false;
        recent[key] = atMs;
        if (recent.Count > 200) foreach (var (k, v) in recent) if (atMs - v >= 3000) recent.TryRemove(k, out _);
        return true;
    }

    static readonly ConcurrentDictionary<string, long> pressed = new();

    /// <summary>Writes the press's line when the answer's first bytes go out, or when the request ends without any.</summary>
    public void Watch(HttpContext ctx, ILogger log, string song)
    {
        void Tell(bool gaveUp)
        {
            if (Line(song, ctx.Response.StatusCode, gaveUp) is not { } line) return;
            log.LogInformation("{Line}", line);
            TapTimingLog.Write(line);
        }
        ctx.Response.OnStarting(() => { Tell(ctx.RequestAborted.IsCancellationRequested); return Task.CompletedTask; });
        ctx.Response.OnCompleted(() => { Tell(ctx.RequestAborted.IsCancellationRequested); return Task.CompletedTask; });
    }

    /// <summary>The timing for this request when it is a press, else null.</summary>
    public static PlayTiming? ForPress(HttpContext ctx, string key) =>
        IsPress(pressed, key, ctx.Request.Headers.Range.ToString(), Environment.TickCount64) ? new PlayTiming() : null;
}
