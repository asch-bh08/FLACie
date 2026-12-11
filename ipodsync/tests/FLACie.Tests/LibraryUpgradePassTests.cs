using FLACie.Core;
using FLACie.Server;
using Xunit;

namespace FLACie.Tests;

// The library pass (owner, 9 Dec: "every song in the library should be able to have the chance to be lossless; keep hi-res / lossless files a
// priority"): lossy songs of the library's own go on the upgrade list a few at a time, favourites and the most played first, and the upgrade worker
// does the rest. Only songs the file mover can reach are picked, as only those can be swapped.
public class LibraryUpgradePassTests : IDisposable
{
    readonly string dir = Directory.CreateTempSubdirectory("flacie-libupgrades").FullName;
    public void Dispose() { try { Directory.Delete(dir, true); } catch (Exception) { } }

    const string Root = "/music";

    static Track Song(string title, string ext, string artist = "Artist", long ms = 200_000) =>
        new($"http://jf.test/Audio/{Guid.NewGuid():N}/stream", title, artist, "Album", artist, 1, 1, ms, 0, null, 0, TrackSource.Jellyfin, $"{Root}/{artist}/{title}.{ext}");

    static string? Mover(Track t) => t.FilePath is { } f && f.StartsWith(Root + "/") ? f[(Root.Length + 1)..] : null;

    static List<UpgradeEntry> Pick(IEnumerable<Track> songs, IEnumerable<UpgradeEntry>? listed = null, IReadOnlySet<string>? favs = null, IReadOnlyDictionary<string, int>? plays = null, int count = 10) =>
        LibraryUpgrades.Pick("u1", songs, Mover, listed ?? [], favs ?? new HashSet<string>(), plays ?? new Dictionary<string, int>(), count);

    [Fact]
    public void Only_lossy_files_are_picked()
    {
        var picked = Pick([Song("A", "mp3"), Song("B", "flac"), Song("C", "m4a"), Song("D", "wma"), Song("E", "opus"), Song("F", "wav")]);
        Assert.Equal(["A", "C", "D", "E"], picked.Select(e => e.Title).Order());
    }

    [Fact]
    public void A_picked_song_is_marked_as_the_library_s_own_with_its_mover_path()
    {
        var e = Assert.Single(Pick([Song("A", "mp3")]));
        Assert.True(e.OwnRip);        // not in the download log, swapped all the same, old file moved aside
        Assert.True(e.FromLibrary);   // waits for quiet, and two weeks after a miss
        Assert.Equal("u1", e.UserId);
        Assert.Equal("Artist/A.mp3", e.File);
        Assert.Equal("mp3", e.Format);
        Assert.Equal(200_000, e.DurationMs);
    }

    [Fact]
    public void A_song_the_file_mover_cannot_reach_is_left_alone()
    {
        var far = Song("A", "mp3") with { FilePath = "/elsewhere/A.mp3" };
        Assert.Empty(Pick([far]));
    }

    [Fact]
    public void A_song_already_on_the_list_is_not_picked_again()
    {
        // a miss stays on the list with its retry time, which is how the pass remembers it already tried
        var listed = new UpgradeEntry { UserId = "u1", Title = "A", Artist = "Artist" };
        Assert.Equal(["B"], Pick([Song("A", "mp3"), Song("B", "mp3")], [listed]).Select(e => e.Title));
        // someone else's entry is their own
        var theirs = new UpgradeEntry { UserId = "u2", Title = "A", Artist = "Artist" };
        Assert.Equal(2, Pick([Song("A", "mp3"), Song("B", "mp3")], [theirs]).Count);
    }

    [Fact]
    public void A_song_that_has_a_lossless_copy_too_is_left_to_the_clean_up()
    {
        Assert.Empty(Pick([Song("A", "mp3"), Song("A", "flac", ms: 201_000)]));
        // a different recording (an extended mix) is another song
        Assert.Single(Pick([Song("A", "mp3"), Song("A", "flac", ms: 400_000)]));
    }

    [Fact]
    public void Favourites_go_first_then_the_most_played()
    {
        var songs = new[] { Song("Rare", "mp3"), Song("Often", "mp3"), Song("Loved", "mp3"), Song("Sometimes", "mp3") };
        var favs = new HashSet<string> { Matching.MatchKey("Loved", "Artist") };
        var plays = new Dictionary<string, int> { [Matching.MatchKey("Often", "Artist")] = 9, [Matching.MatchKey("Sometimes", "Artist")] = 2 };
        Assert.Equal(["Loved", "Often", "Sometimes"], Pick(songs, favs: favs, plays: plays, count: 3).Select(e => e.Title));
    }

