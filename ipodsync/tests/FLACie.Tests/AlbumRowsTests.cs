using FLACie.Core;
using FLACie.Server;
using Xunit;

namespace FLACie.Tests;

/// <summary>Owner, 13 Nov (Random Access Memories showed 3 of its 13 songs): an album lists its whole tracklist from the catalog, the songs the library has
/// as normal rows, the others greyed in their place "…"; songs the catalog doesn't list (a bonus track) follow at the end.</summary>
public class AlbumRowsTests
{
    static Track T(string title, int no, string artist = "Daft Punk") => new($"/m/ram/{no}.flac", title, artist, "Random Access Memories", "Daft Punk", no, 1, 300_000, 2013, null, 0, TrackSource.Jellyfin);
    static CatalogSong C(string title, int no, string artist = "Daft Punk") => new(artist, title, "Random Access Memories", null, 300_000, no, 1);

    /// <summary>Discovery began with its songs 3 and 5 (1 Jan): files that name no disc stood before disc 1, and a join between the two was no gapless one.</summary>
    [Fact]
    public void A_song_whose_file_names_no_disc_is_on_the_first()
    {
        Track[] have = [T("One", 1), T("Two", 2), T("Three", 3) with { DiscNo = 0 }, T("Four", 4), T("Five", 5) with { DiscNo = 0 }, T("Next disc", 1) with { DiscNo = 2, Path = "/m/ram/d2.flac" }];
        var album = Assert.Single(new Library(have.Reverse().ToArray()).Albums);
        Assert.Equal(["One", "Two", "Three", "Four", "Five", "Next disc"], album.Tracks.Select(t => t.Title));
        for (var i = 1; i < have.Length - 1; i++) Assert.True(FadeBetween.Continuous(have[i - 1], have[i]), have[i].Title);
    }

    [Fact]
    public void The_whole_tracklist_in_order_with_the_missing_songs_in_their_place()
    {
        var have = new[] { T("Instant Crush", 5, "Daft Punk feat. Julian Casablancas"), T("Giorgio by Moroder", 3), T("Lose Yourself to Dance", 6), T("Hidden Bonus", 14) };
        var catalog = new[] { C("Give Life Back to Music", 1), C("The Game of Love", 2), C("Giorgio by Moroder", 3), C("Within", 4),
            C("Instant Crush (feat. Julian Casablancas)", 5, "Daft Punk"), C("Lose Yourself to Dance (feat. Pharrell Williams)", 6), C("Touch", 7) };
        var (play, wait) = AlbumRows.Build(catalog, have, (a, t) => null);
        Assert.Equal(["Giorgio by Moroder", "Instant Crush", "Lose Yourself to Dance", "Hidden Bonus"], play.Select(t => t.Title));
        Assert.Equal(["Give Life Back to Music", "The Game of Love", "Within", "Touch"], wait.Select(w => w.Title));
        Assert.Equal([0, 0, 1, 3], wait.Select(w => w.Before));   // Touch comes after Lose Yourself to Dance, before the bonus track
        Assert.All(wait, w => Assert.Equal("Not downloaded yet", w.Status));
    }

    [Fact]
    public void The_album_whole_is_only_songs_in_order_with_their_place_and_the_albums_cover()
    {
        var have = new[] { T("Giorgio by Moroder", 3) with { ArtKey = "cover" }, T("Hidden Bonus", 14) };
        var whole = AlbumRows.Whole([C("Give Life Back to Music", 1), C("Giorgio by Moroder", 3), C("Contact", 13)], have);
        Assert.Equal(["Give Life Back to Music", "Giorgio by Moroder", "Contact", "Hidden Bonus"], whole.Select(t => t.Title));
        Assert.Equal([1, 3, 13, 14], whole.Select(t => t.TrackNo)); Assert.Equal(have[0], whole[1]);
        Assert.All(whole.Take(3), t => { Assert.Equal("cover", t.ArtKey); Assert.Equal("Random Access Memories", t.Album); Assert.Equal(300_000, t.DurationMs); });
        Assert.Equal(have, AlbumRows.Whole([], have));
    }

