using FLACie.Core;
using FLACie.Server;
using Microsoft.JSInterop;
using Xunit;

namespace FLACie.Tests;

/// <summary>F13 on the web player: the shuffle toggle shuffles only what comes after the current song, and off puts the order back.</summary>
public class QueueShuffleWebTests
{
    sealed class Js : IJSRuntime
    {
        public ValueTask<T> InvokeAsync<T>(string identifier, object?[]? args) => ValueTask.FromResult(default(T)!);
        public ValueTask<T> InvokeAsync<T>(string identifier, CancellationToken cancellationToken, object?[]? args) => ValueTask.FromResult(default(T)!);
    }

    static Track T(int n) => new($"/m/{n}.flac", $"Song {n}", $"Artist {n}", "A", $"Artist {n}", n, 1, 200_000, 2000, null, 0, TrackSource.Jellyfin, $"/m/{n}.flac", n.ToString("x32"));

    [Fact]
    public async Task Toggle_on_keeps_the_current_song_and_shuffles_the_rest_off_restores_the_order()
    {
        var p = new PlayerState(new Js());
        var songs = Enumerable.Range(0, 30).Select(T).ToList();
        await p.PlayFromAsync(songs, 3, 0, false);
        p.ToggleShuffle();
        Assert.True(p.Shuffle);
        Assert.Equal("Song 3", p.Current!.Title);
        var next = p.UpNext(100).Select(x => x.Index).ToList();
        Assert.Equal(Enumerable.Range(4, 26), next.Order());   // only the songs after it, none played again
        Assert.NotEqual(Enumerable.Range(4, 26), next);
        p.ToggleShuffle();
        Assert.False(p.Shuffle);
        Assert.Equal("Song 3", p.Current!.Title);
        Assert.Equal(Enumerable.Range(4, 26), p.UpNext(100).Select(x => x.Index));
    }

    // queue item 14: the shuffle button keeps the rules told to the DJ ("never the same artist twice in a row")
    [Fact]
    public async Task Shuffle_keeps_the_DJ_rule_of_no_artist_twice_in_a_row()
    {
        var p = new PlayerState(new Js()) { ShuffleRulesOf = () => new ShuffleRules(SpreadArtists: true) };
        // two artists, ten songs each, in runs: a plain shuffle puts the same artist side by side almost every time
        var songs = Enumerable.Range(0, 20).Select(n => T(n) with { Artist = n < 10 ? "Alpha" : "Beta", AlbumArtist = n < 10 ? "Alpha" : "Beta" }).ToList();
        await p.Play(songs, 0, "Pop");
        for (var round = 0; round < 5; round++)
        {
            p.ToggleShuffle();
            var next = p.UpNext(100).Select(x => x.Track.Artist).ToList();
            Assert.Equal(19, next.Count);
            for (var k = 1; k < next.Count; k++) if (next[k] == next[k - 1]) Assert.True(next.Skip(k).All(a => a == next[k]), "same artist twice while another was left");
            p.ToggleShuffle();
        }
    }
}
