using FLACie.Core;
using Xunit;

namespace FLACie.Tests;

/// <summary>
/// 2e5 (owner, 18 Dec: "…"save this file"…"): a page's
/// songs saved to the computer in one go, as one zip of the original files. Single songs already have "…" in the song menu.
/// </summary>
public class SaveAllTests
{
    static Track T(string title, string artist, string file) => new($"/p/{title}", title, artist, "Alb", artist, 1, 1, 1000, 2000, null, 0, TrackSource.Jellyfin, FilePath: file, JellyfinId: "id" + title);

    [Fact]
    public void A_link_is_only_for_the_person_who_made_it_and_only_for_a_while()
    {
        var now = new DateTime(2026, 12, 18, 15, 0, 0, DateTimeKind.Utc);
        var links = new SaveLinks(() => now);
        var token = links.Make("me", "80s - 90s rally", ["/p/a", "/p/b"]);
        Assert.Null(links.Find(token, "someone else"));
        Assert.Equal(["/p/a", "/p/b"], links.Find(token, "me")!.Paths);
        now = now.AddHours(3);
        Assert.Null(links.Find(token, "me"));
    }

    [Fact]
    public void Files_in_the_zip_keep_the_page_order_and_safe_names()
    {
        Assert.Equal("01 B.G. The Prince of Rap - The Colour of My Dreams.flac", SaveLinks.EntryName(1, 99, T("The Colour of My Dreams", "B.G. The Prince of Rap", "x/1.flac")));
        Assert.Equal("100 AC_DC - Back in Black.mp3", SaveLinks.EntryName(100, 120, T("Back in Black", "AC/DC", "y.mp3")));
        Assert.Equal("80s - 90s rally.zip", SaveLinks.ZipName("80s - 90s rally"));
        Assert.Equal("What_ Mix.zip", SaveLinks.ZipName("What? Mix"));
    }

    // 3s4: a song downloaded a moment ago (Jellyfin has not scanned it in yet) was left out of every zip as "could not be read"
    [Fact]
    public void A_song_just_downloaded_is_asked_of_the_file_mover()
    {
        var s = new UserSession("jellyfin", new JellyfinAccount("http://jf", "u", "Dad", "tok"), null) { Id = "u" };
        new DownloadServices("", "", "", "http://fm", "secret", "", "", "").WriteTo(s.Profile);
        var jf = new JellyfinClient(new HttpClient(), "dev");
        Track Cloud(string url) => new(url, "Song", "Artist", "", "Artist", 0, 0, 1000, 0, null, 0, TrackSource.Cloud);
        var mine = Cloud("http://fm/file?path=Artist%2FArtist%20-%20Song.m4a");
        var ask = SaveLinks.RequestFor(s, mine, jf)!;
        Assert.Equal(mine.Path, ask.RequestUri!.OriginalString);
        Assert.Equal("secret", Assert.Single(ask.Headers.GetValues("X-Api-Key")));
        Assert.Equal("01 Artist - Song.m4a", SaveLinks.EntryName(1, 9, mine));
        Assert.Null(SaveLinks.RequestFor(s, Cloud("http://elsewhere/file?path=a.m4a"), jf));   // the key goes to the person's own file mover only
        Assert.Contains("/Audio/ida/", SaveLinks.RequestFor(s, T("a", "A", "x.flac"), jf)!.RequestUri!.ToString());
    }
}
