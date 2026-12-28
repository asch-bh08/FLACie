using FLACie.Core;
using Xunit;

namespace FLACie.Tests;

/// <summary>3b6 (owner, 19 Dec: "…"): a song whose own file has no tags shows its album, year, genre and track
/// number from the library's other copy of it that has them, whichever of the two the library lists first.</summary>
public class LibraryTaggedCopyTests
{
    static Track Bare(string path) => new(path, "Quiet Copy", "Untagged Lab", "", "Untagged Lab", 0, 0, 180_000, 0, null, 0, TrackSource.Jellyfin);
    static Track Tagged(string path) => new(path, "Quiet Copy", "Untagged Lab", "Quiet Album", "Untagged Lab", 4, 1, 180_000, 2011, null, 0, TrackSource.Jellyfin, Genre: "Ambient");

    [Fact]
    public void The_tagged_copy_is_found_when_the_untagged_one_is_listed_first()
    {
        var bare = Bare("jf:bare"); var tagged = Tagged("jf:tagged");
        var lib = new Library([bare, tagged]);
        Assert.Same(bare, lib.Find("Quiet Copy", "Untagged Lab"));   // the lookup by name keeps the first copy, as before
        Assert.Same(tagged, lib.BestTagged("Quiet Copy", "Untagged Lab"));
    }

    [Fact]
    public void The_tagged_copy_is_found_when_it_is_listed_first()
    {
        var bare = Bare("jf:bare"); var tagged = Tagged("jf:tagged");
        Assert.Same(tagged, new Library([tagged, bare]).BestTagged("Quiet Copy", "Untagged Lab"));
    }

    [Fact]
    public void A_song_with_one_copy_is_that_copy_and_an_unknown_song_is_null()
    {
        var bare = Bare("jf:bare");
        var lib = new Library([bare]);
        Assert.Same(bare, lib.BestTagged("Quiet Copy", "Untagged Lab"));
        Assert.Null(lib.BestTagged("Nothing", "Nobody"));
    }

    [Fact]
    public void A_later_change_to_the_library_keeps_the_hidden_second_copy()
    {
        // the two copies are the same recording, so the song lists show one; the library is rebuilt on every change Jellyfin reports (and from its saved
        // copy at a restart), and the tagged copy must still be there afterwards
        static Track Jf(Track t, string id) => t with { JellyfinId = id };
        var bare = Jf(Bare("jf:bare"), "b1"); var tagged = Jf(Tagged("jf:tagged"), "t1");
        var other = new Track("jf:other", "Other", "Someone", "Their Album", "Someone", 1, 1, 200_000, 2000, null, 0, TrackSource.Jellyfin, JellyfinId: "o1");
        var s = new UserSession("jellyfin", new JellyfinAccount("http://jf", "u1", "ash", "T"), null);
        s.ApplyDelta([bare, tagged], []);
        Assert.Equal("jf:tagged", s.Library.BestTagged("Quiet Copy", "Untagged Lab")?.Path);
        s.ApplyDelta([other], []);
        Assert.Equal("jf:tagged", s.Library.BestTagged("Quiet Copy", "Untagged Lab")?.Path);
        Assert.Single(s.Library.Songs, t => t.Title == "Quiet Copy");   // still one row in the song lists
    }

    [Fact]
    public void A_song_swapped_for_a_better_file_is_found_by_the_place_a_queue_still_holds()
    {
        // 28 Dec (4w9): Jellyfin gives the new file another id; the queue still asked for the old one and nothing played
        static Track Copy(string id, string title, long ms) => new($"jf:{id}", title, "Echo Harbour", "Night Bus", "Echo Harbour", 1, 1, ms, 2000, null, 0, TrackSource.Jellyfin, JellyfinId: id);
        var s = new UserSession("jellyfin", new JellyfinAccount("http://jf", "u1", "ash", "T"), null);
        s.ApplyDelta([Copy("a1", "Paper Boats", 200_000), Copy("b1", "Low Tide", 180_000)], []);
        s.ApplyDelta([Copy("a2", "Paper Boats", 200_400)], ["a1"]);
        Assert.Equal("jf:a2", s.FindByPath("jf:a1")?.Path);
        s.ApplyDelta([Copy("b2", "Low Tide", 420_000)], ["b1"]);
        Assert.Null(s.FindByPath("jf:b1"));   // another recording of that name is not this song
    }
}
