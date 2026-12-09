using FLACie.Core;
using Xunit;

namespace FLACie.Tests;

/// <summary>Search's ask-ahead for stream links (cold tap, 9 Dec): every row on screen, three at a time, the newest first, dropped when it scrolls away.</summary>
public class AheadQueueTests
{
    /// <summary>A resolver the test finishes by hand: each started key waits for Finish(key), and records whether it was cancelled.</summary>
    sealed class Fake
    {
        public readonly List<string> Started = [];
        public readonly List<string> Cancelled = [];
        readonly Dictionary<string, TaskCompletionSource> waits = [];
        public Task Run(string key, CancellationToken ct)
        {
            lock (this)
            {
                Started.Add(key);
                var tcs = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
                waits[key] = tcs;
                ct.Register(() => { lock (this) Cancelled.Add(key); tcs.TrySetCanceled(); });
                return tcs.Task;
            }
        }
        public void Finish(string key) { TaskCompletionSource t; lock (this) t = waits[key]; t.TrySetResult(); }
    }

    static async Task Settle() { for (var i = 0; i < 20; i++) await Task.Delay(5); }

    [Fact]
    public async Task At_most_three_at_a_time_and_the_next_starts_when_one_ends()
    {
        var f = new Fake(); var q = new AheadQueue(f.Run);
        q.Show(["a", "b", "c", "d", "e"]);
        Assert.Equal(["a", "b", "c"], f.Started);
        f.Finish("b"); await Settle();
        Assert.Equal(["a", "b", "c", "d"], f.Started);
        Assert.Equal(3, q.InFlight);
    }

    [Fact]
    public async Task Rows_that_just_came_into_view_go_first()
    {
        var f = new Fake(); var q = new AheadQueue(f.Run);
        q.Show(["a", "b", "c", "d", "e"]);         // a b c start; d e wait
        q.Show(["a", "b", "c", "d", "e", "f", "g"]); // scrolled a little: f and g are the newest on screen
        f.Finish("a"); await Settle();
        Assert.Equal("f", f.Started[^1]);
        f.Finish("b"); await Settle();
        Assert.Equal("g", f.Started[^1]);
        f.Finish("c"); await Settle();
        Assert.Equal("d", f.Started[^1]);
    }

    [Fact]
    public async Task A_row_scrolled_away_is_cancelled_and_never_started_if_waiting()
    {
        var f = new Fake(); var q = new AheadQueue(f.Run);
        q.Show(["a", "b", "c", "d"]);
        q.Show(["c", "x"]);                         // a and b went off screen; d too, before its turn
        await Settle();
        Assert.Contains("a", f.Cancelled); Assert.Contains("b", f.Cancelled);
        Assert.DoesNotContain("c", f.Cancelled);
        Assert.Equal(["a", "b", "c", "x"], f.Started);
        Assert.DoesNotContain("d", f.Started);
    }

    [Fact]
    public async Task A_finished_row_is_not_asked_again_but_a_cancelled_one_is_when_it_comes_back()
    {
        var f = new Fake(); var q = new AheadQueue(f.Run);
        q.Show(["a", "b"]);
        f.Finish("a"); await Settle();
        q.Show(["c"]);                              // b scrolled away mid-ask
        q.Show(["a", "b"]);                         // both back on screen
        await Settle();
        Assert.Equal(1, f.Started.Count(k => k == "a"));
        Assert.Equal(2, f.Started.Count(k => k == "b"));
    }

    [Fact]
    public void Finger_down_starts_at_once_past_the_limit()
    {
        var f = new Fake(); var q = new AheadQueue(f.Run);
        q.Show(["a", "b", "c", "d", "e"]);
        q.Now("e");
        Assert.Equal(["a", "b", "c", "e"], f.Started);
        q.Now("e");                                 // a second press while it is asked: nothing new
        q.Now("a");
        Assert.Equal(4, f.Started.Count);
    }

    [Fact]
    public async Task A_pressed_row_is_not_cancelled_by_a_scroll()
    {
        var f = new Fake(); var q = new AheadQueue(f.Run);
        q.Now("z");
        q.Show(["a"]);
        await Settle();
        Assert.DoesNotContain("z", f.Cancelled);
    }

    [Fact]
    public async Task A_new_search_cancels_everything_and_forgets()
    {
        var f = new Fake(); var q = new AheadQueue(f.Run);
        q.Show(["a", "b", "c", "d"]);
        f.Finish("a"); await Settle();
        q.Reset();
        await Settle();
        Assert.Contains("b", f.Cancelled); Assert.Contains("d", f.Cancelled);
        Assert.Equal(0, q.InFlight);
        q.Show(["a"]);                              // the same song in the new results is asked again (the server's cache answers it)
        Assert.Equal(2, f.Started.Count(k => k == "a"));
    }

    [Fact]
    public async Task New_results_keep_what_they_share_with_the_old_ones()
    {
        var f = new Fake(); var q = new AheadQueue(f.Run);
        q.Show(["a", "b", "c"]);
        f.Finish("a"); await Settle();
        q.Retain(["a", "b", "x"]);                 // the next search's rows: a found already, b on its way, c gone
        await Settle();
        Assert.Contains("c", f.Cancelled); Assert.DoesNotContain("b", f.Cancelled);
        q.Show(["a", "b", "x"]);
        Assert.Equal(1, f.Started.Count(k => k == "a"));
        Assert.Equal(1, f.Started.Count(k => k == "b"));
        Assert.Contains("x", f.Started);
        q.Retain(["x"]);
        q.Show(["a"]);                             // a was forgotten with its search, so it is asked again
        Assert.Equal(2, f.Started.Count(k => k == "a"));
    }

    [Fact]
    public async Task A_failing_resolve_counts_as_done_and_frees_its_place()
    {
        var calls = new List<string>();
        var q = new AheadQueue((k, _) => { lock (calls) calls.Add(k); return k == "a" ? Task.FromException(new InvalidOperationException()) : new TaskCompletionSource().Task; }, limit: 1);
        q.Show(["a", "b"]);
        await Settle();
        Assert.Equal(["a", "b"], calls);
        q.Show(["a", "b"]);
        Assert.Equal(2, calls.Count);
    }
}
