using Xunit;
using FLACie.Core;

namespace FLACie.Tests;

// Live radio shows what is HEARD, not what the station has just named (owner, 16 Dec: "…"; queue 1u8/1s7). Seconds are seconds of sound in the player's own stream. The stations' words are as they were sent, 16 Dec.
public class LiveTimelineTests
{
    static string Song(string t, string url = "") => $"StreamTitle='{t}';StreamUrl='{url}';";
    const string Ad = "StreamTitle='';StreamUrl='';adw_ad='true';durationMilliseconds='30000';adId='27359';insertionType='midroll';";

    // the first adverts of a break come without a mark: no name and no address, where a presenter comes with the address for "nothing on" (as sent, 27 Dec; 4m4)
    [Fact]
    public void On_the_network_no_name_and_no_address_is_an_advert_already()
    {
        const string ev = "https://listenapi.planetradio.co.uk/api9.2/eventdata/";
        var t = new LiveTimeline(); t.Add(Song("Strangers - Kenya Grace", ev + "440484136"), 0); t.Add(Song("", ev + "-1"), 150); t.Add(Song(""), 200); t.Add(Song("AD 3"), 220);
        Assert.False(t.Heard(170)!.Ad); Assert.True(t.Heard(205)!.Ad); Assert.True(t.Heard(225)!.Ad);
        var other = new LiveTimeline(); other.Add(Song("Toto - Africa"), 0); other.Add(Song(""), 100); Assert.False(other.Heard(105)!.Ad);   // a station that never sends one: not known
    }

    [Fact]
    public void The_old_song_stays_until_the_player_reaches_the_new_one()
    {
        var t = new LiveTimeline();
        t.Add(Song("A - Old"), 0); t.Add(Song("B - New"), 30);
        Assert.Equal("A - Old", t.Heard(28)!.Raw);
        Assert.Equal("B - New", t.Heard(31)!.Raw);
        Assert.Equal(30, t.Heard(31)!.Start);
        Assert.Null(t.Heard(28)!.Start);   // already playing at tuning in: where it began is not known
    }

    [Fact]
    public void Two_names_ahead_of_the_player_are_both_kept()
    {
        var t = new LiveTimeline();
        t.Add(Song("A - One"), 0); t.Add(Song("B - Two"), 30); t.Add(Song("C - Three"), 36);
        Assert.Equal("A - One", t.Heard(20)!.Raw);
        Assert.Equal("B - Two", t.Heard(33)!.Raw);
        Assert.Equal("C - Three", t.Heard(40)!.Raw);
    }

    // the phone asks now and then, so it is told when what it hears changes next
    [Fact]
    public void When_the_next_change_is_heard_is_known_ahead()
    {
        var t = new LiveTimeline();
        t.Add(Song("A - One"), 0); t.Add(Song("B - Two"), 30); t.Add(Ad, 90);
        Assert.Equal(30, t.NextAfter(10)); Assert.Equal(90, t.NextAfter(30)); Assert.Null(t.NextAfter(95));
    }

    // a name left out is shown as the song before for a moment first: the change is heard when that moment is over
    [Fact]
    public void A_gap_in_the_names_changes_what_is_heard_only_once_it_lasts()
    {
        var t = new LiveTimeline();
        t.Add(Song("A - One"), 0); t.Add(Song(""), 30);
        Assert.Equal(30 + LiveTimeline.ShortGapSecs, t.NextAfter(10)); Assert.Equal(30 + LiveTimeline.ShortGapSecs, t.NextAfter(32)); Assert.Null(t.NextAfter(40));
        t.Add(Song("B - Two"), 33);
        Assert.Equal(33, t.NextAfter(10));
    }

    [Fact]
    public void A_name_said_again_is_the_same_song()
    {
        var t = new LiveTimeline();
        t.Add(Song("A - One"), 0); t.Add(Song("B - Two"), 30); t.Add(Song("B - Two"), 60);
        Assert.Equal(30, t.Heard(70)!.Start);
    }

