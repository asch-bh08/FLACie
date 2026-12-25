using FLACie.Core;
using Xunit;

namespace FLACie.Tests;

/// <summary>Search's one list (owner, 10 Dec: "…"): the library's songs and the outside
/// ones interleaved by how well they match, each side keeping its own order, and rows already on screen staying where they are.</summary>
public class MixedResultsTests
{
    sealed record S(string Title, string Artist, string Album = "");
    static readonly Func<S, (string, string, string)> Names = s => (s.Title, s.Artist, s.Album);

    [Fact]
    public void a_closer_outside_match_comes_before_a_weaker_library_one()
    {
        var mine = new[] { new S("Velvet Morning", "Grace Petrie") };
        var outside = new[] { new S("Velvet", "Pale Waves") };
        var rows = MixedResults.Merge("velvet", mine, outside, Names);
        Assert.Equal(["Velvet", "Velvet Morning"], rows.Select(r => r.Item.Title));
        Assert.False(rows[0].Local); Assert.True(rows[1].Local);
    }

    [Fact]
    // owner, 12 Dec: being in your library "…": equal matches take turns, the catalog's first
    public void equal_matches_take_turns_and_being_in_the_library_wins_no_tie()
    {
        var rows = MixedResults.Merge("velvet", [new S("Velvet", "The Big Pink"), new S("Velvet", "Jodie Abacus")], [new S("Velvet", "Pale Waves"), new S("Velvet", "Afro Bob")], Names);
        Assert.Equal([false, true, false, true], rows.Select(r => r.Local));
    }

    [Fact]
    public void each_side_keeps_its_own_order()
    {
        // the library's order carries its play-count boost: a weaker title it ranks first stays ahead of its other songs
        var mine = new[] { new S("Velvet Ditch", "Pink Martini"), new S("Velvet", "The Big Pink") };
        var outside = new[] { new S("Crushed Velvet", "Cheryl Lynn"), new S("Velvet", "Pale Waves") };
        var rows = MixedResults.Merge("velvet", mine, outside, Names);
        var local = rows.Where(r => r.Local).Select(r => r.Item.Title).ToList();
        var other = rows.Where(r => !r.Local).Select(r => r.Item.Title).ToList();
        Assert.Equal(["Velvet Ditch", "Velvet"], local);
        Assert.Equal(["Crushed Velvet", "Velvet"], other);
        Assert.Equal(4, rows.Count);
    }

    [Fact]
    public void rows_already_shown_stay_put_when_more_arrive()
    {
        var mine = new[] { new S("Velvet Morning", "Grace Petrie"), new S("Velvet Ditch", "Pink Martini") };
        var first = MixedResults.Merge("velvet", mine, Array.Empty<S>(), Names);
        // the outside songs arrive later: the first row was on screen, so the better match goes under it, not above
        var later = MixedResults.Merge("velvet", mine, [new S("Velvet", "Pale Waves")], Names, keep: [first[0].Key]);
        Assert.Equal(["Velvet Morning", "Velvet", "Velvet Ditch"], later.Select(r => r.Item.Title));
    }

    [Fact]
    public void an_outside_song_the_library_has_is_left_out()
    {
        var rows = MixedResults.Merge("velvet", [new S("Velvet", "The Big Pink")], [new S("Velvet", "The Big Pink"), new S("Velvet", "Pale Waves")], Names);
        Assert.Equal(2, rows.Count);
        Assert.Single(rows, r => r.Local);
    }

    [Fact]
    public void outside_songs_that_do_not_match_still_come_after_the_matches()
    {
        // the catalogs answer with songs whose names miss the words (a lyric hit, a translated title): kept, at the end, in their order
        var rows = MixedResults.Merge("velvet", [new S("Velvet", "The Big Pink")], [new S("Something Else", "Someone"), new S("Velvet Ditch", "Pink Martini")], Names);
        Assert.Equal(["Velvet", "Velvet Ditch", "Something Else"], rows.Select(r => r.Item.Title));
    }

    sealed record D(string Title, string Artist, long Ms);
    static readonly Func<D, (string, string, string)> DNames = s => (s.Title, s.Artist, "");

    [Fact]
    public void one_row_per_recording_across_every_source()
    {
        // a remaster or radio edit of the same length is the same recording: one row, the library's
        var rows = MixedResults.Merge("hey jude", [new D("Hey Jude", "The Beatles", 431_000)],
            [new D("Hey Jude - Remastered 2015", "The Beatles", 430_000), new D("Hey Jude (Remastered)", "Beatles", 432_000)], DNames, durationMs: d => d.Ms);
        Assert.Single(rows);
        Assert.True(rows[0].Local);
    }

    [Fact]
    public void another_version_or_another_length_stays_its_own_row()
    {
        var rows = MixedResults.Merge("hey jude", [new D("Hey Jude", "The Beatles", 431_000)],
            [new D("Hey Jude (Live)", "The Beatles", 431_000), new D("Hey Jude", "The Beatles", 215_000), new D("Hey Jude", "Someone Else", 431_000)], DNames, durationMs: d => d.Ms);
        Assert.Equal(4, rows.Count);
    }

    [Fact]
    public void two_outside_sources_with_the_same_recording_give_one_row_the_first_sources()
    {
        var rows = MixedResults.Merge("hey jude", Array.Empty<D>(),
            [new D("Hey Jude", "The Beatles", 431_000), new D("Hey Jude - 2015 Remaster", "The Beatles", 0)], DNames, durationMs: d => d.Ms);
        Assert.Single(rows);
        Assert.Equal("Hey Jude", rows[0].Item.Title);
    }

    // 4l2: a pasted link has two searches in one list, "title artist" and then the title alone (the phone: SearchLayoutTest)
    [Fact]
    public void what_a_second_search_finds_stands_after_all_that_the_first_finds()
    {
        var own = ("Lantern", "Brass Monkeys", ""); var live = ("Lantern (Live)", "Nova Lane", ""); var near = ("Lantern Street", "Mara Quill", "");
        List<(string, string, string)> Of(string also) => MixedResults.Merge<(string, string, string)>("Lantern Nova Lane", [own], [live, near], x => x, also: also).Select(r => r.Item).ToList();
        Assert.Equal([live, own, near], Of("Lantern"));
    }
}
