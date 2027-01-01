using System.Net;
using FLACie.Server;
using Microsoft.AspNetCore.Http;
using Xunit;

namespace FLACie.Tests;

public class TapToEarTests
{
    static StreamLinks.Link L(string url = "https://yt/a") => new(url, "youtube", "AAC", 130, 200, 1000);

    [Fact]
    public async Task Link_is_kept_five_minutes_then_found_again()
    {
        var t = DateTime.UtcNow; var calls = 0;
        var links = new StreamLinks(() => t);
        Task<StreamLinks.Link?> Find(CancellationToken _) { calls++; return Task.FromResult<StreamLinks.Link?>(L()); }
        await links.Get("u", "Sia", "Chandelier", "", Find, default);
        await links.Get("u", "SIA", "chandelier ", "", Find, default);
        Assert.Equal(1, calls);
        t += TimeSpan.FromMinutes(6);
        await links.Get("u", "Sia", "Chandelier", "", Find, default);
        Assert.Equal(2, calls);
    }

    [Fact]
    public async Task Slow_resolve_gives_null_within_the_budget()
    {
        var links = new StreamLinks();
        var sw = System.Diagnostics.Stopwatch.StartNew();
        var l = await links.Get("u", "a", "b", "", async ct => { await Task.Delay(10_000, ct); return L(); }, default);
        Assert.Null(l);
        Assert.True(sw.Elapsed < StreamLinks.Budget + TimeSpan.FromSeconds(1));
    }

    [Fact]
    public async Task Failing_resolve_and_hls_both_fall_back()
    {
        var links = new StreamLinks();
        Assert.Null(await links.Get("u", "a", "b", "", _ => throw new HttpRequestException("down"), default));
        // (HLS links are served since 9 Dec: HlsFile)
        Assert.NotNull(await links.Get("u", "a", "c", "", _ => Task.FromResult<StreamLinks.Link?>(L() with { Hls = true }), default));
        Assert.Null(await links.Get("u", "a", "d", "", _ => Task.FromResult<StreamLinks.Link?>(null), default));
    }

    [Fact]
    public async Task Forget_makes_the_next_ask_resolve_again()
    {
        var calls = 0; var links = new StreamLinks();
        Task<StreamLinks.Link?> Find(CancellationToken _) { calls++; return Task.FromResult<StreamLinks.Link?>(L()); }
        await links.Get("u", "a", "b", "", Find, default);
        links.Forget("u", "a", "b", "");
        await links.Get("u", "a", "b", "", Find, default);
        Assert.Equal(2, calls);
    }

    [Fact]
    public void Parse_reads_the_helpers_answer()
    {
        var l = StreamLinks.Parse("""{"streamUrl":"https://x","source":"youtube","format":"AAC","container":"m4a","bitrate":130,"durationSec":216,"bytes":3456}""")!;
        Assert.Equal(("https://x", "AAC", 130, 216, 3456L), (l.StreamUrl, l.Format, l.Bitrate, l.DurationSec, l.Bytes));
        Assert.True(StreamLinks.Parse("""{"streamUrl":"https://x","container":"hls","format":"AAC"}""")!.Hls);
    }

