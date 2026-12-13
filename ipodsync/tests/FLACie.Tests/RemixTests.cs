using System.Net;
using System.Text;
using System.Text.Json.Nodes;
using FLACie.Core;
using FLACie.Server;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging.Abstractions;
using Xunit;

namespace FLACie.Tests;

/// <summary>The remix studio's web side (docs/PLAN-2026-12-10-remix-studio.md): only library songs go to the helper, by their path on the music disk;
/// a made version is followed in Downloads till it plays; previews belong to whoever asked.</summary>
public sealed class RemixTests : IDisposable
{
    readonly string dir = Path.Combine(Path.GetTempPath(), "flacie-remix-" + Guid.NewGuid().ToString("N"));
    public void Dispose() { try { Directory.Delete(dir, true); } catch (Exception) { } }

    [Theory]
    [InlineData("../etc/passwd.flac")]
    [InlineData("music/../../etc/passwd.flac")]
    [InlineData("/etc/passwd.flac")]
    [InlineData("C:/Windows/x.flac")]
    [InlineData("music\\..\\x.flac")]
    [InlineData("music//x.flac")]
    [InlineData("music/./x.flac")]
    [InlineData("~/x.flac")]
    [InlineData("music/notes.txt")]
    [InlineData("")]
    [InlineData(null)]
    public void Paths_that_could_leave_the_library_are_refused(string? path) => Assert.NotNull(RemixStyles.PathRefusal(path));

    [Theory]
    [InlineData("music/Dua Lipa/Dua Lipa - Levitating.flac")]
    [InlineData("music/AC..DC/Back in Black.mp3")]
    public void Plain_library_paths_pass(string path) => Assert.Null(RemixStyles.PathRefusal(path));

    [Fact]
    public void The_sheet_offers_the_four_styles_the_helper_makes()
    {
        Assert.Equal(["bass", "slowed", "deeper", "sped"], RemixStyles.All.Select(s => s.Id));
        Assert.Null(RemixStyles.Find("nightcore"));
    }

    [Fact]
    public void A_made_version_is_not_offered_again()
    {
        Assert.True(RemixStyles.IsMade(Song("Levitating (FLACie Sped Up)", "music/A/A - Levitating (FLACie Sped Up).flac")));
        Assert.False(RemixStyles.IsMade(Song("Levitating", "music/A/A - Levitating.flac")));
    }

    [Fact]
    public void The_helpers_answer_reads_as_progress()
    {
        var s = RemixClient.Parse("""{"id":"abc","state":"running","stage":"stems","percent":40}""")!;
        Assert.Equal("Splitting the song 40%", s.Words);
        var done = RemixClient.Parse("""{"state":"done","stage":"done","percent":100,"path":"music/A/x.flac","lufs":-7.1,"truePeak":-1.2}""")!;
        Assert.True(done.Done);
        Assert.Equal(-1.2, done.TruePeak);
        Assert.Null(RemixClient.Parse("""{"error":"no"}"""));
    }

    [Fact]
    public void Remix_progress_reads_as_itself_not_downloading()
    {
        Assert.Equal("Making sped up: Splitting the song 40%", DownloadWords.For(DownloadStage.Downloading, "Making sped up: Splitting the song 40%", false));
        Assert.Equal("Couldn't make this version", DownloadWords.For(DownloadStage.Failed, "Couldn't make this version", false));
    }

    [Fact]
    public void A_failed_remix_is_never_retried_as_a_download() =>
        Assert.False(DownloadManager.CanRetry(new DownloadRecord { Kind = DownloadManager.RemixKind, Title = "Song (Sped Up)", Artist = "A", Outcome = "failed" }));

