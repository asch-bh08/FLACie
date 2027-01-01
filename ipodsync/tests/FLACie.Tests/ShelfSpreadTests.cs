using FLACie.Core;
using Xunit;

namespace FLACie.Tests;

/// <summary>Owner, 11 Dec: 7 of Discover's first 10 were from The Fame Monster. A shelf has one song per album and two per artist, interleaved.</summary>
public class ShelfSpreadTests
{
    [Fact]
    public void one_per_album_two_per_artist_and_no_artist_twice_in_a_row()
    {
        var items = new List<(string Artist, string Album, string Title)>();
        for (var i = 0; i < 7; i++) items.Add(("Lady Gaga", "The Fame Monster", "G" + i));
        items.Add(("Lady Gaga", "Born This Way", "B1")); items.Add(("Lady Gaga", "Joanne", "J1"));
        for (var i = 0; i < 4; i++) items.Add(("Artist " + i, "Album " + i, "S" + i));
        var shelf = HomeBuilder.Spread(items, x => x.Artist, x => x.Album, 10);
        Assert.Equal(2, shelf.Count(x => x.Artist == "Lady Gaga"));
        Assert.Single(shelf, x => x.Album == "The Fame Monster");
        Assert.Equal(6, shelf.Count);
        for (var i = 1; i < shelf.Count; i++) Assert.NotEqual(shelf[i - 1].Artist, shelf[i].Artist);
        Assert.Equal("G0", shelf[0].Title);
    }

    static Track Song(string path, string title, string artist, string genre = "") => new(path, title, artist, path, artist, 1, 1, 200_000, 1995, null, 0, TrackSource.Jellyfin, Genre: genre);

    [Fact]
    public void One_version_of_a_song_the_one_played_else_the_song_itself()
    {
        List<Track> songs = [Song("r1", "Dreamer (Club Mix)", "Livin' Joy"), Song("b", "Tune", "B"), Song("r2", "Dreamer Extended Mix", "Livin' Joy"), Song("o", "Dreamer", "Livin' Joy"), Song("j", "Dreamer (Junior Remix)", "Junior"), Song("s", "Dreamer", "Supertramp")];
        Assert.Equal(["o", "b", "s"], HomeBuilder.Spread(songs, 2, 10).Select(t => t.Path));
        Assert.Equal(["r2", "b"], HomeBuilder.Spread(songs, 2, 10, t => t.Path == "r2" ? 3 : 0).Select(t => t.Path));   // (beside a named version, a song of that name by others may be it)
    }

    [Fact]
    public void A_mix_is_full_where_one_song_an_album_leaves_it_short()
    {
        // five artists with one album each: a row shows five of them, a mix plays on
        var songs = Enumerable.Range(0, 60).Select(n => Song($"p{n:00}", $"Tune {n}", $"Artist {n % 5}") with { Album = $"LP {n % 5}" }).ToList();
        Assert.Equal(5, HomeBuilder.Spread(songs, 2, 30).Count);
        var mix = HomeBuilder.FullMix(songs, 30);
        Assert.Equal(20, mix.Count); Assert.All(mix.GroupBy(t => t.Artist), g => Assert.Equal(4, g.Count())); Assert.All(mix.Zip(mix.Skip(1)), p => Assert.NotEqual(p.First.Artist, p.Second.Artist));
        // enough albums: as a row, one song of each
        var wide = Enumerable.Range(0, 30).Select(n => Song($"w{n}", $"Tune {n}", $"Artist {n}")).ToList(); Assert.Equal(HomeBuilder.Spread(wide, 2, 30), HomeBuilder.FullMix(wide, 30));
    }

