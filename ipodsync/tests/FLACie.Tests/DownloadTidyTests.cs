using System.Collections.Concurrent;
using System.Net;
using System.Text;
using System.Text.Json.Nodes;
using FLACie.Core;
using FLACie.Server;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging.Abstractions;
using Xunit;

namespace FLACie.Tests;

// 3s4, the back end sweep. A song is fetched once however many ways ask for it, a whole list goes a few at a time, a tap goes before the list, and
// nothing is left behind in slskd. The network is a stand-in: Soulseek keeps its searches and transfers in lists, so what stays behind can be seen.
[Collection("Slskd statics")]
public class DownloadTidyTests : IDisposable
{
    readonly string dir = Directory.CreateTempSubdirectory("flacie-tidy").FullName;
    readonly int tapGap = SearchPace.TapGapMs;
    public DownloadTidyTests() => SearchPace.TapGapMs = 0;
    readonly List<YouTube> nets = [];
    // (whatever a test left at YouTube is let go: its three places are shared, and one test that failed took the next three with it, 23 Dec)
    public void Dispose() { foreach (var n in nets) n.Go.Release(1000); SearchPace.TapGapMs = tapGap; try { Directory.Delete(dir, true); } catch (Exception) { } }

    static HttpResponseMessage Json(string body, HttpStatusCode code = HttpStatusCode.OK) => new(code) { Content = new StringContent(body, Encoding.UTF8, "application/json") };
    static string Quoted(string s) => JsonValue.Create(s)!.ToJsonString();
    static async Task Until(Func<bool> ok, string what) { for (var i = 0; i < 1000; i++) { if (ok()) return; await Task.Delay(10); } Assert.Fail("never: " + what); }