    [Fact]
    public async Task The_helper_gets_the_key_and_the_path_and_a_dead_helper_says_so()
    {
        var helper = new Helper();
        var c = new RemixClient(new HttpClient(helper), "http://remix.test");
        var r = await c.StartAsync("fk", "music/A/A - Song.flac", "bass", true);
        Assert.Equal("h1", r.Id);
        Assert.Equal("fk", helper.Keys[0]);
        Assert.Equal("music/A/A - Song.flac", helper.Bodies[0]!["path"]!.ToString());
        // the helper reads exactly Content-Length bytes; a streamed body without one reached it empty ("not a library path" on every song, owner 13 Dec)
        Assert.NotNull(helper.Lengths[0]);
        Assert.True(helper.Bodies[0]!["preview"]!.GetValue<bool>());
        var dead = await new RemixClient(new HttpClient(new NoNet()), "http://remix.test").StartAsync("fk", "music/A/A - Song.flac", "bass", false);
        Assert.Null(dead.Id);
        Assert.Equal(503, dead.Code);
    }

    [Fact]
    public async Task Only_songs_of_the_callers_library_are_sent()
    {
        var (svc, _, s, helper) = Make();
        var song = Song("Song", "/music-root/A/A - Song.flac");
        s.AddDownloaded([song]);
        Assert.Same(song, svc.SongAt(s, "A/A - Song.flac"));
        Assert.Null(svc.SongAt(s, "A/A - Other.flac"));          // no song of theirs is there
        Assert.Null(svc.SongAt(s, "A/../A/A - Song.flac"));      // the same file by a way round: refused before it is looked up
        var outside = Song("Elsewhere", "/etc/elsewhere.flac");  // a song whose file is outside the music disk has no path to send
        Assert.False(svc.CanMake(s, outside));
        Assert.Equal(404, (await svc.StartAsync(s, outside, "bass", false)).Code);
        Assert.Equal(400, (await svc.StartAsync(s, song, "nightcore", false)).Code);
        Assert.Empty(helper.Bodies);
    }

    [Fact]
    public async Task A_made_version_is_followed_in_Downloads_until_it_plays()
    {
        var (svc, m, s, helper) = Make();
        var song = Song("Song", "/music-root/A/A - Song.flac");
        s.AddDownloaded([song]);
        helper.Answer = n => n < 1
            ? """{"id":"h1","state":"running","stage":"stems","percent":50}"""
            : """{"id":"h1","state":"done","stage":"done","percent":100,"path":"A/A - Song (FLACie Sped Up).flac","title":"Song (FLACie Sped Up)"}""";
        var r = await svc.StartAsync(s, song, "sped", false);
        Assert.NotNull(r.Id);
        var job = m.JobsOf(s).Single(j => j.Id == r.Id);
        Assert.Equal(DownloadManager.RemixKind, job.Kind);
        for (var i = 0; i < 400 && !job.Finished; i++) await Task.Delay(25);
        Assert.Equal(DownloadStage.Done, job.Stage);
        Assert.Equal("A/A - Song (FLACie Sped Up).flac", job.File);
        Assert.Contains(s.Library.Songs, t => t.Title == "Song (FLACie Sped Up)" && t.Path.StartsWith("http://fm.test/file?path=", StringComparison.Ordinal));
    }

    [Fact]
    public async Task A_preview_belongs_to_whoever_asked_for_it()
    {
        var (svc, _, s, _) = Make();
        var song = Song("Song", "/music-root/A/A - Song.flac");
        s.AddDownloaded([song]);
        var r = await svc.StartAsync(s, song, "slowed", true);
        Assert.NotNull(r.Id);
        Assert.NotNull(await svc.StatusAsync(s, r.Id!));
        var other = new UserSession("jellyfin", new JellyfinAccount("http://jf.test", "u2", "bob", "tok2"), null) { Id = "someone-else" };
        new DownloadServices("", "", "", "http://fm.test", "fk", "", "", "").WriteTo(other.Profile);
        Assert.Null(await svc.StatusAsync(other, r.Id!));
        Assert.Null(await svc.PreviewAsync(other, r.Id!));
    }

    // ---- set-up ----

