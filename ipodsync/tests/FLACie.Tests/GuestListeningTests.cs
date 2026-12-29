using FLACie.Server;
using Xunit;

namespace FLACie.Tests;

public class GuestListeningTests
{
    [Fact]
    public void A_guests_song_counts_for_its_length_and_a_shorter_one_after_it_does_not_shorten_that()
    {
        var now = new DateTime(2026, 12, 29, 3, 0, 0, DateTimeKind.Utc); var a = new PlaybackActivity { Clock = () => now };
        a.Heartbeat(); Assert.True(a.Busy); Assert.False(a.GuestListening);   // an administrator plays: an update goes on
        a.GuestPlays(TimeSpan.FromMinutes(4)); a.GuestPlays(TimeSpan.FromMinutes(1));
        now = now.AddMinutes(3); Assert.True(a.GuestListening);
        now = now.AddMinutes(2); Assert.False(a.GuestListening);
        a.GuestPlays(TimeSpan.FromHours(9)); now = now.AddMinutes(21); Assert.False(a.GuestListening);   // an endless one never blocks for hours
    }
}
