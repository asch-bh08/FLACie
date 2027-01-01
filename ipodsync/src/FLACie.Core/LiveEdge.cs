namespace FLACie.Core;

/// <summary>
/// Starts a radio station near its live moment (owner, 17 Dec, 1w7: "…"). A station
/// hands every new listener a stretch of sound it has already sent out, so the player can start at once (KISS DANCE 10 s, Capital and Heart 15 s), and
/// whoever plays all of it stays that far behind for as long as they listen. Here that stretch is taken in first and only its last few seconds are passed
/// on: enough to ride out an uneven line, no more.
/// </summary>
public static class LiveEdge
{
    /// <summary>The sound kept back as a cushion: it is how long a hold-up on the line can last before the sound stops. 5 s was too little through the
    /// tunnel (owner, 18 Dec, 2c9: KISS on the web dropped 30 s to 1 min in; a 10 s hold-up went dry for 5 s); 10 s is all KISS DANCE hands over anyway,
    /// and still nearer live than DAB (1w7).</summary>
    public const double KeepSecs = 10;
    /// <summary>The longest a listener waits for the old stretch to come in, and the pause that says it has (stations send a piece every 0.4 to 0.8 s).</summary>
    public static readonly TimeSpan Longest = TimeSpan.FromSeconds(1.5), Quiet = TimeSpan.FromMilliseconds(550);

    /// <summary>[Sound]: what to pass on first; [Dropped]: how many bytes before it were left out; [Next]: the read already under way, into [Buffer].</summary>
    public sealed record Start(byte[] Sound, long Dropped, Task<int> Next, byte[] Buffer);

    public static async Task<Start> JoinAsync(Stream body, double perSec, CancellationToken ct, TimeSpan? longest = null, TimeSpan? quiet = null, double keep = KeepSecs)
    {
        var held = new MemoryStream(); var buf = new byte[16 * 1024]; var until = DateTime.UtcNow + (longest ?? Longest);
        var next = body.ReadAsync(buf, ct).AsTask();
        // a station that is slow to begin is waited for; only the wait after its first sound is short
        var n = await next;
        while (n > 0)
        {
            held.Write(buf, 0, n);
            next = body.ReadAsync(buf, ct).AsTask();
            var left = until - DateTime.UtcNow; var pause = quiet ?? Quiet;
            if (left <= TimeSpan.Zero || await Task.WhenAny(next, Task.Delay(left < pause ? left : pause, ct)) != next) break;
            n = await next;
        }
        if (n <= 0) next = Task.FromResult(0);
        var all = held.ToArray();
        if (all.AsSpan().StartsWith("OggS"u8)) { var (near, left) = OggPages.Near(all, (int)Math.Min(int.MaxValue, keep * perSec)); return new(near, left, next, buf); }
        var cut = Cut(all, (int)Math.Min(int.MaxValue, keep * perSec));
        return new(all[cut..], cut, next, buf);
    }

    /// <summary>Where to start in [b] so that about [keep] bytes are left: at the beginning of a whole MP3 or AAC frame, or 0 when nothing can be left out
    /// (too little sound, or another kind; Ogg has its own way, OggPages.Near).</summary>
    public static int Cut(ReadOnlySpan<byte> b, int keep)
    {
        // (the very start must be such sound too: an ID3 tag or a half frame is at most a few hundred bytes)
        if (b.Length <= keep || FrameAt(b, 0, 4096) < 0) return 0;
        var i = FrameAt(b, b.Length - keep, 8192);
        return i < 0 ? 0 : i;
    }

    /// <summary>The first whole frame in [b], -1 when it isn't MP3 or AAC.</summary>
    public static int FrameFrom(ReadOnlySpan<byte> b) => FrameAt(b, 0, 8192);

    // the first of three frames in a row at or after [from]: one match alone turns up inside the sound by chance
    static int FrameAt(ReadOnlySpan<byte> b, int from, int within)
    {
        for (var i = from; i < b.Length - 8 && i < from + within; i++)
        {
            var (at, ok) = (i, 0);
            while (ok < 3 && Length(b, at) is > 0 and var len) { ok++; at += len; }
            if (ok == 3) return i;
        }
        return -1;
    }

    static readonly int[] Rate1 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 0], Rate2 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160, 0];
    static readonly int[] Hz = [44100, 48000, 32000, 0], AacHz = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350];
    /// <summary>How long the frame that begins at [i] lasts ([Length] says that one does).</summary>
    internal static double FrameSecs(ReadOnlySpan<byte> b, int i)
    {
        if ((b[i + 1] & 0xF6) == 0xF0) return (b[i + 2] >> 2 & 15) is var k && k < AacHz.Length ? 1024.0 * ((b[i + 6] & 3) + 1) / AacHz[k] : 0;
        int version = b[i + 1] >> 3 & 3, hz = Hz[b[i + 2] >> 2 & 3]; return version == 3 ? 1152.0 / hz : 576.0 / (version == 2 ? hz / 2 : hz / 4);
    }
    /// <summary>The length of the AAC (ADTS) or MP3 frame that begins at [i], 0 when none does.</summary>
    internal static int Length(ReadOnlySpan<byte> b, int i)
    {
        if (i + 6 >= b.Length || b[i] != 0xFF) return 0;
        if ((b[i + 1] & 0xF6) == 0xF0) { var len = (b[i + 3] & 3) << 11 | b[i + 4] << 3 | b[i + 5] >> 5; return len > 7 ? len : 0; }
        if ((b[i + 1] & 0xE6) != 0xE2) return 0;   // MPEG audio, layer 3
        int version = b[i + 1] >> 3 & 3, kbps = (version == 3 ? Rate1 : Rate2)[b[i + 2] >> 4], hz = Hz[b[i + 2] >> 2 & 3];
        if (version == 1 || kbps == 0 || hz == 0) return 0;
        if (version != 3) hz /= version == 2 ? 2 : 4;
        return (version == 3 ? 144 : 72) * kbps * 1000 / hz + (b[i + 2] >> 1 & 1);
    }
}
