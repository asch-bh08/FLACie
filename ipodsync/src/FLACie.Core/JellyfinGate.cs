using System.Net;

namespace FLACie.Core;

/// <summary>Who is asking, which decides who waits: a song that is playing (its stream and its info) goes first, what is on screen (rows, their covers) next,
/// and background work (library sync, probes, charts) only when nothing else is waiting, the server is not slow and nobody is streaming.
/// <see cref="Prefetch"/> is background work too (the start of the next song), but it is made to run while the current song streams (that is its job),
/// so it is not held by an open stream, only by a slow server, an open breaker or anything more important waiting.</summary>
public enum GatePriority { Playing = 0, Visible = 1, Background = 2, Prefetch = 3 }

public enum BreakerState { Closed, Open, HalfOpen }

/// <summary>Jellyfin did not accept the request for a reason that may pass (429 or 5xx); <see cref="RetryAfter"/> is what it asked us to wait.</summary>
public sealed class JellyfinHttpException(HttpStatusCode status, string message, TimeSpan? retryAfter = null) : HttpRequestException(message, null, status)
{
    public TimeSpan? RetryAfter { get; } = retryAfter;
}

/// <summary>The circuit breaker is open: Jellyfin has been failing, so requests fail at once instead of piling up on it.</summary>
public sealed class JellyfinUnavailableException(TimeSpan wait) : HttpRequestException($"Jellyfin is not answering; waiting {Math.Ceiling(wait.TotalSeconds)} s before trying again.")
{
    public TimeSpan Wait { get; } = wait;
}

public sealed class GateOptions
{
    public int MinLimit { get; set; } = 1;
    public int MaxLimit { get; set; } = 8;
    public int InitialLimit { get; set; } = 5;
    /// <summary>A request slower than this shrinks the limit (and holds background work back while the average stays above it).</summary>
    public int SlowMs { get; set; } = 1500;
    /// <summary>A request faster than this counts toward growing the limit.</summary>
    public int FastMs { get; set; } = 500;
    /// <summary>A shared request without an answer for this long hangs: the song a person is looking at asks anew instead of joining it.</summary>
    public int HangingMs { get; set; } = 10_000;
    public int FastRunToGrow { get; set; } = 8;
    public int MaxRetries { get; set; } = 2;
    public int BreakerFailures { get; set; } = 6;
    public TimeSpan CoolDown { get; set; } = TimeSpan.FromSeconds(15);
    public TimeSpan BaseBackoff { get; set; } = TimeSpan.FromMilliseconds(250);
    public TimeSpan MaxBackoff { get; set; } = TimeSpan.FromSeconds(8);
    /// <summary>The longest Retry-After a retry waits for; a longer one sends the answer back at once instead of holding the caller.</summary>
    public TimeSpan MaxRetryAfter { get; set; } = TimeSpan.FromSeconds(30);
    /// <summary>At most this many background requests run at once (and always one slot is left for the others).</summary>
    public int MaxBackground { get; set; } = 2;
    /// <summary>Minimum time between two shrinks, so one bad burst does not collapse the limit to 1.</summary>
    public TimeSpan ShrinkEvery { get; set; } = TimeSpan.FromSeconds(1);
}

/// <summary>What the admin page shows.</summary>
public sealed record GateMetrics(int Queued, int InFlight, int PeakInFlight, int Limit, BreakerState Breaker, long Retries, long Coalesced, long FastFails, double LatencyMs, int BackgroundHeld);

/// <summary>
/// The one door every request to Jellyfin goes through. A limited number run at once (an adaptive limit: it grows by one after a run of fast answers and halves
/// when Jellyfin is slow, answers 429 or 5xx, or times out), the rest wait in a priority queue. A failing Jellyfin trips a circuit breaker: requests fail fast for a
/// cool-down, then one probe goes through. Identical GETs in flight are shared. A caller that gives up leaves the queue, or cancels its request in flight.
/// </summary>
public sealed class JellyfinGate
{
    static readonly AsyncLocal<GatePriority?> ambient = new();
    /// <summary>The priority of requests made from the current async flow (Visible unless a caller said otherwise).</summary>
    public static GatePriority Current => ambient.Value ?? GatePriority.Visible;
    /// <summary>Everything started inside the returned scope has this priority.</summary>
    public static IDisposable Use(GatePriority p) { var old = ambient.Value; ambient.Value = p; return new Restore(old); }
    sealed class Restore(GatePriority? old) : IDisposable { public void Dispose() => ambient.Value = old; }

