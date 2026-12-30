using FLACie.Core;
using Xunit;

public class LiveRadioTests
{
    const string Json = """
    [
      {"stationuuid":"a1","name":"  Capital London ","url":"http://x/cap","url_resolved":"https://x/cap.mp3","homepage":"https://cap","favicon":"https://cap/i.png",
       "tags":"pop,hits,top 40","country":"The United Kingdom Of Great Britain And Northern Ireland","countrycode":"GB","language":"english","codec":"MP3","bitrate":128,"votes":900,"clickcount":50,"lastcheckok":1},
      {"stationuuid":"b2","name":"Radio FIP","url":"https://fip","url_resolved":"https://fip/hls","favicon":"","tags":"jazz,eclectic","country":"France","countrycode":"FR",
       "language":"french","codec":"AAC","bitrate":192,"votes":5000,"clickcount":10,"lastcheckok":1},
      {"stationuuid":"c3","name":"Dead FM","url":"http://dead","url_resolved":"http://dead","tags":"","country":"","countrycode":"GB","language":"","codec":"MP3","bitrate":0,"votes":1,"lastcheckok":0},
      {"stationuuid":"d4","name":"BBC Radio 6 Music","url":"http://bbc6","url_resolved":"http://bbc6/aac","favicon":"https://bbc/6.png","tags":"indie,alternative,bbc","country":"The United Kingdom Of Great Britain And Northern Ireland",
       "countrycode":"GB","language":"english","codec":"AAC","bitrate":320,"votes":2000,"lastcheckok":1},
      {"stationuuid":"","name":"No id","url_resolved":"http://n","countrycode":"GB","lastcheckok":1},
      {"stationuuid":"e5","name":"Capital London","url_resolved":"https://x/cap2.mp3","countrycode":"GB","votes":3,"lastcheckok":1}
    ]
    """;

    [Fact]
    public void Parses_working_stations_with_tidy_fields()
    {
        var s = LiveRadio.Parse(Json);
        Assert.Equal(["a1", "b2", "d4"], s.Select(x => x.Id).ToArray());   // broken, id-less and same-name copies go
        var cap = s[0];
        Assert.Equal("Capital London", cap.Name);
        Assert.Equal("https://x/cap.mp3", cap.Url);
        Assert.Equal(["pop", "hits", "top 40"], cap.Tags);
        Assert.Equal("United Kingdom", cap.Country);   // the long official name said plainly
        Assert.Equal("MP3 128 kbps", cap.Quality);
        Assert.Equal("", s[1].Favicon);
    }

    // 1g2 (24 Dec): your own copy's cover before the one that was looked up, as the phone's LiveRadio.display
    [Fact]
    public void A_song_on_air_shows_your_own_copys_cover_first()
    {
        Track Song(string title, string? art) => new("/m/" + title, title, "Lab", "Album", "Lab", 1, 1, 1000, 2000, art, 0, TrackSource.Jellyfin);
        var lib = new Library([Song("Mine", "own-1"), Song("Bare", null)]);
        Assert.Equal("own-1", LiveRadio.AirArt(("Lab", "Mine"), "found-1", lib));
        Assert.Equal("own-1", LiveRadio.AirArt(("Lab", "Mine"), null, lib));
        Assert.Equal("found-1", LiveRadio.AirArt(("Lab", "Bare"), "found-1", lib));   // yours has no picture: the one found
        Assert.Equal("found-1", LiveRadio.AirArt(("Lab", "Not mine"), "found-1", lib));
        Assert.Null(LiveRadio.AirArt(("Lab", "Not mine"), null, lib));   // the station's logo
        Assert.Null(LiveRadio.AirArt(null, null, lib));
    }

    [Fact]
    public void Near_you_first_then_most_liked()
    {
        var s = LiveRadio.Order(LiveRadio.Parse(Json), "gb");
        Assert.Equal(["d4", "a1", "b2"], s.Select(x => x.Id).ToArray());
    }

    [Fact]
    public void Filters_by_tag_language_and_name()
    {
        var s = LiveRadio.Parse(Json);
        Assert.Equal(["b2"], LiveRadio.Filter(s, tag: "Jazz").Select(x => x.Id).ToArray());
        Assert.Equal(["a1", "d4"], LiveRadio.Filter(s, language: "English").Select(x => x.Id).ToArray());
        Assert.Equal(["d4"], LiveRadio.Filter(s, query: "6 music").Select(x => x.Id).ToArray());
        Assert.Equal(["a1", "d4"], LiveRadio.Filter(s, country: "GB").Select(x => x.Id).ToArray());
    }

