using System.Net;
using System.Reflection;
using FLACie.Core;
using FLACie.Server;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging.Abstractions;
using Xunit;

namespace FLACie.Tests;

/// 4w7: the pass that moves a song alone on an album no catalog knows to the song's own album; a song on a known album stays.
public class AlbumFixPassTests
{
    sealed class Catalogs : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage r, CancellationToken ct)
        {
            var u = Uri.UnescapeDataString(r.RequestUri!.ToString());
            var body = u.Contains("album/7/tracks") ? """{"data":[{"title":"Glass","artist":{"name":"Mira Vale"},"track_position":1,"duration":200}]}"""
                : u.Contains("deezer") && u.Contains("search") && u.Contains("Glass") ? """{"data":[{"title":"Glass","artist":{"name":"Mira Vale"},"album":{"id":7,"title":"Lanterns"},"duration":200}]}"""
                : """{"data":[],"results":[],"releases":[]}""";
            return Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(body) });
        }
    }
    sealed class Factory : IHttpClientFactory { public HttpClient CreateClient(string name) => new(new Catalogs()); }

    static Track Song(string path, string album) => new(path, "Glass", "Mira Vale", album, "Mira Vale", 1, 1, 200_000, 2020, null, 0, TrackSource.Jellyfin);

    [Fact]
    public async Task A_song_on_an_album_no_catalog_knows_moves_to_its_own_and_one_on_a_known_album_stays()
    {
        var root = Directory.CreateTempSubdirectory("flacie-fix").FullName;
        var paths = new DataPaths(root); var dp = new EphemeralDataProtectionProvider(); var hf = new Factory();
        var jf = new JellyfinClient(new HttpClient(new Catalogs()), "dev"); var states = new UserStateStore(paths, dp); var activity = new ActivityLog();
        var catalog = new WebCatalog(new HttpClient(new Catalogs())) { Retry = new RetryPolicy { Delay = (_, _) => Task.CompletedTask } };
        var downloads = new DownloadManager(hf, catalog, new DownloadLog(paths), jf, new DownloadDigest((_, _) => { }));
        var notify = new Notifier(paths, hf, dp, new ConfigurationBuilder().Build(), NullLogger<Notifier>.Instance, activity);
        var imports = new ImportManager(downloads, states, new StorageGuard(states), jf, NullLogger<ImportManager>.Instance, notify, activity);
        var store = new SessionStore(jf, NullLogger<SessionStore>.Instance, imports, states, paths, new TokenCache());
        var s = store.For(SessionStore.Principal(new JellyfinAccount("http://jf.test", "u1", "tester", "T"), null));
        typeof(UserSession).GetProperty(nameof(UserSession.Library))!.SetValue(s, new Library([Song("/m/lost.flac", "Nowhere"), Song("/m/home.flac", "Lanterns")]));
        var fixes = new AlbumFixService(store, catalog, paths, NullLogger<AlbumFixService>.Instance);
        var found = await (Task<int>)typeof(AlbumFixService).GetMethod("PassAsync", BindingFlags.Instance | BindingFlags.NonPublic)!.Invoke(fixes, [CancellationToken.None])!;
        Assert.Equal(1, found);
        var (file, fix) = Assert.Single(fixes.Fixed());
        Assert.Equal("/m/lost.flac", file); Assert.Equal("Lanterns", fix.Album);
        Directory.Delete(root, true);
    }
}
