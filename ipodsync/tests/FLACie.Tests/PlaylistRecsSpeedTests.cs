using System.Diagnostics;
using FLACie.Core;
using Xunit;
using Xunit.Abstractions;

namespace FLACie.Tests;

/// <summary>A playlist's "Recommended songs" come quickly from a big library (owner, 6 Dec: "why do recommended songs take so long to load").</summary>
public class PlaylistRecsSpeedTests(ITestOutputHelper output)
{
    [Fact]
    public void Recommended_songs_are_worked_out_quickly_for_a_big_library()
    {
        var rnd = new Random(7); var genres = new[] { "Pop", "Rock", "Hip-Hop", "House", "Jazz", "Classical", "R&B", "Ambient" };
        var songs = Enumerable.Range(0, 14_400).Select(i => new Track($"jf:{i:x32}", $"Song {i}", $"Artist {i % 1100}", $"Album {i % 2600}", $"Artist {i % 1100}", i % 12 + 1, 1,
            180_000 + rnd.Next(120_000), 1990 + i % 35, $"a{i % 2600}", i, TrackSource.Jellyfin, Genre: genres[i % genres.Length], JellyfinId: $"{i:x32}")).ToList();
        var lib = new Library(songs);
        var list = songs.Where((_, i) => i % 389 == 0).Take(37).ToList();
        PlaylistRecs.Pick(lib, list, null, 10);   // warm up
        var best = long.MaxValue;
        for (var i = 0; i < 3; i++) { var sw = Stopwatch.StartNew(); PlaylistRecs.Pick(lib, list, null, 10); best = Math.Min(best, sw.ElapsedMilliseconds); }
        output.WriteLine($"recs {best} ms");
        Assert.True(best < 150, $"recs {best} ms");
    }
}
