using FLACie.Core;
using Xunit;

namespace FLACie.Tests;

/// <summary>Home reads the play history while a player (another page of the same account) writes to it.</summary>
public class PlayHistoryRaceTests
{
    [Fact]
    public async Task Reading_the_history_while_a_song_starts_never_fails()
    {
        var s = new UserSession("local", null, null); var stop = false;
        Track T(int i) => new("/m/" + i, "Song " + i, "Artist", "Album", "Artist", 1, 1, 200_000, 2020, null, 0, TrackSource.Local);
        var plays = Task.Run(() => { for (var i = 0; i < 250 || !Volatile.Read(ref stop); i++) s.RecordPlay(T(i)); });   // (at least the 200 that are kept: a quick reader was through after 179, 24 Dec)
        try { for (var i = 0; i < 3000; i++) { _ = s.History; if (i % 20 == 0) _ = s.PlaylistsRevision; } }
        finally { Volatile.Write(ref stop, true); await plays; }
        Assert.Equal(200, s.History.Count);
    }
}