    /// <summary>YouTube behind the file mover: each song waits until it is let go.</summary>
    sealed class YouTube : HttpMessageHandler
    {
        public readonly ConcurrentQueue<string> Asked = new();
        public readonly SemaphoreSlim Go = new(0);
        public int Now;
        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage r, CancellationToken ct)
        {
            var path = r.RequestUri!.AbsolutePath;
            if (path == "/health") return Json("""{"ok":true,"routes":["move","retire"]}""");
            if (path != "/ytdl") return Json("{}", HttpStatusCode.NotFound);
            Asked.Enqueue(JsonNode.Parse(await r.Content!.ReadAsStringAsync(ct))!["title"]!.GetValue<string>());
            Interlocked.Increment(ref Now);
            try { await Go.WaitAsync(ct); } finally { Interlocked.Decrement(ref Now); }
            return Json("""{"ok":true,"ext":"m4a","durationSec":200}""");
        }
    }
    sealed class Factory(HttpMessageHandler h) : IHttpClientFactory { public HttpClient CreateClient(string name) => new(h, false); }

    (DownloadManager M, UserSession S) Rig(HttpMessageHandler net)
    {
        if (net is YouTube y) nets.Add(y);
        var m = new DownloadManager(new Factory(net), new WebCatalog(new HttpClient(net, false)), new DownloadLog(new DataPaths(dir)), new JellyfinClient(new HttpClient(net, false), "dev"), new DownloadDigest((_, _) => { }));
        var s = new UserSession("nas", null, null) { Id = "u1" };
        new DownloadServices("", "", "", $"http://fm{Guid.NewGuid():N}.test", "k", "", "", "", new OpenSourceSettings(false, false, false, "", [], Ytdl: true)).WriteTo(s.Profile);
        return (m, s);
    }
    static CatalogSong Song(string title) => new("Artist", title, "", null, 200_000, 0, 0);
    static int Waiting(DownloadManager m, UserSession s) => m.JobsOf(s).Count(j => j.Message == "Waiting for its turn…");

    /// <summary>YouTube has the song, the music disk has no room for it.</summary>
    sealed class FullDisk(string said) : HttpMessageHandler
    {
        public int Asked;
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage r, CancellationToken ct)
        {
            var path = r.RequestUri!.AbsolutePath; if (path == "/ytdl") Interlocked.Increment(ref Asked);
            return Task.FromResult(path == "/health" ? Json("""{"ok":true,"routes":["move","retire"]}""") : path == "/ytdl" ? Json($"{{\"error\":{Quoted(said)}}}", (HttpStatusCode)507) : Json("{}", HttpStatusCode.NotFound));
        }
    }

    [Theory]
    [InlineData("no space left on the music disk")]
    [InlineData("ERROR: unable to write data: [Errno 28] No space left on device")]
    public async Task A_full_disk_is_said_and_asked_once(string said)
    {
        var net = new FullDisk(said); var (m, s) = Rig(net);
        var got = await m.FetchAsync(s, "Import", "Artist", "No room", "", null, 200_000);
        Assert.False(got.Ok);
        Assert.Equal(DownloadWords.DiskFull, m.JobsOf(s).Single().Message);
        Assert.Equal(1, net.Asked);
    }

    [Fact]
    public async Task Asked_for_twice_it_is_fetched_once()
    {
        var net = new YouTube(); var (m, s) = Rig(net);
        m.Song(s, Song("Twice")); m.Song(s, Song("Twice"));                            // a double tap, or the web and the phone together
        var ahead = m.FetchAsync(s, "Import", "Artist", "Twice", "", null, 200_000);   // and an import that has it too
        Assert.Single(m.JobsOf(s));
        net.Go.Release(10);
        Assert.True((await ahead).Ok);
        Assert.Single(net.Asked);
    }

    [Fact]
    public async Task A_Hi_Res_copy_asked_for_by_hand_is_its_own_download()
    {
        var net = new YouTube(); var (m, s) = Rig(net);
        m.Song(s, Song("Both")); m.Song(s, Song("Both"), hiRes: true, fallbackToNormal: false);
        Assert.Equal(2, m.JobsOf(s).Count);
        net.Go.Release(10);
        await Until(() => m.JobsOf(s).All(j => j.Finished), "both over");
    }

    [Fact]
    public async Task A_list_goes_three_at_a_time_and_a_tap_goes_before_it()
    {
        var net = new YouTube(); var (m, s) = Rig(net);
        for (var i = 1; i <= 12; i++) m.Song(s, Song($"List {i}"), kind: "Playlist");
        await Until(() => net.Now == 2 && Waiting(m, s) == 9, "three running (two at YouTube, one place kept free), nine waiting");
        Assert.Equal(12, m.JobsOf(s).Count);                 // all are shown at once
        // tapped: it is on the list, and does not wait for it. (One that still waits: the twelve start in no fixed order, so "List 12" was now and then under way already)
        var tapped = m.JobsOf(s).First(j => j.Message == DownloadManager.WaitingTurn).Title.Split(" · ")[0];
        m.Song(s, Song(tapped));
        await Until(() => Waiting(m, s) == 8 && net.Now == 3, "the tapped song started");   // really asked for, though the list holds every place it may
        Assert.Equal(12, m.JobsOf(s).Count);
        net.Go.Release(100);
        await Until(() => m.JobsOf(s).All(j => j.Finished), "the list done");
        Assert.All(m.JobsOf(s), j => Assert.Equal(DownloadStage.Done, j.Stage));
        Assert.Equal(12, net.Asked.Count);
        Assert.Equal(12, net.Asked.Distinct().Count());
        Assert.Equal(tapped, net.Asked.ElementAt(2));
    }

    [Fact]
    public async Task One_of_two_giving_up_does_not_stop_the_other()
    {
        var net = new YouTube(); var (m, s) = Rig(net);
        using var stop = new CancellationTokenSource();
        var import = m.FetchAsync(s, "Import", "Artist", "Shared", "", null, 200_000, stop.Token);
        m.Song(s, Song("Shared"));
        await Until(() => net.Now == 1, "it started");
        stop.Cancel();
        Assert.Equal("Cancelled", (await import.WaitAsync(TimeSpan.FromSeconds(5))).Message);
        net.Go.Release();
        var job = Assert.Single(m.JobsOf(s));
        await Until(() => job.Finished, "the tapped song");
        Assert.Equal(DownloadStage.Done, job.Stage);
    }

    [Fact]
    public async Task With_nobody_left_who_wants_it_a_fetch_stops_and_can_be_asked_for_again()
    {
        var net = new YouTube(); var (m, s) = Rig(net);
        using var stop = new CancellationTokenSource();
        var alone = m.FetchAsync(s, "Import", "Artist", "Alone", "", null, 200_000, stop.Token);
        await Until(() => net.Now == 1, "it started");
        stop.Cancel();
        Assert.Equal("Cancelled", (await alone.WaitAsync(TimeSpan.FromSeconds(5))).Message);
        await Until(() => net.Now == 0, "it stopped");
        net.Go.Release();
        Assert.True((await m.FetchAsync(s, "Import", "Artist", "Alone", "", null, 200_000).WaitAsync(TimeSpan.FromSeconds(5))).Ok);
    }

    // ---- an import ----

    [Fact]
    public async Task Stop_stops_an_import_that_a_second_sign_in_picked_up_too()
    {
        var net = new YouTube(); var (m, s) = Rig(net);
        await s.LoadAsync(new JellyfinClient(new HttpClient(net, false), "dev"));
        var paths = new DataPaths(dir);
        var states = new UserStateStore(paths, new EphemeralDataProtectionProvider());
        var act = new ActivityLog();
        var notify = new Notifier(paths, new Factory(net), new EphemeralDataProtectionProvider(), new ConfigurationBuilder().Build(), NullLogger<Notifier>.Instance, act);
        var imports = new ImportManager(m, states, new StorageGuard(states), new JellyfinClient(new HttpClient(net, false), "dev"), NullLogger<ImportManager>.Instance, notify, act);
        var job = imports.StartLists(s, "Mine", [new ImportedPlaylist("Mine", [new ImportedTrack("Artist", "One"), new ImportedTrack("Artist", "Two")])]);
        await Until(() => net.Now == 2, "both songs on their way");
        imports.Resume(s);
        imports.Cancel(s, job.Id);
        await Until(() => net.Now == 0, "the import stopped");
        Assert.Equal("cancelled", job.State);
        Assert.Equal(0, job.Failed);
    }

    [Fact]
    public async Task A_playlist_deleted_while_its_import_runs_is_not_made_again_until_it_is_tried_again()
    {
        var net = new YouTube(); var (m, s) = Rig(net);
        await s.LoadAsync(new JellyfinClient(new HttpClient(net, false), "dev"));
        var paths = new DataPaths(dir); var states = new UserStateStore(paths, new EphemeralDataProtectionProvider()); var act = new ActivityLog();
        var notify = new Notifier(paths, new Factory(net), new EphemeralDataProtectionProvider(), new ConfigurationBuilder().Build(), NullLogger<Notifier>.Instance, act);
        var imports = new ImportManager(m, states, new StorageGuard(states), new JellyfinClient(new HttpClient(net, false), "dev"), NullLogger<ImportManager>.Instance, notify, act);
        var job = imports.StartLists(s, "Mine", [new ImportedPlaylist("Mine", [.. Enumerable.Range(1, 5).Select(i => new ImportedTrack("Artist", "Song " + i))])]);
        await Until(() => net.Now > 0, "songs on their way");
        s.DeletePlaylist(s.Playlists.Single(p => p.Name == "Mine").Id);
        net.Go.Release(20);
        await Until(() => job.State == "done", "the import ended");
        Assert.DoesNotContain(s.Playlists, p => p.Name == "Mine");
        Assert.Contains(job.Lists[0].Items, i => i.Message == "Its playlist was deleted");
        Assert.Empty(ImportManager.Sweep(s, job.Lists[0]).Again);   // nor by the sweep, every six hours
        imports.Retry(s, job.Id); net.Go.Release(20);
        await Until(() => job.State == "done", "tried again");
        Assert.Contains(s.Playlists, p => p.Name == "Mine");
    }

    [Fact]
    public void A_song_asked_for_from_Lidarr_goes_in_its_playlist_once_it_is_here()
    {
        var s = new UserSession("local", null, null); var list = new ImportList { Name = "Mine", PlaylistId = s.CreatePlaylist("Mine").Id, Items = [new ImportItem { Artist = "Artist", Title = "Late", State = "requested" }] };
        Assert.Empty(ImportManager.Sweep(s, list).Again);
        s.AddDownloaded([new Track("/m/late.flac", "Late", "Artist", "A", "Artist", 1, 1, 200_000, 2000, null, 0, TrackSource.Nas)]);
        Assert.Equal("Late", Assert.Single(ImportManager.Sweep(s, list).Again).Title);
    }

    // ---- Soulseek ----

    /// <summary>A slskd with its lists. Every search finds [Files]; a transfer stays at nought until [Deliver].</summary>
    sealed class Slskd : HttpMessageHandler
    {
        public readonly ConcurrentDictionary<string, string> Searches = new();
        public readonly ConcurrentDictionary<string, string> Transfers = new();   // id -> file name
        public readonly ConcurrentQueue<string> Texts = new();
        public Func<string, string[]> Files = _ => [];
        public Func<string, bool> Refuse = _ => false;
        public string[] Tracklist = [];
        public bool Answers = true, Deliver;
        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage r, CancellationToken ct)
        {
            var p = r.RequestUri!.AbsolutePath; var id = p[(p.LastIndexOf('/') + 1)..];
            var body = r.Content is null ? "" : await r.Content.ReadAsStringAsync(CancellationToken.None);
            if (p == "/move") return Json("""{"ok":true}""");
            if (r.RequestUri.Host == "api.deezer.com" && p.EndsWith("/tracks"))
                return Json("{\"data\":[" + string.Join(",", Tracklist.Select((t, i) => $"{{\"id\":{i + 1},\"title\":{Quoted(t)},\"duration\":200,\"track_position\":{i + 1},\"disk_number\":1,\"artist\":{{\"name\":\"Artist\"}}}}")) + "]}");
            if (p == "/api/v0/searches")
            {
                var j = JsonNode.Parse(body)!; var text = j["searchText"]!.GetValue<string>();
                Texts.Enqueue(text);
                if (Refuse(text)) return Json("{}", HttpStatusCode.InternalServerError);
                Searches[j["id"]!.GetValue<string>()] = text;
                return Json("{}");
            }
            if (p.StartsWith("/api/v0/searches/"))
            {
                if (r.Method == HttpMethod.Delete) { Searches.TryRemove(id, out _); return Json("{}"); }
                var files = string.Join(",", (Searches.TryGetValue(id, out var t) ? Files(t) : []).Select(f => $"{{\"filename\":{Quoted(f)},\"size\":30000000,\"length\":200}}"));
                return Json($"{{\"isComplete\":{(Answers ? "true" : "false")},\"responseCount\":0,\"responses\":[{{\"username\":\"peer\",\"hasFreeUploadSlot\":true,\"files\":[{files}]}}]}}");
            }
            if (p.StartsWith("/api/v0/transfers/downloads/"))
            {
                if (r.Method == HttpMethod.Post) { foreach (var f in JsonNode.Parse(body)!.AsArray()) Transfers[Guid.NewGuid().ToString("N")] = f!["filename"]!.GetValue<string>(); return Json("{}"); }
                if (r.Method == HttpMethod.Delete) { Transfers.TryRemove(id, out _); return Json("{}"); }
                var fs = string.Join(",", Transfers.Select(t => $"{{\"id\":\"{t.Key}\",\"filename\":{Quoted(t.Value)},\"bytesTransferred\":0,\"state\":\"{(Deliver ? "Completed, Succeeded" : "Queued")}\"}}"));
                return Json("{\"directories\":[{\"files\":[" + fs + "]}]}");
            }
            return Json("{}", HttpStatusCode.NotFound);
        }
    }

    static DownloadCoordinator Coordinator(HttpMessageHandler net) => new(new HttpClient(net, false), new WebCatalog(new HttpClient(net, false)),
        new DownloadServices("http://slskd.test", "k", "downloads", "http://fm.test", "k", "", "", "", new OpenSourceSettings(false, false, false, "", [])));

    [Fact]
    public async Task A_search_nobody_needs_any_more_is_taken_off_slskd()
    {
        var net = new Slskd { Answers = false };
        using var stop = new CancellationTokenSource();
        var t = new SlskdClient(new HttpClient(net), "http://slskd.test", "k").SearchAsync("artist song", ct: stop.Token);
        await Until(() => net.Searches.Count == 1, "the search started");
        stop.Cancel();
        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => t);
        await Until(() => net.Searches.IsEmpty, "the search taken off");
    }

    [Fact]
    public async Task A_transfer_stopped_in_its_first_second_is_taken_off_slskd()
    {
        var net = new Slskd { Files = _ => [@"music\Artist\Song.flac"] };
        using var stop = new CancellationTokenSource();
        var t = Coordinator(net).DownloadAsync("Artist", "Song", "", null, 200_000, _ => { }, stop.Token);
        await Until(() => net.Transfers.Count == 1, "the transfer started");
        stop.Cancel();
        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => t);
        await Until(() => net.Transfers.IsEmpty, "the transfer taken off");
    }

    [Fact]
    public async Task An_album_is_searched_without_its_edition_and_one_failed_song_does_not_lose_the_others()
    {
        var net = new Slskd { Deliver = true, Tracklist = ["Alpha", "Beta", "Gamma"], Refuse = t => t.Contains("Beta") };
        net.Files = t => t.Contains("Alpha") ? [@"music\Artist\Alpha.flac"] : t.Contains("Gamma") ? [@"music\Artist\Gamma.flac"] : [];
        DownloadStatus? last = null;
        await Coordinator(net).DownloadAlbumAsync(new CatalogAlbum(1, "Artist", "Record (Deluxe Edition) [2011]", null, 3, "2011"), st => last = st);
        Assert.Equal("artist Record", net.Texts.First());
        Assert.Equal(DownloadStage.Done, last!.Stage);
        Assert.Equal(["Alpha", "Gamma"], last.NewTracks!.Select(t => t.Title));
    }
}
