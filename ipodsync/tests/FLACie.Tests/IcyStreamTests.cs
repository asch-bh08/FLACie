using System.Net;
using System.Net.Sockets;
using System.Text;
using FLACie.Core;
using Xunit;

// owner, 13 Dec: "it couodnt ev en play them": a station answering "ICY 200 OK" (old Shoutcast) plays, and the song on air is read from it
public class IcyStreamTests
{
    [Fact]
    public async Task An_old_icy_station_plays_and_its_song_names_come_out_of_the_sound()
    {
        var l = new TcpListener(IPAddress.Loopback, 0); l.Start();
        var port = ((IPEndPoint)l.LocalEndpoint).Port;
        var server = Task.Run(async () =>
        {
            using var c = await l.AcceptTcpClientAsync();
            var s = c.GetStream();
            var buf = new byte[2048]; await s.ReadAsync(buf);   // the request
            var meta = Encoding.ASCII.GetBytes("StreamTitle='Artist - Song';");
            var padded = new byte[(meta.Length + 15) / 16 * 16]; meta.CopyTo(padded, 0);
            var body = new List<byte>();
            body.AddRange(Encoding.ASCII.GetBytes("ICY 200 OK\r\ncontent-type: audio/mpeg\r\nicy-metaint: 4\r\n\r\n"));
            body.AddRange("ABCD"u8.ToArray()); body.Add((byte)(padded.Length / 16)); body.AddRange(padded);
            body.AddRange("EFGH"u8.ToArray()); body.Add(0);
            body.AddRange("IJ"u8.ToArray());
            await s.WriteAsync(body.ToArray());
        });
        var o = await IcyStream.OpenAsync(new Uri($"http://127.0.0.1:{port}/live"), CancellationToken.None);
        Assert.NotNull(o);
        Assert.Equal(("audio/mpeg", 4), (o!.ContentType, o.MetaInt));
        var titles = new List<string>();
        using var r = new IcyMetaReader(o.Body, o.MetaInt, titles.Add);
        var ms = new MemoryStream(); await r.CopyToAsync(ms);
        Assert.Equal("ABCDEFGHIJ", Encoding.ASCII.GetString(ms.ToArray()));
        Assert.Equal(["Artist - Song"], titles);
        o.Owner.Dispose(); await server; l.Stop();
    }

    [Theory]
    [InlineData("StreamTitle='Madonna - Angel';StreamUrl='';", "Madonna - Angel")]
    [InlineData("StreamTitle='';", "")]
    [InlineData("nothing", "")]
    public void The_song_name_is_read_from_the_stations_text(string meta, string want) => Assert.Equal(want, IcyMetaReader.Title(meta));

    // each song name comes with how much sound was passed on before it, so the player's position tells how far into that song it is (owner, 14 Dec:
    // "the lyrics are slightly out of time": KISS names a song ~62 s before its network's start time)
    [Fact]
    public async Task Each_song_name_comes_with_the_sound_before_it()
    {
        static byte[] Meta(string t) { var b = Encoding.UTF8.GetBytes($"StreamTitle='{t}';"); var len = (b.Length + 15) / 16; var m = new byte[1 + len * 16]; m[0] = (byte)len; b.CopyTo(m, 1); return m; }
        var ms = new MemoryStream();
        ms.Write(new byte[8]); ms.Write(Meta("A - First"));
        ms.Write(new byte[8]); ms.Write(new byte[] { 0 });
        ms.Write(new byte[8]); ms.Write(Meta("B - Second"));
        ms.Write(new byte[8]);
        ms.Position = 0;
        var seen = new List<(string, long)>();
        IcyMetaReader? r = null;
        r = new IcyMetaReader(ms, 8, t => seen.Add((t, r!.AudioBytes)));
        var buf = new byte[5];
        while (await r.ReadAsync(buf) > 0) { }
        Assert.Equal([("A - First", 8L), ("B - Second", 24L)], seen);
        Assert.Equal(32, r.AudioBytes);
    }

    [Fact]
    public void The_address_sent_with_a_song_is_read_too() =>
        Assert.Equal("https://listenapi.planetradio.co.uk/api9.2/eventdata/436877749",
            IcyMetaReader.Url("StreamTitle='Can I Ride - Sidepiece ft. 95 South';StreamUrl='https://listenapi.planetradio.co.uk/api9.2/eventdata/436877749';"));

    // an empty name after a song is reported too, once: a long one is an ad break (KISS: 3 min 48 s of StreamTitle='' after a song; owner, 14 Dec:
    // "in the ads can we just cut the stream and play a song")
    [Fact]
    public async Task An_empty_name_after_a_song_is_reported_once()
    {
        static byte[] Meta(string t) { var b = Encoding.UTF8.GetBytes($"StreamTitle='{t}';"); var len = (b.Length + 15) / 16; var m = new byte[1 + len * 16]; m[0] = (byte)len; b.CopyTo(m, 1); return m; }
        var ms = new MemoryStream();
        ms.Write(new byte[4]); ms.Write(Meta(""));
        ms.Write(new byte[4]); ms.Write(Meta("A - Song"));
        ms.Write(new byte[4]); ms.Write(Meta(""));
        ms.Write(new byte[4]); ms.Write(Meta(""));
        ms.Write(new byte[4]); ms.Write(Meta("B - Next"));
        ms.Write(new byte[4]);
        ms.Position = 0;
        var seen = new List<string>();
        var r = new IcyMetaReader(ms, 4, seen.Add);
        var buf = new byte[3];
        while (await r.ReadAsync(buf) > 0) { }
        Assert.Equal(["A - Song", "", "B - Next"], seen);
    }
}
