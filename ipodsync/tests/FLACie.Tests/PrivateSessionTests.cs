using FLACie.Core;
using Xunit;

namespace FLACie.Tests;

/// <summary>A private session (3v2, 22 Dec): what plays also stays out of Recently played, and a server restarted meanwhile does not end it.</summary>
public sealed class PrivateSessionTests : IDisposable
{
    readonly string dir = Directory.CreateTempSubdirectory("flacie-private-").FullName;
    public void Dispose() { try { Directory.Delete(dir, true); } catch (Exception) { } }

    static Track T(string title) => new("/m/" + title + ".flac", title, "Artist", "Album", "Artist", 1, 1, 1000, 2020, null, 0, TrackSource.Local, null, null, "", 0);
    UserSession Me() => new("local", null, null) { Id = "me", CachePath = Path.Combine(dir, "library", "me.json") };

    [Fact]
    public void What_plays_stays_out_of_recently_played()
    {
        var me = Me();
        me.RecordPlay(T("Before"));
        me.GoPrivate(true);
        Assert.False(me.RecordPlay(T("Hidden")));
        Assert.False(me.RecordPlay(T("Hidden"), again: true));
        Assert.Equal(["Before"], me.History.Select(h => h.Title));
        me.GoPrivate(false);
        me.RecordPlay(T("After"));
        Assert.Equal(["After", "Before"], me.History.Select(h => h.Title));
    }

    [Fact]
    public void It_is_still_on_after_a_restart_and_ends_when_it_would_have()
    {
        var start = DateTime.UtcNow;
        Me().GoPrivate(true, start);
        var again = Me();
        Assert.True(again.IsPrivate(start.AddHours(1)));
        Assert.False(again.IsPrivate(start.AddHours(6).AddSeconds(1)));
        again.GoPrivate(false);
        Assert.False(Me().IsPrivate(start.AddHours(1)));
    }
}