    [Fact]
    public void Country_from_the_device_language()
    {
        Assert.Equal("GB", LiveRadio.CountryFromLocale("en-GB"));
        Assert.Equal("US", LiveRadio.CountryFromLocale("en_us"));
        Assert.Equal("", LiveRadio.CountryFromLocale("en"));
        Assert.Equal("", LiveRadio.CountryFromLocale(null));
    }

    [Fact]
    public void The_search_address_asks_for_working_stations_only()
    {
        var u = LiveRadio.SearchPath("GB", tag: "jazz", name: "fm & co");
        Assert.StartsWith("/json/stations/search?", u);
        Assert.Contains("countrycode=GB", u);
        Assert.Contains("hidebroken=true", u);
        Assert.Contains("tag=jazz", u);
        Assert.Contains("name=fm%20%26%20co", u);
        Assert.Contains("order=votes", u);
    }

    [Fact]
    public void A_live_station_plays_as_an_endless_track()
    {
        var st = LiveRadio.Parse(Json)[0];
        var t = LiveRadio.AsTrack(st);
        Assert.Equal("/api/radio/live/a1", t.Path);
        Assert.Equal("Capital London", t.Title);
        Assert.Equal("DAB radio · United Kingdom", t.Artist);
        Assert.Equal(0, t.DurationMs);
        Assert.True(LiveRadio.IsLive(t));
        Assert.False(LiveRadio.IsLive(t with { Path = "/api/stream?x" }));
    }

    // owner, 13 Dec: "…": the directory files the UK's KISS Dance under Mexico; its stream on a .co.uk address
    // says where it really is, so with United Kingdom chosen it comes first
    [Fact]
    public void A_station_whose_stream_is_on_the_countrys_own_web_address_counts_as_that_country()
    {
        static LiveRadio.Station St(string id, string url, string cc, int votes) => new(id, id, url, "", [], "", cc, "", "AAC", 128, votes);
        var s = LiveRadio.Order([St("us", "http://s1.nexuscast.com:8131/;", "US", 500), St("uk", "https://stream-kiss.hellorayo.co.uk/kissdance.aac", "MX", 10)], "GB");
        Assert.Equal(["uk", "us"], s.Select(x => x.Id).ToArray());
        Assert.Equal("DE", LiveRadio.LikelyCountry(St("x", "https://radio.example.de/live", "", 0)));
        Assert.Equal("", LiveRadio.LikelyCountry(St("y", "https://stream.example.fm/live", "", 0)));   // .fm and the like are not countries
        Assert.Equal("US", LiveRadio.LikelyCountry(St("z", "https://stream.example.fm/live", "US", 0)));   // the directory's own word when the address says nothing
    }

    [Fact]
    public void A_wrong_country_label_is_put_right_by_the_streams_address()
    {
        var s = LiveRadio.Parse("""[{"stationuuid":"k","name":"KISS DANCE UK","url_resolved":"https://stream-kiss.hellorayo.co.uk/kissdance.aac","country":"Mexico","countrycode":"MX","lastcheckok":1}]""");
        Assert.Equal(("GB", "United Kingdom"), (s[0].CountryCode, s[0].Country));
    }

    [Theory]
    [InlineData("Madonna - Angel", "Madonna", "Angel")]
    [InlineData("Calvin Harris - Feel So Close - Radio Edit", "Calvin Harris", "Feel So Close - Radio Edit")]
    [InlineData("KISS DANCE UK", "", "KISS DANCE UK")]   // a station's own slogan: no artist
    public void The_song_on_air_splits_into_artist_and_title(string on, string artist, string title) => Assert.Equal((artist, title), LiveRadio.SplitOnAir(on));

