using FLACie.Core;
using Xunit;

namespace FLACie.Tests;

/// <summary>23 Dec (4e6): songs on audio CDs a car can play.</summary>
public class CdPlanTests
{
    static Track T(string title, string artist = "A", double minutes = 4, int year = 1985) => new("p:" + artist + title, title, artist, "", "", 0, 0, (long)(minutes * 60_000), year, null, 0, TrackSource.Jellyfin);

    [Fact]
    public void A_playlist_keeps_its_order_and_goes_on_to_the_next_disc()
    {
        var songs = Enumerable.Range(1, 30).Select(i => T("S" + i)).ToList(); var d = CdPlan.Split(songs);
        Assert.Equal(2, d.Count); Assert.Equal(songs, d.SelectMany(x => x.Songs)); Assert.All(d, x => Assert.InRange(x.Ms, 1, CdPlan.DiscMs)); Assert.Equal(19, d[0].Songs.Count);   // 19 x 4:02 = 76:38
        Assert.Equal(2, CdPlan.Split(Enumerable.Range(1, 120).Select(i => T("x" + i, minutes: .5))).Count);   // 99 songs at most
        Assert.Empty(CdPlan.Split([T("no length", minutes: 0), T("too long", minutes: 90)]));
    }

    [Fact]
    public void Favourites_of_some_years_liked_first_then_most_played_each_once()
    {
        Track liked = T("Liked", "B", year: 1991), often = T("Often", "C", year: 1984), album = T("Twice", "D", year: 1988), best = T("Twice", "D", year: 1988) with { Path = "p:best-of" };
        Track[] all = [T("Never heard"), often, album, best, liked, T("New", "E", year: 2010), T("Often (Live)", "C", year: 1984), T("Side one", "F", 25, 1986)];
        var f = CdPlan.Favourites(all, t => t == liked, t => t.Title == "Never heard" || t == liked ? 0 : t == often ? 9 : 3, t => t.Year, 1980, 1999);
        Assert.Equal(["Liked", "Often", "Twice"], f.Select(t => t.Title));
    }

    [Fact]
    public void A_disc_is_filled_to_the_end_with_no_artist_twice_in_a_row()
    {
        var best = Enumerable.Range(0, 60).Select(i => T("S" + i, "Artist " + i % 9, 3 + i % 4 * .7)).ToList(); var d = CdPlan.Fill(best, 2);
        Assert.Equal(2, d.Count); Assert.Empty(d[0].Songs.Intersect(d[1].Songs));
        foreach (var x in d)
        {
            Assert.InRange(x.Ms, CdPlan.DiscMs - 3 * 60_000 - CdPlan.GapMs, CdPlan.DiscMs);   // less than the shortest song is left
            Assert.All(x.Songs.GroupBy(t => t.Artist), g => Assert.InRange(g.Count(), 1, 3));
            Assert.All(x.Songs.Zip(x.Songs.Skip(1)), p => Assert.NotEqual(p.First.Artist, p.Second.Artist));
        }
        Assert.Single(CdPlan.Fill([T("Only")], 2));   // a second disc only when there is something for it
    }

    [Fact]
    public void The_cue_sheet_names_what_the_car_shows_in_plain_letters()
    {
        var c = CdPlan.Cue("Années “80”", new([T("Voyage, voyage", "Désireless"), T("99 Luftballons / 12\" Mix?", "Nena")]));
        Assert.Contains("TITLE \"Annees '80'\"", c); Assert.Contains("PERFORMER \"Desireless\"", c); Assert.Contains("FILE \"02 Nena - 99 Luftballons 12 Mix.wav\" WAVE", c);
        Assert.Equal(1, c.Split("PREGAP").Length - 1); Assert.Equal(2, c.Split("INDEX 01").Length - 1);
        Assert.True(CdPlan.FileName(7, T(new string('x', 300))).Length < 110);
    }
}