    public GateOptions Options { get; }
    /// <summary>True while someone is streaming: background work waits.</summary>
    public Func<bool> Streaming { get; set; } = () => false;
    public Func<long> NowMs { get; set; } = () => Environment.TickCount64;
    public Func<TimeSpan, CancellationToken, Task> Delay { get; set; } = Task.Delay;
    public Random Rng { get; set; } = new();

    readonly object lk = new();
    readonly LinkedList<Waiter>[] queues = [new(), new(), new(), new()];
    int inFlight, bgInFlight, preInFlight, limit, peak, fastRun, consecutiveFailures;
    long retries, coalescedCount, fastFails, lastShrinkAt = -1_000_000_000_000, openUntil;   // (not long.MinValue: "now - that" would overflow and the first shrink would be skipped)
    double ewma;
    bool haveEwma, probeInFlight, redispatchScheduled;
    BreakerState state = BreakerState.Closed;
    string lastFailure = "";
    static string Say(Exception e) => e.GetType().Name + ": " + e.Message + (e.InnerException is { } i ? " / " + i.GetType().Name + ": " + i.Message : "");
    /// <summary>Jellyfin has just been given a rest (the breaker opened): the last thing that went wrong, for the log.</summary>
    public event Action<string>? Rested;

    // ---- one gate a server ----

    readonly Dictionary<string, JellyfinGate> others = new(StringComparer.OrdinalIgnoreCase);
    /// <summary>The server this gate itself is for (host and port); the first one asked when not given.</summary>
    public string? Server { get; set; }

    /// <summary>The gate of the server [url] is on. People may use different Jellyfin servers: one that is switched off stops nobody else's (its failures
    /// opened the one breaker for all, and even signing in to a working server said "can't reach the server").</summary>
    public JellyfinGate For(string? url)
    {
        if (!Uri.TryCreate(url, UriKind.Absolute, out var u)) return this;
        lock (others)
        {
            Server ??= u.Authority;
            if (Server.Equals(u.Authority, StringComparison.OrdinalIgnoreCase)) return this;
            if (others.TryGetValue(u.Authority, out var g)) return g;
            if (others.Count >= 200) others.Clear();   // (any address can be typed at sign-in; one still in use is made again)
            g = new JellyfinGate(Options) { Server = u.Authority, Streaming = Streaming, NowMs = NowMs, Delay = Delay, Rng = Rng };
            g.Rested += why => Rested?.Invoke(why);
            return others[u.Authority] = g;
        }
    }

    public JellyfinGate(GateOptions? options = null) { Options = options ?? new(); limit = Math.Clamp(Options.InitialLimit, Options.MinLimit, Options.MaxLimit); }

    sealed class Waiter { public required GatePriority P; public bool Probe; public TaskCompletionSource<bool> Start = new(TaskCreationOptions.RunContinuationsAsynchronously); public LinkedListNode<Waiter>? Node; }

    public int Limit { get { lock (lk) return limit; } }

    /// <summary>How long requests waited for their turn, by priority (the last 500 of each): what "everything is slow" feels like.</summary>
    public GateWaits Waits { get; } = new();
    public BreakerState Breaker { get { lock (lk) { Tick(); return state; } } }
    public GateMetrics Metrics() { lock (lk) { Tick(); return new(queues.Sum(q => q.Count), inFlight, peak, limit, state, retries, coalescedCount, fastFails, ewma, queues[2].Count + queues[3].Count); } }

    // ---- running a request ----