    // owner, 13 Dec: "…": KISS sends "Title - Artist"; the catalog tells which side is the artist, and gives the cover
    [Fact]
    public void The_song_on_air_is_turned_the_right_way_round_by_the_catalog()
    {
        var hits = new List<CatalogSong> { new("Silva Bumpa", "On 2Nite", "On 2Nite", "https://cdn/x.jpg", 0, 1, 1), new("Other", "Thing", "", null, 0, 1, 1) };
        Assert.Equal(("Silva Bumpa", "On 2Nite", "https://cdn/x.jpg"), LiveRadio.Orient(("On 2Nite", "Silva Bumpa"), hits));
        Assert.Equal(("Silva Bumpa", "On 2Nite", "https://cdn/x.jpg"), LiveRadio.Orient(("Silva Bumpa", "On 2Nite"), hits));
        Assert.Equal(("A", "B", (string?)null), LiveRadio.Orient(("A", "B"), hits));   // the catalog doesn't know it: as the station sent it
    }

    // owner, 13 Dec (1a5): KISS DANCE showed "…" as the song and "…" as the artist. Its stream sends
    // "Song - Artist"; when the catalog can't say which way round, an artist credit ("ft.", "feat.", "&", " x ", "vs") marks the artist side
    [Fact]
    public void Without_the_catalog_the_side_with_an_artist_credit_is_the_artist()
    {
        Assert.Equal(("Rudimental ft. Ella Eyre", "Waiting All Night", (string?)null), LiveRadio.Orient(("Waiting All Night", "Rudimental ft. Ella Eyre"), []));
        Assert.Equal(("Calvin Harris feat. Rihanna", "This Is What You Came For", (string?)null), LiveRadio.Orient(("This Is What You Came For", "Calvin Harris feat. Rihanna"), []));
        Assert.Equal(("Sonny Fodera x D.O.D", "Think About It", (string?)null), LiveRadio.Orient(("Think About It", "Sonny Fodera x D.O.D"), []));
        // the usual "Artist - Song", and a credit on both sides or neither: as sent
        Assert.Equal(("Rudimental ft. Ella Eyre", "Waiting All Night", (string?)null), LiveRadio.Orient(("Rudimental ft. Ella Eyre", "Waiting All Night"), []));
        Assert.Equal(("A", "B", (string?)null), LiveRadio.Orient(("A", "B"), []));
        Assert.Equal(("A & B", "C feat. D", (string?)null), LiveRadio.Orient(("A & B", "C feat. D"), []));
        Assert.Equal(("Sam Smith", "Dancing With A Stranger", (string?)null), LiveRadio.Orient(("Sam Smith", "Dancing With A Stranger"), []));   // "with" is in titles too
    }

    // owner, 13 Dec: "…"
    static LiveRadio.Station St(string name, string state = "", double lat = 0, double lon = 0) =>
        new("id-" + name, name, "https://x/" + name, "", [], "United Kingdom", "GB", "", "", 0, 10) { State = state, Lat = lat, Lon = lon };

    [Fact]
    public void A_station_is_in_a_region_by_its_area_its_name_or_where_it_is()
    {
        var wm = LiveRadio.Region("GB", "West Midlands")!;
        Assert.True(LiveRadio.InRegion(St("Free Radio", "West Midlands"), wm));
        Assert.True(LiveRadio.InRegion(St("Hits Radio", "Birmingham"), wm));
        Assert.True(LiveRadio.InRegion(St("BBC Coventry & Warwickshire"), wm));
        Assert.True(LiveRadio.InRegion(St("Somewhere FM", "", 52.48, -1.89), wm));      // Birmingham on the map
        Assert.False(LiveRadio.InRegion(St("Capital London", "London", 51.5, -0.12), wm));
        Assert.False(LiveRadio.InRegion(St("Radio Bristol"), wm));
    }

    [Fact]
    public void Where_you_are_picks_the_nearest_region()
    {
        Assert.Equal("West Midlands", LiveRadio.NearestRegion("GB", 52.41, -1.51)!.Name);   // Coventry
        Assert.Equal("London", LiveRadio.NearestRegion("GB", 51.5, -0.1)!.Name);
        Assert.Null(LiveRadio.NearestRegion("ZZ", 0, 0));
        Assert.Contains(LiveRadio.Regions("GB"), r => r.Name == "Scotland");
    }

    [Fact]
    public void The_directory_answer_carries_the_area_and_the_map_position()
    {
        var st = Assert.Single(LiveRadio.Parse("""[{"stationuuid":"a","name":"Free Radio","url":"https://x/a","lastcheckok":1,"countrycode":"GB","country":"The United Kingdom Of Great Britain And Northern Ireland","state":"West Midlands","geo_lat":52.48,"geo_long":-1.9}]"""));
        Assert.Equal("West Midlands", st.State);
        Assert.Equal(52.48, st.Lat, 2);
    }

