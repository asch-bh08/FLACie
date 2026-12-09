using FLACie.Core;
using Xunit;

namespace FLACie.Tests;

// Home's dial shows only the strong Quick picks (owner, 8 Dec: "just the best ones the algorithm thinks, still no hard caps"), as the phone's QuickPicks.forDial
public class DialPicksTests
{
    static Track T(string title) => new("/p/" + title, title, "Band", "Alb", "Band", 1, 1, 1000, 200000, "k" + title, 0, TrackSource.Jellyfin);

    [Fact]
    public void Strong_are_the_picks_within_sixty_percent_of_the_best()
    {
        var a = T("a"); var b = T("b"); var c = T("c");
        var strong = Shelf.StrongOf([(a, 10), (b, 6), (c, 5.9)]);
        Assert.Contains(Matching.MatchKey(a), strong); Assert.Contains(Matching.MatchKey(b), strong); Assert.DoesNotContain(Matching.MatchKey(c), strong);
    }

    [Fact]
    public void The_dial_keeps_the_shelf_order_and_shows_at_least_five()
    {
        var ts = Enumerable.Range(0, 12).Select(i => T("s" + i)).ToList();
        var strong = new HashSet<string> { Matching.MatchKey(ts[4]), Matching.MatchKey(ts[1]) };
        var dial = new Shelf("quick-picks", "Quick picks", "", ts, [], Strong: strong).ForDial();
        Assert.Equal(5, dial.Count);
        Assert.Equal([ts[1], ts[4], ts[0], ts[2], ts[3]], dial);
    }

    [Fact]
    public void Many_strong_picks_all_show_with_no_cap()
    {
        var ts = Enumerable.Range(0, 30).Select(i => T("s" + i)).ToList();
        var dial = new Shelf("quick-picks", "Quick picks", "", ts, [], Strong: ts.Take(22).Select(Matching.MatchKey).ToHashSet()).ForDial();
        Assert.Equal(22, dial.Count);
    }

    [Fact]
    public void Without_scores_the_dial_has_the_whole_shelf() =>
        Assert.Equal(3, new Shelf("x", "x", "", [T("a"), T("b"), T("c")], []).ForDial().Count);
}
