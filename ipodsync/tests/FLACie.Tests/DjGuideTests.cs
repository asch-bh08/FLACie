using FLACie.Core;
using Xunit;

namespace FLACie.Tests;

/// <summary>The DJ helper (owner, 18 Dec, 2g5/2g8): ask how to do something in words; it says one line, goes to the page and lights the button.</summary>
public class DjGuideTests
{
    [Theory]
    [InlineData("how do I make a playlist", "playlists", "new-playlist")]
    [InlineData("create a new playlist", "playlists", "new-playlist")]
    [InlineData("how can i share my playlist with dad", "playlists", "playlists")]
    [InlineData("where are playlists people shared with me", "playlists", "shared-with-you")]
    [InlineData("find a song", "search", "search")]
    [InlineData("where's the radio", "radio", "radio")]
    [InlineData("play on my speaker", "devices", "devices")]
    [InlineData("change the theme", "settings", "settings")]
    [InlineData("show me the lyrics", "nowplaying", "lyrics")]
    [InlineData("my liked songs", "library", "favorites")]
    [InlineData("what song is this", "home", "listen")]
    [InlineData("car mode", "car", "car")]
    [InlineData("listen together with a friend", "jam", "jam")]
    [InlineData("how do I import music", "import", "import")]
    [InlineData("test my headphones", "headphones", "headphones")]
    [InlineData("set a sleep timer", "nowplaying", "more")]
    public void An_ask_goes_to_its_page_and_button(string ask, string page, string spot)
    {
        var g = DjGuide.Find(ask);
        Assert.NotNull(g);
        Assert.Equal(page, g!.Page);
        Assert.Equal(spot, g.Spot);
        Assert.False(string.IsNullOrWhiteSpace(g.Line));
        Assert.DoesNotContain("…", g.Line);
    }

    [Fact]
    public void Something_it_cannot_show_says_so_in_one_line()
    {
        Assert.Null(DjGuide.Find("what is the meaning of life"));
        Assert.Contains("make a playlist", DjGuide.Unknown);
    }

    [Fact]
    public void Do_it_is_offered_only_for_small_safe_things()
    {
        Assert.Equal("sleep 30", DjGuide.Find("set a sleep timer")!.Act);
        Assert.Equal("listen", DjGuide.Find("what song is this")!.Act);
        Assert.Equal("open", DjGuide.Find("where's the radio")!.Act);
        // nothing on the list deletes, clears or spends: those keep their own yes in the app
        Assert.All(DjGuide.All, g => Assert.DoesNotMatch("delete|clear|remove|wipe", g.Act ?? ""));
    }
}
