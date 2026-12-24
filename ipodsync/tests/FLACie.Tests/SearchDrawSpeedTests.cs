using System.Diagnostics;
using FLACie.Core;
using Xunit;
using Xunit.Abstractions;

namespace FLACie.Tests;

/// <summary>3y8, 23 Dec: what a search page works out again each time it is drawn, 30,000 songs, a word nearly every song has. The words' matches are remembered already.</summary>
public class SearchDrawSpeedTests(ITestOutputHelper output)
{
    static readonly Library Lib = new(BigLibraryBench.Tracks(30_000).Select((t, i) => t with { Title = $"Song {i}" }).ToList());

    double Best(string what, Action a)
    {
        a(); var best = double.MaxValue;
        for (var i = 0; i < 5; i++) { var sw = Stopwatch.StartNew(); a(); best = Math.Min(best, sw.Elapsed.TotalMilliseconds); }
        output.WriteLine($"{what}: {best:0.0} ms"); return best;
    }

    [Fact]
    public void Each_part_of_a_search_page()
    {
        var s = BigAccountSpeedTests.Used(); var r = Lib.Search("song 5", s.SearchBoost());
        Best("matches, asked again", () => Lib.Search("song 5"));
        Best("matches, own songs first", () => Lib.Search("song 5", s.SearchBoost()));
        Best("more around the hits", () => SearchMore.Around(Lib, r.Songs, r.Albums, r.Artists, "song 5"));
        Best("top artist", () => SearchRankTop.Artist(r.Artists, "song 5", s.PlayStats));
    }
}