    // the phone knows a song by its Jellyfin item (it has no file path on the server): parity list 1j, the remix studio on the phone
    [Fact]
    public void A_song_is_found_by_its_Jellyfin_item_too()
    {
        var (svc, _, s, _) = Make();
        var song = new Track("http://jf.test/Audio/0123456789abcdef0123456789abcdef/stream?static=true", "Song", "A", "Album", "A", 1, 1, 200_000, 2020, null, 0, TrackSource.Jellyfin, "/music-root/A/A - Song.flac");
        s.AddDownloaded([song]);
        Assert.Same(song, svc.SongByItem(s, "0123456789abcdef0123456789abcdef"));
        Assert.Same(song, svc.SongByItem(s, "0123456789ABCDEF0123456789ABCDEF"));
        Assert.Null(svc.SongByItem(s, "ffffffffffffffffffffffffffffffff"));
        Assert.Null(svc.SongByItem(s, "../etc"));
    }

    static Track Song(string title, string file) => new("jf:" + title, title, "A", "Album", "A", 1, 1, 200_000, 2020, null, 0, TrackSource.Jellyfin, file, "id-" + title);

    (RemixService Svc, DownloadManager M, UserSession S, Helper H) Make()
    {
        var helper = new Helper();
        var log = new DownloadLog(new DataPaths(dir));
        var jf = new JellyfinClient(new HttpClient(new NoNet()), "dev");
        var m = new DownloadManager(new Factory(new NoNet()), new WebCatalog(new HttpClient(new NoNet())), log, jf, new DownloadDigest((_, _) => { }));
        var conf = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?> { ["FLACIE_REMIX_URL"] = "http://remix.test" }).Build();
        var paths = new LibraryCleanupRun(_ => null, _ => null!, "/music-root", null, () => DateTime.UtcNow);
        var svc = new RemixService(new Factory(helper), conf, m, paths, NullLogger<RemixService>.Instance);
        var s = new UserSession("jellyfin", new JellyfinAccount("http://jf.test", "u1", "tester", "tok"), null) { Id = "remix-user" };
        new DownloadServices("", "", "", "http://fm.test", "fk", "", "", "").WriteTo(s.Profile);
        return (svc, m, s, helper);
    }

    sealed class Factory(HttpMessageHandler h) : IHttpClientFactory { public HttpClient CreateClient(string name) => new(h, false); }

    sealed class NoNet : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage r, CancellationToken ct) => throw new HttpRequestException("no network in tests");
    }

    /// <summary>The helper on frank, played: POST /remix answers a job, GET /remix/{id} answers <see cref="Answer"/> (by how many times it was asked).</summary>
    sealed class Helper : HttpMessageHandler
    {
        public readonly List<string?> Keys = [];
        public readonly List<JsonObject?> Bodies = [];
        public readonly List<long?> Lengths = [];
        public Func<int, string> Answer = _ => """{"id":"h1","state":"running","stage":"styling","percent":80}""";
        int asked;
        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage r, CancellationToken ct)
        {
            Keys.Add(r.Headers.TryGetValues("X-Api-Key", out var k) ? k.First() : null);
            if (r.Method == HttpMethod.Post)
            {
                Lengths.Add(r.Content!.Headers.ContentLength);
                Bodies.Add(JsonNode.Parse(await r.Content!.ReadAsStringAsync(ct)) as JsonObject);
                return Json("""{"id":"h1","state":"queued","stage":"queued","percent":0}""");
            }
            return Json(Answer(asked++));
        }
        static HttpResponseMessage Json(string s) => new(HttpStatusCode.OK) { Content = new StringContent(s, Encoding.UTF8, "application/json") };
    }

    // (owner, 13 Dec: "not a library path" on every style of an upgraded Hi-Res song): a song FLACie filed itself is named /file?path=/music/...;
    // the helper refuses a path that starts with "/", so the path is always given relative to the disk
    [Theory]
    [InlineData("https://mover.test/file?path=%2Fmusic%2FBasic%20Element%2Fa.flac", "music/Basic Element/a.flac")]
    [InlineData("https://mover.test/file?path=music%2Fa.flac", "music/a.flac")]
    public void A_filed_songs_path_is_relative_to_the_disk(string path, string want)
    {
        var paths = new LibraryCleanupRun(_ => null, _ => null!, "/music-root", null, () => DateTime.UtcNow);
        var t = new Track(path, "A", "B", "C", "B", 1, 1, 1000, 0, null, 0, TrackSource.Nas);
        Assert.Equal(want, paths.MoverPath(t));
    }
}
