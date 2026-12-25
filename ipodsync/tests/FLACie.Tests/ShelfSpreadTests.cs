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
