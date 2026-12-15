using FLACie.Core;
using Xunit;

namespace FLACie.Tests;

// parity list 263: the phone has a Recently Played page; the web gets the same, each song once, the last played first
public class RecentPlaysTests
{
    static PlayedEntry P(string path, long at) => new(path, "t" + path, "a", at);

    [Fact]
    public void Each_song_once_the_last_played_first()
    {
        var h = new[] { P("b", 5), P("a", 4), P("b", 3), P("c", 2) };   // newest first, as the history is kept
        Assert.Equal(["b", "a", "c"], RecentPlays.Entries(h).Select(e => e.Path));
        Assert.Equal("tb", RecentPlays.Entries(h)[0].Title);
    }
}
