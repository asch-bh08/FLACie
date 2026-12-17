using FLACie.Server;
using Xunit;

namespace FLACie.Tests;

/// <summary>How often an account's copy on Jellyfin is read again (17 Dec: it was read every 20 seconds all night with nobody there).</summary>
public class ProfileSyncTests
{
    [Fact] public void An_account_with_an_open_page_is_looked_at_every_round() => Assert.All(Enumerable.Range(1, 40), n => Assert.True(ProfileSyncService.Due(true, n)));

    [Fact] public void One_with_nobody_there_is_looked_at_every_five_minutes() => Assert.Equal([15, 30], Enumerable.Range(1, 40).Where(n => ProfileSyncService.Due(false, n)));
}