    /// <summary>Runs <paramref name="send"/> under the gate. Transient failures (429, 5xx, timeouts, connection errors) are retried up to
    /// <paramref name="maxRetries"/> times after a jittered back-off (or the server's Retry-After); other exceptions come straight back.
    /// <paramref name="classify"/> lets a caller that returns a response instead of throwing say which responses count as a failure.</summary>
    /// <param name="slowMs">What counts as slow for this call (a page of 500 songs with their streams legitimately takes longer than a cover): its time is scaled
    /// so that it is judged against <see cref="GateOptions.SlowMs"/> as a fraction of this. Default: <see cref="GateOptions.SlowMs"/>.</param>
    public async Task<T> RunAsync<T>(GatePriority priority, Func<CancellationToken, Task<T>> send, CancellationToken ct, int? maxRetries = null, Func<T, Exception?>? classify = null, int? slowMs = null)
    {
        var allowed = maxRetries ?? Options.MaxRetries;
        for (var attempt = 0; ; attempt++)
        {
            var asked = NowMs();
            var probe = await AcquireAsync(priority, ct);
            var t0 = NowMs();
            Waits.Add(priority, t0 - asked);
            Exception? fail = null, thrown = null; T result = default!; var ok = false;
            try { result = await send(ct); fail = classify?.Invoke(result); ok = fail is null; }
            catch (OperationCanceledException) when (ct.IsCancellationRequested) { Release(priority, t0, Outcome.Neutral, slowMs, probe); throw; }
            catch (Exception e) when (IsTransient(e)) { fail = thrown = e; }
            catch { Release(priority, t0, Outcome.Success, slowMs, probe); throw; }   // the server answered (401, 404 ...): not a failure of the server
            if (fail is not null) lastFailure = Say(fail);
            Release(priority, t0, ok ? Outcome.Success : Outcome.Failure, slowMs, probe);
            if (ok) return result;
            if (attempt >= allowed || ct.IsCancellationRequested || Breaker == BreakerState.Open)
            {
                if (thrown is not null) System.Runtime.ExceptionServices.ExceptionDispatchInfo.Capture(thrown).Throw();
                return result;   // a response the caller classified as bad: it gets the response itself
            }
            // a Retry-After longer than MaxRetryAfter ("come back in ten minutes") is not waited out holding the caller: the answer goes back at once
            if (fail is JellyfinHttpException { RetryAfter: { } far } && far > Options.MaxRetryAfter)
            {
                if (thrown is not null) System.Runtime.ExceptionServices.ExceptionDispatchInfo.Capture(thrown).Throw();
                return result;
            }
            Interlocked.Increment(ref retries);
            var wait = Backoff(attempt);
            if (fail is JellyfinHttpException { RetryAfter: { } ra } && ra > wait) wait = ra;
            await Delay(wait, ct);
        }
    }

    // ---- coalescing identical GETs ----

    readonly Dictionary<string, Shared> shared = new();
    sealed class Shared { public required Task Task; public required CancellationTokenSource Cts; public int Refs; public required Type Type; public required GatePriority P; public long SentAt = -1; }

    /// <summary>Whether someone new may wait for a request that is on its way: not when it still waits in a line behind this asker's own, and the song a person looks
    /// at does not wait for one that hangs (each new try joined the same dead request, so a song's details stayed away for minutes after the server was well).</summary>
    bool Joinable(Shared e, GatePriority asker)
    {
        var sent = Volatile.Read(ref e.SentAt);
        return sent < 0 ? e.P <= asker : asker != GatePriority.Playing || NowMs() - sent < Options.HangingMs;
    }

