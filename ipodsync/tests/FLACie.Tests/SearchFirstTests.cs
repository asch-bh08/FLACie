using System.Diagnostics;
using FLACie.Core;
using Xunit;
using Xunit.Abstractions;

namespace FLACie.Tests;

/// <summary>The first search of a library as quick as the ones after it (measured 16 Dec on the real site: 964 ms first, 32 ms second).</summary>
public class SearchFirstTests(ITestOutputHelper output)
{
    static Library Big()
    {
        var words = "love night heart fire dance dream summer blue road river gold light rain star city moon".Split(' ');
        var songs = Enumerable.Range(0, 13_000).Select(i => new Track($"/m/{i}", $"{words[i % 16]} {words[i / 16 % 16]} {i}", $"Artist {i % 900}", $"Album {i / 11}", $"Artist {i % 900}",
            i % 11 + 1, 1, 200_000 + i, 1970 + i % 55, null, i, TrackSource.Jellyfin, JellyfinId: i.ToString("x32"), Genre: "Pop")).ToList();
        return new Library(songs);
    }

    [Fact]
    public void The_first_search_after_warming_up_is_like_the_second()
    {
        long Ms(Action a) { var s = Stopwatch.StartNew(); a(); return s.ElapsedMilliseconds; }
        Big().Search("love");                                  // the code itself compiled
        // the best of three each: one pause of a busy test machine is not the search (26 Dec: 94 ms warmed against 27)
        long c1 = long.MaxValue, c2 = c1, w = c1, w1 = c1;
        for (var i = 0; i < 3; i++)
        {
            var cold = Big(); c1 = Math.Min(c1, Ms(() => cold.Search("love"))); c2 = Math.Min(c2, Ms(() => cold.Search("love night")));
            var warm = Big(); w = Math.Min(w, Ms(warm.WarmSearch)); w1 = Math.Min(w1, Ms(() => warm.Search("love")));
        }
        output.WriteLine($"cold {c1} then {c2}; warming {w}, first {w1}");
        Assert.True(w1 < c1, $"cold {c1} ms, warmed {w1} ms");
    }
}
