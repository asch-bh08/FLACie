using System.Net;
using System.Net.Http.Headers;
using FLACie.Server;
using Microsoft.AspNetCore.Http;
using Xunit;

namespace FLACie.Tests;

// a link's first 256 KB fetched as soon as the link is known, so the tap's first read comes from memory (9 Dec)
public class StreamHeadTests
{
    sealed class Video(byte[] data) : HttpMessageHandler
    {
        public int FromZero;
        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage req, CancellationToken ct)
        {
            var r = req.Headers.Range!.Ranges.First();
            if (r.From == 0) Interlocked.Increment(ref FromZero);
            await Task.Delay(30, ct);
            var b = Math.Min(r.To!.Value, data.Length - 1);
            var res = new HttpResponseMessage(HttpStatusCode.PartialContent) { Content = new ByteArrayContent(data[(int)r.From!.Value..(int)(b + 1)]) };
            res.Content.Headers.ContentRange = new ContentRangeHeaderValue(r.From.Value, b, data.Length);
            res.Content.Headers.ContentType = new MediaTypeHeaderValue("audio/mp4");
            return res;
        }
    }

    [Fact]
    public async Task A_warmed_link_starts_from_memory_and_the_whole_song_still_comes()
    {
        var data = Enumerable.Range(0, 700_000).Select(i => (byte)(i * 7)).ToArray();
        var v = new Video(data); var http = new HttpClient(v);
        var link = new StreamLinks.Link("https://rr.test/videoplayback?id=warm1", "youtube", "AAC", 131, 40, 0);
        StreamLinks.Warm(http, link);
        await Task.Delay(200);
        var ctx = new DefaultHttpContext(); var body = new MemoryStream(); ctx.Response.Body = body;
        var code = await StreamLinks.Proxy(http, link, "bytes=0-", ctx.Response, default);
        Assert.Equal(206, code);
        Assert.Equal(1, v.FromZero);   // the warm read only
        Assert.Equal(data, body.ToArray());
        Assert.Equal($"bytes 0-{data.Length - 1}/{data.Length}", ctx.Response.Headers.ContentRange.ToString());
    }

    [Fact]
    public async Task A_seek_past_the_start_reads_from_the_link_as_before()
    {
        var data = Enumerable.Range(0, 400_000).Select(i => (byte)i).ToArray();
        var v = new Video(data); var http = new HttpClient(v);
        var link = new StreamLinks.Link("https://rr.test/videoplayback?id=warm2", "youtube", "AAC", 131, 40, data.Length);
        StreamLinks.Warm(http, link);
        var ctx = new DefaultHttpContext(); var body = new MemoryStream(); ctx.Response.Body = body;
        await StreamLinks.Proxy(http, link, "bytes=300000-", ctx.Response, default);
        Assert.Equal(data[300000..], body.ToArray());
    }
}
