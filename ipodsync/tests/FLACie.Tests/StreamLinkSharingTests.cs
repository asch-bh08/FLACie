using System.Diagnostics;
using FLACie.Server;
using Xunit;
using Xunit.Abstractions;

namespace FLACie.Tests;

/// <summary>
/// The cold tap (9 Dec): an ask already on its way (a row on screen, or the finger going down on Download) is joined by the tap's own ask,
/// not started again, so the tap waits only for what is left of it.
/// </summary>
public class StreamLinkSharingTests(ITestOutputHelper log)
{
    static StreamLinks.Link L() => new("https://yt/a", "youtube", "AAC", 130, 200, 1000);

    [Fact]
    public async Task Two_asks_at_once_share_one_resolve()
    {
        var calls = 0; var links = new StreamLinks();
        async Task<StreamLinks.Link?> Find(CancellationToken ct) { Interlocked.Increment(ref calls); await Task.Delay(150, ct); return L(); }
        var a = links.Get("u", "Sia", "Chandelier", "", Find, default);
        var b = links.Get("u", "sia", "chandelier", "", Find, default);
        Assert.NotNull(await a); Assert.NotNull(await b);
        Assert.Equal(1, calls);
    }

    [Fact]
    public async Task The_last_one_leaving_cancels_the_resolve()
    {
        var links = new StreamLinks(); var cancelled = new TaskCompletionSource();
        async Task<StreamLinks.Link?> Find(CancellationToken ct) { ct.Register(() => cancelled.TrySetResult()); await Task.Delay(5_000, ct); return L(); }
        using var gone = new CancellationTokenSource();
        var a = links.Get("u", "a", "b", "", Find, gone.Token);
        gone.Cancel();                                         // the row scrolled away
        Assert.Null(await a);
        Assert.Same(cancelled.Task, await Task.WhenAny(cancelled.Task, Task.Delay(1_000)));
    }

    [Fact]
    public async Task One_leaving_while_another_waits_keeps_the_resolve()
    {
        var links = new StreamLinks(); var tokenGone = false;
        async Task<StreamLinks.Link?> Find(CancellationToken ct) { await Task.Delay(200, CancellationToken.None); tokenGone = ct.IsCancellationRequested; return L(); }
        using var gone = new CancellationTokenSource();
        var ahead = links.Get("u", "a", "b", "", Find, gone.Token);
        var tap = links.Get("u", "a", "b", "", Find, default);
        gone.Cancel();
        Assert.Null(await ahead);
        Assert.NotNull(await tap);
        Assert.False(tokenGone);
    }

    [Fact]
    public async Task A_tap_out_of_time_leaves_the_resolve_running_for_the_next_ask()
    {
        var calls = 0; var links = new StreamLinks();
        async Task<StreamLinks.Link?> Find(CancellationToken ct) { Interlocked.Increment(ref calls); await Task.Delay(300, ct); return L(); }
        Assert.Null(await links.Get("u", "a", "b", "", Find, default, wait: TimeSpan.FromMilliseconds(50)));
        await Task.Delay(400);
        Assert.NotNull(await links.Get("u", "a", "b", "", Find, default, wait: TimeSpan.FromMilliseconds(50)));
        Assert.Equal(1, calls);
    }

    /// <summary>
    /// Timed, with the cold resolve's measured length (0.5-0.7 s on the server, 9 Dec PLAN) and a press-to-click of 0.12 s: what the tap waits for
    /// its link with nothing asked ahead (before), with the ask started on finger-down (after, step 1), and with the row asked ahead while on screen
    /// (after, step 2). Written to the test log so the numbers are in the report.
    /// </summary>
    [Fact]
    public async Task Timed_tap_waits_before_and_after()
    {
        const int resolveMs = 600, pressMs = 120;
        static async Task<StreamLinks.Link?> Find(CancellationToken ct) { await Task.Delay(resolveMs, ct); return L(); }

        var cold = new StreamLinks();
        var sw = Stopwatch.StartNew();
        await cold.Get("u", "a", "b", "", Find, default);
        var before = sw.ElapsedMilliseconds;

        var pressed = new StreamLinks();
        _ = pressed.Get("u", "a", "b", "", Find, default);    // finger down
        await Task.Delay(pressMs);                              // finger up: the click
        sw.Restart();
        await pressed.Get("u", "a", "b", "", Find, default);
        var onPress = sw.ElapsedMilliseconds;

        var ahead = new StreamLinks();
        await ahead.Get("u", "a", "b", "", Find, default);    // on screen a moment before the tap
        sw.Restart();
        await ahead.Get("u", "a", "b", "", Find, default);
        var onScreen = sw.ElapsedMilliseconds;

        log.WriteLine($"Stream timing (tap to link): cold {before} ms, finger-down {onPress} ms, asked ahead on screen {onScreen} ms");
        Assert.True(onPress < before - pressMs / 2, $"finger-down {onPress} ms vs cold {before} ms");
        Assert.True(onScreen < 50, $"asked ahead {onScreen} ms");
    }
}
