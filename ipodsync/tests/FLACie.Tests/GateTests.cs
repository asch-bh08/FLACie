using System.Net;
using FLACie.Core;
using Xunit;

namespace FLACie.Tests;

/// <summary>The one door to Jellyfin: concurrency limit, adaptive limit, priorities, back-off with Retry-After, cancellation of queued and running requests,
/// the circuit breaker, coalescing, and background work held while a song streams or the server is slow.</summary>
public class GateTests
{
    static JellyfinGate Gate(Action<GateOptions>? tweak = null, Func<long>? now = null)
    {
        var o = new GateOptions { InitialLimit = 3, MaxLimit = 8, MaxBackground = 2, BaseBackoff = TimeSpan.FromMilliseconds(10), MaxBackoff = TimeSpan.FromMilliseconds(80) };
        tweak?.Invoke(o);
        var g = new JellyfinGate(o) { Delay = (_, _) => Task.CompletedTask };
        if (now is not null) g.NowMs = now;
        return g;
    }

    static async Task Until(Func<bool> cond, int ms = 3000)
    {
        var until = Environment.TickCount64 + ms;
        while (!cond()) { if (Environment.TickCount64 > until) throw new TimeoutException("condition not met"); await Task.Delay(5); }
    }

    // a request that runs until the test lets it go
    sealed class Held
    {
        readonly TaskCompletionSource go = new(TaskCreationOptions.RunContinuationsAsynchronously);
        public int Started;
        public Task<int> Run(JellyfinGate g, GatePriority p, CancellationToken ct = default) =>
            g.RunAsync(p, async c => { Interlocked.Increment(ref Started); await go.Task.WaitAsync(c); return 1; }, ct);
        public void Release() => go.TrySetResult();
    }

    [Fact]
    public async Task No_more_requests_run_at_once_than_the_limit_and_the_rest_wait_their_turn()
    {
        var g = Gate(o => { o.InitialLimit = 3; o.MaxLimit = 3; });
        var h = new Held();
        var all = Enumerable.Range(0, 10).Select(_ => h.Run(g, GatePriority.Visible)).ToList();
        await Until(() => h.Started == 3);
        await Task.Delay(50);
        Assert.Equal(3, h.Started);
        Assert.Equal(3, g.Metrics().InFlight);
        Assert.Equal(7, g.Metrics().Queued);
        h.Release();
        await Task.WhenAll(all);
        Assert.Equal(3, g.Metrics().PeakInFlight);
        Assert.Equal(0, g.Metrics().InFlight);
    }

    // 9 Dec: Jellyfin's library count/listing takes 6-12 s while it scans. It is background work and heavy by nature; it used to halve the limit
    // (5 -> 2 -> 1), so pages, search and the playing song queued behind it ("everything is slow").
    [Fact]
    public async Task A_slow_background_listing_does_not_shrink_the_limit_or_hold_the_song()
    {
        long now = 0;
        var g = new JellyfinGate(new GateOptions { InitialLimit = 5 }) { NowMs = () => now };
        await g.RunAsync(GatePriority.Background, _ => { now += 12_000; return Task.FromResult(1); }, default);
        await g.RunAsync(GatePriority.Background, _ => { now += 12_000; return Task.FromResult(1); }, default);
        Assert.Equal(5, g.Limit);
        // and what's on screen is not treated as a slow server afterwards
        var ran = false;
        await g.RunAsync(GatePriority.Background, _ => { ran = true; return Task.FromResult(1); }, default).WaitAsync(TimeSpan.FromSeconds(2));
        Assert.True(ran);
    }

    [Fact]
    public async Task The_playing_song_has_a_slot_even_when_the_limit_is_full()
    {
        var g = new JellyfinGate(new GateOptions { InitialLimit = 1, MinLimit = 1 });
        var hold = new TaskCompletionSource<int>();
        var slow = g.RunAsync(GatePriority.Visible, _ => hold.Task, default);
        var song = await g.RunAsync(GatePriority.Playing, _ => Task.FromResult(7), default).WaitAsync(TimeSpan.FromSeconds(2));
        Assert.Equal(7, song);
        hold.SetResult(1); await slow;
    }

