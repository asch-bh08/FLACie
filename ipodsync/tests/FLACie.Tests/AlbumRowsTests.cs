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
}
