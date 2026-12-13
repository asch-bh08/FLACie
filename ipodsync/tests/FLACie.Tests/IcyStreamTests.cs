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
}
