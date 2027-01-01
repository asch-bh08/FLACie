using System.Collections.Concurrent;
using System.Net;
using System.Reflection;
using FLACie.Core;
using FLACie.Server;
using Microsoft.Extensions.Logging.Abstractions;
using Xunit;

namespace FLACie.Tests;

/// <summary>4w7: the server's pass itself. A song alone on an album no catalog knows moves to its own album; not while one of the catalogs does not answer.</summary>
public class AlbumFixPassTests
{
    sealed class Catalogs(bool away) : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage r, CancellationToken ct)
        {
            var u = r.RequestUri!;
            var body = u.Host == "api.deezer.com" && u.AbsolutePath == "/search"
                ? """{"data":[{"title":"Glass","artist":{"name":"Mira Vale"},"album":{"id":7,"title":"Lanterns"},"duration":200}]}"""
                // (the album's own list: a song only moves to an album that has it and is mostly by its artist, 31 Dec)
                : u.Host == "api.deezer.com" && u.AbsolutePath == "/album/7/tracks" ? """{"data":[{"title":"Glass","artist":{"name":"Mira Vale"},"duration":200},{"title":"Harbour","artist":{"name":"Mira Vale"},"duration":180}]}"""
                : """{"data":[],"results":[],"releases":[]}""";
            return Task.FromResult(new HttpResponseMessage(away && u.Host == "itunes.apple.com" ? HttpStatusCode.Forbidden : HttpStatusCode.OK) { Content = new StringContent(body) });
        }
    }

    [Theory]
    [InlineData(false, "Lanterns")]
    [InlineData(true, null)]
    public async Task A_song_moves_only_when_every_catalog_answered(bool away, string? album)
    {
        var store = new SessionStore(null!, null!, null!, null!, null!, null!);
        var session = new UserSession("jellyfin", new JellyfinAccount("http://jf", "u1", "tester", "T"), null);
        var song = new Track("p", "Glass", "Mira Vale", "Road Tape", "Mira Vale", 1, 1, 200_000, 2011, null, 0, TrackSource.Jellyfin, "/m/1.flac");
        typeof(UserSession).GetProperty("Library")!.SetValue(session, new Library([song]));
        ((ConcurrentDictionary<string, UserSession>)typeof(SessionStore).GetField("sessions", BindingFlags.NonPublic | BindingFlags.Instance)!.GetValue(store)!)["u1"] = session;
        var catalog = new WebCatalog(new HttpClient(new Catalogs(away))) { Retry = new RetryPolicy { Delay = (_, _) => Task.CompletedTask } };
        var pass = new AlbumFixService(store, catalog, new DataPaths(Directory.CreateTempSubdirectory("flacie-fix").FullName), NullLogger<AlbumFixService>.Instance);
        using var stop = new CancellationTokenSource(TimeSpan.FromSeconds(3));   // (the answer is kept before the pause to the next question, 12 s)
        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => (Task)typeof(AlbumFixService).GetMethod("PassAsync", BindingFlags.NonPublic | BindingFlags.Instance)!.Invoke(pass, [stop.Token])!);
        Assert.Equal(album, pass.Fixed().Select(f => f.Fix.Album).SingleOrDefault());
    }
}
