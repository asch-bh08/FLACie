using System.Net;
using FLACie.Core;
using FLACie.Server;
using Microsoft.Extensions.Logging.Abstractions;
using Xunit;

namespace FLACie.Tests;

/// <summary>Lining a stream up with the downloaded file reads part of the stream into a temporary file: a stream that breaks off must not leave it behind.</summary>
public class AlignTempFileTests
{
    sealed class Net : HttpMessageHandler
    {
        public int Reads;
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage r, CancellationToken ct)
        {
            if (r.RequestUri!.AbsolutePath == "/resolve")
                return Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent("""{"streamUrl":"http://yt.test/a","source":"youtube","format":"M4A","bitrate":128,"durationSec":200,"bytes":9000000}""") });
            if (Reads++ > 0) throw new HttpRequestException("the connection was cut");
            return Task.FromResult(new HttpResponseMessage(HttpStatusCode.PartialContent) { Content = new ByteArrayContent(new byte[StreamLinks.Chunk]) });
        }
    }
    sealed class Factory(HttpMessageHandler h) : IHttpClientFactory { public HttpClient CreateClient(string name) => new(h, false); }
    static HashSet<string> Left() => [.. Directory.GetFiles(Path.GetTempPath(), "flacie-align-*")];

    [Fact]
    public async Task A_stream_that_breaks_off_leaves_no_file_behind()
    {
        var net = new Net(); var before = Left();
        var s = new UserSession("nas", null, null) { Id = "u1" };
        new DownloadServices("", "", "", "http://fm.test", "k", "", "", "").WriteTo(s.Profile);
        var file = new Track("http://fm.test/file?path=a.flac", "Song", "Ann", "", "Ann", 0, 0, 200_000, 0, null, 0, TrackSource.Cloud);
        var tap = new WebTapToEar(new StreamLinks(), new Factory(net), new JellyfinClient(new HttpClient(net, false), "dev"), NullLogger<WebTapToEar>.Instance);
        await Record.ExceptionAsync(() => tap.Align(s, "Ann", "Song", 200_000, file, 60));
        Assert.Equal(2, net.Reads);
        Assert.Empty(Left().Except(before));
    }
}
