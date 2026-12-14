using FLACie.Core;
using Xunit;

namespace FLACie.Tests;

// queue 1a9a (owner, 13 Dec: "is there not a reliable way to check"): stations whose stream names no song (KISS sends StreamTitle='')
// get the song from their network's own now-playing list, but only while that song is really on (a finished one shows the station)
public class PlanetRadioTests
{
    const string List = """
    [{"stationCode":"ki5","stationName":"KISS DANCE","stationListenBarLogo":"https://media.bauerradio.com/logo.png",
      "stationNowPlaying":{"nowPlayingTrack":"Blessings","nowPlayingArtist":"Calvin Harris and Clementine Douglas",
        "nowPlayingImage":"https://media.bauerradio.com/image/upload/tracks/454785.jpg?ver=1","nowPlayingTime":"2026-12-13 22:23:18","nowPlayingDuration":175},
      "stationStreams":[{"streamUrl":"https://live-bauerkiss.sharp-stream.com/kissdance.aac?direct=true"},{"streamUrl":"https://live-bauerkiss.sharp-stream.com/kissdance_premhigh.aac?direct=false"}]},
     {"stationCode":"ki1","stationName":"KISS","stationNowPlaying":null,
      "stationStreams":[{"streamUrl":"https://live-bauerkiss.sharp-stream.com/kissnational.aac?direct=true"}]}]
    """;

    [Fact]
    public void A_stream_address_finds_its_network_station_by_its_file_name()
    {
        var all = PlanetRadio.Parse(List);
        Assert.Equal("ki5", PlanetRadio.Match("http://live-bauerkiss.sharp-stream.com/kissdance.aac", all)?.Code);
        Assert.Equal("ki5", PlanetRadio.Match("https://live-bauerkiss.sharp-stream.com/kissdance.mp3?aw_0_1st.skey=1", all)?.Code);
        Assert.Null(PlanetRadio.Match("https://other.example.org/kissdance.aac", all));   // the same file name on another network is not it
        Assert.Null(PlanetRadio.Match("http://live-bauerkiss.sharp-stream.com/kissfresh.aac", all));
    }

    [Fact]
    public void The_song_counts_only_while_it_is_on()
    {
        var kiss = PlanetRadio.Parse(List)[0];
        Assert.Equal("Calvin Harris and Clementine Douglas", kiss.Now!.Artist);
        Assert.Equal("Blessings", kiss.Now.Title);
        // the network's clock is UK time: 22:23:18 in December is 22:23:18 UTC, the song runs 175 s, and 30 s more are allowed for late lists
        Assert.True(PlanetRadio.IsCurrent(kiss.Now, new DateTime(2026, 12, 13, 22, 24, 0, DateTimeKind.Utc)));
        Assert.True(PlanetRadio.IsCurrent(kiss.Now, new DateTime(2026, 12, 13, 22, 26, 40, DateTimeKind.Utc)));
        Assert.False(PlanetRadio.IsCurrent(kiss.Now, new DateTime(2026, 12, 13, 22, 27, 0, DateTimeKind.Utc)));   // finished: show the station instead
        Assert.False(PlanetRadio.IsCurrent(kiss.Now, new DateTime(2026, 12, 13, 22, 20, 0, DateTimeKind.Utc)));
    }

    [Fact]
    public void Summer_times_are_an_hour_ahead_of_utc()
    {
        var n = new PlanetRadio.Song("A", "B", "", PlanetRadio.UkToUtc("2026-07-01 12:00:00")!.Value, 200);
        Assert.Equal(new DateTime(2026, 7, 1, 11, 0, 0, DateTimeKind.Utc), n.StartUtc);
    }

    [Fact]
    public void A_station_with_nothing_said_has_no_song()
    {
        Assert.Null(PlanetRadio.Parse(List)[1].Now);
        Assert.Empty(PlanetRadio.Parse("not json"));
    }

    // the stream names each song with its network event's address (StreamUrl='.../eventdata/436879842'): that event says the song's artist and
    // title the right way round, its cover, and what it is (a song, or not); owner, 14 Dec: "still no cover", "the wrong way round"
    [Fact]
    public void A_streams_event_gives_the_song_its_cover_and_its_kind()
    {
        const string json = """{"eventId":436879842,"eventStart":"2026-12-14 13:12:17","eventFinish":"2026-12-14 13:14:50","eventDuration":154,"eventType":"Song","eventSongTitle":"Shinjuku","eventSongArtist":"Franky Rizardo","eventImageUrl":"https://media.bauerradio.com/image/upload/tracks/497163.jpg?ver=1778287177"}""";
        var e = PlanetRadio.ParseEvent(json)!;
        Assert.Equal(("Franky Rizardo", "Shinjuku", "https://media.bauerradio.com/image/upload/tracks/497163.jpg?ver=1778287177", "Song"), (e.Artist, e.Title, e.Image, e.Type));
        Assert.Null(PlanetRadio.ParseEvent("""{"error":"invalid paramaters"}"""));
        Assert.Null(PlanetRadio.ParseEvent("not json"));
        // only the network's own event addresses are ever asked
        Assert.True(PlanetRadio.IsEventUrl("https://listenapi.planetradio.co.uk/api9.2/eventdata/436879842"));
        Assert.False(PlanetRadio.IsEventUrl("https://listenapi.planetradio.co.uk/api9.2/eventdata/-1"));
        Assert.False(PlanetRadio.IsEventUrl("https://example.com/api9.2/eventdata/436879842"));
        Assert.False(PlanetRadio.IsEventUrl("http://listenapi.planetradio.co.uk/api9.2/eventdata/1"));
    }
}
