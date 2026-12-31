using FLACie.Core;
using Xunit;

namespace FLACie.Tests;

/// <summary>Owner, 13 Nov: "Grenade" showed album "Pop Megahits", "Airplanes" "2010s bops", with those playlists' pictures (files from a ripped mix folder).
/// A song whose album is really a playlist's name gets its own album's name and cover over it (the file is not changed); real albums, remixes and
/// an artist's own best-of are left alone.</summary>
public class AlbumFixesTests
{
    static Track T(string title, string artist, string album, string path, string albumArtist = "") =>
        new(path, title, artist, album, albumArtist.Length > 0 ? albumArtist : artist, 1, 1, 220_000, 2023, "playlistcover", 0, TrackSource.Jellyfin, path);

    [Fact]
    public void Songs_filed_under_a_playlists_name_are_the_ones_to_fix()
    {
        var songs = new[]
        {
            T("Grenade", "Bruno Mars", "Pop Megahits", "/m/mix/1.flac"),
            T("Airplanes (feat. Hayley Williams)", "B.o.B", "2010s bops", "/m/mix/2.flac"),
            T("Dynamite", "Taio Cruz", "2010s Bangers - 100 Hits", "/m/mix/3.flac", "Various Artists"),
            T("Firework", "Katy Perry", "2010s Bangers - 100 Hits", "/m/mix/4.flac", "Various Artists"),
            T("Teenage Dream", "Katy Perry", "Teenage Dream: The Complete Confection", "/m/mix/5.flac"),
            T("Bohemian Rhapsody", "Queen", "Greatest Hits", "/m/q/1.flac"), T("Radio Ga Ga", "Queen", "Greatest Hits", "/m/q/2.flac"),
            T("Paranoid", "Black Sabbath", "Greatest Hits", "/m/b/1.flac"), T("Changes", "Black Sabbath", "Greatest Hits", "/m/b/2.flac"),
            T("Grenade (Remix)", "Bruno Mars", "party bangers", "/m/mix/6.flac"),
        };
        var c = AlbumFixes.Candidates(songs).Select(t => t.Title).ToList();
        Assert.Equal(["Grenade", "Airplanes (feat. Hayley Williams)", "Dynamite", "Firework"], c);
    }

    [Fact]
    public void A_fix_shows_the_songs_own_album_and_cover_and_nothing_else_moves()
    {
        var grenade = T("Grenade", "Bruno Mars", "Pop Megahits", "/m/mix/1.flac");
        var other = T("Teenage Dream", "Katy Perry", "Teenage Dream", "/m/mix/5.flac");
        try
        {
            AlbumFixes.Lookup = path => path == "/m/mix/1.flac" ? new AlbumFix("Doo-Wops & Hooligans", "Bruno Mars", "https://e-cdns-images.dzcdn.net/images/cover/abc/1000x1000.jpg", 2010) : null;
            var fixedList = AlbumFixes.Apply([grenade, other]);
            Assert.Equal(("Doo-Wops & Hooligans", "Bruno Mars", 2010), (fixedList[0].Album, fixedList[0].AlbumArtist, fixedList[0].Year));
            Assert.Equal(Art.ExternalKey("https://e-cdns-images.dzcdn.net/images/cover/abc/1000x1000.jpg"), fixedList[0].ArtKey);
            Assert.Same(other, fixedList[1]);
            // in the library it now sits on its own album
            Assert.Contains(Library.Merge(fixedList, []).Albums, g => g.Name == "Doo-Wops & Hooligans");
        }
        finally { AlbumFixes.Lookup = null; }
    }

    [Fact]
    public void Lone_is_the_songs_that_may_be_under_an_album_that_isnt_one()
    {
        var songs = new[]
        {
            T("Glass", "Mira Vale", "Road Tape", "/m/1.flac"),
            T("Kite", "Oro", "Box", "/m/2.flac", "Various Artists"), T("Tide", "Pell", "Box", "/m/3.flac", "Various Artists"),
            T("One", "Sable", "Lanterns", "/m/4.flac"), T("Two", "Sable", "Lanterns", "/m/5.flac"),
            T("Dune (Live)", "Juno Park", "Nights", "/m/6.flac"), T("Dune (Remix)", "Kestrel", "Edits", "/m/7.flac"), T("Sum", "Ilo", "+", "/m/8.flac"),
        };
        Assert.Equal(["Glass", "Kite", "Tide"], AlbumFixes.Lone(songs).Select(t => t.Title));
    }