    // (owner, 13 Dec: "no cover"): a station's own logo, shown by the browser from its address (the cover proxy only fetches music catalogs)
    [Fact]
    public void A_stations_logo_is_its_own_https_address()
    {
        var st = new LiveRadio.Station("id1", "KISS DANCE (UK)", "https://x.test/kiss.aac", "https://logos.test/kiss-dance.png", ["dance"], "United Kingdom", "GB", "english", "AAC", 127, 9);
        Assert.Equal("https://logos.test/kiss-dance.png", LiveRadio.Logo(LiveRadio.AsTrack(st)));
        Assert.Null(LiveRadio.Logo(LiveRadio.AsTrack(st with { Favicon = "" })));
        Assert.Null(LiveRadio.Logo(LiveRadio.AsTrack(st with { Favicon = "http://logos.test/kiss.png" })));   // never mixed content on the https page
        Assert.Null(LiveRadio.Logo(new Track("/music/a.flac", "A", "B", "C", "B", 1, 1, 1000, 0, Art.ExternalKey("https://logos.test/x.png"), 0, TrackSource.Nas)));   // not live
    }

    // the lyrics on live radio belong to the song on air, not the station (owner, 14 Dec, a recording: the words flashed up once and vanished, as
    // the player took them for another song's and asked again on every redraw)
    [Fact]
    public void Live_lyrics_are_the_song_on_airs_and_stay_put()
    {
        var st = new Track(LiveRadio.Prefix + "kiss", "KISS DANCE", "", "", "", 0, 0, 0, 0, null, 0, TrackSource.Cloud);
        Assert.Equal(st.Path, LiveRadio.LyricsKey(st, null));
        Assert.Equal(st.Path, LiveRadio.LyricsKey(st, ("", "")));
        var song = LiveRadio.LyricsKey(st, ("Bob Sinclar", "World Hold On"));
        Assert.Equal(LiveRadio.OnAirSong(("Bob Sinclar", "World Hold On")).Path, song);
        Assert.Equal(song, LiveRadio.LyricsKey(st, ("Bob Sinclar", "World Hold On")));
        var lib = new Track("/music/a.flac", "A", "B", "C", "B", 1, 1, 1000, 0, null, 0, TrackSource.Nas);
        Assert.Equal(lib.Path, LiveRadio.LyricsKey(lib, ("X", "Y")));
    }

    [Theory]
    [InlineData("KISS DANCE UK: The biggest dance anthems 24/7 - Londres, Inglaterra", "Kiss Dance UK")]
    [InlineData("KISS - The Best Vibes & Energy", "Kiss")]
    [InlineData("Heart 80s", "Heart 80s")]
    [InlineData("BBC Radio 1 (128 kbps)", "BBC Radio 1")]
    [InlineData("Capital FM London", "Capital FM London")]
    [InlineData("24/7", "24/7")]
    public void A_stations_name_as_the_dj_says_it(string name, string want) => Assert.Equal(want, LiveRadio.SpokenName(name));
    [Fact]
    public void One_station_the_directory_has_twice_is_the_same_and_its_kind_is_in_English()   // 4z2
    {
        Assert.Equal(LiveRadio.SameName("KISS DANCE UK: The biggest dance anthems 24/7 - London, England"), LiveRadio.SameName("KISS DANCE (UK)"));
        Assert.NotEqual(LiveRadio.SameName("Heart Dance"), LiveRadio.SameName("Heart 80s"));
        Assert.Equal("dance", LiveRadio.Genre(["bailable", "Dance"])); Assert.Equal("", LiveRadio.Genre(["bailable"]));
    }
    [Fact]
    public void A_stations_name_is_shown_without_its_slogan() => Assert.Equal("KISS DANCE UK", LiveRadio.ShortName("KISS DANCE UK: The biggest dance anthems 24/7 - London, England"));

    // "near you" from the clock's time zone, not the browser's language (owner, 14 Dec: a UK PC with a US-English browser got US stations: "…")
    [Theory]
    [InlineData("Europe/London", "en-US", "GB")]
    [InlineData("Europe/Dublin", "en-US", "IE")]
    [InlineData("America/New_York", "en-GB", "US")]
    [InlineData("Europe/Paris", "en-US", "FR")]
    [InlineData("", "en-GB", "GB")]
    [InlineData("Mars/Base", "de-DE", "DE")]
    public void Near_you_is_the_time_zones_country_first(string zone, string locale, string want) =>
        Assert.Equal(want, LiveRadio.HomeCountry(zone, locale));

