using FLACie.Server;
using Xunit;

namespace FLACie.Tests;

// a real SoundCloud playlist joined into one file, for ffprobe to read (run by hand: FLACIE_HLS_LIVE=<playlist URL> dotnet test --filter HlsLiveCheck)
public class HlsLiveCheck
{
    [Fact]
    public async Task Join_a_real_playlist()
    {
        var url = Environment.GetEnvironmentVariable("FLACIE_HLS_LIVE");
        if (string.IsNullOrEmpty(url)) return;
        var http = new HttpClient();
        var sw = System.Diagnostics.Stopwatch.StartNew();
        var f = (await HlsFile.Load(http, url, default))!;
        var loadMs = sw.ElapsedMilliseconds; sw.Restart();
        var first = await f.Read(http, 0, StreamLinks.FirstChunk - 1, default);
        var firstMs = sw.ElapsedMilliseconds;
        var all = await f.Read(http, 0, f.Total - 1, default);
        var path = Path.Combine(Path.GetTempPath(), "flacie-hls-live.m4a");
        await File.WriteAllBytesAsync(path, all);
        File.WriteAllText(path + ".txt", $"parts {f.Parts.Count} total {f.Total} load {loadMs} ms first256k {firstMs} ms");
        Assert.True(first.Length > 0);
    }
}