    [Fact]
    public void An_advert_is_an_ad_break_from_its_first_second()
    {
        var t = new LiveTimeline();
        t.Add(Song("A - One"), 0); t.Add(Ad, 16); t.Add(Ad.Replace("27359", "27759"), 46); t.Add(Song("B - Two"), 80);
        Assert.Equal("A - One", t.Heard(15)!.Raw);
        Assert.True(t.Heard(16)!.Ad);
        Assert.Equal(16, t.Heard(60)!.QuietFrom);   // the second advert is the same break
        Assert.Equal(("B - Two", false), (t.Heard(81)!.Raw, t.Heard(81)!.Ad));
    }

    [Fact]
    public void A_name_that_marks_an_advert_is_not_a_song()
    {
        var t = new LiveTimeline();
        t.Add(Song("A - One"), 0); t.Add(Ad, 16); t.Add(Song("AD 6", "https://listenapi.planetradio.co.uk/api9.2/eventdata/437433132"), 148); t.Add(Song("STOP ADBREAK 1"), 230); t.Add(Song("B - Two"), 242);
        Assert.Equal((true, "", 16d), (t.Heard(200)!.Ad, t.Heard(200)!.Raw, t.Heard(200)!.QuietFrom!.Value));
        Assert.Equal((false, "", true), (t.Heard(235)!.Ad, t.Heard(235)!.Raw, t.Heard(235)!.AdsEnd));
        Assert.False(LiveTimeline.IsAd("AD Astra - Song"));
    }

    // KISSTORY, 27 Dec: the mark stays up for ten minutes, over songs it doesn't name (4m4)
    [Fact]
    public void The_word_that_the_adverts_are_over_ends_the_break_and_the_next_advert_begins_another()
    {
        var t = new LiveTimeline(); static string Kind(LiveTimeline.Moment m) => m.Ad ? "ad" : m.AdsEnd ? "talk" : "";
        t.Add(Song("A - One"), 0); t.Add(Song("AD 1"), 100); t.Add(Song("STOP ADBREAK 1"), 220);
        Assert.False(t.AdNext);
        Assert.Equal((220d, 220d), t.BackAfter(100, Kind, 245));
        t.Add(Song("", "https://listenapi.planetradio.co.uk/api9.2/eventdata/-1"), 230);
        Assert.True(t.Heard(400)!.AdsEnd);
        t.Add(Song("AD 1"), 800);
        Assert.Equal((true, false, 800d), (t.Heard(801)!.Ad, t.Heard(801)!.AdsEnd, t.Heard(801)!.QuietFrom!.Value));
        t.Add(Song("B - Two"), 900);
        Assert.False(t.Heard(901)!.AdsEnd);
    }

    [Fact]
    public void Tuning_in_during_the_adverts_says_so_at_once()
    {
        var t = new LiveTimeline();
        t.Add(Ad, 0.1);
        Assert.True(t.Heard(0)!.Ad);
    }

    // KISS names nothing for about 3 s between two songs: the title must not blink to the station and back
    [Fact]
    public void A_short_gap_between_songs_keeps_the_song()
    {
        var t = new LiveTimeline();
        t.Add(Song("A - One"), 0); t.Add(Song("", "https://listenapi.planetradio.co.uk/api9.2/eventdata/-1"), 57); t.Add(Song("B - Two"), 60);
        Assert.Equal("A - One", t.Heard(59)!.Raw);
        Assert.Equal("B - Two", t.Heard(60)!.Raw);
    }

    [Fact]
    public void A_long_gap_is_quiet_from_where_it_began()
    {
        var t = new LiveTimeline();
        t.Add(Song("A - One"), 0); t.Add(Song(""), 57);
        Assert.Equal("", t.Heard(70)!.Raw);
        Assert.Equal(57, t.Heard(70)!.QuietFrom);
        Assert.False(t.Heard(70)!.Ad);
    }

    // Heart, Capital and Smooth send when the song on air began and the time of that moment of the sound: the words line up even when you join
    // part way through it (owner, 16 Dec: "…")
    [Fact]
    public void Joining_part_way_through_a_song_knows_where_it_began_when_the_station_says()
    {
        var t = new LiveTimeline();
        t.Add("StreamTitle='Toto - Africa';StreamUrl='';inf='MZTHW';track_info='k4Smc3RhdHVzoUihQNJrIqM1pHR5cGWhVKJpZKYxMzg1MDeEpnN0YXR1c6FDoUDSayKky6R0eXBloVSiaWSmMTM3MDg4hKZzdGF0dXOhQ6FA0msipb6kdHlwZaFUomlkpjExNjAzNQ==';UTC='20261216T144435.423';", 0.5);
        Assert.Equal(0.5 - 158.4, t.Heard(1)!.Start!.Value, 1);
    }