    /// <summary>Behaves as googlevideo does (9 Dec, measured): 403 for no Range or an open one, 206 for a closed range.</summary>
    sealed class YouTube(byte[] data, bool stale = false) : HttpMessageHandler
    {
        public readonly List<string> Asked = [];
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage r, CancellationToken ct)
        {
            var range = r.Headers.TryGetValues("Range", out var v) ? v.Single() : "";
            Asked.Add(range);
            var m = System.Text.RegularExpressions.Regex.Match(range, @"^bytes=(\d+)-(\d+)$");
            if (stale || !m.Success) return Task.FromResult(new HttpResponseMessage(HttpStatusCode.Forbidden));
            long a = long.Parse(m.Groups[1].Value), b = Math.Min(long.Parse(m.Groups[2].Value), data.Length - 1);
            var res = new HttpResponseMessage(HttpStatusCode.PartialContent) { Content = new ByteArrayContent(data[(int)a..(int)(b + 1)]) };
            res.Content.Headers.ContentType = new("audio/mp4");
            res.Content.Headers.ContentRange = new(a, b, data.Length);
            return Task.FromResult(res);
        }
    }

    static byte[] Song(int n) { var d = new byte[n]; new Random(5).NextBytes(d); return d; }

    static async Task<(int Code, DefaultHttpContext Ctx, byte[] Body)> Run(YouTube yt, string? range, long knownBytes)
    {
        var ctx = new DefaultHttpContext(); var body = new MemoryStream(); ctx.Response.Body = body;
        var code = await StreamLinks.Proxy(new HttpClient(yt), L() with { Bytes = knownBytes }, range, ctx.Response, default);
        return (code, ctx, body.ToArray());
    }

    [Theory]
    [InlineData(0)]
    [InlineData(2_500_000)]   // the helper said the size, or it's read from the first chunk's Content-Range
    public async Task Open_range_from_a_browser_gets_the_whole_song_in_closed_chunks(long known)
    {
        var data = Song(2_500_000); var yt = new YouTube(data);
        var (code, ctx, body) = await Run(yt, "bytes=0-", known);
        Assert.Equal(206, code);
        Assert.Equal($"bytes 0-{data.Length - 1}/{data.Length}", ctx.Response.Headers["Content-Range"].ToString());
        Assert.Equal(data, body);
        Assert.All(yt.Asked, r => Assert.Matches(@"^bytes=\d+-\d+$", r));
        Assert.Equal($"bytes=0-{StreamLinks.FirstChunk - 1}", yt.Asked[0]);
    }

    [Fact]
    public async Task No_range_gets_200_and_everything()
    {
        var data = Song(1_500_000);
        var (code, ctx, body) = await Run(new YouTube(data), null, 0);
        Assert.Equal(200, code);
        Assert.Equal(data.Length, ctx.Response.ContentLength);
        FLACie.Core.StreamFacts? said = null;   // a 200 s song of 1.5 MB, whatever rate the finder named
        await StreamLinks.Proxy(new HttpClient(new YouTube(data)), L() with { Bytes = 0 }, "bytes=5-9", new DefaultHttpContext { Response = { Body = new MemoryStream() } }.Response, default, f => said = f);
        Assert.Equal(new FLACie.Core.StreamFacts("AAC", 60), said);
        Assert.Equal(data, body);
    }

    [Fact]
    public async Task A_seek_gets_exactly_its_range()
    {
        var data = Song(3_000_000);
        var (code, ctx, body) = await Run(new YouTube(data), "bytes=2000000-2000099", data.Length);
        Assert.Equal(206, code);
        Assert.Equal("bytes 2000000-2000099/3000000", ctx.Response.Headers["Content-Range"].ToString());
        Assert.Equal(data[2_000_000..2_000_100], body);
    }

    [Fact]
    public async Task Proxy_writes_nothing_for_a_stale_link()
    {
        var (code, ctx, body) = await Run(new YouTube(Song(1000), stale: true), "bytes=0-", 0);
        Assert.Equal(403, code);
        Assert.False(ctx.Response.HasStarted);
        Assert.Empty(body);
    }

    [Theory]
    [InlineData("bytes=0-", 0L, null)]
    [InlineData("bytes=10-20", 10L, 20L)]
    [InlineData(null, null, null)]
    [InlineData("bytes=-500", null, null)]
    public void Reads_the_callers_range(string? r, long? a, long? b)
    {
        var p = StreamLinks.ParseRange(r);
        Assert.Equal(a, p?.Start);
        Assert.Equal(b, p?.End);
    }

    [Fact]
    public async Task Fetch_saves_the_start_of_the_stream()
    {
        var data = Song(2_200_000); var path = Path.GetTempFileName();
        try
        {
            Assert.True(await StreamLinks.Fetch(new HttpClient(new YouTube(data)), L(), 1_500_000, path, default));
            Assert.Equal(data[..1_500_000], await File.ReadAllBytesAsync(path));
        }
        finally { File.Delete(path); }
    }
}

