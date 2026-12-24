using System.Net;
using System.Text;
using FLACie.Core;
using Xunit;

namespace FLACie.Tests;

/// <summary>3w6: Home stood on "Loading your music" for as long as Jellyfin gave no answer. A load that takes long says so, and puts it right by itself.</summary>
[Collection("Slow load")]
public class SlowLoadTests : IDisposable
{
    readonly int was = UserSession.SlowAfterMs;
    public SlowLoadTests() => UserSession.SlowAfterMs = 60;
    public void Dispose() => UserSession.SlowAfterMs = was;

    /// <summary>A Jellyfin that keeps quiet about [quiet] until it is let go.</summary>
    sealed class Quiet(string quiet) : HttpMessageHandler
    {
        public readonly TaskCompletionSource Go = new(TaskCreationOptions.RunContinuationsAsynchronously);
        public volatile bool Listed;
        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage r, CancellationToken ct)
        {
            var path = r.RequestUri!.AbsolutePath;
            if (path.Contains(quiet)) await Go.Task.WaitAsync(ct);
            if (path.EndsWith("/Items")) Listed = true;
            var json = path.Contains("/DisplayPreferences/") ? """{"CustomPrefs":{}}""" : path.EndsWith("/Users/Me") ? """{"Policy":{"IsAdministrator":true}}"""
                : """{"Items":[{"Id":"s1","Name":"One","Type":"Audio","Album":"A","Artists":["B"],"RunTimeTicks":1800000000}],"TotalRecordCount":1}""";
            return new(HttpStatusCode.OK) { Content = new StringContent(json, Encoding.UTF8, "application/json") };
        }
    }
    static async Task Until(Func<bool> ok, string what) { for (var i = 0; i < 1000; i++) { if (ok()) return; await Task.Delay(10); } Assert.Fail("never: " + what); }
    static UserSession Session() => new("jellyfin", new JellyfinAccount($"http://jf{Guid.NewGuid():N}.test", "u1", "tester", "tok"), null);

    [Theory]
    [InlineData("/DisplayPreferences/")]   // the profile
    [InlineData("/Items")]                 // the songs
    public async Task A_load_that_takes_long_says_so_and_stops_saying_it_when_it_comes(string quiet)
    {
        var net = new Quiet(quiet); var s = Session();
        var told = false; s.Changed += () => told |= s.Overdue && s.Problem == UserSession.SlowMessage;
        var load = s.LoadAsync(new JellyfinClient(new HttpClient(net), "dev"));
        await Until(() => told, "the page is told");
        Assert.True(s.Loading);
        net.Go.SetResult();
        await load.WaitAsync(TimeSpan.FromSeconds(10));
        Assert.False(s.Overdue); Assert.Null(s.Problem); Assert.True(s.ProfileLoaded); Assert.True(s.IsAdmin);
        Assert.Single(s.Library.Songs);
    }

    [Fact]
    public async Task Whether_you_run_the_server_is_asked_beside_the_songs_not_before_them()
    {
        var net = new Quiet("/Users/Me"); var s = Session();
        var load = s.LoadAsync(new JellyfinClient(new HttpClient(net), "dev"));
        await Until(() => net.Listed && s.Library.Songs.Count == 1, "the songs came without that answer");
        net.Go.SetResult();
        await load.WaitAsync(TimeSpan.FromSeconds(10));
        Assert.True(s.IsAdmin);
    }

    [Fact]
    public async Task A_load_in_good_time_never_says_it()
    {
        UserSession.SlowAfterMs = 10_000;
        var net = new Quiet("nothing"); var s = Session(); var told = false; s.Changed += () => told |= s.Overdue || s.Problem is not null;
        await s.LoadAsync(new JellyfinClient(new HttpClient(net), "dev"));
        Assert.False(told);
    }

    /// <summary>22 Dec, 3w6: a first sign-in asked for its songs as background work, so they did not come while anybody else on the server was streaming.</summary>
    [Fact]
    public async Task The_first_songs_come_while_somebody_else_streams()
    {
        var gate = new JellyfinGate { Streaming = () => true }; var s = Session();
        await s.LoadAsync(new JellyfinClient(new HttpClient(new Quiet("nothing")), "dev", gate: gate)).WaitAsync(TimeSpan.FromSeconds(10));
        Assert.Single(s.Library.Songs); Assert.Null(s.Problem);
    }

    /// <summary>24 Dec: with songs known from last time the refresh waits while anybody streams, and the page went on saying "a long time to answer" until then.</summary>
    [Fact]
    public async Task With_songs_known_the_words_go_when_the_profile_is_there_not_after_the_refresh()
    {
        var dir = Directory.CreateTempSubdirectory("flacie-slow").FullName; var streaming = false;
        try
        {
            var first = Session(); first.CachePath = Path.Combine(dir, "lib.json");
            await first.LoadAsync(new JellyfinClient(new HttpClient(new Quiet("nothing")), "dev")).WaitAsync(TimeSpan.FromSeconds(10));
            var net = new Quiet("/DisplayPreferences/"); var s = Session(); s.CachePath = first.CachePath;
            var told = false; s.Changed += () => told |= s.Overdue && s.Problem == UserSession.SlowMessage;
            streaming = true;
            var load = s.LoadAsync(new JellyfinClient(new HttpClient(net), "dev", gate: new JellyfinGate { Streaming = () => streaming }));
            await Until(() => told, "the page is told");
            net.Go.SetResult();
            await Until(() => s.ProfileLoaded && !s.Overdue && s.Problem is null, "the words go");
            Assert.False(load.IsCompleted); Assert.Single(s.Library.Songs);   // (the refresh still waits for its turn)
            streaming = false;
            await load.WaitAsync(TimeSpan.FromSeconds(20)); Assert.Null(s.Problem);
        }
        finally { Directory.Delete(dir, true); }
    }

    /// <summary>24 Dec (1z-skeleton, red on GitHub): with the songs of last time on screen and the profile here, only the refresh behind them is still held (it waits while
    /// Jellyfin is slow or somebody streams). Nobody waits for that, so the page stops saying that Jellyfin takes long.</summary>
    [Fact]
    public async Task With_the_profile_here_and_songs_on_screen_a_held_refresh_is_not_called_slow()
    {
        var dir = Directory.CreateTempSubdirectory("slow-load"); var cache = Path.Combine(dir.FullName, "lib.json");
        try
        {
            var before = Session(); before.CachePath = cache;
            await before.LoadAsync(new JellyfinClient(new HttpClient(new Quiet("nothing")), "dev")).WaitAsync(TimeSpan.FromSeconds(10));
            var streams = true; var gate = new JellyfinGate { Streaming = () => streams };
            var net = new Quiet("/DisplayPreferences/"); var s = Session(); s.CachePath = cache;
            var load = s.LoadAsync(new JellyfinClient(new HttpClient(net), "dev", gate: gate));
            await Until(() => s.Overdue && s.Problem == UserSession.SlowMessage, "it said so");
            Assert.Single(s.Library.Songs);
            net.Go.SetResult();
            await Until(() => s.ProfileLoaded, "the profile"); await Task.Delay(100);
            Assert.False(load.IsCompleted, "the refresh is still held"); Assert.False(s.Overdue); Assert.Null(s.Problem);
            streams = false; await load.WaitAsync(TimeSpan.FromSeconds(20));
        }
        finally { dir.Delete(true); }
    }
}