    [Fact]
    public async Task A_slow_visible_request_still_shrinks_the_limit()
    {
        long now = 0;
        var g = new JellyfinGate(new GateOptions { InitialLimit = 4 }) { NowMs = () => now };
        await g.RunAsync(GatePriority.Visible, _ => { now += 5_000; return Task.FromResult(1); }, default);
        Assert.Equal(2, g.Limit);
    }

    [Fact]
    public async Task The_song_playing_goes_first_then_what_is_visible_then_background_work()
    {
        var g = Gate(o => { o.InitialLimit = 1; o.MaxLimit = 1; });
        var h = new Held(); var order = new List<string>();
        var first = h.Run(g, GatePriority.Visible);
        await Until(() => h.Started == 1);
        Task Queue(string name, GatePriority p) => g.RunAsync(p, _ => { lock (order) order.Add(name); return Task.FromResult(1); }, default);
        var bg = Queue("background", GatePriority.Background);
        var vis = Queue("visible", GatePriority.Visible);
        var play = Queue("playing", GatePriority.Playing);
        await Task.Delay(30);
        Assert.Equal(["playing"], order);   // the song has its own slot beyond the limit (9 Dec): it doesn't wait for the full queue
        h.Release();
        await Task.WhenAll(first, bg, vis, play).WaitAsync(TimeSpan.FromSeconds(5));
        Assert.Equal(["playing", "visible", "background"], order);
    }

    [Fact]
    public async Task A_429_with_Retry_After_waits_at_least_that_long_and_retries_at_most_twice()
    {
        var waits = new List<TimeSpan>();
        var g = Gate(); g.Delay = (d, _) => { waits.Add(d); return Task.CompletedTask; };
        var calls = 0;
        var res = await g.RunAsync(GatePriority.Visible, _ => ++calls <= 2 ? throw new JellyfinHttpException(HttpStatusCode.TooManyRequests, "429", TimeSpan.FromSeconds(7)) : Task.FromResult("ok"), default);
        Assert.Equal("ok", res); Assert.Equal(3, calls);
        Assert.Equal(2, waits.Count);
        Assert.All(waits, w => Assert.True(w >= TimeSpan.FromSeconds(7), "Retry-After is honoured"));

        // a server that keeps failing is asked three times in all (the first try and two retries), never more
        waits.Clear(); calls = 0;
        var g2 = Gate(); g2.Delay = (d, _) => { waits.Add(d); return Task.CompletedTask; };
        await Assert.ThrowsAsync<JellyfinHttpException>(() => g2.RunAsync<string>(GatePriority.Visible, _ => { calls++; throw new JellyfinHttpException(HttpStatusCode.BadGateway, "502"); }, default));
        Assert.Equal(3, calls);
        Assert.Equal(2, waits.Count);
        Assert.Equal(2, g2.Metrics().Retries);
    }

    [Fact]
    public async Task A_Retry_After_too_long_to_wait_out_is_not_waited_out()
    {
        // Jellyfin (or a proxy in front of it) saying "come back in ten minutes" must not hold a page's request for ten minutes: the answer goes back at once
        var waits = new List<TimeSpan>();
        var g = Gate(); g.Delay = (d, _) => { waits.Add(d); return Task.CompletedTask; };
        var calls = 0;
        await Assert.ThrowsAsync<JellyfinHttpException>(() => g.RunAsync<string>(GatePriority.Visible, _ => { calls++; throw new JellyfinHttpException(HttpStatusCode.ServiceUnavailable, "503", TimeSpan.FromMinutes(10)); }, default));
        Assert.Equal(1, calls);
        Assert.Empty(waits);
    }