    /// <summary>Home of someone who plays some songs in two versions, one named without brackets.</summary>
    static List<Shelf> Home()
    {
        var songs = new List<Track>(); var events = new List<ListenEvent>(); var now = new DateTime(2026, 12, 30, 20, 0, 0, DateTimeKind.Utc); var at = new DateTimeOffset(now).ToUnixTimeMilliseconds();
        foreach (var n in Enumerable.Range(0, 90)) { songs.Add(Song($"s{n}", $"Tune {n}", $"Artist {n % 30}", "House")); if (n < 24) songs.Add(Song($"x{n}", $"Tune {n} Extended Mix", $"Artist {n % 30}", "House")); }
        foreach (var n in Enumerable.Range(0, 36)) foreach (var t in songs.Where(t => t.Path == $"s{n}" || t.Path == $"x{n}" && n % 2 == 0))
            foreach (var d in Enumerable.Range(1, 2 + n % 3)) events.Add(new($"{t.Path}-{d}", ListenKind.Play, at - d * 86_400_000L - n * 240_000L, t.Path, t.Title, t.Artist, 200, 200));
        var history = events.OrderByDescending(e => e.At).DistinctBy(e => e.Path).Select(e => new PlayedEntry(e.Path, e.Title, e.Artist, e.At)).ToList();
        return HomeBuilder.Build(new Library(songs), history, [], [], now, events: events);
    }

    [Fact]
    public void Every_row_that_chooses_holds_one_version_of_a_song()
    {
        var rows = Home(); Assert.Equal(["frequently-played", "quick-picks", "discover", "daily-mix", "listen-again", "similar"], rows.Where(s => s.Tracks.Count > 0).Select(s => s.Id));
        Assert.All(rows.Where(s => s.Id != "listen-again"), s => Assert.True(RecEval.Look(s.Tracks).Versions == 0, s.Id));   // (Listen again says what was played)
        Assert.Equal(0, RecEval.Again([rows.Single(s => s.Id == "quick-picks").Tracks, rows.Single(s => s.Id == "discover").Tracks])[1]);
    }

    [Fact]
    public void Similar_to_does_not_repeat_the_rows_above_it_while_there_are_others()
    {
        var rows = Home().Where(s => s.Id is "frequently-played" or "quick-picks" or "discover" or "similar").ToList();
        Assert.Equal(14, rows[^1].Tracks.Count); Assert.Equal(0, RecEval.Again(rows.Select(s => s.Tracks))[^1]);
    }

    [Fact]
    public void Similar_to_works_with_a_rare_tag_or_none()
    {
        var songs = new List<Track> { Song("t1", "One", "Star"), Song("t2", "Two", "Star", "Eurodance") };
        foreach (var n in Enumerable.Range(0, 8)) { songs.Add(Song($"h{n}", $"House {n}", $"House Artist {n}", "House")); songs.Add(Song($"j{n}", $"Jazz {n}", $"Jazz Artist {n}", "Jazz")); songs.Add(Song($"u{n}", $"Untagged {n}", $"Nobody {n}")); }
        List<string> By(List<Track> l) => l.Select(t => t.Path).Order(StringComparer.Ordinal).ToList();
        Assert.Equal(["h0", "h1", "h2", "h3", "h4", "h5", "h6", "h7"], By(HomeBuilder.SimilarTo(songs, "star", 20442)));
        // no tag at all: who its listeners play, who is played near it, what sounds like it
        songs[1] = Song("t2", "Two", "Star");
        Assert.Empty(HomeBuilder.SimilarTo(songs, "star", 20442));
        Assert.Equal(["j3", "u5"], By(HomeBuilder.SimilarTo(songs, "star", 20442, new HashSet<string> { "nobody 5" }, (_, b) => b == "jazz artist 3" ? 0.6 : 0)));
        Assert.Equal(["j0", "j1", "j2", "j3", "j4", "j5", "j6", "j7"], By(HomeBuilder.SimilarTo(songs, "star", 20442, vibe: t => t.Path[0] is 't' or 'j' ? new Vibe(0.8, 0.7, 130, 0.8) : new Vibe(0.1, 0.1, 70, 0.1))));
    }
}