    /// <summary>Like <see cref="RunAsync{T}"/>, but callers with the same <paramref name="key"/> (method + URL + token) at the same time share one request.</summary>
    public async Task<T> RunSharedAsync<T>(string key, GatePriority priority, Func<CancellationToken, Task<T>> send, CancellationToken ct, int? slowMs = null)
    {
        Shared entry;
        lock (shared)
        {
            // only a request that is still running is shared: one that has just finished (its entry is removed a moment later) must not answer a question asked after it
            if (shared.TryGetValue(key, out var e) && e.Type == typeof(T) && !e.Task.IsCompleted && Joinable(e, priority)) { e.Refs++; entry = e; Interlocked.Increment(ref coalescedCount); }
            else
            {
                var cts = new CancellationTokenSource();
                entry = new Shared { Cts = cts, Refs = 1, Type = typeof(T), P = priority, Task = null! };
                var task = RunAsync(priority, c => { Volatile.Write(ref entry.SentAt, NowMs()); return send(c); }, cts.Token, slowMs: slowMs);
                entry.Task = task;
                shared[key] = entry;
                _ = task.ContinueWith(_ => { lock (shared) { if (shared.TryGetValue(key, out var cur) && ReferenceEquals(cur, entry)) shared.Remove(key); } cts.Dispose(); }, TaskScheduler.Default);
            }
        }
        try { return await ((Task<T>)entry.Task).WaitAsync(ct); }
        catch (OperationCanceledException) when (ct.IsCancellationRequested)
        {
            lock (shared)
            {
                if (--entry.Refs <= 0)
                {
                    if (shared.TryGetValue(key, out var cur) && ReferenceEquals(cur, entry)) shared.Remove(key);   // nobody is waiting: stop it, and let the next asker start a fresh one
                    try { entry.Cts.Cancel(); } catch (ObjectDisposedException) { }
                }
            }
            throw;
        }
    }

    // ---- queue ----

    /// <summary>Waits for a slot; true when this request is the breaker's probe.</summary>
    Task<bool> AcquireAsync(GatePriority p, CancellationToken ct)
    {
        ct.ThrowIfCancellationRequested();
        var w = new Waiter { P = p };
        lock (lk)
        {
            Tick();
            // (the song someone is waiting for is let through as the probe, one at a time: owner, 25 Nov, songs that did not start at all for 15 s)
            if (state == BreakerState.Open && !(p == GatePriority.Playing && !probeInFlight)) { fastFails++; return Task.FromException<bool>(new JellyfinUnavailableException(TimeSpan.FromMilliseconds(Math.Max(0, openUntil - NowMs())))); }
            w.Node = queues[(int)p].AddLast(w);
        }
        if (ct.CanBeCanceled)
        {
            var reg = ct.Register(() =>
            {
                lock (lk) { if (w.Node?.List is { } l) { l.Remove(w.Node); w.Node = null; } else return; }
                w.Start.TrySetCanceled(ct);
            });
            _ = w.Start.Task.ContinueWith(_ => reg.Dispose(), TaskScheduler.Default);   // a granted or cancelled waiter no longer needs the callback
        }
        Dispatch();
        return w.Start.Task;
    }

    void Tick()   // lk held
    {
        if (state == BreakerState.Open && NowMs() >= openUntil) { state = BreakerState.HalfOpen; probeInFlight = false; }
    }

    long lastSampleAt;
    /// <summary>Jellyfin has been slow lately. A reading older than 10 s is forgotten, so a quiet gate cannot stay "slow" for ever.</summary>
    bool Slow => haveEwma && ewma > Options.SlowMs && NowMs() - lastSampleAt < 10_000;

    void Dispatch()
    {
        List<Waiter>? grant = null; List<Waiter>? failed = null; var hold = false; TimeSpan failWait = default;
        lock (lk)
        {
            Tick();
            if (state == BreakerState.Open)
            {
                // everything waiting fails at once, except one song someone is waiting for: it goes to Jellyfin as the probe (a success closes the breaker)
                failWait = TimeSpan.FromMilliseconds(Math.Max(0, openUntil - NowMs()));
                failed = [];
                Waiter? probe = null;
                foreach (var q in queues)
                {
                    foreach (var w in q)
                    {
                        w.Node = null;
                        if (probe is null && w.P == GatePriority.Playing && !probeInFlight && inFlight < limit) probe = w; else failed.Add(w);
                    }
                    q.Clear();
                }
                fastFails += failed.Count;
                if (probe is not null) { inFlight++; peak = Math.Max(peak, inFlight); probeInFlight = true; probe.Probe = true; (grant ??= []).Add(probe); }
            }
            else
            {
                while (inFlight < limit + 1)
                {
                    if (state == BreakerState.HalfOpen && probeInFlight) break;
                    // the most important waiter that may run now; a held background waiter does not block a prefetch behind it
                    LinkedList<Waiter>? from = null;
                    foreach (var q in queues)
                    {
                        if (q.Count == 0) continue;
                        if (inFlight >= Cap(q.First!.Value.P)) continue;
                        if (MayRun(q.First!.Value.P)) { from = q; break; }
                        hold = true;
                    }
                    if (from is null) break;
                    var w = from.First!.Value;
                    from.RemoveFirst(); w.Node = null;
                    inFlight++; peak = Math.Max(peak, inFlight);
                    if (w.P == GatePriority.Background) bgInFlight++;
                    if (w.P == GatePriority.Prefetch) preInFlight++;
                    if (state == BreakerState.HalfOpen) { probeInFlight = true; w.Probe = true; }
                    (grant ??= []).Add(w);
                }
                if (hold && !redispatchScheduled) { redispatchScheduled = true; _ = ReDispatchLaterAsync(); }
            }
        }
        if (failed is not null) foreach (var w in failed) w.Start.TrySetException(new JellyfinUnavailableException(failWait));
        if (grant is not null) foreach (var w in grant) w.Start.TrySetResult(w.Probe);
    }

