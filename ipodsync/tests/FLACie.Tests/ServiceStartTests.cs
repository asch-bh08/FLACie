using System.Net;
using FLACie.Server;
using Xunit;

namespace FLACie.Tests;

/// <summary>4r7 (27 Dec): what a tap on a service's song waits for. A link is reused for as long as it plays, and the newest rows on screen always get their first bytes ahead.</summary>
public class ServiceStartTests
{
    static readonly DateTime Now = new(2026, 12, 27, 12, 0, 0, DateTimeKind.Utc);
    static long Unix(TimeSpan ahead) => new DateTimeOffset(Now + ahead).ToUnixTimeSeconds();
    static StreamLinks.Link L(string url, bool hls = false) => new(url, "youtube", "AAC", 130, 200, 1000, hls);

    /// <summary>How often the finder was asked for a song tapped again after [later].</summary>
    static async Task<int> Asked(StreamLinks.Link link, TimeSpan later)
    {
        var t = Now; var calls = 0; var links = new StreamLinks(() => t);
        Task<StreamLinks.Link?> Find(CancellationToken _) { calls++; return Task.FromResult<StreamLinks.Link?>(link); }
        await links.Get("u", "Sia", "Chandelier", "", Find, default); t += later;
        await links.Get("u", "Sia", "Chandelier", "", Find, default);
        return calls;
    }

    [Fact]
    public async Task A_link_is_reused_until_shortly_before_it_expires()
    {
        var link = L($"https://x.googlevideo.example/videoplayback?expire={Unix(TimeSpan.FromHours(6))}&id=1");
        Assert.Equal(1, await Asked(link, TimeSpan.FromMinutes(40)));    // the results left standing while something else played
        Assert.Equal(1, await Asked(link, TimeSpan.FromHours(5)));
        Assert.Equal(2, await Asked(link, TimeSpan.FromHours(5.95)));   // too near its end for a whole song
    }

    [Fact]
    public async Task A_signed_link_says_its_end_in_its_policy()
    {
        var policy = Convert.ToBase64String(System.Text.Encoding.UTF8.GetBytes("{\"Statement\":[{\"Resource\":\"*\",\"Condition\":{\"DateLessThan\":{\"AWS:EpochTime\":" + Unix(TimeSpan.FromHours(1)) + "}}}]}")).Replace('+', '-').Replace('=', '_').Replace('/', '~');
        var link = L($"https://cf.example/a.128.mp3?Policy={policy}&Signature=s&Key-Pair-Id=k");
        Assert.Equal(1, await Asked(link, TimeSpan.FromMinutes(30)));
        Assert.Equal(2, await Asked(link, TimeSpan.FromMinutes(55)));
    }

    [Theory]
    [InlineData("https://x/plain")]
    [InlineData("https://x/a?expire=soon")]
    [InlineData("https://x/a?Policy=%%%")]
    public async Task A_link_that_does_not_say_its_end_keeps_its_five_minutes(string url)
    {
        Assert.Equal(1, await Asked(L(url), TimeSpan.FromMinutes(4)));
        Assert.Equal(2, await Asked(L(url), TimeSpan.FromMinutes(6)));
    }

