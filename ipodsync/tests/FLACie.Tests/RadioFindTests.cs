using Xunit;
using FLACie.Core;
using FLACie.Server;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging.Abstractions;

namespace FLACie.Tests;

// owner, 16 Dec: "radio not playing": after a restart the server had forgotten every station not saved or searched for again, so the
// Frequently played station's stream answered 404. A station this account has played is still one it may play.
public class RadioFindTests
{
    sealed class NoHttp : IHttpClientFactory { public HttpClient CreateClient(string name) => new(); }

    [Fact]
    public void A_station_from_frequently_played_is_found_after_a_restart()
    {
        var dir = Directory.CreateTempSubdirectory().FullName;
        var st = new LiveRadio.Station("kiss1", "KISS DANCE UK", "https://x.test/kiss.aac", "", ["dance"], "United Kingdom", "GB", "english", "AAC", 128, 9);
        new StationPlays(dir).Played("me", st, DateTime.UtcNow);
        var radio = new RadioService(new NoHttp(), new ConfigurationBuilder().Build(), NullLogger<RadioService>.Instance) { Plays = new StationPlays(dir) };   // a fresh start
        Assert.Null(radio.Known("kiss1"));
        Assert.Equal("KISS DANCE UK", radio.Find("me", "kiss1")?.Name);
    }
}
