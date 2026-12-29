using System.Net;
using System.Text;
using FLACie.Core;
using Xunit;

namespace FLACie.Tests;

/// <summary>4x1 (28 Dec): an opened album's missing songs keep coming while the server is busy, one at a time and the most wanted first; a pressed song never waits;
/// a song Jellyfin moved to a new entry is found there.</summary>
public class ListTurnsTests
{
    static readonly Task Never = new TaskCompletionSource().Task;
    static async Task Until(Func<bool> ok) { for (var i = 0; i < 300 && !ok(); i++) await Task.Delay(10); Assert.True(ok()); }

    [Fact]
    public async Task While_busy_two_at_a_time_the_most_wanted_first_and_when_calm_three_in_the_order_asked()
    {
        var busy = true; var turns = new ListTurns(3, () => busy) { Look = TimeSpan.FromMilliseconds(20) };
        var went = new List<string>();
        async Task Ask(string name, double worth) { Assert.True(await turns.WaitAsync(() => worth, Never, default)); lock (went) went.Add(name); }
        int Went() { lock (went) return went.Count; }
        _ = Ask("first", 0); _ = Ask("second", 0); await Until(() => Went() == 2);
        _ = Ask("little known", .1); _ = Ask("big hit", 1.6); _ = Ask("known", .7); _ = Ask("other", .1); _ = Ask("last", .05);
        await Task.Delay(120);
        Assert.Equal(["first", "second"], went);             // two run, the rest wait
        turns.Release(); await Until(() => Went() == 3);
        turns.Release(); await Until(() => Went() == 4);
        Assert.Equal(["first", "second", "big hit", "known"], went);
        busy = false;                                        // nobody listens any more: noticed by itself, one more goes beside the two running
        await Until(() => Went() == 5);
        Assert.Equal("little known", went[4]);
        Assert.Equal(2, turns.Waiting);
    }

    [Fact]
    public async Task A_list_on_someones_screen_fills_from_its_top_before_the_big_hits()
    {
        var turns = new ListTurns(3, () => true); var went = new List<string>();
        async Task Ask(string name, double worth) { await turns.WaitAsync(() => worth, Never, default); lock (went) went.Add(name); }
        int Went() { lock (went) return went.Count; }
        _ = Ask("a", 0); _ = Ask("b", 0); await Until(() => Went() == 2);
        _ = Ask("big hit", 1.9); foreach (var n in new[] { "one", "two", "three" }) _ = Ask(n, ListTurns.OnScreen);
        for (var i = 3; i <= 6; i++) { turns.Release(); await Until(() => Went() == i); }
        Assert.Equal(["a", "b", "one", "two", "three", "big hit"], went);
    }

    [Fact]
    public async Task A_pressed_song_goes_at_once_and_one_given_up_leaves_the_line()
    {
        var turns = new ListTurns(3, () => true);
        Assert.True(await turns.WaitAsync(() => 0, Never, default)); Assert.True(await turns.WaitAsync(() => 0, Never, default));
        var press = new TaskCompletionSource(); using var stop = new CancellationTokenSource();
        var pressed = turns.WaitAsync(() => 0, press.Task, default); var left = turns.WaitAsync(() => 2, Never, stop.Token); var stays = turns.WaitAsync(() => 1, Never, default);
        press.SetResult();
        Assert.False(await pressed.WaitAsync(TimeSpan.FromSeconds(2)));   // no turn held: it just goes
        stop.Cancel();
        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => left);
        Assert.False(stays.IsCompleted);
        turns.Release();
        Assert.True(await stays.WaitAsync(TimeSpan.FromSeconds(2)));
    }

    [Fact]
    public void Well_known_songs_and_the_accounts_own_artists_are_worth_more()
    {
        Assert.True(ListTurns.Worth(900_000, 0, 50, false) > ListTurns.Worth(200_000, 0, 50, false));
        Assert.True(ListTurns.Worth(300_000, 40, 50, false) > ListTurns.Worth(600_000, 0, 50, false));
        Assert.True(ListTurns.Worth(0, 0, 0, true) > ListTurns.Worth(0, 0, 0, false));
    }

    sealed class Jf : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage r, CancellationToken ct) => Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK)
        {
            Content = new StringContent("""{"Items":[{"Id":"livelivelivelive","Name":"Paper Boats","Artists":["Mira Vale"],"AlbumArtist":"Mira Vale","Album":"Harbour","RunTimeTicks":2600000000},{"Id":"newnewnewnewnewn","Name":"Paper Boats","Artists":["Mira Vale"],"AlbumArtist":"Mira Vale","Album":"Harbour","RunTimeTicks":2010000000}]}""", Encoding.UTF8, "application/json"),
        });
    }

    [Fact]
    public async Task A_song_Jellyfin_moved_is_found_by_title_artist_and_length_and_then_known()
    {
        var a = new JellyfinAccount("http://jf.test", "u1", "me", "tok");
        var old = new Track("http://jf.test/Audio/old/stream", "Paper Boats", "Mira Vale", "Harbour", "Mira Vale", 1, 1, 200_500, 2020, null, 0, TrackSource.Jellyfin, JellyfinId: "old");
        var now = await new JellyfinClient(new HttpClient(new Jf()), "dev").NewCopyAsync(a, old);
        Assert.Equal("newnewnewnewnewn", now?.JellyfinId);
        var s = new UserSession("jellyfin", a, null);
        s.ApplyDelta([old], []);
        Assert.Equal("old", s.FindByPath(old.Path)?.JellyfinId);
        s.Moved(old.Path, now!);
        Assert.Equal("newnewnewnewnewn", s.FindByPath(old.Path)?.JellyfinId);   // although the library still lists the old one
        s.Moved(now!.Path, old);                                                 // and back again: never round in circles
        Assert.Equal("old", s.FindByPath(now.Path)?.JellyfinId);
    }
}
