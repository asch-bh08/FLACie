using FLACie.Core;
using Xunit;

namespace FLACie.Tests;

/// <summary>F6: the artist you mean is the top result: the one you play and have most.</summary>
public class SearchRankTests
{
    static Group Artist(string name, int songs) => new(name, [.. Enumerable.Range(0, songs).Select(i =>
        new Track($"/m/{name}/{i}", $"Song {i}", name, "A", name, i, 1, 200000, 2000, null, 1, TrackSource.Jellyfin, JellyfinId: $"{name}-{i}"))], null);

    [Fact]
    public void Prodigy_puts_The_Prodigy_above_Prodigy()
    {
        var prodigy = Artist("Prodigy", 15); var the = Artist("The Prodigy", 171);
        Assert.Same(the, SearchRankTop.Artist([prodigy, the], "prodigy", [new("The Prodigy-3", 40, 0, false)]));
        Assert.Same(the, SearchRankTop.Artist([prodigy, the], "prodigy", []));
    }

    [Fact]
    public void Plays_beat_size()
    {
        var prodigy = Artist("Prodigy", 15); var the = Artist("The Prodigy", 171);
        Assert.Same(prodigy, SearchRankTop.Artist([the, prodigy], "prodigy", [new("Prodigy-1", 30, 0, false)]));
    }

    [Fact]
    public void Only_an_artist_named_like_the_search_is_a_top_result()
    {
        Assert.Null(SearchRankTop.Artist([Artist("Prodigy of Mobb Deep", 5)], "prodigy", []));
        Assert.Null(SearchRankTop.Artist([Artist("The Prodigy", 5)], "the", []));
    }

    static Track S(string title, string album, int year, string id) => new($"/m/tp/{id}", title, "The Prodigy", album, "The Prodigy", 1, 1, 200000, year, null, 1, TrackSource.Jellyfin, JellyfinId: id);

    [Fact]
    public void The_artist_page_has_top_five_popular_albums_and_singles_newest_first()
    {
        var fat = new[] { "Smack My Bitch Up", "Breathe", "Diesel Power", "Funky Shit", "Serial Thrilla", "Mindfields" }.Select((t, i) => S(t, "The Fat of the Land", 1997, "f" + i)).ToList();
        var jilted = new[] { "Voodoo People", "Poison", "No Good", "One Love" }.Select((t, i) => S(t, "Music for the Jilted Generation", 1994, "j" + i)).ToList();
        var single = new[] { S("Firestarter", "Firestarter", 1996, "x1"), S("Firestarter (Instrumental)", "Firestarter", 1996, "x2") };
        var ep = Enumerable.Range(0, 5).Select(i => S($"Track {i}", "Charly EP", 1991, "e" + i)).ToList();
        var all = fat.Concat(jilted).Concat(single).Concat(ep).ToList();
        var artist = new Group("The Prodigy", all, null);
        var albums = all.GroupBy(t => t.Album).Select(g => new Group(g.Key, g.ToList(), null)).ToList();
        var page = ArtistPage.Of(artist, albums, [new("j0", 50, 0, false), new("x1", 40, 0, false), new("f0", 30, 0, false)]);
        Assert.Equal(["Voodoo People", "Firestarter", "Smack My Bitch Up"], page.Top.Take(3).Select(t => t.Title));
        Assert.Equal(5, page.Top.Count);
        Assert.Equal(10, page.Popular.Count);
        Assert.DoesNotContain(page.Popular, t => page.Top.Contains(t));
        Assert.Equal(["The Fat of the Land", "Music for the Jilted Generation"], page.Albums.Select(a => a.Name));
        Assert.Equal(["Firestarter", "Charly EP"], page.Singles.Select(a => a.Name));
    }