    [Fact]
    public void Own_is_the_songs_album_and_never_a_best_of()
    {
        var t = T("Glass", "Mira Vale", "Road Tape", "/m/1.flac");
        static CatalogSong C(string album, string title = "Glass", long ms = 221_000) => new("Mira Vale", title, album, null, ms, 0, 0);
        Assert.Equal("Lanterns", AlbumFixes.Own(t, [C("Greatest Hits"), C("Elsewhere", "Glass (Live)"), C("Elsewhere", ms: 260_000), C("Lanterns")])?.Album);
        Assert.Null(AlbumFixes.Own(t, [C("Greatest Hits")]));
        Assert.Null(AlbumFixes.Own(t, [C("Road Tape"), C("Lanterns")]));
        // no length on either side proves nothing, nor does another artist's song of that name, or nothing at all
        Assert.Null(AlbumFixes.Own(t, [C("Lanterns", ms: 0)])); Assert.Null(AlbumFixes.Own(t with { DurationMs = 0 }, [C("Lanterns")]));
        Assert.Null(AlbumFixes.Own(t, [C("Lanterns") with { Artist = "Mira" }])); Assert.Null(AlbumFixes.Own(t, []));
    }

    sealed class Deezer((string Ask, string Body)[] answers) : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage r, CancellationToken ct)
        {
            var u = Uri.UnescapeDataString(r.RequestUri!.ToString()).Replace('+', ' ');
            return Task.FromResult(new HttpResponseMessage(System.Net.HttpStatusCode.OK) { Content = new StringContent("{\"data\":[" + answers.FirstOrDefault(a => u.Contains(a.Ask)).Body + "]}") });
        }
    }
    static string Song(string title, string artist, int album, string name) => $$$"""{"title":"{{{title}}}","artist":{"name":"{{{artist}}}"},"album":{"id":{{{album}}},"title":"{{{name}}}"},"duration":220}""";

    /// <summary>31 Dec: a compilation whose name doesn't say so is not a song's own album; the list of the album decides.</summary>
    [Fact]
    public async Task A_song_moves_only_to_an_album_that_is_its_artists_and_has_it()
    {
        var t = T("Glass", "Mira Vale", "Road Tape", "/m/1.flac");
        var mixed = ("album/1/tracks", Song("Glass", "Mira Vale", 1, "") + "," + Song("Kite", "Oro", 1, "") + "," + Song("Tide", "Pell", 1, ""));
        var own = ("album/2/tracks", Song("Glass", "Mira Vale", 2, "") + "," + Song("Sum", "Mira Vale", 2, ""));
        string a = Song("Glass", "Mira Vale", 1, "Harbour Nights"), b = Song("Glass", "Mira Vale", 2, "Lanterns");
        async Task<(bool, string?)> Of(params (string, string)[] web) { var (known, fix) = await new WebCatalog(new HttpClient(new Deezer(web))).OwnAlbumAsync(t); return (known, fix?.Album); }
        Assert.Equal((true, "Lanterns"), await Of(("search?q=", a + "," + b), mixed, own));
        Assert.Equal((true, null), await Of(("search?q=", a), mixed));      // only on the compilation: it stays
        Assert.Equal((true, null), await Of(("search?q=", b)));             // the album's list did not come: it stays
        Assert.Equal((false, null), await Of());                            // no catalog has the song: it stays
    }

    /// <summary>The answers saved by the versions before are read as they are.</summary>
    [Fact]
    public void Saved_fixes_of_before_still_load()
    {
        var dir = Directory.CreateTempSubdirectory("flacie-fixes").FullName;
        try
        {
            var file = Path.Combine(dir, "album-fixes.json");
            File.WriteAllText(file, """{"/m/1.flac":{"Album":"Lanterns","AlbumArtist":"Mira Vale","ArtUrl":null,"Year":0},"/m/2.flac":null}""");
            var got = new Dictionary<string, AlbumFix?>();
            new FLACie.Server.KeptFile<Dictionary<string, AlbumFix?>>(file).Load(d => { foreach (var (k, v) in d) got[k] = v; });
            Assert.Equal(2, got.Count); Assert.Null(got["/m/2.flac"]); Assert.Equal(new AlbumFix("Lanterns", "Mira Vale", null, 0), got["/m/1.flac"]);
        }
        finally { Directory.Delete(dir, true); }
    }

    [Fact]
    public void A_fix_already_applied_still_stands()
    {
        var moved = T("Glass", "Mira Vale", "Lanterns", "/m/1.flac"); var mate = T("Tide", "Mira Vale", "Lanterns", "/m/2.flac");
        var fix = new AlbumFix("Lanterns", "Mira Vale", null, 0);
        var still = AlbumFixes.Standing([moved, mate], k => k == "/m/1.flac" ? fix : null);
        Assert.Equal(["/m/1.flac"], still);
    }
}
