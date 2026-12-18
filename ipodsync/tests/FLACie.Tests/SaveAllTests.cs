using FLACie.Core;
using Xunit;

namespace FLACie.Tests;

/// <summary>
/// 2e5 (owner, 18 Dec: "push to web a "save this file" for palyists and radiso and alsumbs artist etc with save whole palylsit save alubm"): a page's
/// songs saved to the computer in one go, as one zip of the original files. Single songs already have "Save the file" in the song menu.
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
}