    // Heart Dance, 27 Dec 21:44:39: no name, and its own list has the next song at 21:48:17 (4m4)
    [Theory]
    [InlineData("20261227T214439.000", 100, 107, false)]   // the presenter's last words to the song
    [InlineData("20261227T214439.000", 100, 109, true)]
    [InlineData("20261227T214732.000", 100, 130, false)]   // three quarters of a minute to the next song: a presenter
    public void No_song_for_minutes_by_the_stations_own_list_is_an_ad_break(string utc, double from, double pos, bool ads)
    {
        var t = new LiveTimeline();
        t.Add(Song("A - One"), 0);
        t.Add($"StreamTitle='';StreamUrl='';track_info='k4Kmc3RhdHVzoUihQNJrMYX3gqZzdGF0dXOhQ6FA0msxh6GCpnN0YXR1c6FDoUDSazGIXA==';UTC='{utc}';", from);
        Assert.Equal(ads, LiveTimeline.LongGap(t.Heard(pos)!, pos));
    }

    [Fact]
    public void Words_that_cannot_be_read_are_no_start_rather_than_an_error()
    {
        var t = new LiveTimeline();
        t.Add("StreamTitle='A - B';track_info='!!not base64';UTC='x';", 1);
        t.Add("", 2);
        Assert.Null(t.Heard(3)!.Start);
        Assert.Null(new LiveTimeline().Heard(3));
    }

    [Theory]
    [InlineData("Advert", "ad")]
    [InlineData("Commercial", "ad")]
    [InlineData("Jingle", "jingle")]
    [InlineData("Sweeper", "jingle")]
    [InlineData("Link", "talk")]
    [InlineData("Song", "song")]
    [InlineData("", "")]
    public void What_is_on_in_plain_kinds(string type, string want) => Assert.Equal(want, LiveTimeline.Kind(type));

    // 28 Dec, 4v5: Times Radio sends "_" for a name, America's Greatest 70s Hits says a break is on in a sentence: both stood there as songs
    [Fact]
    public void A_name_without_a_letter_is_no_song()
    {
        var t = new LiveTimeline(); t.Add("StreamTitle='_';", 0); Assert.Null(t.Heard(10));
        t.Add("StreamTitle='Abba - Waterloo';", 20); t.Add("StreamTitle='_';", 200); Assert.Equal("", t.Heard(210)!.Raw);
        t.Add("StreamTitle='Summer Break 5 - THIS STATION WILL CONTINUE AFTER THIS BREAK';", 300); Assert.True(t.Heard(301)!.Ad);
        t.Add("StreamTitle='Kelly Clarkson - Breakaway';", 400); Assert.Equal("Kelly Clarkson - Breakaway", t.Heard(401)!.Raw);
    }

    [Fact]
    public void A_stations_own_words_are_no_song_and_a_short_title_is_one()
    {
        const string station = "Lab FM London: The biggest tunes all day";
        foreach (var (a, t) in new[] { ("Lab FM", "More music, more variety"), ("Number one for hits", "Lab FM London"), ("The biggest tunes all day", "Call us"), ("Lab FM", "www.labfm.example"), ("Listen live", "labfm.co.uk") })
            Assert.True(LiveTimeline.IsStationWords(a, t, station), a + " - " + t);
        foreach (var (a, t) in new[] { ("U2", "One"), ("Taio Cruz", "Higher"), ("Aurora Vale", "Go"), ("London Grammar", "Lab"), ("will.i.am", "Power"), ("Radiohead", "Lucky") })
            Assert.False(LiveTimeline.IsStationWords(a, t, station), a + " - " + t);
        // a band with the station's name: a song once it is found
        Assert.False(LiveTimeline.IsStationWords("Heart", "Alone", "Heart London", found: true));
        Assert.True(LiveTimeline.IsStationWords("Heart", "Turn up the feel good", "Heart London - Turn Up The Feel Good"));
    }
}
