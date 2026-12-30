using FLACie.Core;
using FLACie.Server;
using Microsoft.JSInterop;
using Xunit;

namespace FLACie.Tests;

// "shuffle again" (9 Dec, owner): the same songs in a new order; the song playing keeps playing; nothing added or taken away
public class ReshuffleTests
{
    sealed class Js : IJSRuntime
    {
        public ValueTask<TValue> InvokeAsync<TValue>(string identifier, object?[]? args) => ValueTask.FromResult(default(TValue)!);
        public ValueTask<TValue> InvokeAsync<TValue>(string identifier, CancellationToken cancellationToken, object?[]? args) => ValueTask.FromResult(default(TValue)!);
    }

    static Track T(int i) => new($"/s/{i}", $"Song {i}", "A", "Al", "A", i, 1, 200_000, 0, null, 1, TrackSource.Jellyfin);

    [Fact]
    public async Task Shuffle_again_keeps_the_song_playing_and_the_same_songs()
    {
        var songs = Enumerable.Range(0, 30).Select(T).ToList();
        var p = new PlayerState(new Js());
        await p.PlayFromAsync(songs, 4, 0, false);
        var playing = p.Index; var before = p.PlayOrder.ToList();
        p.Reshuffle(fromStart: false);
        Assert.Equal(playing, p.Index);
        Assert.Equal(before.OrderBy(x => x), p.PlayOrder.OrderBy(x => x));          // the same songs
        Assert.Equal(before.Take(before.IndexOf(playing) + 1), p.PlayOrder.Take(before.IndexOf(playing) + 1));   // what's played, and the song playing, stay put
        Assert.Equal(30, p.Queue.Count);
        Assert.True(p.Shuffle);
    }

    [Fact]
    public async Task Shuffle_pressed_twice_quickly_starts_a_new_order_from_the_first_song_and_stays_on()
    {
        var songs = Enumerable.Range(0, 30).Select(T).ToList();
        var p = new PlayerState(new Js());
        await p.PlayFromAsync(songs, 4, 0, false);
        var t0 = DateTime.UtcNow;
        p.PressShuffle(t0);
        Assert.True(p.Shuffle); Assert.Equal(4, p.Index);
        p.PressShuffle(t0.AddMilliseconds(600));
        Assert.True(p.Shuffle);
        Assert.Equal(30, p.PlayOrder.Distinct().Count());
        await Task.Delay(50);
        Assert.Equal(p.PlayOrder[0], p.Index);   // playing the new first song
    }

    [Fact]
    public async Task Shuffle_pressed_again_later_turns_it_off()
    {
        var p = new PlayerState(new Js());
        await p.PlayFromAsync(Enumerable.Range(0, 10).Select(T).ToList(), 2, 0, false);
        var t0 = DateTime.UtcNow;
        p.PressShuffle(t0);
        p.PressShuffle(t0.AddSeconds(5));
        Assert.False(p.Shuffle);
        Assert.Equal(2, p.Index);
    }
}