    [Fact]
    public void Unplayed_songs_lead_with_the_ones_on_several_albums_and_no_album_fills_the_top()   // owner, 5 Nov: the top was all No Tourists
    {
        var tourists = new[] { "Need Some1", "Light Up the Sky", "We Live Forever", "No Tourists", "Fight Fire with Fire", "Timebomb Zone" }.Select((t, i) => S(t, "No Tourists", 2018, "n" + i)).ToList();
        var fat = new[] { S("Breathe", "The Fat of the Land", 1997, "f1"), S("Firestarter", "The Fat of the Land", 1997, "f2"), S("Narayan", "The Fat of the Land", 1997, "f3") };
        var law = new[] { S("Breathe", "Their Law: The Singles", 2005, "l1"), S("Firestarter", "Their Law: The Singles", 2005, "l2"), S("Omen", "Their Law: The Singles", 2005, "l3") };
        var all = tourists.Concat(fat).Concat(law).ToList();
        var page = ArtistPage.Of(new Group("The Prodigy", all, null), all.GroupBy(t => t.Album).Select(g => new Group(g.Key, g.ToList(), null)), []);
        Assert.Equal(["Breathe", "Firestarter"], page.Top.Take(2).Select(t => t.Title).Order());   // on two albums each: the hits
        Assert.True(page.Top.Count(t => t.Album == "No Tourists") <= 2);
        Assert.Equal(page.Top.Concat(page.Popular).Count(), page.Top.Concat(page.Popular).Select(t => t.Title).Distinct().Count());   // each song once
    }

    [Fact]
    public void A_misspelt_short_word_is_forgiven_beside_the_others()
    {
        // owner, 12 Nov: "…" found nothing (Lana Del Rey)
        Assert.True(SearchRank.Matches("lana del ray", "Video Games", "Lana Del Rey"));
        var hits = SearchRank.Rank(new[] { ("Video Games", "Lana Del Rey"), ("Ray Of Light", "Madonna") }, x => new SearchRank.Doc(x.Item1, x.Item2, ""), "lana del ray", 10);
        Assert.Equal("Video Games", hits[0].Item1);
        // a three-letter word alone still has to be right: "ray" is not every "rey", "rap" and "raw"
        Assert.False(SearchRank.Matches("ray", "Video Games", "Lana Del Rey"));
    }

    [Fact]
    public void A_misspelt_artist_name_is_still_the_top_result()
    {
        var lana = Artist("Lana Del Rey", 40);
        Assert.Same(lana, SearchRankTop.Artist([Artist("Lana", 3), lana], "lana del ray", []));
        Assert.Null(SearchRankTop.Artist([Artist("Del Amitri", 9)], "lana del ray", []));
    }

    // 22 Dec (3g1): only songs a lift could bring among the best are asked about, and the last searches are kept: neither may change an answer
    [Fact]
    public void The_best_are_the_same_as_when_every_match_is_lifted_and_sorted()
    {
        var rnd = new Random(4);
        for (var round = 0; round < 40; round++)
        {
            var hits = Enumerable.Range(0, rnd.Next(1, 400)).Select(i => (At: i, Score: rnd.Next(1, round % 2 == 0 ? 12 : 160))).ToArray(); var asked = 0;
            int Lift(int i) => i % 7 == 0 ? 90 : i % 5;   // (more than the most allowed counts as the most)
            var want = hits.OrderByDescending(h => h.Score + Math.Clamp(Lift(h.At), 0, SearchRank.MaxBoost)).Take(24).Select(h => h.At);
            Assert.Equal(want, SearchRank.Best(hits, 24, i => { asked++; return Lift(i); }));
            Assert.InRange(asked, 0, hits.Length);
        }
    }

    [Fact]
    public void A_library_asked_the_same_again_says_the_same_and_still_puts_the_persons_own_first()
    {
        var lib = new Library(Enumerable.Range(0, 300).Select(i => new Track($"p{i}", $"Song {i % 150}", $"Artist {i}", $"Album {i % 30}", $"Artist {i}", 1, 1, 100_000 + i * 6000, 2000, null, i, TrackSource.Jellyfin)).ToList());
        var first = lib.Search("song 5");
        Assert.Equal("p37", lib.Search("Song  37", t => t.Path == "p37" ? 40 : 0).Songs[0].Path);
        Assert.Equal("p187", lib.Search("song 37", t => t.Path == "p187" ? 40 : 0).Songs[0].Path);   // another person's lift, the same kept matches
        for (var i = 0; i < 30; i++) lib.Search("album " + i);   // (more than are kept)
        var again = lib.Search("song 5");
        Assert.Equal(first.Songs, again.Songs); Assert.Equal(first.Albums, again.Albums); Assert.Equal(first.Artists, again.Artists);
        Assert.Empty(lib.Search(" ?! ").Songs);
    }
}
