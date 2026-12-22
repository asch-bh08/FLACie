using System.Net;
using FLACie.Core;
using FLACie.Server;
using Microsoft.AspNetCore.DataProtection;
using Xunit;

namespace FLACie.Tests;

// 3s4: what an account keeps on the server survives a restart in the middle of a save, and a device that can't be reached doesn't stop the music here.
public class SafeStateTests : IDisposable
{
    readonly string dir = Directory.CreateTempSubdirectory("flacie-state").FullName;
    public void Dispose() { try { Directory.Delete(dir, true); } catch (Exception) { } }

    UserStateStore Store() => new(new DataPaths(dir), new EphemeralDataProtectionProvider());
    static UserSession Dad() => new("nas", null, null) { Id = "dad" };
    string Users => Path.Combine(dir, "users");

    [Fact]
    public void A_save_replaces_the_file_whole_and_leaves_nothing_beside_it()
    {
        var f = Path.Combine(dir, "a.json");
        SafeFile.Write(f, "one, and longer"); SafeFile.Write(f, "two");
        Assert.Equal("two", File.ReadAllText(f));
        Assert.Equal([f], Directory.GetFiles(dir));
    }

    [Fact]
    public void A_save_that_fails_keeps_what_was_there()
    {
        var f = Path.Combine(dir, "taken"); Directory.CreateDirectory(f);   // a folder with that name: the swap can't be made
        Assert.ThrowsAny<Exception>(() => SafeFile.Write(f, "x"));
        Assert.True(Directory.Exists(f));
        Assert.Empty(Directory.GetFiles(dir));
    }

    [Fact]
    public void A_damaged_account_file_is_kept_aside_not_written_over()
    {
        Directory.CreateDirectory(Users);
        File.WriteAllText(Path.Combine(Users, "dad.json"), """{"Version":1,"Imports":[{"File":"Rally""");   // half a file
        var store = Store(); var s = Dad();
        store.For(s).MinFreeGb = 25; store.Save(s);
        Assert.Equal(25, Store().For(s).MinFreeGb);
        Assert.Contains("Rally", File.ReadAllText(Assert.Single(Directory.GetFiles(Users, "dad.json.damaged*"))));
    }

    [Fact]
    public async Task A_save_while_an_import_is_being_added_is_not_lost()
    {
        var store = Store(); var s = Dad(); var st = store.For(s);
        using var stop = new CancellationTokenSource();
        var busy = Task.Run(() => { while (!stop.IsCancellationRequested) { lock (st) { st.Imports.Insert(0, new ImportJob { File = "x" }); if (st.Imports.Count > 30) st.Imports.RemoveAt(30); } } });
        for (var i = 1; i <= 150; i++) { st.MinFreeGb = i; store.Save(s); Assert.Equal(i, Store().For(s).MinFreeGb); }
        stop.Cancel(); await busy;
    }

    // ---- "Play on that device" ----

