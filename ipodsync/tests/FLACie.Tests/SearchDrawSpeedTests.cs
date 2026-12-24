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

    [Fact]
    public void The_same_search_again_is_the_same_answer_until_a_heart_changes_it()   // (4i2, 24 Dec: a page asked four times a draw, and at every redraw)
    {
        var s = BigAccountSpeedTests.Used(); var first = Lib.Search("song 57", s.SearchBoost());
        Assert.Same(first.Songs, Lib.Search("song 57", s.SearchBoost()).Songs);
        var last = first.Songs[^1]; Assert.False(s.IsFavorite(last)); s.ToggleFavorite(last);
        var now = Lib.Search("song 57", s.SearchBoost());
        Assert.NotSame(first.Songs, now.Songs); Assert.True(now.Songs.ToList().IndexOf(last) < first.Songs.Count - 1);
    }

    [Theory]
    [InlineData("Beyoncé & JAY-Z", "beyonce", true)]
    [InlineData("Simon+Garfunkel", "simonandgarfunkel", true)]
    [InlineData("Metallica", "metalica", true)]
    [InlineData("Sigur Rós", "sigru", true)]   // two letters the wrong way round
    [InlineData("Mötley Crüe", "motely", true)]
    [InlineData("Metallica", "megadeth", false)]
    [InlineData("???", "metallica", false)]
    public void A_word_with_a_typo_is_found_with_accents_and_signs_or_without(string name, string typed, bool found)
    {
        Assert.Equal(found, Matching.FuzzyHit(Matching.SearchWords(typed), name));
        Assert.Equal(found, Matching.FuzzyHit(Matching.SearchWords(typed), new SearchRank.Doc(name, "", "")));   // the kept words answer the same
    }

    [Fact]
    public void Nothing_matches_and_the_close_ones_are_read_once()
    {
        var words = Matching.SearchWords("sonng 123"); var a = Lib.SearchClose(words);
        Assert.NotEmpty(a.Songs); Assert.Contains("song", a.Meant); Assert.Same(a.Songs, Lib.SearchClose(Matching.SearchWords("sonng 123")).Songs);
        Best("close matches, nothing found", () => { Lib.SearchClose(["other"]); Lib.SearchClose(["zzqqy"]); });
    }

    [Theory]
    [InlineData("song 57")]
    [InlineData("artist 3")]
    [InlineData("artsit 31")]   // (a typo: the second, forgiving round)
    public void Read_in_pieces_the_matches_and_their_order_are_the_same(string typed)
    {
        var docs = Lib.Songs.Select(t => new SearchRank.Doc(t.Title, t.Artist, t.Album)).ToList(); var q = new SearchRank.Query(typed);
        List<(int, int)> One(bool fuzzy) => docs.Select((d, i) => (i, SearchRank.Score(q, d, fuzzy))).Where(x => x.Item2 > 0).ToList();
        var want = One(false); if (want.Count < 4) want = One(true);
        Assert.NotEmpty(want); Assert.Equal(want, SearchRank.Hits(docs, d => d, typed));
        var n = 0; Best("other words, " + typed, () => Lib.Search(typed + n++));
    }
}
