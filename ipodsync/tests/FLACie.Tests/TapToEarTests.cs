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
        Assert.Null(await links.Get("u", "a", "c", "", _ => Task.FromResult<StreamLinks.Link?>(L() with { Format = "hls" }), default));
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
        Assert.Equal("hls", StreamLinks.Parse("""{"streamUrl":"https://x","container":"hls","format":"AAC"}""")!.Format);
    }

    sealed class Upstream(Func<HttpRequestMessage, HttpResponseMessage> answer) : HttpMessageHandler
    {
        public HttpRequestMessage? Seen;
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage r, CancellationToken ct) { Seen = r; return Task.FromResult(answer(r)); }
    }

    [Fact]
    public async Task Proxy_passes_range_on_and_206_back()
    {
        var up = new Upstream(_ =>
        {
            var m = new HttpResponseMessage(HttpStatusCode.PartialContent) { Content = new ByteArrayContent([1, 2, 3, 4]) };
            m.Content.Headers.ContentType = new("audio/mp4");
            m.Content.Headers.ContentRange = new(10, 13, 100);
            return m;
        });
        var ctx = new DefaultHttpContext(); var body = new MemoryStream(); ctx.Response.Body = body;
        var code = await StreamLinks.Proxy(new HttpClient(up), L(), "bytes=10-13", ctx.Response, default);
        Assert.Equal(206, code);
        Assert.Equal("bytes=10-13", up.Seen!.Headers.GetValues("Range").Single());
        Assert.Equal(206, ctx.Response.StatusCode);
        Assert.Equal("bytes 10-13/100", ctx.Response.Headers["Content-Range"].ToString());
        Assert.Equal("audio/mp4", ctx.Response.ContentType);
        Assert.Equal(new byte[] { 1, 2, 3, 4 }, body.ToArray());
    }

    [Fact]
    public async Task Proxy_writes_nothing_for_a_stale_link()
    {
        var ctx = new DefaultHttpContext(); var body = new MemoryStream(); ctx.Response.Body = body;
        var code = await StreamLinks.Proxy(new HttpClient(new Upstream(_ => new HttpResponseMessage(HttpStatusCode.Forbidden))), L(), null, ctx.Response, default);
        Assert.Equal(403, code);
        Assert.False(ctx.Response.HasStarted);
        Assert.Equal(0, body.Length);
    }
}

public class StreamLabelTests
{
    static FLACie.Core.Track T(string path) => new(path, "Chandelier", "Sia", "", "Sia", 0, 0, 216000, 0, null, 0, FLACie.Core.TrackSource.Cloud);

    [Fact]
    public void Names_the_real_stream() =>
        Assert.Equal("Streaming · YouTube · AAC 131k", FLACie.Core.StreamLabel.Of(T("/api/stream?artist=Sia&title=Chandelier&dur=216&src=youtube&fmt=AAC&kbps=131")));

    [Fact]
    public void A_download_is_plain_streaming() => Assert.Equal("Streaming", FLACie.Core.StreamLabel.Of(T("https://mover/file?path=x.flac")));
}
