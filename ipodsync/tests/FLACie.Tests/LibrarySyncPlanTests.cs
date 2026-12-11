using FLACie.Server;
using Xunit;

namespace FLACie.Tests;

// The library listing (/Users/{id}/Items) was asked 50 times in 2 hours at 6-12 s each (HANDOFF-2026-12-09): every play's UserDataChanged and every
// LibraryChanged during a scan started a delta. Now: only library changes count, never while Jellyfin is scanning, a few minutes apart at most; the
// song count is checked every few minutes and the ids listed only when it differs (or every few hours).
public class LibrarySyncPlanTests
{
    static readonly TimeSpan Long = TimeSpan.FromHours(1);

    [Fact]
    public void A_play_does_not_ask_for_the_library_again()
    {
        Assert.False(LibrarySyncService.Note("UserDataChanged", null, _ => { }));
        Assert.True(LibrarySyncService.Note("LibraryChanged", null, _ => { }));
        Assert.False(LibrarySyncService.Note("Sessions", null, _ => { }));
    }

    [Fact]
    public void A_change_starts_a_delta_once_it_has_settled_and_the_last_one_is_far_enough_back()
    {
        Assert.Equal(LibrarySyncPlan.Step.Delta, LibrarySyncPlan.Decide(changed: true, sinceDelta: Long, sinceCount: TimeSpan.Zero, scanning: false));
        // a burst during a short while is one delta, later
        Assert.Equal(LibrarySyncPlan.Step.None, LibrarySyncPlan.Decide(changed: true, sinceDelta: TimeSpan.FromSeconds(30), sinceCount: TimeSpan.Zero, scanning: false));
        Assert.Equal(LibrarySyncPlan.Step.None, LibrarySyncPlan.Decide(changed: false, sinceDelta: Long, sinceCount: TimeSpan.Zero, scanning: false));
    }

    [Fact]
    public void Nothing_is_asked_while_jellyfin_is_scanning()
    {
        Assert.Equal(LibrarySyncPlan.Step.None, LibrarySyncPlan.Decide(changed: true, sinceDelta: Long, sinceCount: Long, scanning: true));
    }

    [Fact]
    public void The_count_is_checked_every_few_minutes()
    {
        Assert.Equal(LibrarySyncPlan.Step.Count, LibrarySyncPlan.Decide(changed: false, sinceDelta: Long, sinceCount: LibrarySyncPlan.CountEvery, scanning: false));
        Assert.Equal(LibrarySyncPlan.Step.None, LibrarySyncPlan.Decide(changed: false, sinceDelta: Long, sinceCount: LibrarySyncPlan.CountEvery - TimeSpan.FromSeconds(1), scanning: false));
        Assert.True(LibrarySyncPlan.CountEvery <= TimeSpan.FromMinutes(10));
    }

    [Fact]
    public void The_ids_are_listed_only_when_the_count_differs_or_after_a_long_while()
    {
        Assert.False(LibrarySyncPlan.ListIds(count: 9_000, known: 9_000, sinceIds: TimeSpan.FromMinutes(30)));
        Assert.True(LibrarySyncPlan.ListIds(count: 9_001, known: 9_000, sinceIds: TimeSpan.FromMinutes(1)));
        // a song removed while another arrived keeps the count equal (owner, 2 Nov): caught by the occasional full id list
        Assert.True(LibrarySyncPlan.ListIds(count: 9_000, known: 9_000, sinceIds: LibrarySyncPlan.IdsEvery));
        // Jellyfin could not say: nothing listed
        Assert.False(LibrarySyncPlan.ListIds(count: -1, known: 9_000, sinceIds: LibrarySyncPlan.IdsEvery));
    }
}