    /// <summary>How many may be in flight when this one starts (as the phone's gate): the song playing always has one slot beyond the limit,
    /// so one slow call cannot hold the music (9 Dec). lk held.</summary>
    int Cap(GatePriority p) => p == GatePriority.Playing ? limit + 1 : limit;

    bool MayRun(GatePriority p) => p switch   // lk held
    {
        GatePriority.Background => !Streaming() && !Slow && bgInFlight < Options.MaxBackground && bgInFlight < Math.Max(1, limit - 1) && queues[0].Count == 0 && queues[1].Count == 0,
        // the next song's start: one at a time, never while Jellyfin is slow, never ahead of what someone is waiting for, and a slot is always left for them
        GatePriority.Prefetch => !Slow && preInFlight < 1 && queues[0].Count == 0 && queues[1].Count == 0 && inFlight < Math.Max(1, limit - 1),
        _ => true,
    };

    async Task ReDispatchLaterAsync()
    {
        try { await Task.Delay(250); } catch { }
        lock (lk) redispatchScheduled = false;
        Dispatch();
    }

    enum Outcome { Success, Failure, Neutral }

    void Release(GatePriority p, long startedAt, Outcome o, int? slowMs = null, bool probe = false)
    {
        string? rested = null;
        lock (lk)
        {
            inFlight--; if (p == GatePriority.Background) bgInFlight--; if (p == GatePriority.Prefetch) preInFlight--;
            var ms = Math.Max(0, NowMs() - startedAt);
            if (slowMs is > 0 && slowMs.Value > Options.SlowMs) ms = ms * Options.SlowMs / slowMs.Value;   // a big answer is judged by its own yardstick
            // Background and prefetch work that answered is not a reading of Jellyfin's speed: the library count and listing take 6-12 s while
            // Jellyfin scans, and used to halve the limit (5 -> 2 -> 1), so pages, search and the playing song queued behind them (9 Dec,
            // "everything is slow"). It still closes the breaker and clears failures; only what people wait for moves the limit.
            if (o == Outcome.Success && p is GatePriority.Background or GatePriority.Prefetch)
            {
                consecutiveFailures = 0;
                if (state != BreakerState.Closed) { state = BreakerState.Closed; probeInFlight = false; }
            }
            else if (o != Outcome.Neutral)
            {
                ewma = haveEwma ? ewma * 0.8 + ms * 0.2 : ms; haveEwma = true; lastSampleAt = NowMs();
                if (o == Outcome.Success && ms <= Options.SlowMs)
                {
                    consecutiveFailures = 0;
                    if (state != BreakerState.Closed) { state = BreakerState.Closed; probeInFlight = false; }   // (a song let through while open answered: Jellyfin is back)
                    if (ms <= Options.FastMs && ++fastRun >= Options.FastRunToGrow) { fastRun = 0; limit = Math.Min(Options.MaxLimit, limit + 1); }
                    else if (ms > Options.FastMs) fastRun = 0;
                }
                else
                {
                    fastRun = 0;
                    if (NowMs() - lastShrinkAt >= (long)Options.ShrinkEvery.TotalMilliseconds) { limit = Math.Max(Options.MinLimit, limit / 2); lastShrinkAt = NowMs(); }
                    if (o == Outcome.Failure)
                    {
                        consecutiveFailures++;
                        if (state == BreakerState.HalfOpen || (state == BreakerState.Open && probe) || consecutiveFailures >= Options.BreakerFailures) { if (state == BreakerState.Closed) rested = lastFailure; state = BreakerState.Open; openUntil = NowMs() + (long)Options.CoolDown.TotalMilliseconds; probeInFlight = false; consecutiveFailures = 0; }
                    }
                    else if (state != BreakerState.Closed) { state = BreakerState.Closed; probeInFlight = false; }   // slow, but it answered
                }
            }
            else if (probe) probeInFlight = false;
        }
        if (rested is not null) try { Rested?.Invoke(rested); } catch (Exception) { }
        Dispatch();
    }

