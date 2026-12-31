using System.Net;
using System.Text;
using FLACie.Core;
using FLACie.Server;
using Xunit;

namespace FLACie.Tests;

/// <summary>4w9: the phone plays straight from Jellyfin; swaps, downloads and lyrics timing wait for it too.</summary>
public class ListenWatchTests
{
    sealed class Jf(string sessions) : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage r, CancellationToken ct) => Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK)
        {
            Content = new StringContent(r.RequestUri!.AbsolutePath == "/Sessions" ? sessions : "{}", Encoding.UTF8, "application/json"),
        });
    }

    [Theory]
    [InlineData("""[{"DeviceName":"tv"},{"NowPlayingItem":{"MediaType":"Audio"},"PlayState":{"IsPaused":false}}]""", true)]
    [InlineData("""[{"NowPlayingItem":{"MediaType":"Audio"},"PlayState":{"IsPaused":true}}]""", false)]
    [InlineData("""[{"NowPlayingItem":{"MediaType":"Video"},"PlayState":{"IsPaused":false}}]""", false)]
    [InlineData("""[{"DeviceName":"phone"}]""", false)]
    public async Task Music_playing_on_a_Jellyfin_session_makes_the_server_busy(string sessions, bool busy)
    {
        var activity = new PlaybackActivity();
        var watch = new ListenWatch(null!, new JellyfinClient(new HttpClient(new Jf(sessions)), "dev"), activity);
        var person = new UserSession("jellyfin", new JellyfinAccount("http://jf.test", "u1", "me", "tok"), null);
        await watch.LookAsync([person], default);
        Assert.Equal(busy, activity.Busy);
        activity.Clock = () => DateTime.UtcNow.AddHours(1);   // (the last one made is everybody's: left quiet for the other tests)
    }
}
