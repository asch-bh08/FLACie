using System.Text;
using FLACie.Core;
using FLACie.Server;
using Xunit;

namespace FLACie.Tests;

/// <summary>A server that is restarting (or a proxy in front of it) can answer 200 with a web page or with nothing: that is not a cover, and must not be kept as one for good.</summary>
public class CoverErrorPageTests : IDisposable
{
    readonly string dir = Directory.CreateTempSubdirectory("flacie-cover").FullName;
    public void Dispose() { try { Directory.Delete(dir, true); } catch (Exception) { } }

    [Theory]
    [InlineData("")]
    [InlineData("\r\n<!DOCTYPE html><html><body>Jellyfin is starting up</body></html>")]
    [InlineData("\uFEFF<html></html>")]
    [InlineData("{\"error\":\"unavailable\"}")]
    public async Task A_page_or_nothing_is_never_kept_as_a_cover(string body)
    {
        var store = new CoverStore(dir);
        await Assert.ThrowsAsync<InvalidDataException>(() => store.SaveAsync("jfa~b", CoverStore.Row, Encoding.UTF8.GetBytes(body), "text/html"));
        Assert.Null(store.Find("jfa~b", CoverStore.Row));
        Assert.Empty(Directory.GetFiles(dir));
    }

    [Fact]
    public async Task Pictures_of_every_kind_are_kept()
    {
        var store = new CoverStore(dir); var n = 0;
        foreach (var b in new byte[][] { [0xFF, 0xD8, 0xFF, 0xE0], [0x89, 0x50, 0x4E, 0x47], [.. "RIFF0000WEBP"u8], [.. "GIF89a"u8], [.. "<svg xmlns=\"x\"/>"u8], [.. "<?xml version=\"1.0\"?><svg/>"u8] })
            Assert.True(File.Exists(await store.SaveAsync("jf" + n++, CoverStore.Row, b, "image/webp")));
    }

    [Fact]
    public async Task The_nightly_fill_goes_past_such_an_answer_and_asks_for_that_cover_again_next_time()
    {
        var store = new CoverStore(dir); var asked = new List<string>();
        Task<(byte[]?, CatalogAnswer)> Catalog(string artist, string album, string title, CancellationToken ct)
        {
            asked.Add(title);
            return Task.FromResult<(byte[]?, CatalogAnswer)>((title == "One" ? "<html></html>"u8.ToArray() : [0xFF, 0xD8, 0xFF], CatalogAnswer.Found));
        }
        Track T(string title) => new($"/m/{title}", title, "Ann", "Al", "Ann", 1, 1, 200_000, 2020, Art.LookupKey("Ann", "Al " + title, title), 0, TrackSource.Jellyfin);
        var fill = new CoverFill(store, Catalog, TimeSpan.Zero, (_, _) => Task.CompletedTask);
        Assert.Equal(1, (await fill.RunAsync([T("One"), T("Two")], default)).Saved);
        await fill.RunAsync([T("One"), T("Two")], default);
        Assert.Equal(["One", "Two", "One"], asked);
    }
}
