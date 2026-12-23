using FLACie.Core;
using FLACie.Server;
using Microsoft.JSInterop;
using Xunit;

namespace FLACie.Tests;

/// <summary>Owner, 20 Dec, 3h2: "…". A second after the group unpauses, each player checks where it
/// is against where the group is, and seeks back into line when it is off by more than a little.</summary>
public class JamDriftTests
{
    sealed class FakeJs : IJSRuntime
    {
        public ValueTask<T> InvokeAsync<T>(string identifier, object?[]? args) => ValueTask.FromResult(default(T)!);
        public ValueTask<T> InvokeAsync<T>(string identifier, CancellationToken cancellationToken, object?[]? args) => InvokeAsync<T>(identifier, args);
    }

    [Fact] public void In_line_within_the_tolerance_is_left_alone() => Assert.Null(JamDrift.Fix(expectedMs: 61_000, actualMs: 60_900, toleranceMs: 150));
    [Fact] public void Behind_by_half_a_second_seeks_to_the_group() => Assert.Equal(61_000, JamDrift.Fix(61_000, 60_500, 150));
    [Fact] public void Ahead_by_half_a_second_seeks_back_to_the_group() => Assert.Equal(61_000, JamDrift.Fix(61_000, 61_500, 150));
    [Fact] public void Where_the_group_is_now_counts_the_time_since_the_unpause() => Assert.Equal(61_200, JamDrift.Expected(groupPosMs: 60_000, whenMs: 1_000, nowMs: 2_200));
    [Fact] public void Before_the_unpause_instant_the_group_is_still_at_its_position() => Assert.Equal(60_000, JamDrift.Expected(60_000, 5_000, 4_000));

    [Fact]
    public void It_looks_again_soon_after_a_seek_and_now_and_then_while_the_song_plays()
    {
        Assert.Equal(1200, JamDrift.CheckAfterMs(round: 0, tries: 0));
        Assert.Equal(1200, JamDrift.CheckAfterMs(round: 9, tries: 1));    // a seek just made: did it land?
        Assert.Equal(15_000, JamDrift.CheckAfterMs(round: 9, tries: 0));
        Assert.Equal(15_000, JamDrift.CheckAfterMs(round: 9, tries: 3));  // given up on: no skip every second
    }

    [Fact]
    public void A_stall_right_after_a_seek_is_not_taken_for_the_seeks_miss()
    {
        var line = new JamAim(100);
        Assert.Equal(100, line.Seek(300));     // a little behind: seek
        Assert.Equal(100, line.Seek(1_600));   // it stalled: not aimed 1.6 s further
        Assert.Equal(300, line.Seek(200));     // what that seek missed by is learned as before
    }

    [Fact]
    public void A_player_left_alone_is_still_put_right_after_a_stall()
    {
        var line = new JamAim(100);
        for (var i = 0; i < 3; i++) Assert.NotNull(line.Seek(150));
        Assert.Null(line.Seek(150));
        Assert.NotNull(line.Seek(1_600));
    }

    [Fact]
    public void A_player_that_lands_far_off_every_time_is_left_alone() { var line = new JamAim(0); Assert.Equal(3, Enumerable.Range(0, 20).Count(_ => line.Seek(2_000) is not null)); }

    [Fact]
    public async Task A_page_opened_after_the_last_one_lost_its_line_is_the_one_a_Jam_plays_through()
    {
        using var c = new Connect(new JellyfinClient(new HttpClient(), "dev"), new UserSession("jellyfin", new JellyfinAccount("http://jf.test", "u1", "tester", "tok"), null) { Id = "u1" });
        var old = new PlayerState(new FakeJs()); var fresh = new PlayerState(new FakeJs());
        old.Bind(c); fresh.Bind(c);
        Assert.Same(old, c.Host);      // two tabs open: the first stays
        old.Away = true; fresh.Bind(c);
        Assert.Same(fresh, c.Host);    // reloaded, or closed without a word
        old.Away = false;
        await fresh.DisposeAsync();
        Assert.Same(old, c.Host);      // the tab that answered was closed: the one still open does
        await old.DisposeAsync();
        Assert.Null(c.Host);
    }
}
