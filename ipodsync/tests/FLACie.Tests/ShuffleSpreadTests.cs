using FLACie.Core;
using Xunit;

namespace FLACie.Tests;

/// <summary>"No artist twice in a row" on a big queue: every song left was grouped again for each song placed, so shuffling a whole library went on for minutes.</summary>
public class ShuffleSpreadTests
{
    [Fact]
    public void A_big_shuffle_looks_at_each_song_a_few_times_not_once_for_every_other()
    {
        var songs = Enumerable.Range(0, 3000).ToList(); long asked = 0;
        var got = new ShuffleRules(SpreadArtists: true).Order(songs, i => { asked++; return "Artist " + i % 300; }, _ => false, new Random(1));
        Assert.Equal(songs, got.Order());
        Assert.All(got.Zip(got.Skip(1)), p => Assert.NotEqual(p.First % 300, p.Second % 300));
        Assert.True(asked <= songs.Count * 5, $"{asked} looks at {songs.Count} songs");
    }

    [Fact]
    public void An_artist_with_half_the_songs_is_still_never_back_to_back()
    {
        var songs = Enumerable.Range(0, 101).ToList();   // 51 by one artist, 50 by others
        var got = new ShuffleRules(SpreadArtists: true).Order(songs, i => i <= 50 ? "The Many" : "Other " + i % 7, _ => false, new Random(3));
        Assert.Equal(songs, got.Order());
        Assert.All(got.Zip(got.Skip(1)), p => Assert.False(p.First <= 50 && p.Second <= 50));
    }
}
