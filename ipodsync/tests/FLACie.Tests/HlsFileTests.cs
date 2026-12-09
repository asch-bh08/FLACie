using System.Buffers.Binary;
using System.Net;
using System.Net.Http.Headers;
using System.Text;
using FLACie.Server;
using Microsoft.AspNetCore.Http;
using Xunit;

namespace FLACie.Tests;

// SoundCloud HLS tracks served as one file (9 Dec: 70% of SoundCloud's tracks are HLS only; "I want the exact SoundCloud remix")
public class HlsFileTests
{
    const string Base = "https://cdn.test/t/aac_160k/";

    static string Playlist(int n, string b = Base) => "#EXTM3U\n#EXT-X-VERSION:7\n#EXT-X-TARGETDURATION:10\n#EXT-X-PLAYLIST-TYPE:VOD\n#EXT-X-MAP:URI=\"" + Base + "init.mp4?sig=1\"\n"
        + string.Concat(Enumerable.Range(0, n).Select(i => $"#EXTINF:10.0078,\n{Base}data{i:000}.m4s?sig=1\n")) + "#EXT-X-ENDLIST\n";

    // a CDN like SoundCloud's: the playlist, the init, and segments that answer closed ranges (206 with Content-Range)
    // (each test its own address: built files are kept 30 min by address)
    sealed class Cdn(int n, string root) : HttpMessageHandler
    {
        public readonly byte[] Init = Enumerable.Range(0, 300).Select(i => (byte)'I').ToArray();
        public readonly byte[][] Segs = Enumerable.Range(0, n).Select(i => Enumerable.Range(0, 5000 + i).Select(j => (byte)('a' + i % 26)).ToArray()).ToArray();
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage req, CancellationToken ct)
        {
            var u = req.RequestUri!.ToString();
            if (u.EndsWith("playlist.m3u8")) return Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(Playlist(Segs.Length, root)) });
            var data = u.Contains("init.mp4") ? Init : Segs[int.Parse(u[(u.IndexOf("data") + 4)..(u.IndexOf("data") + 7)])];
            if (req.Headers.Range?.Ranges.FirstOrDefault() is not { From: { } a } r) return Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK) { Content = new ByteArrayContent(data) });
            var b = Math.Min(r.To ?? data.Length - 1, data.Length - 1);
            var res = new HttpResponseMessage(HttpStatusCode.PartialContent) { Content = new ByteArrayContent(data[(int)a..(int)(b + 1)]) };
            res.Content.Headers.ContentRange = new ContentRangeHeaderValue(a, b, data.Length);
            return Task.FromResult(res);
        }
    }

    [Fact]
    public void Playlist_gives_the_init_and_segments_with_lengths()
    {
        var pl = HlsFile.ParsePlaylist(Playlist(3), new Uri(Base + "playlist.m3u8"))!.Value;
        Assert.EndsWith("init.mp4?sig=1", pl.Init);
        Assert.Equal(3, pl.Segs.Count);
        Assert.Equal(10.0078, pl.Segs[1].Sec, 3);
    }

    [Fact]
    public void Master_and_encrypted_playlists_are_refused()
    {
        Assert.Null(HlsFile.ParsePlaylist("#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=1\nlow.m3u8\n", new Uri(Base)));
        Assert.Null(HlsFile.ParsePlaylist(Playlist(2).Replace("#EXT-X-MAP", "#EXT-X-KEY:METHOD=SAMPLE-AES,URI=\"k\"\n#EXT-X-MAP"), new Uri(Base)));
    }

    // a real init's shape: ftyp, then moov with mvhd (timescale 1000, version 0) and mvex holding trex
    static byte[] Init()
    {
        static byte[] Box(string t, params byte[][] body) { var n = 8 + body.Sum(b => b.Length); var o = new byte[n]; BinaryPrimitives.WriteUInt32BigEndian(o, (uint)n); Encoding.ASCII.GetBytes(t).CopyTo(o, 4); var at = 8; foreach (var b in body) { b.CopyTo(o, at); at += b.Length; } return o; }
        var mvhd = new byte[100]; BinaryPrimitives.WriteUInt32BigEndian(mvhd.AsSpan(12), 1000);
        return [.. Box("ftyp", new byte[8]), .. Box("moov", Box("mvhd", mvhd), Box("mvex", Box("trex", new byte[24])))];
    }

    [Fact]
    public void The_header_gets_the_whole_length()
    {
        var init = Init();
        var o = HlsFile.WithLength(init, 237_839);
        Assert.Equal(init.Length + 16, o.Length);
        var at = o.AsSpan().IndexOf("mehd"u8) - 4;
        Assert.Equal(237_839u, BinaryPrimitives.ReadUInt32BigEndian(o.AsSpan(at + 12)));
        // moov and mvex grew by the box
        var moov = o.AsSpan().IndexOf("moov"u8) - 4; var mvex = o.AsSpan().IndexOf("mvex"u8) - 4;
        Assert.Equal(BinaryPrimitives.ReadUInt32BigEndian(init.AsSpan(init.AsSpan().IndexOf("moov"u8) - 4)) + 16, BinaryPrimitives.ReadUInt32BigEndian(o.AsSpan(moov)));
        Assert.Equal(56u, BinaryPrimitives.ReadUInt32BigEndian(o.AsSpan(mvex)));   // 8 + trex 32 + mehd 16
        // once is enough
        Assert.Equal(o, HlsFile.WithLength(o, 1));
    }

    [Fact]
    public async Task The_file_is_init_index_then_segments_and_any_range_reads_across_them()
    {
        const string B = "https://cdn.test/read/aac_160k/";
        var cdn = new Cdn(4, B); var http = new HttpClient(cdn);
        var f = (await HlsFile.Load(http, B + "playlist.m3u8", default))!;
        // (the fake init has no moov, so it is kept as it is)
        var whole = cdn.Init.Concat(cdn.Segs.SelectMany(s => s)).ToArray();
        Assert.Equal(whole.Length, f.Total);
        Assert.Equal(whole, await f.Read(http, 0, f.Total - 1, default));
        // a range from inside the init to inside the third segment
        Assert.Equal(whole[250..12000], await f.Read(http, 250, 11999, default));
    }

    [Fact]
    public async Task The_proxy_answers_a_seek_with_206_from_the_joined_file()
    {
        const string B = "https://cdn.test/proxy/aac_160k/";
        var cdn = new Cdn(3, B); var http = new HttpClient(cdn);
        var link = new StreamLinks.Link(B + "playlist.m3u8", "soundcloud", "AAC", 160, 30, 0, Hls: true);
        var ctx = new DefaultHttpContext(); var body = new MemoryStream(); ctx.Response.Body = body;
        var code = await StreamLinks.Proxy(http, link, "bytes=6000-", ctx.Response, default);
        var f = (await HlsFile.Load(http, B + "playlist.m3u8", default))!;
        Assert.Equal(206, code);
        Assert.Equal($"bytes 6000-{f.Total - 1}/{f.Total}", ctx.Response.Headers.ContentRange.ToString());
        Assert.Equal("audio/mp4", ctx.Response.ContentType);
        Assert.Equal(await f.Read(http, 6000, f.Total - 1, default), body.ToArray());
    }

    [Fact]
    public void The_helper_answer_marks_hls_and_keeps_the_real_format() =>
        Assert.Equal((true, "AAC"), StreamLinks.Parse("""{"streamUrl":"https://x/p.m3u8","source":"soundcloud","format":"AAC","container":"hls","bitrate":160,"durationSec":237}""") is { } l ? (l.Hls, l.Format) : (false, ""));
}
