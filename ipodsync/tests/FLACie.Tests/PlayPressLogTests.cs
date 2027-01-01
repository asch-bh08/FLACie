using System.Collections.Concurrent;
using System.Net;
using FLACie.Core;
using FLACie.Server;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.Hosting;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Logging.Abstractions;
using Xunit;

namespace FLACie.Tests;

/// <summary>4w9: each press on play that reaches the server's own /stream leaves one line saying what it waited for.</summary>
public class PlayPressLogTests
{
    sealed class Jellyfin : HttpMessageHandler
    {
        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage r, CancellationToken ct)
        {
            if (!r.RequestUri!.AbsolutePath.StartsWith("/Audio/")) return new(HttpStatusCode.ServiceUnavailable);
            await Task.Delay(120, ct);
            return new(HttpStatusCode.OK) { Content = new ByteArrayContent(new byte[64]) };
        }
    }
    sealed class Factory(HttpMessageHandler h) : IHttpClientFactory { public HttpClient CreateClient(string name) => new(h, false); }
    sealed class Lines : ILoggerProvider, ILogger
    {
        public readonly ConcurrentQueue<string> Said = new();
        public ILogger CreateLogger(string category) => this;
        public IDisposable? BeginScope<T>(T state) where T : notnull => null;
        public bool IsEnabled(LogLevel level) => true;
        public void Log<T>(LogLevel level, EventId id, T state, Exception? e, Func<T, Exception?, string> format) { var line = format(state, e); if (line.StartsWith("Play:")) Said.Enqueue(line); }
        public void Dispose() { }
    }

    [Fact]
    public async Task Each_press_is_logged_once_with_what_it_waited_for_and_so_is_one_that_finds_no_song()
    {
        var dir = Directory.CreateTempSubdirectory("flacie-press").FullName;
        var net = new Jellyfin(); var paths = new DataPaths(dir); var dp = new EphemeralDataProtectionProvider();
        var jf = new JellyfinClient(new HttpClient(net), "dev"); var hf = new Factory(net); var states = new UserStateStore(paths, dp); var seen = new ActivityLog();
        var downloads = new DownloadManager(hf, new WebCatalog(new HttpClient(net, false)), new DownloadLog(paths), jf, new DownloadDigest((_, _) => { }));
        var notify = new Notifier(paths, hf, dp, new ConfigurationBuilder().Build(), NullLogger<Notifier>.Instance, seen);
        var store = new SessionStore(jf, NullLogger<SessionStore>.Instance, new ImportManager(downloads, states, new StorageGuard(states), jf, NullLogger<ImportManager>.Instance, notify, seen), states, paths, new TokenCache());
        using var converted = new ConvertedSongs(Path.Combine(dir, "converted"));

        var lines = new Lines();
        var builder = WebApplication.CreateBuilder();
        builder.WebHost.UseUrls("http://127.0.0.1:0");
        builder.Logging.ClearProviders().AddProvider(lines);
        var x = builder.Services;
        x.AddSingleton(store).AddSingleton(jf).AddSingleton<IHttpClientFactory>(hf).AddSingleton(new AlacCache()).AddSingleton(new PlayTracker((_, _) => { }))
            .AddSingleton(notify).AddSingleton(new PlaybackActivity()).AddSingleton<SongHeadCache>().AddSingleton(new StreamStalls()).AddSingleton(converted);
        // the other media addresses are mapped too; their services only have to be known, never made
        x.AddSingleton<SaveLinks>(_ => null!).AddSingleton<RecogniseService>(_ => null!).AddSingleton<LyricsService>(_ => null!).AddSingleton<LyricsSyncService>(_ => null!)
            .AddSingleton<ShareStore>(_ => null!).AddSingleton<RateLimits>(_ => null!).AddSingleton<MbOverlay>(_ => null!).AddSingleton<DeskDiscPictures>(_ => null!).AddSingleton(new CoverStore(Path.Combine(dir, "art")));
        x.AddAuthentication(CookieAuthenticationDefaults.AuthenticationScheme).AddCookie();
        x.AddAuthorization();
        await using var app = builder.Build();
        var me = SessionStore.Principal(new JellyfinAccount("http://jf.test", "u1", "me", "tok"), null);
        app.UseAuthentication();
        app.Use((ctx, next) => { ctx.User = me; return next(); });   // signed in
        app.UseAuthorization();
        app.MapMedia(dir);
        await app.StartAsync();

        var song = new Track("http://jf.test/Audio/a1/stream", "Paper Boats", "Mira Vale", "Harbour", "Mira Vale", 1, 1, 200_000, 2020, null, 0, TrackSource.Jellyfin, JellyfinId: "a1", FilePath: "Paper Boats.mp3");
        store.For(me).ApplyDelta([song], []);
        using var http = new HttpClient { BaseAddress = new Uri(app.Urls.First()) };
        async Task Press(string p) { using var res = await http.GetAsync("/stream?p=" + Uri.EscapeDataString(p)); var body = await res.Content.ReadAsStringAsync(); Assert.True((int)res.StatusCode is 200 or 404, (int)res.StatusCode + " " + body); }
        async Task Until(int n) { for (var i = 0; i < 200 && lines.Said.Count < n; i++) await Task.Delay(20); }

        await Press(song.Path);
        await Press(song.Path);   // the same press again (Safari asks twice): no second line
        await Press("http://jf.test/Audio/gone/stream");
        await Until(2);
        await app.StopAsync();

        var said = lines.Said.ToArray();
        Assert.Equal(2, said.Length);
        Assert.Matches(@"^Play: first bytes after \d+ ms for Mira Vale - Paper Boats; waited for .*Jellyfin \d+ ms", said[0]);
        Assert.Matches(@"^Play: failed \(404\) after \d+ ms for a song not in the library; waited for ", said[1]);
    }
}