    [Fact]
    public async Task A_request_timeout_408_is_asked_again()
    {
        var g = Gate(); var calls = 0;
        var res = await g.RunAsync(GatePriority.Visible, _ => ++calls == 1 ? throw new HttpRequestException("408", null, HttpStatusCode.RequestTimeout) : Task.FromResult("ok"), default);
        Assert.Equal("ok", res); Assert.Equal(2, calls);
    }

    [Fact]
    public void The_back_off_is_jittered_doubles_and_is_capped()
    {
        var g = Gate(o => { o.BaseBackoff = TimeSpan.FromMilliseconds(100); o.MaxBackoff = TimeSpan.FromMilliseconds(500); });
        for (var attempt = 0; attempt < 6; attempt++)
        {
            var cap = Math.Min(500, 100 * Math.Pow(2, attempt));
            var seen = Enumerable.Range(0, 50).Select(_ => g.Backoff(attempt).TotalMilliseconds).ToList();
            Assert.All(seen, ms => Assert.InRange(ms, cap * 0.5 - 0.001, cap + 0.001));
            Assert.True(seen.Distinct().Count() > 1, "jitter: not always the same wait");
        }
    }

    [Fact]
    public async Task An_answer_that_is_not_a_server_failure_is_not_retried()
    {
        var g = Gate(); var calls = 0;
        await Assert.ThrowsAsync<UnauthorizedAccessException>(() => g.RunAsync<int>(GatePriority.Visible, _ => { calls++; throw new UnauthorizedAccessException(); }, default));
        await Assert.ThrowsAsync<HttpRequestException>(() => g.RunAsync<int>(GatePriority.Visible, _ => { calls++; throw new HttpRequestException("nope", null, HttpStatusCode.NotFound); }, default));
        Assert.Equal(2, calls);
        Assert.Equal(BreakerState.Closed, g.Breaker);
    }