    sealed class Counting : HttpMessageHandler
    {
        public int Asked;
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage r, CancellationToken ct)
        {
            Interlocked.Increment(ref Asked);
            var res = new HttpResponseMessage(HttpStatusCode.PartialContent) { Content = new ByteArrayContent(new byte[100]) };
            res.Content.Headers.ContentRange = new(0, 99, 1000); return Task.FromResult(res);
        }
    }

    [Fact]
    public async Task The_newest_row_gets_its_first_bytes_ahead_however_many_came_before()
    {
        var net = new Counting(); var http = new HttpClient(net); var run = Guid.NewGuid().ToString("N");
        for (var i = 0; i < StreamLinks.MaxHeads + 10; i++) StreamLinks.Warm(http, L($"https://x/{run}/{i}"));
        for (var i = 0; i < 100 && Volatile.Read(ref net.Asked) < StreamLinks.MaxHeads + 10; i++) await Task.Delay(20);
        Assert.Equal(StreamLinks.MaxHeads + 10, net.Asked);
        Assert.True(StreamLinks.HeadsHeld <= StreamLinks.MaxHeads);   // and no more memory than before
    }

    /// <summary>What the browser gets of a song of 300 000 bytes, asked for [range].</summary>
    static async Task<(int Code, Microsoft.AspNetCore.Http.HttpResponse Res, long Bytes)> Sent(StreamLinks.Link link, string range, string? ifRange = null)
    {
        var ctx = new Microsoft.AspNetCore.Http.DefaultHttpContext(); var body = new MemoryStream(); ctx.Response.Body = body;
        if (ifRange is not null) ctx.Request.Headers.IfRange = ifRange;
        var code = await StreamLinks.Proxy(new HttpClient(new Song()), link, range, ctx.Response, default);
        return (code, ctx.Response, body.Length);
    }
    sealed class Song : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage r, CancellationToken ct)
        {
            var m = System.Text.RegularExpressions.Regex.Match(r.Headers.GetValues("Range").Single(), @"(\d+)-(\d+)"); long a = long.Parse(m.Groups[1].Value), b = Math.Min(long.Parse(m.Groups[2].Value), 299_999);
            var res = new HttpResponseMessage(HttpStatusCode.PartialContent) { Content = new ByteArrayContent(new byte[b - a + 1]) };
            res.Content.Headers.ContentRange = new(a, b, 300_000); return Task.FromResult(res);
        }
    }

    [Fact]
    public async Task The_browser_keeps_the_start_it_read_at_the_press_and_a_fresh_link_is_the_same_song()
    {
        var one = await Sent(L("https://x/k1?expire=1") with { Bytes = 300_000 }, "bytes=0-65535"); var tag = one.Res.Headers.ETag.ToString();
        Assert.Equal((206, 65_536L), (one.Code, one.Bytes));
        Assert.StartsWith("\"", tag); Assert.Contains("private", one.Res.Headers.CacheControl.ToString()); Assert.DoesNotContain("no-store", one.Res.Headers.CacheControl.ToString());
        var rest = await Sent(L("https://x/k1?expire=2") with { Bytes = 300_000 }, "bytes=65536-", tag);
        Assert.Equal((206, 234_464L), (rest.Code, rest.Bytes));
    }

    [Fact]
    public async Task A_part_of_another_copy_never_joins_what_the_browser_kept()
    {
        var other = await Sent(L("https://x/k2") with { Bytes = 300_000, Bitrate = 256 }, "bytes=65536-", "\"youtube-AAC-130-200-123\"");
        Assert.Equal((200, 300_000L), (other.Code, other.Bytes));
    }

    sealed class Js : Microsoft.JSInterop.IJSRuntime
    {
        public readonly System.Collections.Concurrent.ConcurrentQueue<string> Told = new();
        public ValueTask<T> InvokeAsync<T>(string id, object?[]? args) => InvokeAsync<T>(id, default, args);
        public ValueTask<T> InvokeAsync<T>(string id, CancellationToken ct, object?[]? args) { Told.Enqueue(id + " " + string.Join(' ', args ?? [])); return default; }
    }

    [Fact]
    public async Task The_first_rows_are_looked_up_before_the_browser_says_what_is_on_the_screen_and_the_page_learns_their_address()
    {
        var js = new Js(); await using var ahead = new FLACie.Server.Components.Shared.StreamAhead(js, "test"); var asked = new System.Collections.Concurrent.ConcurrentQueue<string>();
        ahead.Rows(Enumerable.Range(1, 9).Select(i => ("row" + i, (Func<CancellationToken, Task>)(_ => { asked.Enqueue("row" + i); return Task.FromResult<string?>("/api/stream?title=" + i); }))));
        for (var i = 0; i < 100 && js.Told.Count < 3; i++) await Task.Delay(20);
        Assert.Equal(["row1", "row2", "row3"], asked.Order());
        Assert.Contains("flacie.aheadReady row1 /api/stream?title=1", js.Told);
    }
}
