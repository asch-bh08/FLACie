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
    [InlineData("how do I add songs to a playlist", "playlists", "new-playlist")]   // was sent to Import music
    [InlineData("put this song in my playlist", "playlists", "new-playlist")]
    [InlineData("add songs", "import", "import")]
    [InlineData("share a song with a friend", "nowplaying", "more")]
    [InlineData("how do I turn up the bass", "nowplaying", "more")]
    [InlineData("where is the equaliser", "nowplaying", "more")]
    [InlineData("play this faster", "nowplaying", "more")]
    [InlineData("play music on the tv", "devices", "devices")]
    [InlineData("where is the lyrics timing", "nowplaying", "more")]   // 23 Dec, 3z5
    [InlineData("the words are too early", "nowplaying", "more")]
    [InlineData("fix the sync of the lyrics", "nowplaying", "more")]
    [InlineData("turn the lyrics off", "nowplaying", "lyrics")]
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
    public void Every_button_it_shows_is_in_the_web_app_and_every_page_it_opens_is_a_page()
    {
        var src = AppContext.BaseDirectory; while (!Directory.Exists(Path.Combine(src, "src", "FLACie.App"))) src = Path.GetDirectoryName(src)!;
        var razor = string.Join('\n', Directory.EnumerateFiles(Path.Combine(src, "src"), "*.razor", SearchOption.AllDirectories).Where(f => !f.Contains("/obj/") && !f.Contains("\\obj\\")).Select(File.ReadAllText));
        foreach (var g in DjGuide.All)
        {
            Assert.Matches($"data-help=\"[^\"]*{g.Spot}", razor);
            Assert.True(g.Page is "home" or "nowplaying" || razor.Contains($"@page \"/{g.Page}\""), g.Page);
        }
        // what the DJ says it opens, asked in words
        foreach (var p in new[] { "settings", "library", "playlists", "albums", "artists", "songs", "genres", "devices", "downloads", "history", "search", "live stations", "radio", "charts", "account", "imports", "headphones", "car mode" })
        {
            var c = DjControls.Read("open " + p); Assert.True(c is { What: "open" }, p);
            Assert.True(razor.Contains($"@page \"/{c!.Arg}\""), p + " opens /" + c.Arg);
        }
    }

    [Theory]
    [InlineData("how do I play a song on repeat")]
    [InlineData("play on shuffle")]
    public void Repeat_and_shuffle_are_not_a_speaker(string ask) => Assert.NotEqual("devices", DjGuide.Find(ask)?.Page);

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
