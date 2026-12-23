using FLACie.Core;
using FLACie.Server;
using Microsoft.JSInterop;
using Xunit;

namespace FLACie.Tests;

/// <summary>Two pages open on one account: which one is the account's player, and so the one a Jam plays on (23 Dec, 3h2).</summary>
public class WhichPageTests
{
    sealed class Js : IJSRuntime
    {
        public ValueTask<T> InvokeAsync<T>(string identifier, object?[]? args) => ValueTask.FromResult(default(T)!);
        public ValueTask<T> InvokeAsync<T>(string identifier, CancellationToken cancellationToken, object?[]? args) => ValueTask.FromResult(default(T)!);
    }
    static Track T(int n) => new($"/m/{n}.flac", $"Song {n}", $"Artist {n}", "A", $"Artist {n}", n, 1, 200_000, 2000, null, 0, TrackSource.Jellyfin, $"/m/{n}.flac", n.ToString("x32"));

    static async Task<(Connect C, PlayerState First, PlayerState Second)> Two()
    {
        var c = new Connect(new JellyfinClient(new HttpClient(), "dev"), new UserSession("jellyfin", new JellyfinAccount("http://jf.test", "u1", "tester", "tok"), null) { Id = "u1" });
        PlayerState first = new(new Js()), second = new(new Js()); first.Bind(c); second.Bind(c);
        await first.Play([T(1), T(2), T(3)], 0); first.OnState(true);
        await second.Play([T(4), T(5), T(6)], 0); second.OnState(true);
        Assert.Same(second, c.Host);   // pressed there last
        return (c, first, second);
    }

    [Fact] public async Task A_song_that_ends_by_itself_takes_nothing_from_the_page_that_plays()
    {
        var (c, first, second) = await Two(); using var _ = c;
        await first.OnEnded();
        Assert.Equal("Song 2", first.Current!.Title); Assert.Same(second, c.Host);
    }

    [Fact] public async Task A_song_pressed_there_does()
    {
        var (c, first, _) = await Two(); using var __ = c;
        await first.Next();
        Assert.Same(first, c.Host);
    }

    [Fact] public async Task A_page_that_is_gone_or_silent_keeps_nothing()
    {
        var (c, first, second) = await Two(); using var _ = c;
        second.Away = true; await first.OnEnded(); Assert.Same(first, c.Host);
        await second.Next(); second.Away = false; second.OnState(false); await first.OnEnded();
        Assert.Same(first, c.Host);
    }
}
