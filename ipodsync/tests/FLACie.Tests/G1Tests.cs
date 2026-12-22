using System.Text;
using FLACie.Core;
using FLACie.Server;
using Xunit;

namespace FLACie.Tests;

public class G1Tests
{
    static SlskdFile F(string name, string user = "u") => new(user, @"music\" + name, 30_000_000, true, null, LengthSec: 200);

    [Fact]
    public void Piano_version_request_never_picks_the_original_file()
    {
        var files = new[] { F("Patient Zero.flac", "a"), F("Patient Zero (Piano Version).flac", "b") };
        var r = SlskdClient.RankSong(files, "Artist", "Patient Zero (Piano Version)");
        Assert.DoesNotContain(r, f => f.Username == "a");
    }

    [Theory]
    [InlineData("Patient Zero (Piano Version)")]
    [InlineData("Patient Zero (Acoustic)")]
    [InlineData("Patient Zero (Live)")]
    [InlineData("Patient Zero (Remix)")]
    [InlineData("Patient Zero (Instrumental)")]
    public void Variant_files_are_not_taken_for_the_original(string variantFile)
    {
        var files = new[] { F(variantFile + ".flac", "v") };
        Assert.Empty(SlskdClient.RankSong(files, "Artist", "Patient Zero"));
    }

    [Theory]
    [InlineData("Patient Zero (Piano Version)")]
    [InlineData("Song (Orchestral Version)")]
    [InlineData("Song (Acoustic)")]
    public void Base_title_keeps_variant_tags(string t) => Assert.Equal(t, WebCatalog.BaseTitle(t));

    [Fact]
    public void Base_title_still_drops_remaster_and_feat() => Assert.Equal("Song", WebCatalog.BaseTitle("Song (feat. X) (Remastered 2011)"));

    [Fact]
    public void Recent_keys_are_bounded_and_forget_the_oldest()
    {
        var r = new RecentKeys(3);
        foreach (var k in new[] { "a", "b", "c", "d" }) r.Add(k);
        Assert.False(r.Contains("a")); Assert.True(r.Contains("d")); Assert.Equal(3, r.Count);
        r.Add("d"); Assert.Equal(3, r.Count);
    }

    static List<ImportedPlaylist> Ok(string name, string text) => PlaylistImport.Parse(name, Encoding.UTF8.GetBytes(text));

    [Fact]
    public void Text_playlists_still_import()
    {
        Assert.Single(Ok("a.txt", "Artist - Song\nOther - Two\n"));
        Assert.Single(Ok("a.txt", "Just A Song Name\n"));
        Assert.Single(Ok("a.m3u", "#EXTM3U\n#EXTINF:1,A - B\nx.mp3\n"));
    }

    [Theory]
    [InlineData(new byte[] { 0, 1, 2 })]
    [InlineData(new byte[] { 0x41, 0x20, 0x2d, 0x20, 0x42, 0x00, 0x0a })]
    [InlineData(new byte[] { 0xC3, 0x28, 0x0A, 0x80, 0x81 })]
    public void Binary_or_invalid_utf8_is_refused(byte[] b) => Assert.Throws<InvalidDataException>(() => PlaylistImport.Parse("playlist.txt", b));

    [Theory]
    [InlineData("{\"a\": 1}")]
    [InlineData("<html><body>hi</body></html>")]
    public void Non_playlists_are_refused(string t) => Assert.Throws<InvalidDataException>(() => PlaylistImport.Parse("x.txt", Encoding.UTF8.GetBytes(t)));

    [Fact]
    public void Absurdly_long_line_is_refused() => Assert.Throws<InvalidDataException>(() => PlaylistImport.Parse("x.txt", Encoding.UTF8.GetBytes(new string('a', 5000))));

    [Fact]
    public void A_playlist_an_older_windows_player_wrote_keeps_its_letters()
    {
        var p = PlaylistImport.Parse("mix.m3u", [.. "#EXTM3U\n#EXTINF:1,Beyonc"u8, 0xE9, .. " - Don"u8, 0x92, .. "t Hurt Yourself\nx.mp3\n"u8]).Single();
        Assert.Equal(new ImportedTrack("Beyonc\u00e9", "Don\u2019t Hurt Yourself"), Assert.Single(p.Tracks));
    }

    [Fact]
    public void An_m3u_of_bare_paths_takes_artist_and_album_from_the_folders_and_its_own_name()
    {
        var p = Ok("a.m3u8", "#EXTM3U\n#PLAYLIST:Road trip\nD:\\Music\\Queen\\A Night at the Opera\\11 Bohemian Rhapsody.flac\n../Muse - Uprising.mp3\n").Single();
        Assert.Equal("Road trip", p.Name);
        Assert.Equal([new ImportedTrack("Queen", "Bohemian Rhapsody", "A Night at the Opera"), new ImportedTrack("Muse", "Uprising")], p.Tracks);
    }

    [Fact]
    public void A_full_exportify_file_gives_names_and_not_spotifys_addresses()
    {
        var p = Ok("liked.csv", "\"Track URI\",\"Track Name\",\"Artist URI(s)\",\"Artist Name(s)\",\"Album URI\",\"Album Name\"\n\"spotify:track:1\",\"EARFQUAKE\",\"spotify:artist:2\",\"Tyler\\, The Creator\",\"spotify:album:3\",\"IGOR\"\n").Single();
        Assert.Equal(new ImportedTrack("Tyler, The Creator", "EARFQUAKE", "IGOR"), Assert.Single(p.Tracks));
    }

    [Fact]
    public void Columns_parted_by_semicolons_and_long_dashes_are_read()
    {
        Assert.Equal(new ImportedTrack("Muse", "Uprising", "The Resistance"), Assert.Single(Ok("a.csv", "Title;Artist;Album\nUprising;Muse;The Resistance\n").Single().Tracks));
        Assert.Equal(new ImportedTrack("Muse", "Uprising"), Assert.Single(Ok("a.txt", "Muse \u2013 Uprising\n").Single().Tracks));
    }

    [Fact]
    public void An_itunes_folder_of_playlists_is_not_a_playlist_of_all_of_them()
    {
        static string List(string name, string more) => $"<dict><key>Name</key><string>{name}</string>{more}<key>Playlist Items</key><array><dict><key>Track ID</key><integer>1</integer></dict></array></dict>";
        var xml = "<?xml version=\"1.0\"?><plist version=\"1.0\"><dict><key>Tracks</key><dict><key>1</key><dict><key>Name</key><string>Uprising</string><key>Artist</key><string>Muse</string></dict></dict><key>Playlists</key><array>"
            + List("All my lists", "<key>Folder</key><true/>") + List("Gym", "") + "</array></dict></plist>";
        Assert.Equal("Gym", Assert.Single(Ok("Library.xml", xml)).Name);
    }
}
