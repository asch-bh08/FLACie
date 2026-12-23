using System.Net;
using System.Text;
using System.Text.Json;
using FLACie.Core;
using FLACie.Server;
using Xunit;

namespace FLACie.Tests;

/// <summary>3s4: the back end when things go wrong: very long and odd names, a disk that takes nothing more, a restart in the middle, two at the same time.</summary>
public class BackEndHardCasesTests : IDisposable
{
    readonly string dir = Directory.CreateTempSubdirectory("flacie-hard").FullName;
    public void Dispose() { try { Directory.Delete(dir, true); } catch (Exception) { } }

    static readonly string LongJapanese = string.Concat(Enumerable.Repeat("夜明けの歌", 30));   // 150 letters, 450 bytes

    [Fact]
    public void A_name_every_disk_takes_comes_out_of_any_song()
    {
        foreach (var title in new[] { LongJapanese, new string('x', 400), string.Concat(Enumerable.Repeat("🎧", 90)), "a\nb\tc\0d", "He said \"no\": <why>?", "dots. . ." })
            foreach (var tail in new[] { "", " [Hi-Res]" })
            {
                var name = FileNames.Song("Artist", title, tail) + ".flac";
                Assert.InRange(Encoding.UTF8.GetByteCount(name), 1, 255);
                Assert.DoesNotContain('\uFFFD', name);
                Assert.EndsWith(tail + ".flac", name);
                File.WriteAllText(Path.Combine(dir, name), "");   // the disk itself agrees
                Assert.DoesNotContain(name, c => char.IsControl(c) || "\\/:*?\"<>|".Contains(c));
            }
        // two long titles that start the same are two files, and the same one is always the same file
        Assert.NotEqual(FileNames.Song("A", LongJapanese + "一"), FileNames.Song("A", LongJapanese + "二"));
        Assert.Equal(FileNames.Song("A", LongJapanese), FileNames.Song("A", LongJapanese));
        // a name that fits is left as it was
        Assert.Equal("AC_DC - Back in Black [Hi-Res]", FileNames.Song("AC/DC", "Back in Black", " [Hi-Res]"));
    }

    sealed class YouTube : HttpMessageHandler
    {
        public string? To;
        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage r, CancellationToken ct)
        {
            if (!r.RequestUri!.AbsolutePath.EndsWith("/ytdl")) return new(HttpStatusCode.NotFound) { Content = new StringContent("{}") };
            To = JsonDocument.Parse(await r.Content!.ReadAsStringAsync(ct)).RootElement.GetProperty("to").GetString();
            return new(HttpStatusCode.OK) { Content = new StringContent("""{"ok":true,"ext":"m4a","durationSec":200}""") };
        }
    }
    sealed class Factory(HttpMessageHandler h) : IHttpClientFactory { public HttpClient CreateClient(string name) => new(h, false); }

    [Fact]
    public async Task A_song_with_a_very_long_title_is_filed_under_a_name_the_disk_takes()
    {
        var net = new YouTube();
        var m = new DownloadManager(new Factory(net), new WebCatalog(new HttpClient(net, false)), new DownloadLog(new DataPaths(dir)), new JellyfinClient(new HttpClient(net, false), "dev"), new DownloadDigest((_, _) => { }));
        var s = new UserSession("nas", null, null) { Id = "u1" };
        new DownloadServices("", "", "", $"http://fm{Guid.NewGuid():N}.test", "k", "", "", "", new OpenSourceSettings(false, false, false, "", [], Ytdl: true)).WriteTo(s.Profile);
        Assert.True((await m.FetchAsync(s, "Import", LongJapanese, LongJapanese, "", null, 200_000)).Ok);
        Assert.NotNull(net.To);
        Assert.All(net.To!.Split('/'), part => Assert.InRange(Encoding.UTF8.GetByteCount(part + ".m4a"), 1, 255));
    }

    [Fact]
    public void The_zip_of_a_playlist_with_any_name_has_a_header_browsers_read()
    {
        foreach (var name in new[] { LongJapanese, "Été à \"Paris\"", "line\r\nX-Other: 1", "80s - 90s rally" })
        {
            var h = SaveLinks.Attachment(name);
            Assert.DoesNotContain(h, c => c is < ' ' or > '~');
            var read = System.Net.Http.Headers.ContentDispositionHeaderValue.Parse(h);
            Assert.Equal("attachment", read.DispositionType);
            Assert.Equal(SaveLinks.ZipName(name), read.FileNameStar);
            Assert.InRange(Encoding.UTF8.GetByteCount(read.FileNameStar!), 1, 255);
        }
        var song = new Track("/p", LongJapanese, "Artist", "", "Artist", 0, 0, 1000, 0, null, 0, TrackSource.Jellyfin, FilePath: "x.flac", JellyfinId: "i");
        Assert.InRange(Encoding.UTF8.GetByteCount(SaveLinks.EntryName(1, 9, song)), 1, 255);
    }

    static DownloadRecord Rec(string title) => new() { Id = title, UserId = "u1", Title = title, Artist = "A", Outcome = "done", StartedAt = DateTime.UtcNow, FinishedAt = DateTime.UtcNow };

    [Fact]
    public void A_restart_in_the_middle_of_a_line_costs_only_that_line()
    {
        new DownloadLog(new DataPaths(dir)).Add(Rec("first"));
        var file = Directory.GetFiles(Path.Combine(dir, "downloads"), "*.jsonl").Single();
        File.AppendAllText(file, "{\"Id\":\"cut\",\"UserId\":\"u1\",\"Ti");   // the server was stopped here
        new DownloadLog(new DataPaths(dir)).Add(Rec("after"));
        Assert.Equal(["after", "first"], new DownloadLog(new DataPaths(dir)).For("u1").Select(r => r.Title));
    }

    [Fact]
    public async Task A_disk_that_takes_no_cover_leaves_no_half_files_behind()
    {
        var art = Path.Combine(dir, "art");
        var store = new CoverStore(art) { Space = () => (0, 1L << 40) };
        var key = "k";
        Directory.CreateDirectory(Path.Combine(art, CoverStore.Name(key) + "." + CoverStore.Row + ".jpg"));   // the swap into place fails, as on a full disk
        var e = await Record.ExceptionAsync(() => store.SaveAsync(key, CoverStore.Row, new byte[5000], "image/jpeg"));
        Assert.True(e is IOException or UnauthorizedAccessException, e?.ToString());
        Assert.Empty(Directory.GetFiles(art));
    }

    [Fact]
    public void Stations_that_cannot_be_written_are_still_there_and_come_back_with_the_next_write()
    {
        var file = Path.Combine(dir, "stations.json");
        Directory.CreateDirectory(file + ".tmp");   // something in the way of the one fixed name it used to write to
        List<RadioStations.Station> one = JsonSerializer.Deserialize<List<RadioStations.Station>>("""[{"Id":"a","Name":"A Radio","Lists":2,"Songs":[]}]""")!;
        var c = new StationCache(file); var now = DateTime.UtcNow;
        c.Put("a", one, now);
        Assert.NotNull(c.Get("a", now).List);
        Assert.NotNull(new StationCache(file).Get("a", now).List);
    }
}