    [Fact]
    public async Task A_request_that_is_still_queued_leaves_the_queue_and_never_reaches_Jellyfin()
    {
        var g = Gate(o => { o.InitialLimit = 1; o.MaxLimit = 1; });
        var h = new Held();
        var running = h.Run(g, GatePriority.Visible);
        await Until(() => h.Started == 1);
        using var cts = new CancellationTokenSource();
        var sent = 0;
        var queued = g.RunAsync(GatePriority.Visible, _ => { Interlocked.Increment(ref sent); return Task.FromResult(1); }, cts.Token);
        await Until(() => g.Metrics().Queued == 1);
        cts.Cancel();
        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => queued);
        Assert.Equal(0, g.Metrics().Queued);
        h.Release(); await running;
        await Task.Delay(30);
        Assert.Equal(0, sent);
        Assert.Equal(0, g.Metrics().InFlight);
    }

    [Fact]
    public async Task A_request_in_flight_is_cancelled_and_frees_its_slot_without_counting_as_a_failure()
    {
        var g = Gate(o => { o.InitialLimit = 2; o.MaxLimit = 2; });
        using var cts = new CancellationTokenSource();
        var seenCancel = new TaskCompletionSource();
        var t = g.RunAsync<int>(GatePriority.Playing, async c => { c.Register(() => seenCancel.TrySetResult()); await Task.Delay(Timeout.Infinite, c); return 1; }, cts.Token);
        await Until(() => g.Metrics().InFlight == 1);
        cts.Cancel();
        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => t);
        await seenCancel.Task.WaitAsync(TimeSpan.FromSeconds(2));   // the call to Jellyfin itself was told to stop
        Assert.Equal(0, g.Metrics().InFlight);
        Assert.Equal(2, g.Limit);                                   // an abandoned stream is not Jellyfin's fault: the limit stays
        Assert.Equal(BreakerState.Closed, g.Breaker);
    }

    [Fact]
    public async Task The_breaker_opens_after_repeated_failures_fails_fast_then_lets_one_probe_through_and_closes()
    {
        long now = 1_000;
        var g = Gate(o => { o.BreakerFailures = 3; o.MaxRetries = 0; o.CoolDown = TimeSpan.FromSeconds(15); }, () => now);
        var sends = 0;
        Task<int> Fail() => g.RunAsync<int>(GatePriority.Visible, _ => { sends++; throw new JellyfinHttpException(HttpStatusCode.InternalServerError, "500"); }, default, maxRetries: 0);
        for (var i = 0; i < 3; i++) await Assert.ThrowsAsync<JellyfinHttpException>(Fail);
        Assert.Equal(BreakerState.Open, g.Breaker);
        // open: the next ones fail at once and never reach Jellyfin
        var before = sends;
        var e = await Assert.ThrowsAsync<JellyfinUnavailableException>(() => g.RunAsync(GatePriority.Visible, _ => { sends++; return Task.FromResult(1); }, default));
        Assert.True(e.Wait > TimeSpan.Zero);
        Assert.Equal(before, sends);
        Assert.True(g.Metrics().FastFails >= 1);
        // cool-down over: half open, one probe goes through; a failed probe opens it again for another cool-down
        now += 15_001;
        Assert.Equal(BreakerState.HalfOpen, g.Breaker);
        await Assert.ThrowsAsync<JellyfinHttpException>(Fail);
        Assert.Equal(BreakerState.Open, g.Breaker);
        now += 15_001;
        Assert.Equal(1, await g.RunAsync(GatePriority.Visible, _ => Task.FromResult(1), default));   // the probe succeeds
        Assert.Equal(BreakerState.Closed, g.Breaker);
        Assert.Equal(1, await g.RunAsync(GatePriority.Visible, _ => Task.FromResult(1), default));
    }

    // owner, 25 Nov: songs "…". With the breaker open (a few failed covers or pages are enough), every song failed at once for
    // 15 s and the player skipped down the queue in silence. The song someone presses is the probe instead: it goes through, one at a time.
    [Fact]
    public async Task While_the_breaker_is_open_the_song_someone_waits_for_still_goes_through_as_its_probe()
    {
        long now = 1_000;
        var g = Gate(o => { o.BreakerFailures = 2; o.MaxRetries = 0; o.CoolDown = TimeSpan.FromSeconds(15); }, () => now);
        for (var i = 0; i < 2; i++)
            await Assert.ThrowsAsync<JellyfinHttpException>(() => g.RunAsync<int>(GatePriority.Visible, _ => throw new JellyfinHttpException(HttpStatusCode.InternalServerError, "500"), default, maxRetries: 0));
        Assert.Equal(BreakerState.Open, g.Breaker);
        // a cover still fails fast
        await Assert.ThrowsAsync<JellyfinUnavailableException>(() => g.RunAsync(GatePriority.Visible, _ => Task.FromResult(1), default));
        // the song goes through, and Jellyfin answering it closes the breaker
        Assert.Equal(7, await g.RunAsync(GatePriority.Playing, _ => Task.FromResult(7), default));
        Assert.Equal(BreakerState.Closed, g.Breaker);
        Assert.Equal(1, await g.RunAsync(GatePriority.Visible, _ => Task.FromResult(1), default));
    }

    [Fact]
    public async Task A_song_that_fails_while_the_breaker_is_open_keeps_it_open_and_only_one_song_probes_at_a_time()
    {
        long now = 1_000;
        var g = Gate(o => { o.BreakerFailures = 1; o.MaxRetries = 0; o.CoolDown = TimeSpan.FromSeconds(15); }, () => now);
        await Assert.ThrowsAsync<JellyfinHttpException>(() => g.RunAsync<int>(GatePriority.Visible, _ => throw new JellyfinHttpException(HttpStatusCode.InternalServerError, "500"), default, maxRetries: 0));
        Assert.Equal(BreakerState.Open, g.Breaker);
        var h = new Held();
        var probe = h.Run(g, GatePriority.Playing);
        await Until(() => h.Started == 1);
        // a second song while the first is still probing: fails fast, never two at once at a failing Jellyfin
        await Assert.ThrowsAsync<JellyfinUnavailableException>(() => g.RunAsync(GatePriority.Playing, _ => Task.FromResult(1), default));
        h.Release(); await probe;
        Assert.Equal(BreakerState.Closed, g.Breaker);
        // a song that fails opens it again
        await Assert.ThrowsAsync<JellyfinHttpException>(() => g.RunAsync<int>(GatePriority.Visible, _ => throw new JellyfinHttpException(HttpStatusCode.InternalServerError, "500"), default, maxRetries: 0));
        await Assert.ThrowsAsync<JellyfinHttpException>(() => g.RunAsync<int>(GatePriority.Playing, _ => throw new JellyfinHttpException(HttpStatusCode.InternalServerError, "500"), default, maxRetries: 0));
        Assert.Equal(BreakerState.Open, g.Breaker);
    }

    [Fact]
    public async Task While_the_breaker_is_open_waiting_requests_fail_at_once_instead_of_piling_up()
    {
        long now = 1_000;
        var g = Gate(o => { o.InitialLimit = 1; o.MaxLimit = 1; o.BreakerFailures = 1; o.MaxRetries = 0; }, () => now);
        var gate = new TaskCompletionSource();
        var first = g.RunAsync<int>(GatePriority.Visible, async _ => { await gate.Task; throw new JellyfinHttpException(HttpStatusCode.ServiceUnavailable, "503"); }, default, maxRetries: 0);
        await Until(() => g.Metrics().InFlight == 1);
        var queued = Enumerable.Range(0, 5).Select(_ => g.RunAsync(GatePriority.Visible, _ => Task.FromResult(1), default)).ToList();
        await Until(() => g.Metrics().Queued == 5);
        gate.SetResult();
        await Assert.ThrowsAsync<JellyfinHttpException>(() => first);
        foreach (var q in queued) await Assert.ThrowsAsync<JellyfinUnavailableException>(() => q);
        Assert.Equal(0, g.Metrics().Queued);
    }

    [Fact]
    public async Task Identical_requests_in_flight_are_one_request_and_one_asker_leaving_does_not_cancel_it_for_the_rest()
    {
        var g = Gate();
        var runs = 0; var gate = new TaskCompletionSource<string>();
        Task<string> Ask(CancellationToken ct = default) => g.RunSharedAsync("GET /x|tok", GatePriority.Visible, async c => { Interlocked.Increment(ref runs); return await gate.Task.WaitAsync(c); }, ct);
        var many = Enumerable.Range(0, 5).Select(_ => Ask()).ToList();
        using var leaver = new CancellationTokenSource();
        var quitter = Ask(leaver.Token);
        await Until(() => runs == 1);
        leaver.Cancel();
        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => quitter);
        gate.SetResult("body");
        Assert.All(await Task.WhenAll(many), r => Assert.Equal("body", r));
        Assert.Equal(1, runs);
        Assert.Equal(5, g.Metrics().Coalesced);
    }

    [Fact]
    public async Task When_every_asker_of_a_shared_request_has_left_the_request_itself_is_cancelled()
    {
        var g = Gate();
        var told = new TaskCompletionSource();
        Task<int> Ask(CancellationToken ct) => g.RunSharedAsync("GET /y|tok", GatePriority.Visible, async c => { c.Register(() => told.TrySetResult()); await Task.Delay(Timeout.Infinite, c); return 1; }, ct);
        using var a = new CancellationTokenSource(); using var b = new CancellationTokenSource();
        var ta = Ask(a.Token); var tb = Ask(b.Token);
        await Until(() => g.Metrics().InFlight == 1);
        a.Cancel(); await Assert.ThrowsAnyAsync<OperationCanceledException>(() => ta);
        Assert.False(told.Task.IsCompleted);                      // one is still waiting for it
        b.Cancel(); await Assert.ThrowsAnyAsync<OperationCanceledException>(() => tb);
        await told.Task.WaitAsync(TimeSpan.FromSeconds(2));
        await Until(() => g.Metrics().InFlight == 0);
    }

    // 22 Dec: the format check in the background hung on a busy server, and every new try of the Info panel joined that same hung request, so the details stayed
    // away long after the server was well again (1z-viz-no-info on GitHub)
    [Fact]
    public async Task A_song_being_looked_at_does_not_join_a_request_that_hangs()
    {
        long now = 1000; var g = Gate(now: () => now); var well = false; var runs = 0;
        Task<int> Ask(GatePriority p, CancellationToken ct = default) => g.RunSharedAsync("GET /song|tok", p, async c => { Interlocked.Increment(ref runs); if (!well) await Task.Delay(Timeout.Infinite, c); return 7; }, ct);
        using var stop = new CancellationTokenSource();
        var hung = Ask(GatePriority.Background, stop.Token);
        await Until(() => runs == 1);
        now += 2000; using var early = new CancellationTokenSource();
        var joined = Ask(GatePriority.Playing, early.Token); await Task.Delay(50); Assert.Equal(1, runs);   // still young: shared as ever
        early.Cancel(); await Assert.ThrowsAnyAsync<OperationCanceledException>(() => joined);
        now += 20_000; well = true;
        Assert.Equal(7, await Ask(GatePriority.Playing).WaitAsync(TimeSpan.FromSeconds(3)));
        Assert.Equal(2, runs); Assert.False(hung.IsCompleted);   // who still waits for the old one keeps it
        stop.Cancel(); await Assert.ThrowsAnyAsync<OperationCanceledException>(() => hung);
        await Until(() => g.Metrics().InFlight == 0);
    }

    [Fact]
    public async Task A_song_being_looked_at_does_not_wait_behind_a_held_background_request_for_the_same_thing()
    {
        var g = Gate(); g.Streaming = () => true; var runs = 0;
        Task<int> Ask(GatePriority p, CancellationToken ct = default) => g.RunSharedAsync("GET /song|tok", p, _ => { Interlocked.Increment(ref runs); return Task.FromResult(7); }, ct);
        using var stop = new CancellationTokenSource();
        var held = Ask(GatePriority.Background, stop.Token); await Task.Delay(50); Assert.Equal(0, runs);   // a song streams: background work waits
        Assert.Equal(7, await Ask(GatePriority.Playing).WaitAsync(TimeSpan.FromSeconds(3)));
        stop.Cancel(); await Assert.ThrowsAnyAsync<OperationCanceledException>(() => held);
    }

    [Fact]
    public async Task Background_work_waits_while_a_song_streams_and_starts_when_it_ends()
    {
        var streaming = true;
        var g = Gate(); g.Streaming = () => streaming;
        var started = 0;
        var bg = g.RunAsync(GatePriority.Background, _ => { Interlocked.Increment(ref started); return Task.FromResult(1); }, default);
        var vis = await g.RunAsync(GatePriority.Visible, _ => Task.FromResult(2), default);   // everything else is not held
        Assert.Equal(2, vis);
        await Task.Delay(400);
        Assert.Equal(0, started);
        Assert.Equal(1, g.Metrics().BackgroundHeld);
        streaming = false;
        await bg.WaitAsync(TimeSpan.FromSeconds(3));            // picked up by the next look (every 250 ms)
        Assert.Equal(1, started);
    }

    [Fact]
    public async Task Background_work_waits_while_Jellyfin_is_slow_and_runs_once_it_has_recovered()
    {
        long now = 100_000;
        var g = Gate(o => { o.SlowMs = 1500; o.InitialLimit = 4; }, () => now);
        // one slow answer (3 s): the average is above "slow" and the limit has halved
        await g.RunAsync(GatePriority.Visible, _ => { now += 3_000; return Task.FromResult(1); }, default);
        Assert.True(g.Limit < 4);
        var started = 0;
        var bg = g.RunAsync(GatePriority.Background, _ => { Interlocked.Increment(ref started); return Task.FromResult(1); }, default);
        await Task.Delay(400);
        Assert.Equal(0, started);
        now += 11_000;   // no news for 10 s: the reading is forgotten, a quiet gate is not "slow" for ever
        await bg.WaitAsync(TimeSpan.FromSeconds(3));
        Assert.Equal(1, started);
    }

    [Fact]
    public async Task The_next_songs_start_runs_while_a_song_streams_but_not_while_Jellyfin_is_slow_and_never_ahead_of_someone_waiting()
    {
        long now = 100_000;
        var g = Gate(o => { o.InitialLimit = 4; o.SlowMs = 1500; }, () => now);
        g.Streaming = () => true;                                   // a song is being served
        Assert.Equal(1, await g.RunAsync(GatePriority.Prefetch, _ => Task.FromResult(1), default).WaitAsync(TimeSpan.FromSeconds(2)));
        // slow Jellyfin (a few slow answers in a row: one outlier among fast ones does not make a slow server): the prefetch is held
        for (var i = 0; i < 4; i++) await g.RunAsync(GatePriority.Visible, _ => { now += 4_000; return Task.FromResult(0); }, default);
        var started = 0;
        var pre = g.RunAsync(GatePriority.Prefetch, _ => { Interlocked.Increment(ref started); return Task.FromResult(1); }, default);
        await Task.Delay(400);
        Assert.Equal(0, started);
        now += 11_000;
        await pre.WaitAsync(TimeSpan.FromSeconds(3));
        Assert.Equal(1, started);
    }

    [Fact]
    public async Task The_limit_grows_after_a_run_of_fast_answers_and_halves_on_a_slow_one_never_below_one()
    {
        long now = 1_000;
        var g = Gate(o => { o.InitialLimit = 4; o.MaxLimit = 6; o.FastRunToGrow = 3; o.FastMs = 500; o.SlowMs = 1500; o.ShrinkEvery = TimeSpan.FromMilliseconds(100); }, () => now);
        Task Fast() => g.RunAsync(GatePriority.Visible, _ => { now += 50; return Task.FromResult(1); }, default);
        for (var i = 0; i < 3; i++) await Fast();
        Assert.Equal(5, g.Limit);
        for (var i = 0; i < 9; i++) await Fast();
        Assert.Equal(6, g.Limit);                                   // capped
        await g.RunAsync(GatePriority.Visible, _ => { now += 2_000; return Task.FromResult(1); }, default);
        Assert.Equal(3, g.Limit);
        for (var i = 0; i < 8; i++) { now += 200; await g.RunAsync(GatePriority.Visible, _ => { now += 2_000; return Task.FromResult(1); }, default); }
        Assert.Equal(1, g.Limit);
    }

    [Fact]
    public async Task A_big_answer_is_judged_by_its_own_yardstick_not_as_a_slow_server()
    {
        long now = 1_000;
        var g = Gate(o => { o.InitialLimit = 4; o.SlowMs = 1500; }, () => now);
        // a page of 500 songs with their streams that takes 4 s of a 12 s allowance
        await g.RunAsync(GatePriority.Visible, _ => { now += 4_000; return Task.FromResult(1); }, default, slowMs: JellyfinClient.BigAnswerMs);
        Assert.Equal(4, g.Limit);
        Assert.Equal(BreakerState.Closed, g.Breaker);
        var started = false;
        await g.RunAsync(GatePriority.Background, _ => { started = true; return Task.FromResult(1); }, default).WaitAsync(TimeSpan.FromSeconds(2));
        Assert.True(started);
    }

    [Fact]
    public async Task The_priority_of_a_flow_is_set_with_Use_and_restored_after()
    {
        Assert.Equal(GatePriority.Visible, JellyfinGate.Current);
        using (JellyfinGate.Use(GatePriority.Background))
        {
            Assert.Equal(GatePriority.Background, JellyfinGate.Current);
            await Task.Yield();
            Assert.Equal(GatePriority.Background, JellyfinGate.Current);
        }
        Assert.Equal(GatePriority.Visible, JellyfinGate.Current);
    }

    /// <summary>Two Jellyfins: the one at "off.test" is switched off.</summary>
    sealed class OneOff : HttpMessageHandler
    {
        public int Tried;
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage r, CancellationToken ct)
        {
            if (r.RequestUri!.Host == "off.test") { Interlocked.Increment(ref Tried); throw new HttpRequestException("Connection refused"); }
            return Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent("{\"User\":{\"Id\":\"u1\",\"Name\":\"Dad\"},\"AccessToken\":\"t\"}") });
        }
    }

    /// <summary>A Jellyfin that is away, and comes back.</summary>
    sealed class Away : HttpMessageHandler
    {
        public bool Gone = true;
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage r, CancellationToken ct) => Gone ? throw new HttpRequestException("Connection refused")
            : Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent("{\"Code\":\"123456\",\"Secret\":\"s\"}") });
    }

    [Fact]
    public async Task The_sign_in_code_is_asked_for_at_once_after_the_server_was_away()
    {
        var net = new Away(); var gate = new JellyfinGate(new GateOptions { BaseBackoff = TimeSpan.FromMilliseconds(1) });
        var jf = new JellyfinClient(new HttpClient(net), "dev", gate: gate); var a = new JellyfinAccount("http://home.test", "u1", "Dad", "t");
        for (var i = 0; i < 6; i++) await Assert.ThrowsAnyAsync<HttpRequestException>(() => jf.GetAsync(a, "/Items/" + i));
        net.Gone = false;
        await Assert.ThrowsAsync<JellyfinUnavailableException>(() => jf.GetAsync(a, "/Items/x"));   // (anything else still leaves it in peace)
        Assert.Equal("123456", (await jf.QuickConnectStartAsync("http://home.test")).Code);
        await jf.GetAsync(a, "/Items/x");   // and its answer opened the door for the rest
    }

    [Fact]
    public async Task One_server_that_is_off_never_stops_another()
    {
        var net = new OneOff(); var said = new List<string>(); var gate = new JellyfinGate(new GateOptions { BaseBackoff = TimeSpan.FromMilliseconds(1) }); gate.Rested += said.Add;
        var jf = new JellyfinClient(new HttpClient(net), "dev", gate: gate);
        var off = new JellyfinAccount("http://off.test", "u9", "Gone", "tok");
        for (var i = 0; i < 6; i++) await Assert.ThrowsAnyAsync<HttpRequestException>(() => jf.GetAsync(off, "/Items/" + i));
        Assert.Contains("refused", Assert.Single(said));
        var tried = net.Tried; await Assert.ThrowsAsync<JellyfinUnavailableException>(() => jf.GetAsync(off, "/Items/x")); Assert.Equal(tried, net.Tried);   // that one rests
        Assert.Equal("Dad", (await jf.SignInAsync("http://on.test", "Dad", "pw")).UserName);
        // the same for what is proxied (songs, covers)
        using var media = new HttpClient(new GatedHandler(gate) { InnerHandler = net });
        Assert.True((await media.SendAsync(jf.Authorized(new JellyfinAccount("http://on.test", "u1", "Dad", "t"), "http://on.test/Audio/1/stream"))).IsSuccessStatusCode);
        Assert.Same(gate, gate.For("http://off.test/a")); Assert.Same(gate.For("http://on.test/a"), gate.For("http://ON.test/b")); Assert.NotSame(gate, gate.For("http://on.test:8097/"));
    }
}