    /// <summary>4w6: what the catalog says fills in the missing songs; the songs here keep their own numbers.</summary>
    [Fact]
    public void A_song_of_the_library_is_never_renumbered_by_the_catalog()
    {
        var have = new[] { T("Giorgio by Moroder", 9) with { DiscNo = 2 } };
        var whole = AlbumRows.Whole([C("Give Life Back to Music", 1), C("Giorgio by Moroder", 3)], have);
        Assert.Equal([(1, 1), (9, 2)], whole.Select(t => (t.TrackNo, t.DiscNo)));
    }

    [Fact]
    public void Without_a_tracklist_the_album_is_its_own_songs()
    {
        var have = new[] { T("Giorgio by Moroder", 3), T("Instant Crush", 5) };
        var (play, wait) = AlbumRows.Build([], have, (a, t) => null);
        Assert.Equal(have, play);
        Assert.Empty(wait);
    }

    /// <summary>4w3 (28 Dec): one album under several spellings is one; names of signs are names; and what is another album stays one.</summary>
    [Theory]
    [InlineData("Thriller", "Thriller - Special Edition", true)] [InlineData("Before the Storm", "Before the Storm, Special Edition", true)] [InlineData("Around Me (feat. Dawn Joseph)", "Around Me (feat. Dawn Joseph) - Single", true)]
    [InlineData("(What’s the Story) Morning Glory? (deluxe edition)", "(What's The Story) Morning Glory: 30th Anniversary Deluxe Edition", true)]
    [InlineData("Circus", "Circus CD", true)] [InlineData("Rhythm Is a Dancer", "Rhythm is A Dancer CDM", true)] [InlineData("BRAT", "Brat", true)]
    [InlineData("+", "÷", false)] [InlineData("=", "×", false)] [InlineData("( love, )", "", false)] [InlineData("Experience", "Experience: Expanded (Remixes And B-sides)", true)]
    [InlineData("The Marshall Mathers LP", "The Marshall Mathers LP 2", false)] [InlineData("Toto", "Toto IV", false)] [InlineData("The Fat of the Land", "The Fat of the Land 25th Anniversary – Remixes", false)]
    [InlineData("Party Rock", "Party Rock Anthem - Single", false)] [InlineData("Songs in the Key of Life", "Songs in the Key of Life - The EP", false)] [InlineData("Deluxe", "Special Edition", false)]
    public void Albums_that_are_one(string a, string b, bool one) => Assert.Equal(one, Matching.AlbumGroup(a) == Matching.AlbumGroup(b));

    [Fact]
    public void Editions_that_are_one_album_have_each_recording_once()
    {
        var a = T("Beat It", 5); var again = a with { Path = "/m/x.flac", Album = "Random Access Memories - Special Edition" };
        var live = T("Beat It (Live)", 6); var longer = again with { Path = "/m/y.flac", DurationMs = 340_000 }; var twice = a with { Path = "/m/z.flac", TrackNo = 9 };
        Assert.Equal(["Beat It", "Beat It (Live)", "Beat It", "Beat It"], AlbumRows.Whole([], [a, again, live, longer, twice]).Select(t => t.Title));
    }