    static bool IsTransient(Exception e) => e switch
    {
        JellyfinHttpException => true,
        TimeoutException => true,
        OperationCanceledException => true,   // not the caller's (that case is caught first): a request timeout
        // 408: Jellyfin (or a proxy on a weak link) gave up waiting for the request itself, so asking again is the cure
        HttpRequestException h => h is not JellyfinUnavailableException && (h.StatusCode is null || (int)h.StatusCode >= 500 || h.StatusCode is HttpStatusCode.TooManyRequests or HttpStatusCode.RequestTimeout),
        _ => false,
    };

    /// <summary>The wait before retry number <paramref name="attempt"/> + 1: base * 2^attempt, capped, scaled by a random 0.5 to 1 (jitter).</summary>
    public TimeSpan Backoff(int attempt)
    {
        var cap = Math.Min(Options.MaxBackoff.TotalMilliseconds, Options.BaseBackoff.TotalMilliseconds * Math.Pow(2, attempt));
        double r; lock (Rng) r = Rng.NextDouble();
        return TimeSpan.FromMilliseconds(cap * (0.5 + 0.5 * r));
    }
}

/// <summary>Sends requests marked by <see cref="JellyfinClient.Authorized"/> (audio, covers, anything proxied to Jellyfin) through the gate. Only the wait for the
/// response headers is gated: the body (a song playing for minutes) is read after the slot is free. These requests are not retried here (a request message can be
/// sent once), but a 429 or 5xx still counts against the limit and the breaker.</summary>
public sealed class GatedHandler(JellyfinGate gate) : DelegatingHandler
{
    protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
    {
        if (!request.Options.TryGetValue(JellyfinClient.GateKey, out var on) || !on) return await base.SendAsync(request, ct);
        return await gate.For(request.RequestUri?.ToString()).RunAsync(JellyfinGate.Current, c => base.SendAsync(request, c), ct, maxRetries: 0,
            classify: r => (int)r.StatusCode >= 500 || r.StatusCode == HttpStatusCode.TooManyRequests ? new JellyfinHttpException(r.StatusCode, $"{(int)r.StatusCode}") : null);
    }
}

/// <summary>The last waits for a slot, per priority, for the speed log and the admin load page.</summary>
public sealed class GateWaits
{
    readonly Queue<long>[] q = [new(), new(), new(), new()];
    public void Add(GatePriority p, long ms) { var b = q[(int)p]; lock (b) { b.Enqueue(ms); if (b.Count > 500) b.Dequeue(); } }
    /// <summary>"playing n=12 median 0 p90 3 max 40 ms; visible ..." (priorities with nothing yet are left out).</summary>
    public string Report()
    {
        var parts = new List<string>();
        for (var i = 0; i < q.Length; i++)
        {
            long[] v; lock (q[i]) v = [.. q[i]];
            if (v.Length == 0) continue;
            Array.Sort(v);
            parts.Add($"{((GatePriority)i).ToString().ToLowerInvariant()} n={v.Length} median {v[v.Length / 2]} p90 {v[(int)(v.Length * 0.9)]} max {v[^1]} ms");
        }
        return string.Join("; ", parts);
    }
}
