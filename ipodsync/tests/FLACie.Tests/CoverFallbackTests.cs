using System.Net;
using FLACie.Core;
using Xunit;

namespace FLACie.Tests;

/// <summary>The covers' other sources (owner, 10 Dec: uploader-tagged songs showed a made-up "MY" cover): one chain, first picture wins.</summary>
public class CoverFallbackTests
{
    static readonly byte[] Png = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 13, 1, 2, 3];

    /// <summary>A fake internet: answers by host and path; everything asked is written down.</summary>
    sealed class Net(Func<Uri, (HttpStatusCode, string?, byte[]?)> answer) : HttpMessageHandler
    {
        public readonly List<string> Asked = [];
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage r, CancellationToken ct)
        {
            Asked.Add(r.RequestUri!.Host + r.RequestUri.PathAndQuery);
            var (code, text, bytes) = answer(r.RequestUri);
            var res = new HttpResponseMessage(code);
            if (bytes is not null) res.Content = new ByteArrayContent(bytes); else res.Content = new StringContent(text ?? "");
            return Task.FromResult(res);
        }
    }

    static CoverFallback.Catalog NoCatalog(List<string>? asked = null) => (a, al, t, c) => { asked?.Add($"{a}|{t}"); return Task.FromResult<byte[]?>(null); };

    [Fact]
    public async Task The_catalogs_are_asked_again_with_the_artist_and_title_read_from_an_uploaders_title()
    {
        var net = new Net(_ => (HttpStatusCode.NotFound, null, null));
        var asked = new List<string>();
        CoverFallback.Catalog catalog = (a, al, t, c) => { asked.Add($"{a}|{t}"); return Task.FromResult<byte[]?>(a == "Iggy Azalea" && t == "Fancy" ? Png : null); };
        var (b, src) = await new CoverFallback(new HttpClient(net), null, null).FindAsync("Matthew Ybarra 1", "Unknown Album", "Fancy by Iggy Azalea feat. Charli XCX", catalog, default);
        Assert.Equal("catalog", src);
        Assert.Equal(Png, b);
        Assert.Equal(["Iggy Azalea|Fancy"], asked);   // the tags themselves were asked already by the caller: not again
        Assert.Empty(net.Asked);                      // found: no other source asked (they never overlap)
    }

    [Fact]
    public async Task TheAudioDB_gives_the_album_picture_when_the_catalogs_have_nothing()
    {
        var net = new Net(u => u.AbsolutePath switch
        {
            var p when p.EndsWith("searchtrack.php") => (HttpStatusCode.OK, """{"track":[{"strTrack":"Fancy","strArtist":"Iggy Azalea","idAlbum":"42","strTrackThumb":null}]}""", null),
            var p when p.EndsWith("album.php") => (HttpStatusCode.OK, """{"album":[{"strAlbumThumb":"https://r2.theaudiodb.com/images/media/album/thumb/x.jpg"}]}""", null),
            var p when p.EndsWith("x.jpg") => (HttpStatusCode.OK, null, Png),
            _ => (HttpStatusCode.NotFound, null, null),
        });
        var (b, src) = await new CoverFallback(new HttpClient(net), null, null).FindAsync("Iggy Azalea", "", "Fancy", NoCatalog(), default);
        Assert.Equal("theaudiodb", src);
        Assert.Equal(Png, b);
    }

    [Fact]
    public async Task A_result_for_another_artist_is_not_used()
    {
        var net = new Net(u => u.Host == "www.theaudiodb.com"
            ? (HttpStatusCode.OK, """{"track":[{"strTrack":"Fancy","strArtist":"Someone Else","strTrackThumb":"https://r2.theaudiodb.com/no.jpg"}]}""", null)
            : (HttpStatusCode.OK, null, Png));
        var (b, src) = await new CoverFallback(new HttpClient(net), null, null).FindAsync("Iggy Azalea", "", "Fancy", NoCatalog(), default);
        Assert.Null(b); Assert.Null(src);
        Assert.DoesNotContain(net.Asked, a => a.Contains("no.jpg"));
    }

    [Fact]
    public async Task Nothing_anywhere_is_null_and_a_source_that_fails_is_no_error()
    {
        var net = new Net(u => u.Host == "www.theaudiodb.com" ? (HttpStatusCode.OK, "not json", null) : (HttpStatusCode.NotFound, null, null));
        var (b, src) = await new CoverFallback(new HttpClient(net), null, null).FindAsync("Nobody", "", "Nothing", NoCatalog(), default);
        Assert.Null(b); Assert.Null(src);
        Assert.Contains(net.Asked, a => a.Contains("searchtrack.php"));
    }

    [Fact]
    public async Task A_picture_that_is_not_an_image_is_not_a_cover()
    {
        var net = new Net(u => u.AbsolutePath.EndsWith("searchtrack.php")
            ? (HttpStatusCode.OK, """{"track":[{"strTrack":"Fancy","strArtist":"Iggy Azalea","strTrackThumb":"https://r2.theaudiodb.com/t.jpg"}]}""", null)
            : u.AbsolutePath == "/t.jpg" ? (HttpStatusCode.OK, "<html>not found</html>", null) : (HttpStatusCode.NotFound, null, null));
        var (b, _) = await new CoverFallback(new HttpClient(net), null, null).FindAsync("Iggy Azalea", "", "Fancy", NoCatalog(), default);
        Assert.Null(b);
    }

    [Theory]
    [InlineData("Album", 0)]
    [InlineData("EP", 1)]
    [InlineData("Single", 2)]
    [InlineData(null, 3)]
    [InlineData("Compilation Album", null)]
    [InlineData("Soundtrack Album", null)]
    [InlineData("Live Album", null)]
    public void The_songs_own_album_first_then_its_EP_or_single_never_a_compilation(string? type, int? rank) =>
        Assert.Equal(rank, CoverFallback.ReleaseRank(type));
}