    // the stream said "Free Your Mind - Prospa and Cloonee" and nothing turned it round; the station's network names the same song the right way
    // (owner, 14 Dec: "…")
    [Fact]
    public void The_networks_order_wins_when_it_names_the_same_song()
    {
        Assert.Equal(("Prospa & Cloonee", "Free Your Mind"), LiveRadio.ByNetwork(("Free Your Mind", "Prospa and Cloonee"), ("Prospa & Cloonee", "Free Your Mind")));
        Assert.Equal(("Rudimental", "Waiting All Night"), LiveRadio.ByNetwork(("Rudimental", "Waiting All Night"), ("Rudimental", "Waiting All Night")));
        // another song on the network (it's behind or ahead): the stream's own words stand
        Assert.Equal(("A", "B"), LiveRadio.ByNetwork(("A", "B"), ("Someone", "Else")));
        Assert.Equal(("A", "B"), LiveRadio.ByNetwork(("A", "B"), null));
    }

    // the stream and the network naming the same song (either way round, "&" or "and"): the network's cover and start time can be used (owner,
    // 14 Dec: "still no cover and the lyrics are slightly out of time")
    [Fact]
    public void The_same_song_whichever_way_round()
    {
        Assert.True(LiveRadio.SameSong(("When Love Takes Over", "David Guetta ft. Kelly Rowland"), ("David Guetta ft. Kelly Rowland", "When Love Takes Over")));
        Assert.True(LiveRadio.SameSong(("Prospa and Cloonee", "Free Your Mind"), ("Prospa & Cloonee", "Free Your Mind")));
        Assert.False(LiveRadio.SameSong(("A", "B"), ("A", "C")));
        Assert.False(LiveRadio.SameSong(("A", "B"), null));
    }

    // owner, 16 Dec: "…": the menu's song is the one on air
    [Fact]
    public void The_song_on_air_is_the_librarys_copy_else_a_stand_in_and_never_the_station()
    {
        var mine = new Track("/music/choice.flac", "Choice", "MK", "Choice", "MK", 1, 1, 1000, 0, null, 0, TrackSource.Nas);
        var lib = new Library([mine]);
        var station = new Track(LiveRadio.Prefix + "kiss", "KISS DANCE UK", "", "", "", 0, 0, 0, 0, null, 0, TrackSource.Cloud);
        Assert.Same(mine, LiveRadio.SongOf(station, ("MK", "Choice"), lib));
        var other = LiveRadio.SongOf(station, ("Calvin Harris", "How Deep Is Your Love"), lib)!;
        Assert.Equal("How Deep Is Your Love", other.Title);
        Assert.False(LiveRadio.IsLive(other));
        Assert.Null(LiveRadio.SongOf(station, null, lib));                       // nothing named on air: no song to add
        Assert.Same(mine, LiveRadio.SongOf(mine, null, lib));                     // not radio: the song itself
    }

    // owner, 16 Dec: "…"
    [Fact]
    public void After_the_ad_break_song_the_station_comes_back_whatever_starts_next()
    {
        var station = new Track(LiveRadio.Prefix + "kiss", "KISS DANCE UK", "", "", "", 0, 0, 0, 0, null, 0, TrackSource.Cloud);
        var cover = new Track("/music/choice.flac", "Choice", "MK", "Choice", "MK", 1, 1, 1000, 0, null, 0, TrackSource.Nas);
        var autoplay = new Track("/music/other.flac", "Other", "X", "Y", "X", 1, 1, 1000, 0, null, 0, TrackSource.Nas);
        Assert.True(LiveRadio.BreakOver(started: autoplay, previous: cover, cover: cover, station: station));    // autoplay after the cover: go back
        Assert.False(LiveRadio.BreakOver(started: station, previous: cover, cover: cover, station: station));    // already back
        Assert.False(LiveRadio.BreakOver(started: cover, previous: station, cover: cover, station: station));    // the cover itself starting
        Assert.False(LiveRadio.BreakOver(started: autoplay, previous: cover, cover: null, station: station));    // no break on
    }
}
