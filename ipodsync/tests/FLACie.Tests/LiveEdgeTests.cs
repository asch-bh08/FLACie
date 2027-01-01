using System.Threading.Channels;
using FLACie.Core;
using Xunit;

// owner, 17 Dec (1w7): "…": a station hands over 10 to 15 s of old sound on joining
public class LiveEdgeTests
{
    const double PerSec = 16000;
    // whole frames, each marked with its number: 417 bytes of MP3 (128 kbps, 44.1 kHz) or 372 of AAC
    static byte[] Mp3(int n) { var b = new byte[417]; b[0] = 0xFF; b[1] = 0xFB; b[2] = 0x90; b[10] = (byte)(n >> 8); b[11] = (byte)n; return b; }
    static byte[] Aac(int n) { var b = new byte[372]; b[0] = 0xFF; b[1] = 0xF1; b[2] = 0x50; b[3] = (byte)(0x80 | b.Length >> 11); b[4] = (byte)(b.Length >> 3); b[5] = (byte)(b.Length << 5 | 0x1F); b[10] = (byte)(n >> 8); b[11] = (byte)n; return b; }
    static byte[] Sound(Func<int, byte[]> frame, double secs) => [.. Enumerable.Range(0, (int)(secs * PerSec / frame(0).Length)).SelectMany(frame)];

    // a station that sends what it is given, piece by piece, then stays silent until told more
    sealed class Station : Stream
    {
        readonly Channel<byte[]> line = Channel.CreateUnbounded<byte[]>(); byte[] left = [];
        public void Send(byte[] b) => line.Writer.TryWrite(b);
        public void End() => line.Writer.Complete();
        public override async ValueTask<int> ReadAsync(Memory<byte> to, CancellationToken ct = default)
        {
            if (left.Length == 0) { if (!await line.Reader.WaitToReadAsync(ct)) return 0; line.Reader.TryRead(out left!); }
            var n = Math.Min(left.Length, to.Length); left.AsMemory(0, n).CopyTo(to); left = left[n..]; return n;
        }
        public override bool CanRead => true; public override bool CanSeek => false; public override bool CanWrite => false; public override long Length => 0; public override long Position { get; set; }
        public override void Flush() { } public override int Read(byte[] b, int o, int c) => throw new NotSupportedException(); public override long Seek(long o, SeekOrigin s) => 0; public override void SetLength(long v) { } public override void Write(byte[] b, int o, int c) { }
    }

    [Theory, InlineData(true), InlineData(false)]
    // owner, 18 Dec (2c9): "…" it drops: a 10 s hold-up on the line (a stand-in for the tunnel) left a 5 s head
    // start dry for 5 s; with the station's whole 10 s it plays on. Still nearer live than DAB's 15 s (1w7)
    public async Task Fifteen_seconds_of_old_sound_become_the_last_ten(bool mp3)
    {
        Func<int, byte[]> f = mp3 ? Mp3 : Aac; var st = new Station(); var burst = Sound(f, 15); st.Send(burst);
        var s = await LiveEdge.JoinAsync(st, PerSec, default);
        Assert.InRange(s.Sound.Length / PerSec, 9.9, 10.1);
        Assert.Equal(burst.Length, s.Dropped + s.Sound.Length);
        Assert.Equal(burst[(int)s.Dropped..], s.Sound);
        Assert.Equal(0, s.Dropped % f(0).Length);   // at a whole frame
        // what comes next follows on, with nothing lost
        st.Send(f(9)); var n = await s.Next; Assert.Equal(f(9), s.Buffer[..n]);
    }

    [Theory, InlineData(5.5), InlineData(7.5)]
    public async Task A_calm_line_gets_less_of_it_and_the_words_keep_their_place(double keep)
    {
        // the sound heard at second p is the station's second (15 - keep) + p, whatever was kept: what a word's place is counted from (Dropped) moves with it
        var st = new Station(); var burst = Sound(Mp3, 15); st.Send(burst);
        var s = await LiveEdge.JoinAsync(st, PerSec, default, keep: keep);
        Assert.InRange(s.Sound.Length / PerSec, keep - 0.1, keep + 0.1); Assert.Equal(burst[(int)s.Dropped..], s.Sound);
        var line = new LiveTimeline(); const double named = 12; line.Add("StreamTitle='X - Y';", 0); line.Add("StreamTitle='A - B';", named - s.Dropped / PerSec);
        var heard = named - s.Dropped / PerSec;
        Assert.Equal("A - B", line.Heard(heard + 0.1)?.Raw); Assert.NotEqual("A - B", line.Heard(heard - 0.5)?.Raw);
    }

    [Fact]
    public async Task A_station_that_gives_little_at_the_start_is_passed_on_whole()
    {
        var st = new Station(); var b = Sound(Mp3, 3); st.Send(b);
        var s = await LiveEdge.JoinAsync(st, PerSec, default);
        Assert.Equal((0L, b.Length), (s.Dropped, s.Sound.Length));
    }

    [Fact]
    public async Task Other_kinds_of_sound_are_passed_on_whole()
    {
        var st = new Station(); var b = new byte[(int)(12 * PerSec)]; "OggS"u8.CopyTo(b); st.Send(b);
        var s = await LiveEdge.JoinAsync(st, PerSec, default);
        Assert.Equal((0L, b.Length), (s.Dropped, s.Sound.Length));
    }

    [Fact]
    public async Task A_station_that_ends_at_once_says_so()
    {
        var st = new Station(); st.Send(Sound(Mp3, 1)); st.End();
        var s = await LiveEdge.JoinAsync(st, PerSec, default);
        Assert.Equal(0, await s.Next); Assert.True(s.Sound.Length > 0);
    }
}
