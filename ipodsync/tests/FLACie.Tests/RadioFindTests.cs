using Xunit;
using FLACie.Core;
using FLACie.Server;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging.Abstractions;

namespace FLACie.Tests;

// owner, 16 Dec: "…": after a restart the server had forgotten every station not saved or searched for again, so the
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

    static RadioService Service() => new(new NoHttp(), new ConfigurationBuilder().Build(), NullLogger<RadioService>.Instance);

    // each player is shown its own moment of the station, not the latest name (owner, 16 Dec: "…")
    [Fact]
    public void Two_devices_on_one_station_each_hear_their_own_moment()
    {
        var radio = Service(); object web = new(), phone = new();
        radio.Tuned("me", "k", "web", web); radio.Said("me", "k", "web", web, "StreamTitle='A - Old';", 0); radio.Said("me", "k", "web", web, "StreamTitle='B - New';", 30);
        radio.Tuned("me", "k", "phone", phone); radio.Said("me", "k", "phone", phone, "StreamTitle='B - New';", 0);
        Assert.Equal("Old", radio.Heard("me", "k", "web", 28)!.Title);
        Assert.Equal(("New", 30d), (radio.Heard("me", "k", "web", 31)!.Title, radio.Heard("me", "k", "web", 31)!.SongAt!.Value));
        Assert.Null(radio.Heard("me", "k", "phone", 5)!.SongAt);
    }

    [Fact]
    public void A_reconnect_starts_the_players_stream_again_and_the_old_one_is_not_listened_to()
    {
        var radio = Service(); object first = new(), second = new();
        radio.Tuned("me", "k", "web", first); radio.Said("me", "k", "web", first, "StreamTitle='A - Old';", 0);
        radio.Tuned("me", "k", "web", second); radio.Said("me", "k", "web", first, "StreamTitle='X - Late';", 90); radio.Said("me", "k", "web", second, "StreamTitle='B - New';", 0);
        Assert.Equal("New", radio.Heard("me", "k", "web", 1)!.Title);
    }

    // 22 Dec: tuning in to KISS DANCE showed the network list's song for two seconds, then only the station: its stream names nothing
    [Fact]
    public void The_networks_list_waits_for_the_streams_own_word()
    {
        var radio = Service(); var c = new object();
        radio.OnAir("k", "A - Listed"); radio.Tuned("me", "k", "p", c);
        Assert.Null(radio.Heard("me", "k", "p", 1));
        Assert.Equal("Listed", radio.Heard("me", "k", "p", RadioService.FirstWordSecs)!.Title);   // a stream that says nothing at all
        radio.Said("me", "k", "p", c, "StreamTitle='';", 0);
        Assert.Equal("", radio.Heard("me", "k", "p", 6)!.Title);
    }

    [Fact]
    public void A_player_is_told_when_the_next_name_will_be_heard()
    {
        var radio = Service(); var c = new object();
        radio.Tuned("me", "k", "p", c); radio.Said("me", "k", "p", c, "StreamTitle='A - Old';", 0); radio.Said("me", "k", "p", c, "StreamTitle='B - New';", 30);
        Assert.Equal(30, radio.Heard("me", "k", "p", 28)!.NextAt); Assert.Null(radio.Heard("me", "k", "p", 31)!.NextAt);
    }

    // the break's words, the same on the web and the phone, with the station's short name
    [Fact]
    public void The_break_is_announced_with_the_short_name()
    {
        Assert.Equal("Kiss Dance UK is on an ad break, so here's Choice by MK. Back to the station after this.", LiveRadio.BreakLine("KISS DANCE UK: The biggest dance anthems 24/7 - Londres", "Choice", "MK"));
        Assert.Equal("Back to Kiss Dance UK.", LiveRadio.BackLine("KISS DANCE UK: The biggest dance anthems 24/7 - Londres"));
    }

    [Fact]
    public void Adverts_are_said_as_an_ad_break()
    {
        var radio = Service(); var c = new object();
        radio.Tuned("me", "k", "", c); radio.Said("me", "k", "", c, "StreamTitle='';adw_ad='true';", 0);
        var h = radio.Heard("me", "k", "", 1)!;
        Assert.Equal(("Ad break", null), (h.Says, h.Song?.Title));
    }

    sealed class StationList(Func<string> answer) : HttpMessageHandler, IHttpClientFactory
    {
        public int Asked;
        public HttpClient CreateClient(string name) => new(this, disposeHandler: false);
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage r, CancellationToken ct)
        {
            Interlocked.Increment(ref Asked);
            return Task.FromResult(new HttpResponseMessage { Content = new StringContent(answer()) });
        }
    }

    // the Radio page waited about a second for the directory once an hour (16 Dec, queue 1q4)
    [Fact]
    public async Task An_hour_old_station_list_shows_at_once_and_is_read_again_behind()
    {
        string One(string id) => $$"""[{"stationuuid":"{{id}}","name":"Lab {{id}}","url_resolved":"http://s.test/{{id}}","url":"http://s.test/{{id}}","codec":"MP3","bitrate":128,"countrycode":"GB","country":"United Kingdom","tags":"pop","votes":5,"lastcheckok":1}]""";
        var at = new DateTime(2026, 12, 16, 12, 0, 0, DateTimeKind.Utc); var id = "first";
        var dir = new StationList(() => One(id));
        var radio = new RadioService(dir, new ConfigurationBuilder().Build(), NullLogger<RadioService>.Instance) { Now = () => at };
        Assert.Equal("first", Assert.Single(await radio.Live("GB", "", "", default)).Id);
        id = "second"; at = at.AddMinutes(30);
        Assert.Equal("first", Assert.Single(await radio.Live("GB", "", "", default)).Id);
        Assert.Equal(1, dir.Asked);
        at = at.AddHours(2);
        Assert.Equal("first", Assert.Single(await radio.Live("GB", "", "", default)).Id);       // at once, the kept one
        for (var i = 0; i < 100 && dir.Asked < 2; i++) await Task.Delay(20);
        for (var i = 0; i < 100 && (await radio.Live("GB", "", "", default))[0].Id != "second"; i++) await Task.Delay(20);
        Assert.Equal("second", Assert.Single(await radio.Live("GB", "", "", default)).Id);
        Assert.Equal(2, dir.Asked);
    }

    // "theres a song playing thoughhh" (owner, 17 Dec, 2a9): the station names nothing, and the song is known by its sound, at its place, lyrics open or not
    [Fact]
    public async Task A_song_the_station_never_names_is_known_by_its_sound()
    {
        var radio = Service();
        radio.Matcher = (_, clip) => Task.FromResult<(string, string, double, string?)?>(("MK", "Choice", 95, null));
        var s = new UserSession("jellyfin", new JellyfinAccount("http://jf", "u1", "ash", "T"), null); var conn = new object();
        radio.Tuned(s.Id, "st", "p", conn);
        for (var i = 1; i <= 20; i++) { radio.Said(s.Id, "st", "p", conn, "StreamTitle='';", i); radio.Sounded(s.Id, "st", "p", conn, new byte[1000], 1000, i); }
        LiveHeard? h = null;
        for (var i = 0; i < 100 && h?.SongAt is null; i++) { await Task.Delay(20); h = radio.Heard(s, "st", "p", 18); }
        Assert.Equal(("MK", "Choice"), h!.Song); Assert.Equal(-85, h.SongAt!.Value, 0);
    }

    // joined part way through a song, with its lyrics open (owner, 16 Dec, queue 1s7): the station's sound says where in the song it is
    [Fact]
    public async Task A_song_joined_part_way_through_is_lined_up_by_its_sound_while_its_lyrics_are_open()
    {
        var radio = Service(); var asked = 0;
        radio.Matcher = (_, clip) => { asked++; return Task.FromResult<(string, string, double, string?)?>(("MK", "Choice", 95, null)); };
        var s = new UserSession("jellyfin", new JellyfinAccount("http://jf", "u1", "ash", "T"), null);
        var conn = new object();
        radio.Tuned(s.Id, "st", "p", conn);
        radio.Said(s.Id, "st", "p", conn, "StreamTitle='MK - Choice';", 0);
        for (var i = 1; i <= 20; i++) { radio.Said(s.Id, "st", "p", conn, "StreamTitle='MK - Choice';", i); radio.Sounded(s.Id, "st", "p", conn, new byte[1000], 1000, i); }
        radio.Heard(s, "st", "p", 8);
        Assert.Equal(0, asked);   // nobody is reading the words: no work
        Assert.Null(radio.Heard(s, "st", "p", 8, words: true)!.SongAt);
        LiveHeard? h = null;
        for (var i = 0; i < 100 && h?.SongAt is null; i++) { await Task.Delay(20); h = radio.Heard(s, "st", "p", 8, words: true); }
        Assert.Equal(10 - 95, h!.SongAt!.Value, 3);   // the clip began 10 s into the stream and was 95 s into the song
        Assert.Equal(1, asked);
    }

    // 27 Dec, 4s1: the words ran in time, and went plain as soon as Lyrics opened: the station's time was held back while the sound was looked at
    [Fact]
    public void A_songs_time_stays_while_its_sound_is_looked_at()
    {
        var radio = Service(); radio.Matcher = (_, _) => Task.FromResult<(string, string, double, string?)?>(null);
        var s = new UserSession("jellyfin", new JellyfinAccount("http://jf", "u1", "ash", "T"), null); var conn = new object();
        radio.Tuned(s.Id, "st", "p", conn);
        radio.Said(s.Id, "st", "p", conn, "StreamTitle='A - Old';", 0); radio.Said(s.Id, "st", "p", conn, "StreamTitle='B - New';", 30);
        for (var i = 31; i <= 50; i++) { radio.Said(s.Id, "st", "p", conn, "StreamTitle='B - New';", i); radio.Sounded(s.Id, "st", "p", conn, new byte[1000], 1000, i); }
        Assert.Equal(30, radio.Heard(s, "st", "p", 45)!.SongAt);
        Assert.Equal(30, radio.Heard(s, "st", "p", 45, words: true)!.SongAt);
    }

    // the line dropped (a phone changing masts) and was taken up on the same recording 40 s in: the song playing began where it began
    [Fact]
    public void A_songs_time_is_still_known_after_a_dropped_line()
    {
        var radio = Service(); object first = new(), second = new(), tape = new();
        radio.Tuned("me", "k", "p", first); radio.Took("me", "k", "p", tape, 0);
        radio.Said("me", "k", "p", first, "StreamTitle='A - Old';", 0); radio.Said("me", "k", "p", first, "StreamTitle='B - New';", 30); radio.Said("me", "k", "p", first, "StreamTitle='B - New';", 45);
        radio.Tuned("me", "k", "p", second); radio.Took("me", "k", "p", tape, 40); radio.Said("me", "k", "p", second, "StreamTitle='B - New';", 0);
        Assert.Equal(-10, radio.Heard("me", "k", "p", 5)!.SongAt);
        // a new recording of the station says nothing about the old one's seconds
        radio.Tuned("me", "k", "p", first); radio.Took("me", "k", "p", new object(), 0); radio.Said("me", "k", "p", first, "StreamTitle='B - New';", 0);
        Assert.Null(radio.Heard("me", "k", "p", 5)!.SongAt);
    }
}