    sealed class Deezer(Dictionary<string, string> albums, Dictionary<string, string> tracks) : HttpMessageHandler
    {
        public readonly List<string> Asked = [];
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage r, CancellationToken ct)
        {
            var u = Uri.UnescapeDataString(r.RequestUri!.ToString()).Replace('+', ' '); Asked.Add(u);
            var body = albums.FirstOrDefault(a => u.Contains("search/album?q=" + a.Key + "&")).Value ?? tracks.FirstOrDefault(a => u.Contains("album/" + a.Key + "/tracks")).Value ?? "";
            return Task.FromResult(new HttpResponseMessage(System.Net.HttpStatusCode.OK) { Content = new StringContent("{\"data\":[" + body + "]}") });
        }
    }
    static string Al(int id, string title, string artist, int n) => $$"""{"id":{{id}},"title":"{{title}}","nb_tracks":{{n}},"artist":{"name":"{{artist}}"} }""";
    static string Tr(string title, string artist, int no) => $$"""{"title":"{{title}}","artist":{"name":"{{artist}}"},"duration":200,"track_position":{{no}},"disk_number":1}""";

    /// <summary>30 Dec: an album is shown with the songs of the edition that has its own name; only without one with those of the longest.</summary>
    [Fact]
    public async Task Of_several_editions_the_one_with_the_albums_own_name_is_shown()
    {
        var both = Al(1, "Harbour (10th Anniversary Edition)", "Anna", 3) + "," + Al(2, "Harbour", "Anna", 1);
        var web = new Deezer(new() { ["Anna Harbour"] = both, ["Anna Harbour (10th Anniversary Edition)"] = both, ["Anna Harbour [24/44]"] = both, ["anna harbour"] = both },
            new() { ["1"] = Tr("One", "Anna", 1) + "," + Tr("Two", "Anna", 2) + "," + Tr("Three", "Anna", 3), ["2"] = Tr("One", "Anna", 1) });
        var cat = new WebCatalog(new HttpClient(web));
        async Task<int> Songs(string album) => (await cat.SongsOfAsync("Anna", album, ["One"])).Songs.Count;
        Assert.Equal((1, 3), (await Songs("Harbour"), await Songs("Harbour (10th Anniversary Edition)")));
    }

    /// <summary>4w3: "[24/44]" and the like behind a name kept an album's other songs from being found; a compilation is found by its name when the song here is on it.</summary>
    [Fact]
    public async Task An_albums_songs_are_found_whatever_stands_behind_its_name()
    {
        var web = new Deezer(new() { ["anna sings the warriors"] = Al(1, "Sings: The Warriors", "Anna", 2), ["80s pop hits"] = Al(3, "80s Pop Hits", "Someone Else", 3) + "," + Al(2, "80s Pop Hits", "Various Artists", 3) },
            new() { ["1"] = Tr("One", "Anna", 1) + "," + Tr("Two", "Anna", 2), ["3"] = Tr("X", "Someone Else", 1), ["2"] = Tr("Footloose", "Kenny", 1) + "," + Tr("Maniac", "Michael", 2) });
        var cat = new WebCatalog(new HttpClient(web));
        var own = await cat.SongsOfAsync("Anna / The Band", "Sings: The Warriors (Anna's Version) [24/44]", ["One"]);
        Assert.True(own.Own); Assert.Equal(["One", "Two"], own.Songs.Select(s => s.Title));
        var mixed = await cat.SongsOfAsync("Kenny", "80s Pop Hits", ["Footloose (From \"Footloose\")"]);
        Assert.False(mixed.Own); Assert.Equal(["Footloose", "Maniac"], mixed.Songs.Select(s => s.Title));
        Assert.Empty((await cat.SongsOfAsync("Kenny", "80s Pop Hits", ["Danger Zone"])).Songs);   // not on it: another album of that name
    }

    /// <summary>The three catalogs stood in: an answer by a part of the address asked, else nothing found.</summary>
    sealed class Catalogs(params (string Ask, string Body)[] answers) : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage r, CancellationToken ct)
        {
            var u = Uri.UnescapeDataString(r.RequestUri!.ToString()).Replace('+', ' ');
            var body = answers.FirstOrDefault(a => u.Contains(a.Ask)).Body ?? "{\"data\":[],\"results\":[]}";
            return Task.FromResult(new HttpResponseMessage(System.Net.HttpStatusCode.OK) { Content = new StringContent(body) });
        }
    }
    static WebCatalog Web(params (string, string)[] answers) => new(new HttpClient(new Catalogs(answers))) { Retry = new RetryPolicy { Delay = (_, _) => Task.CompletedTask } };
    static string Data(params string[] items) => "{\"data\":[" + string.Join(",", items) + "]}";
    static string Song(string title, string artist, int album, string albumTitle) => $$$"""{"title":"{{{title}}}","artist":{"name":"{{{artist}}}"},"album":{"id":{{{album}}},"title":"{{{albumTitle}}}"},"duration":200}""";
    static string It(string title, string artist, long album, string albumTitle, int no) =>
        $$"""{"wrapperType":"track","trackName":"{{title}}","artistName":"{{artist}}","collectionId":{{album}},"collectionName":"{{albumTitle}}","trackNumber":{{no}},"discNumber":1}""";

    [Fact]
    public async Task Found_by_its_song_under_a_longer_album_name()
    {
        var web = Web(("search?q=mira vale Glass", Data(Song("Glass", "Mira Vale", 7, "Lanterns (Night Edition)"))), ("album/7/tracks", Data(Tr("Glass", "Mira Vale", 1), Tr("Tide", "Mira Vale", 2))));
        var (songs, own) = await web.SongsOfAsync("Mira Vale", "Lanterns", ["Glass"]);
        Assert.True(own); Assert.Equal(["Glass", "Tide"], songs.Select(s => s.Title));
    }

    [Fact]
    public async Task Found_in_iTunes()
    {
        var web = Web(("search?term=mira vale Glass&media=music&entity=song", "{\"results\":[" + It("Glass", "Mira Vale", 9, "Lanterns", 1) + "]}"),
            ("lookup?id=9&", "{\"results\":[" + It("Glass", "Mira Vale", 9, "Lanterns", 1) + "," + It("Tide", "Mira Vale", 9, "Lanterns", 2) + "]}"));
        Assert.Equal(["Glass", "Tide"], (await web.SongsOfAsync("Mira Vale", "Lanterns", ["Glass"])).Songs.Select(s => s.Title));
    }

    [Fact]
    public async Task Found_by_its_name_in_iTunes_when_the_song_search_knows_nothing()
    {
        var web = Web(("search?term=mira vale Lanterns&media=music&entity=album", """{"results":[{"wrapperType":"collection","collectionId":9,"collectionName":"Lanterns","artistName":"Mira Vale","trackCount":2}]}"""),
            ("lookup?id=9&", "{\"results\":[" + It("Glass", "Mira Vale", 9, "Lanterns", 1) + "," + It("Tide", "Mira Vale", 9, "Lanterns", 2) + "]}"));
        Assert.Equal(["Glass", "Tide"], (await web.SongsOfAsync("Mira Vale", "Lanterns", ["Glass"])).Songs.Select(s => s.Title));
    }

    [Fact]
    public async Task Found_in_MusicBrainz_and_not_taken_without_the_songs_here()
    {
        var web = Web(("ws/2/release?query", """{"releases":[{"id":"abc","title":"Lanterns"}]}"""),
            ("ws/2/release/abc", """{"media":[{"position":1,"tracks":[{"title":"Glass","position":1,"length":200000,"artist-credit":[{"name":"Mira Vale"}]},{"title":"Tide","position":2}]}]}"""));
        var (songs, own) = await web.SongsOfAsync("Mira Vale", "Lanterns", ["Glass"]);
        Assert.True(own); Assert.Equal(["Glass", "Tide"], songs.Select(s => s.Title)); Assert.Equal(200_000, songs[0].DurationMs);
        Assert.Empty((await web.SongsOfAsync("Mira Vale", "Lanterns", ["Harbour", "Kite", "Glass"])).Songs);   // one of three: not this album
    }

    /// <summary>31 Dec: the catalog's list of the album came back empty; the other catalogs are still asked.</summary>
    [Fact]
    public async Task An_empty_list_under_the_right_name_is_no_answer()
    {
        var web = Web(("search/album?q=Mira Vale Lanterns", Data(Al(1, "Lanterns", "Mira Vale", 2))),
            ("search?term=mira vale Glass&media=music&entity=song", "{\"results\":[" + It("Glass", "Mira Vale", 9, "Lanterns", 1) + "]}"),
            ("lookup?id=9&", "{\"results\":[" + It("Glass", "Mira Vale", 9, "Lanterns", 1) + "," + It("Tide", "Mira Vale", 9, "Lanterns", 2) + "]}"));
        Assert.Equal(["Glass", "Tide"], (await web.SongsOfAsync("Mira Vale", "Lanterns", ["Glass"])).Songs.Select(s => s.Title));
    }

    [Fact]
    public async Task Of_two_albums_of_one_name_only_the_artists_own_is_taken()
    {
        var own = ("album/2/tracks", Data(Tr("Glass", "Mira Vale", 1), Tr("Tide", "Mira Vale", 2)));
        var web = Web(("search/album?q=", Data(Al(1, "Lanterns", "Oro", 3), Al(2, "Lanterns", "Mira Vale", 2))),
            ("album/1/tracks", Data(Tr("Glass", "Oro", 1), Tr("Kite", "Oro", 2), Tr("Sum", "Oro", 3))), own);
        Assert.Equal(["Glass", "Tide"], (await web.SongsOfAsync("Mira Vale", "Lanterns", ["Glass"])).Songs.Select(s => s.Title));
        Assert.Empty((await web.SongsOfAsync("Sable", "Lanterns", ["Glass"])).Songs);
        // one song of the same name by an artist whose name only holds this one's
        var near = Web(("search?q=mira Glass", Data(Song("Glass", "Mira Vale", 2, "Lanterns"))), own);
        Assert.Empty((await near.SongsOfAsync("Mira", "Lanterns", ["Glass"])).Songs);
        Assert.Equal(2, (await near.SongsOfAsync("Mira", "Lanterns", ["Glass", "Tide"])).Songs.Count);   // two of its songs: the same act under a longer name
    }

    /// <summary>31 Dec: many compilations share a name. One counts only with the songs here on it, and its songs are nobody's own (opening it asks for none of them).</summary>
    [Fact]
    public async Task A_compilation_is_the_one_with_the_songs_here_and_never_an_own_album()
    {
        var second = ("album/2/tracks", Data(Tr("Glass", "Mira Vale", 1), Tr("Kite", "Oro", 2)));
        // (two editions, as the search keeps one album of each name)
        var web = Web(("search/album?q=", Data(Al(1, "Harbour Lights", "Various Artists", 3), Al(2, "Harbour Lights (Night)", "Various Artists", 2))),
            ("album/1/tracks", Data(Tr("X", "Oro", 1), Tr("Y", "Pell", 2), Tr("Z", "Ilo", 3))), second);
        var (songs, own) = await web.SongsOfAsync("Various Artists", "Harbour Lights", ["Glass"]);
        Assert.False(own); Assert.Equal(["Glass", "Kite"], songs.Select(s => s.Title));
        Assert.Empty((await web.SongsOfAsync("Various Artists", "Harbour Lights", ["Sum"])).Songs);
        var longer = Web(("search?q=Harbour Glass", Data(Song("Glass", "Mira Vale", 2, "Harbour Lights"))), second);
        Assert.Empty((await longer.SongsOfAsync("Various Artists", "Harbour", ["Glass"])).Songs);   // one song, and only a name that holds this one
    }

    [Theory]
    [InlineData("mira vale x the band", "mira vale", true)] [InlineData("mira vale", "mira vale x the band", true)] [InlineData("now 10", "now 102", false)]
    [InlineData("now", "now 10", false)] [InlineData("", "", false)] [InlineData("abc", "abc", true)]
    public void A_name_holds_another_word_for_word(string a, string b, bool yes) => Assert.Equal(yes, WebCatalog.Holds(a, b));

    sealed class Away : HttpMessageHandler { protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage r, CancellationToken ct) => Task.FromResult(new HttpResponseMessage(System.Net.HttpStatusCode.Forbidden)); }
    /// <summary>4w7: a catalog that turns the question away is counted, so a song is not moved because of it.</summary>
    [Fact]
    public async Task A_catalog_that_does_not_answer_is_not_the_same_as_an_unknown_album()
    {
        var cat = new WebCatalog(new HttpClient(new Away()));
        Assert.Empty((await cat.SongsOfAsync("Anna", "Harbour", ["One"])).Songs);
        Assert.True(cat.Unanswered > 0);
        var here = new WebCatalog(new HttpClient(new Deezer([], [])));
        Assert.Empty((await here.SongsOfAsync("Anna", "Harbour", ["One"])).Songs);
        Assert.Equal(0, here.Unanswered);
    }
}