    sealed class Jellyfin(HttpStatusCode code) : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage r, CancellationToken ct) => Task.FromResult(new HttpResponseMessage(
            r.Method == HttpMethod.Post && r.RequestUri!.AbsolutePath.EndsWith("/Playing") ? code : HttpStatusCode.OK) { Content = new StringContent("[]") });
    }
    sealed class Player(Track t) : IPlayerHost
    {
        public Track? Current => t; public IReadOnlyList<Track> Queue => [t]; public bool Playing { get; private set; } = true; public long PositionMs => 1000; public int Repeat => 0;
        public Task<bool> IsBufferedAsync() => Task.FromResult(true);
        public Task PlayFromAsync(IReadOnlyList<Track> tracks, int index, long positionMs, bool paused) => Task.CompletedTask;
        public Task PauseAsync() { Playing = false; return Task.CompletedTask; }
        public Task ResumeAsync() => Task.CompletedTask;
        public Task ToggleAsync() => Task.CompletedTask;
        public Task NextAsync() => Task.CompletedTask;
        public Task PrevAsync() => Task.CompletedTask;
        public Task SeekRawAsync(long ms) => Task.CompletedTask;
        public void AddNext(Track x) { }
        public void AddLast(Track x) { }
        public IPlayInterceptor? Interceptor { get; set; }
        public Action? OnAutoAdvance { get; set; }
        public event Action? Changed { add { } remove { } }
    }

    [Fact]
    public void Reading_the_devices_again_is_only_news_when_something_is_new()
    {
        ConnectSession S(long at, string item = "a", bool paused = false, bool self = false, params string[] queue) =>
            new(self ? "me" : "s2", "Phone", "FLACie", "Dad", self, true, item, "Song", "Artist", at, 200_000, paused, queue, LastSeen: DateTime.UtcNow.AddTicks(at));
        var four = TimeSpan.FromSeconds(4);
        Assert.True(Connect.Same([S(10_000, queue: ["a", "b"])], [S(14_000, queue: ["a", "b"])], four));   // it played on
        Assert.True(Connect.Same([S(10_000)], [S(10_000)], four));                                          // it has not reported yet
        Assert.True(Connect.Same([S(1_000, self: true)], [S(90_000, self: true)], four));                    // this player's own place is its own clock's
        Assert.False(Connect.Same([S(10_000)], [S(60_000)], four));                                         // moved on by hand
        Assert.False(Connect.Same([S(10_000)], [S(14_000, paused: true)], four));
        Assert.False(Connect.Same([S(10_000)], [S(0, "b")], four));
        Assert.False(Connect.Same([S(10_000, queue: ["a"])], [S(14_000, queue: ["a", "b"])], four));
        Assert.False(Connect.Same([S(10_000)], [], four));
    }

    [Theory]
    [InlineData(HttpStatusCode.NoContent, true)]
    [InlineData(HttpStatusCode.NotFound, false)]   // the device has gone since the list was read
    public async Task The_music_stops_here_only_when_the_other_device_took_it(HttpStatusCode answer, bool sent)
    {
        var song = new Track("http://jf.test/Audio/s1/stream?static=true", "Song", "Artist", "Album", "Artist", 1, 1, 200_000, 0, null, 0, TrackSource.Jellyfin, JellyfinId: "s1");
        var user = new UserSession("jellyfin", new JellyfinAccount("http://jf.test", "u1", "Dad", "tok"), null) { Id = "u1" };
        using var c = new Connect(new JellyfinClient(new HttpClient(new Jellyfin(answer)), "dev"), user);
        var p = new Player(song); c.Host = p;
        Assert.Equal(sent, await c.SendToAsync(new ConnectSession("s2", "Phone", "FLACie", "Dad", false, true, null, "", "", 0, 0, true, [])));
        Assert.Equal(!sent, p.Playing);
    }

    // ---- one of two music sources away while the library loads ----

    static Track Of(TrackSource src, string title) => new(src == TrackSource.Nas ? $"smb://nas/{title}.flac" : $"http://jf.test/Audio/{title}/stream", title, "Artist", "Album", "Artist", 1, 1, 200_000, 0, null, 0, src,
        JellyfinId: src == TrackSource.Jellyfin ? title : null);

    [Fact]
    public void A_source_that_is_away_keeps_its_songs_and_one_that_answers_is_believed()
    {
        var old = new Library([Of(TrackSource.Jellyfin, "J"), Of(TrackSource.Nas, "N")]);
        string[] Titles(Library l) => [.. l.Songs.Select(t => t.Title).Order()];
        Assert.Equal(["J", "N2"], Titles(UserSession.Fresh(old, [], true, [Of(TrackSource.Nas, "N2")], false)));
        Assert.Equal(["J2", "N"], Titles(UserSession.Fresh(old, [Of(TrackSource.Jellyfin, "J2")], false, [], true)));
        Assert.Equal(["N"], Titles(UserSession.Fresh(old, [], false, [Of(TrackSource.Nas, "N")], false)));   // Jellyfin answered, and has none
    }

    [Fact]
    public async Task The_music_drive_away_while_the_library_loads_leaves_its_songs_there()
    {
        var cache = Path.Combine(dir, "lib.json");
        File.WriteAllText(cache, System.Text.Json.JsonSerializer.Serialize(new[] { Of(TrackSource.Jellyfin, "J"), Of(TrackSource.Nas, "N") }));
        var user = new UserSession("jellyfin", new JellyfinAccount("http://jf.test", "u1", "Dad", "tok"), new NasAccount("127.0.0.1", "music", "", "", "", "")) { Id = "u1", CachePath = cache };
        await user.LoadAsync(new JellyfinClient(new HttpClient(new OneSong()), "dev"));
        Assert.Contains("NAS", user.Problem);
        Assert.Equal(["J", "N"], user.Library.Songs.Select(t => t.Title).Order());
    }
    sealed class OneSong : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage r, CancellationToken ct) => Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK)
            { Content = new StringContent(r.RequestUri!.AbsolutePath.EndsWith("/Items") ? """{"Items":[{"Id":"J","Name":"J","Type":"Audio","Artists":["Artist"],"Album":"Album","RunTimeTicks":2000000000}],"TotalRecordCount":1}""" : "{}") });
    }

    [Fact]
    public void Listening_that_could_not_be_written_is_taken_when_it_is_sent_again()
    {
        var store = new ListenLogStore(new DataPaths(dir)); var s = Dad();
        store.Start(s);
        var play = new ListenEvent("e1", ListenKind.Play, 1, "p", "Song", "Artist");
        using (new FileStream(Path.Combine(dir, "listen", "dad.jsonl"), FileMode.Open, FileAccess.ReadWrite, FileShare.None))
            Assert.ThrowsAny<IOException>(() => store.Append(s, [play]));
        Assert.Equal(1, store.Append(s, [play]));
        Assert.Equal("e1", Assert.Single(new ListenLogStore(new DataPaths(dir)).Read(s)).Id);
    }
}
