using System.Net;
using System.Text;
using FLACie.Core;
using Xunit;

namespace FLACie.Tests;

/// <summary>13 Dec: 46 upgrades failed at "tags could not be copied" / "could not be moved aside" and nothing said why; the helper's own reason is kept.</summary>
public class FileMoverReasonTests
{
    sealed class Reply(HttpStatusCode code, string body) : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct) =>
            Task.FromResult(new HttpResponseMessage(code) { Content = new StringContent(body, Encoding.UTF8, "application/json") });
    }

    sealed class Throws : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct) => throw new HttpRequestException("connection refused");
    }

    static FileMoverClient Client(HttpMessageHandler h) => new(new HttpClient(h), "http://mover.test", "k");

    [Fact]
    public async Task A_refused_tag_carry_keeps_the_helpers_reason()
    {
        var fm = Client(new Reply(HttpStatusCode.BadRequest, """{"error":"ffmpeg: Invalid data found"}"""));
        Assert.False(await fm.CarryTagsAsync("a.mp3", "a.flac"));
        Assert.Contains("400", fm.LastError);
        Assert.Contains("ffmpeg: Invalid data found", fm.LastError);
    }

    [Fact]
    public async Task A_refused_retire_keeps_the_helpers_reason()
    {
        var fm = Client(new Reply(HttpStatusCode.NotFound, """{"error":"not found: music/x.mp3"}"""));
        Assert.False(await fm.RetireAsync("music/x.mp3"));
        Assert.Contains("not found: music/x.mp3", fm.LastError);
    }

    [Fact]
    public async Task An_unreachable_helper_says_so()
    {
        var fm = Client(new Throws());
        Assert.False(await fm.CarryTagsAsync("a.mp3", "a.flac"));
        Assert.Contains("connection refused", fm.LastError);
    }

    [Fact]
    public async Task Success_clears_the_last_reason()
    {
        var h = new Reply(HttpStatusCode.OK, """{"ok":true}""");
        var fm = Client(h);
        Assert.True(await fm.RetireAsync("music/x.mp3"));
        Assert.Null(fm.LastError);
    }
}
