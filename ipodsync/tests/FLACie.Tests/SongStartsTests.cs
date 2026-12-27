using Xunit;
using FLACie.Server;

namespace FLACie.Tests;

/// <summary>4l1: the first bytes of songs in sight and up next, within 32 KB a song and 20 MB in all, and only the newest list read.</summary>
public class SongStartsTests
{
    [Fact]
    public void Never_more_than_20_MB_the_oldest_go_first()
    {
        var starts = new SongStarts(); var bytes = new byte[SongStarts.Bytes];
        for (var i = 0; i < 700; i++) starts.Kept.Put(i % 2 == 0 ? "a" : "b", "s" + i, bytes, 1 << 20, "audio/flac");
        Assert.True(starts.Kept.Held <= SongStarts.MostBytes, starts.Kept.Held.ToString());
        Assert.Null(starts.Kept.Get("a", "s0")); Assert.NotNull(starts.Kept.Get("b", "s699"));
        Assert.Null(starts.Kept.Get("a", "s699"));   // never another account's
    }

    [Fact]
    public void A_newer_list_stops_the_one_before_of_that_account_only()
    {
        var starts = new SongStarts(); var a = starts.Take("a"); var b = starts.Take("b"); var a2 = starts.Take("a");
        Assert.True(a.IsCancellationRequested); Assert.False(b.IsCancellationRequested); Assert.False(a2.IsCancellationRequested);
    }
}