    [Fact]
    public void The_same_song_twice_in_the_library_is_picked_once()
    {
        Assert.Single(Pick([Song("A", "mp3"), Song("A", "m4a")]));
    }

    // ---- the pass itself ----

    sealed class Rig
    {
        public required UpgradeStore Store; public required LibraryUpgradePass Pass; public required UserSession Session;
        public List<Track> Songs = [];
        public bool Quiet = true, Allowed = true;
    }

    Rig Make()
    {
        var store = new UpgradeStore(new DataPaths(Directory.CreateDirectory(Path.Combine(dir, Guid.NewGuid().ToString("N"))).FullName));
        var s = new UserSession("jellyfin", new JellyfinAccount("http://jf.test", "u1", "Dad", "tok"), null) { Id = "u1" };
        new DownloadServices("http://slskd.test", "k", "downloads", "http://fm.test", "k", "", "", "").WriteTo(s.Profile);
        Rig? rig = null;
        var pass = new LibraryUpgradePass(store, () => [s], _ => rig!.Songs, Mover, () => rig!.Allowed, () => rig!.Quiet);
        rig = new Rig { Store = store, Pass = pass, Session = s };
        return rig;
    }

    [Fact]
    public void A_pass_puts_a_few_songs_on_the_list_and_the_next_pass_the_next_few()
    {
        var r = Make();
        r.Songs = Enumerable.Range(1, 40).Select(i => Song($"Song {i}", "mp3")).ToList();
        Assert.Equal(LibraryUpgrades.PerPass, r.Pass.SeedOnce());
        Assert.Equal(LibraryUpgrades.PerPass, r.Store.All().Count);
        Assert.Equal(LibraryUpgrades.PerPass, r.Pass.SeedOnce());
        Assert.Equal(LibraryUpgrades.PerPass * 2, r.Store.All().Select(e => e.Key).Distinct().Count());
    }

    [Fact]
    public void Nothing_is_added_when_downloads_are_off_but_a_few_while_someone_is_playing()
    {
        var r = Make();
        r.Songs = [Song("A", "mp3")];
        r.Quiet = false;
        Assert.Equal(1, r.Pass.SeedOnce());
        r.Allowed = false; r.Songs = [Song("B", "mp3")];
        Assert.Equal(0, r.Pass.SeedOnce());
        Assert.Single(r.Store.All());
    }

    [Fact]
    public void A_person_without_download_services_is_skipped()
    {
        var r = Make();
        new DownloadServices("", "", "", "", "", "", "", "").WriteTo(r.Session.Profile);
        r.Songs = [Song("A", "mp3")];
        Assert.Equal(0, r.Pass.SeedOnce());
    }

    [Fact]
    public void A_favourite_is_put_on_the_list_first()
    {
        var r = Make();
        r.Songs = Enumerable.Range(1, 6).Select(i => Song($"Song {i}", "mp3")).ToList();
        r.Session.ToggleFavorite(r.Songs[5]);
        r.Pass.SeedOnce();
        Assert.Contains(r.Store.All(), e => e.Title == "Song 6");
    }

    // ---- two accounts on one library, and a song just upgraded (9 Dec, seen on the server) ----

    [Fact]
    public void A_song_another_account_has_on_the_list_is_not_added_again()
    {
        var song = Song("Straight Outta Compton", "mp3", "N.W.A");
        var theirs = new UpgradeEntry { UserId = "u2", Artist = song.Artist, Title = song.Title, File = Mover(song)!, Format = "mp3", OwnRip = true, FromLibrary = true };
        Assert.Empty(Pick([song], [theirs]));
    }

    [Fact]
    public void The_same_file_listed_under_another_name_is_not_added_again()
    {
        var song = Song("9Pm (Till I Come)", "mp3", "ATB");
        var other = new UpgradeEntry { UserId = "u2", Artist = "ATB", Title = "9 PM", File = Mover(song)!, Format = "mp3", OwnRip = true, FromLibrary = true };
        Assert.Empty(Pick([song], [other]));
    }

    [Fact]
    public void A_song_swapped_for_lossless_lately_is_left_alone()
    {
        var song = Song("Rhythm Is a Dancer", "mp3", "Snap!");
        var key = Matching.MatchKey(song);
        Assert.Empty(LibraryUpgrades.Pick("u1", [song], Mover, [], new HashSet<string>(), new Dictionary<string, int>(), 10, k => k == key));
        Assert.Single(LibraryUpgrades.Pick("u1", [song], Mover, [], new HashSet<string>(), new Dictionary<string, int>(), 10, _ => false));
    }
}
