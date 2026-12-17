using System.Buffers.Binary;
using System.Text;
using FLACie.Core;
using Xunit;

namespace FLACie.Tests;

/// <summary>Ogg stations get what the rest get: near live, their songs named, and come back to at a song's start (owner, 17 Dec, 2b1).</summary>
public class OggPagesTests
{
    static byte[] Page(int type, long granule, byte[] body)
    {
        var segs = new List<byte>(); var n = body.Length; while (n >= 255) { segs.Add(255); n -= 255; } segs.Add((byte)n);
        var o = new byte[27 + segs.Count + body.Length]; "OggS"u8.CopyTo(o); o[5] = (byte)type; BinaryPrimitives.WriteInt64LittleEndian(o.AsSpan(6), granule);
        o[26] = (byte)segs.Count; segs.CopyTo(o, 27); body.CopyTo(o, 27 + segs.Count); return o;
    }
    static byte[] Words(params string[] w)
    {
        var m = new MemoryStream(); void Put(byte[] b) { var l = new byte[4]; BinaryPrimitives.WriteInt32LittleEndian(l, b.Length); m.Write(l); m.Write(b); }
        Put("maker"u8.ToArray()); var c = new byte[4]; BinaryPrimitives.WriteInt32LittleEndian(c, w.Length); m.Write(c); foreach (var x in w) Put(Encoding.UTF8.GetBytes(x));
        return m.ToArray();
    }
    static byte[] Opening(string artist, string title) =>
        [.. Page(2, 0, "\u0001vorbis-about-the-sound"u8.ToArray()), .. Page(0, 0, [.. "\u0003vorbis"u8, .. Words("ARTIST=" + artist, "title=" + title)])];
    static byte[] Second(int s) { var b = new byte[973]; b[0] = (byte)(s >> 8); b[1] = (byte)s; return Page(0, 44100L * (s + 1), b); }   // 27 + 4 + 973 = 1004 bytes

    [Fact]
    public void Each_song_is_named_from_its_own_opening_however_the_bytes_are_cut_up()
    {
        byte[] all = [.. Opening("Orbital", "Halcyon"), .. Second(0), .. Second(1), .. Opening("Leftfield", "Open Up's End"), .. Second(2), .. Second(3)];
        foreach (var step in new[] { 1, 7, 300, all.Length })
        {
            var o = new OggPages(); var got = new List<OggPages.Song>();
            for (var i = 0; i < all.Length; i += step) got.AddRange(o.Feed(all.AsSpan(i, Math.Min(step, all.Length - i))));
            Assert.Equal(["Orbital|Halcyon", "Leftfield|Open Up's End"], got.Select(x => x.Artist + "|" + x.Title));
            Assert.Equal(0, got[0].At); Assert.True(all.AsSpan((int)got[1].At).StartsWith("OggS"u8));
        }
    }

    [Fact]
    public void Joined_near_live_the_opening_stays_in_front()
    {
        var open = Opening("A", "One"); byte[] all = [.. open, .. Enumerable.Range(0, 20).SelectMany(Second)];
        var (sound, dropped) = OggPages.Near(all, 5000);
        Assert.Equal(open, sound[..open.Length]);
        Assert.InRange(sound.Length - open.Length, 5000, 6100);
        Assert.Equal(all.Length - sound.Length, dropped);
        Assert.Equal(all[^900..], sound[^900..]);
        Assert.Equal(0, OggPages.Near(all[..3000], 5000).Dropped);
    }

    [Fact]
    public async Task A_station_is_come_back_to_at_its_next_song_with_that_songs_opening()
    {
        var t = new LiveTape(1004, "application/ogg", m => m.Raw.StartsWith("AD") ? "ad" : "");
        t.Add(Opening("A", "One")); for (var s = 0; s < 60; s++) t.Add(Second(s));
        t.Say("StreamTitle='';"); for (var s = 60; s < 120; s++) t.Add(Second(s));
        t.Add(Opening("B", "Two")); for (var s = 120; s < 160; s++) t.Add(Second(s));
        Assert.True(t.BreakAt(61).Over);
        using var r = t.Open((_, _) => { }, 61)!; var b = new byte[4000]; var n = 0; while (n < b.Length) n += await r.ReadAsync(b.AsMemory(n));
        Assert.True(b.AsSpan().StartsWith("OggS"u8)); Assert.Equal(2, b[5] & 2);   // a song's opening first: a player can begin there
    }

    [Fact]
    public void Rubbish_is_not_kept_for_ever()
    {
        var o = new OggPages(); var junk = new byte[200_000]; new Random(1).NextBytes(junk);
        Assert.Empty(o.Feed(junk)); Assert.Null(o.From(0));
    }
}