public class StreamLabelTests
{
    static FLACie.Core.Track T(string path) => new(path, "Chandelier", "Sia", "", "Sia", 0, 0, 216000, 0, null, 0, FLACie.Core.TrackSource.Cloud);

    /// <summary>5c7: what is sent, never what the finder promised.</summary>
    [Fact]
    public void Names_the_real_stream()
    {
        var t = T("/api/stream?artist=Sia&title=Chandelier&dur=216&src=youtube&fmt=AAC&kbps=131");
        Assert.Equal("", FLACie.Core.StreamLabel.Facts(t, null));
        Assert.Equal("MP3 128 kbps", FLACie.Core.StreamLabel.Facts(t, null, new("MP3", 128)));
        Assert.Equal("AAC", FLACie.Core.StreamLabel.Facts(t, null, new("AAC", 0)));
    }

    [Fact]
    public void A_song_just_downloaded_says_its_own_file_once_that_was_read()
    {
        var t = T("https://mover/file?path=x.flac"); var unread = new FLACie.Core.MediaInfo("flac", "flac", 0, 0, 0, 0, 0, 216000, "x.flac", "");
        Assert.Equal("", FLACie.Core.StreamLabel.Facts(t, unread));
        Assert.Equal("FLAC 2900 kbps", FLACie.Core.StreamLabel.Facts(t, unread with { BitrateKbps = 2900, SampleRateHz = 96000, BitDepth = 24 }));
    }

    [Theory]
    [InlineData("audio/mp4", "AAC", 3_483_000, 216_000, "AAC", 129)]
    [InlineData("audio/mpeg", "AAC", 3_456_000, 216_000, "MP3", 128)]
    [InlineData("application/octet-stream", "AAC", 3_483_000, 0, "AAC", 0)]
    [InlineData("audio/webm", "Opus", 0, 216_000, "OPUS", 0)]
    [InlineData("audio/webm", "AAC", 0, 0, "", 0)]
    [InlineData("audio/wav", "AAC", 1_600_044, 200_000, "WAV", 64)]
    public void Reads_what_an_answer_carries(string type, string promised, long bytes, long ms, string codec, int kbps) =>
        Assert.Equal(new FLACie.Core.StreamFacts(codec, kbps), FLACie.Core.StreamFacts.Of(type, promised, bytes, ms));

    [Fact]
    public async Task Now_playing_hears_what_is_sent_and_when_it_changes()
    {
        var links = new StreamLinks(); FLACie.Core.StreamFacts aac = new("AAC", 129), mp3 = new("MP3", 128);
        var first = links.WhenSending("u", "Sia", "Chandelier", "", null, default); Assert.False(first.IsCompleted);
        links.Sending("u", "sia", "chandelier", "", aac); Assert.Equal(aac, await first.WaitAsync(TimeSpan.FromSeconds(5)));
        var next = links.WhenSending("u", "Sia", "Chandelier", "", aac, default); links.Sending("u", "Sia", "Chandelier", "", aac); Assert.False(next.IsCompleted);
        links.Sending("u", "Sia", "Chandelier", "", mp3); Assert.Equal(mp3, await next.WaitAsync(TimeSpan.FromSeconds(5)));
        using var gone = new CancellationTokenSource(); var left = links.WhenSending("u", "Sia", "Chandelier", "", mp3, gone.Token); gone.Cancel();
        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => left);
    }

    [Fact]
    public void A_row_says_the_format_and_not_where_it_comes_from() => Assert.Equal("Streaming · AAC 131k", FLACie.Core.StreamLabel.Row("/api/stream?artist=Sia&title=Chandelier&dur=216&src=youtube&fmt=AAC&kbps=131"));

    [Fact]
    public void A_download_of_an_unknown_kind_says_nothing_more() => Assert.Equal("", FLACie.Core.StreamLabel.Facts(T("https://mover/file?path=x.flac"), null));
}
