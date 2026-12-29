using System.Text;
using FLACie.Core;
using Xunit;

namespace FLACie.Tests;

/// <summary>Real radio (owner, 17 Dec, 1z8 to 2a9): a station that freezes, songs it doesn't name, adverts against talk, one break song for everyone.</summary>
public class LiveEarTests
{
    static readonly DateTime T0 = new(2026, 12, 17, 16, 0, 0, DateTimeKind.Utc);

    [Fact]
    public void A_song_the_station_does_not_name_is_shown_until_it_is_heard_no_more()
    {
        var e = new LiveEar();
        Assert.False(e.Due(100, 105, T0));   // the song before is still in the clip
        Assert.True(e.Due(100, 111, T0)); e.Trying(T0); Assert.False(e.Due(100, 112, T0.AddSeconds(1)));
        e.Placed("Dom Dolla", "Danger Danger", null, from: 101, at: 40); e.Tried();   // began at 61, before the naming stopped
        Assert.Null(e.At(99));
        Assert.Equal(("Danger Danger", 61.0), (e.At(112)!.Title, e.At(112)!.Start));
        Assert.NotNull(e.At(152)); Assert.Null(e.At(245));   // one listen that finds nothing never empties the page in the middle of a song (4t7)
        Assert.True(e.Due(100, 135, T0.AddSeconds(25))); e.Placed("Dom Dolla", "Danger Danger", null, 125, 64.4);
        Assert.Equal(61, e.At(170)!.Start);   // the same playing, held longer
        e.Placed("Becky Hill", "Disconnect", null, from: 150, at: 20);
        Assert.Equal("Danger Danger", e.At(129)!.Title); Assert.Equal("Disconnect", e.At(131)!.Title);
    }

    [Theory]
    [InlineData("Danger Danger", "Dom Dolla, Solomun and Skepta", "Danger Danger (feat. Skepta)", "Dom Dolla & Solomun", true)]
    [InlineData("Danger Danger", "Dom Dolla, Solomun and Skepta", "DANGER DANGER", "Skepta", true)]
    [InlineData("Danger Danger", "Dom Dolla", "Danger Danger", "Somebody Else", false)]
    public void One_artist_in_common_is_the_same_song(string t, string a, string gt, string ga, bool same) => Assert.Equal(same, LiveSound.Same((a, t), (ga, gt)));

    [Fact]
    public void Everyone_on_the_station_has_the_same_song_over_its_adverts_at_the_same_place()
    {
        var b = new BreakShare();
        Assert.Equal(("One", "A"), b.Choose("One", "A", 200, null, T0)); Assert.Equal(0, b.Begin("One", "A", T0.AddSeconds(10)));
        Assert.Equal(("One", "A"), b.Choose("Other", "B", 180, null, T0.AddSeconds(40)));   // a second listener, 30 s later
        Assert.Equal(30, b.Begin("One", "A", T0.AddSeconds(40)), 1);
        Assert.Equal(("Two", "C"), b.Choose("Two", "C", 90, ("One", "A"), T0.AddSeconds(205)));   // a long break: the next one is shared too
        Assert.Equal(("Two", "C"), b.Choose("Three", "D", 90, ("One", "A"), T0.AddSeconds(207)));
        Assert.Equal(("Four", "E"), b.Choose("Four", "E", 200, null, T0.AddMinutes(30)));   // the next break has its own
    }

    // 27 Dec, 4t7: after each dropped line the cover and the title went, until the sound had been known again
    [Fact]
    public void A_song_known_by_its_sound_is_still_known_after_the_line_dropped()
    {
        var before = new LiveEar(); before.Due(20, 40, T0); before.Placed("LOVEFOXY", "Business First", "x", from: 30, at: 50);   // began at -20
        var after = new LiveEar(); after.From(before, shift: 60);   // the new line begins 60 s into the old one
        Assert.Equal(("Business First", -80.0), (after.At(0)!.Title, after.At(0)!.Start)); Assert.NotNull(after.At(70)); Assert.Null(after.At(130));
    }

    static string Talk(LiveTimeline.Moment m) => m.Ad ? "ad" : m.Raw.Length == 0 ? "talk" : "";
    [Fact]
    public void Adverts_followed_by_songs_the_station_does_not_name_are_over_too()
    {
        var t = new LiveTape(1000, "audio/mpeg", Talk);
        void Run(int secs) { for (var i = 0; i < secs; i++) t.Add(new byte[1000]); }
        t.Say("StreamTitle='A - One';"); Run(60); t.Say("StreamTitle='AD 1';"); Run(30); t.Say("StreamTitle='';"); Run(5); t.Say("StreamTitle='AD 2';"); Run(30);
        Assert.False(t.BreakAt(60).Over);
        t.Say("StreamTitle='';"); Run(10); Assert.False(t.BreakAt(60).Over);
        Run(15); Assert.True(t.BreakAt(60).Over); Assert.Equal(65, t.BreakAt(60).Length, 0);
    }

    // a picture the page took out of itself when it wouldn't load left the app's next update nothing to take out, and every button dead (owner, 17 Dec, 2b0)
    [Fact]
    public void No_page_takes_out_a_piece_the_app_put_there()
    {
        var src = AppContext.BaseDirectory; while (!Directory.Exists(Path.Combine(src, "src", "FLACie.App"))) src = Path.GetDirectoryName(src)!;
        Assert.Empty(new[] { "FLACie.App", "FLACie.Retro", "FLACie.Server", "IpodSync.Shared" }.SelectMany(d => Directory.GetFiles(Path.Combine(src, "src", d), "*.razor", SearchOption.AllDirectories)).Where(f => File.ReadAllText(f).Contains("this.remove()")));
    }

    // ---- a frozen station ----
    sealed class Source(byte[] all, int upTo) : Stream
    {
        int at;
        public override async ValueTask<int> ReadAsync(Memory<byte> to, CancellationToken ct = default)
        {
            if (at >= upTo) await Task.Delay(Timeout.Infinite, ct);   // the line stays open and nothing more comes
            var n = Math.Min(Math.Min(to.Length, 1000), upTo - at); all.AsMemory(at, n).CopyTo(to); at += n; return n;
        }
        public override bool CanRead => true; public override bool CanSeek => false; public override bool CanWrite => false; public override long Length => 0; public override long Position { get; set; }
        public override void Flush() { } public override int Read(byte[] b, int o, int c) => throw new NotSupportedException(); public override long Seek(long o, SeekOrigin s) => 0; public override void SetLength(long v) { } public override void Write(byte[] b, int o, int c) { }
    }
    // ten seconds at once, then a piece every 0.3 s and never a longer pause (22 Dec, 2c9: a frozen line of 3 s became 8 s of silence)
    sealed class Steady(byte[] all, int atOnce) : Stream
    {
        int at;
        public override async ValueTask<int> ReadAsync(Memory<byte> to, CancellationToken ct = default)
        {
            var most = 1000; if (at >= atOnce) { await Task.Delay(300, ct); most = 300; }
            var n = Math.Min(Math.Min(to.Length, most), all.Length - at); all.AsMemory(at, n).CopyTo(to); at += n; return n;
        }
        public override bool CanRead => true; public override bool CanSeek => false; public override bool CanWrite => false; public override long Length => 0; public override long Position { get; set; }
        public override void Flush() { } public override int Read(byte[] b, int o, int c) => throw new NotSupportedException(); public override long Seek(long o, SeekOrigin s) => 0; public override void SetLength(long v) { } public override void Write(byte[] b, int o, int c) { }
    }
    [Theory]
    [InlineData(12_000)]   // the new connection's old sound holds the place it stopped at
    [InlineData(40_000)]   // it doesn't: the line was away for longer than that
    public async Task A_station_that_never_pauses_is_heard_again_at_once(int from)
    {
        var all = new byte[90_000]; new Random(5).NextBytes(all);
        var tape = new LiveTape(1000, "audio/mpeg", _ => ""); using var stop = new CancellationTokenSource(); DateTime? opened = null;
        var run = LiveFeed.RunAsync(tape, new(new Source(all, 20_000), "audio/mpeg", 0, new MemoryStream()), _ =>
        {
            opened ??= DateTime.UtcNow;
            return Task.FromResult<IcyStream.Opened?>(new(new Steady(all[from..], 10_000), "audio/mpeg", 0, new MemoryStream()));
        }, (_, _) => { }, null, stop.Token, TimeSpan.FromMilliseconds(400));
        for (var i = 0; i < 200 && tape.Secs <= 20; i++) await Task.Delay(50);
        var after = (DateTime.UtcNow - opened!.Value).TotalSeconds; stop.Cancel(); try { await run; } catch (OperationCanceledException) { }
        Assert.True(tape.Secs > 20 && after < 4, $"sound again {after:0.0} s after the station answered");
    }
    // 28 Dec, 4t6: KISS was away for 11 and 15 s on 27 Dec, more than the ten seconds in hand. It was asked once at a time: a call that hung was waited for 6 s,
    // one that was answered and then sent nothing 2.6 s
    [Theory]
    [InlineData(false)]   // the first call is never answered
    [InlineData(true)]    // it is answered, and no sound comes
    public async Task A_call_that_hangs_does_not_hold_up_the_next(bool answered)
    {
        var all = new byte[90_000]; new Random(5).NextBytes(all); var calls = 0; var left = 0;
        var tape = new LiveTape(1000, "audio/mpeg", _ => ""); using var stop = new CancellationTokenSource(); DateTime? asked = null;
        var run = LiveFeed.RunAsync(tape, new(new Source(all, 20_000), "audio/mpeg", 0, new MemoryStream()), async ct =>
        {
            asked ??= DateTime.UtcNow;
            if (Interlocked.Increment(ref calls) > 1) return new(new Steady(all[12_000..], 10_000), "audio/mpeg", 0, new MemoryStream());
            if (answered) return new(new Source([], 0), "audio/mpeg", 0, new Closing(() => left++));
            await Task.Delay(Timeout.Infinite, ct); return null;
        }, (_, _) => { }, null, stop.Token);
        for (var i = 0; i < 200 && tape.Secs <= 20; i++) await Task.Delay(50);
        var after = (DateTime.UtcNow - asked!.Value).TotalSeconds; stop.Cancel(); try { await run; } catch (OperationCanceledException) { }
        Assert.True(tape.Secs > 20 && after < 2, $"sound again {after:0.0} s after the station was asked");
        Assert.Equal(answered ? 1 : 0, left);   // (a call that is not used is hung up, or the station counts a listener who is not there)
    }
    sealed class Closing(Action closed) : IDisposable { public void Dispose() => closed(); }
    // away for longer than the old sound a station hands over: the place it stopped at can't be in it, and looking for it was a second and a half of silence more (24 Dec, 2c9)
    [Fact]
    public async Task A_station_away_for_long_is_heard_as_soon_as_it_sends()
    {
        var all = new byte[90_000]; new Random(5).NextBytes(all);
        var tape = new LiveTape(1000, "audio/mpeg", _ => ""); using var stop = new CancellationTokenSource(); DateTime? opened = null;
        var run = LiveFeed.RunAsync(tape, new(new Source(all, 20_000), "audio/mpeg", 0, new MemoryStream()), async ct =>
        {
            await Task.Delay(700, ct); opened ??= DateTime.UtcNow;
            return new(new Steady(all[40_000..], 10_000), "audio/mpeg", 0, new MemoryStream());
        }, (_, _) => { }, null, stop.Token, TimeSpan.FromMilliseconds(400), TimeSpan.FromSeconds(1));
        for (var i = 0; i < 300 && tape.Secs <= 20; i++) await Task.Delay(20);
        var after = (DateTime.UtcNow - opened!.Value).TotalSeconds; stop.Cancel(); try { await run; } catch (OperationCanceledException) { }
        Assert.True(tape.Secs > 20 && after < 1.2, $"sound again {after:0.0} s after the station answered");
    }
    [Fact]
    public async Task A_station_that_freezes_is_taken_up_again_at_the_very_place()
    {
        var all = new byte[60_000]; new Random(5).NextBytes(all);
        var tape = new LiveTape(1000, "audio/mpeg", _ => ""); var said = new List<string>();
        using var stop = new CancellationTokenSource();
        var asked = 0;
        var run = LiveFeed.RunAsync(tape, new(new Source(all, 20_000), "audio/mpeg", 0, new MemoryStream()), _ =>
        {
            asked++;   // the station hands a new listener its last ten seconds, then what comes next
            return Task.FromResult<IcyStream.Opened?>(new(new Source(all[12_000..], 18_000), "audio/mpeg", 0, new MemoryStream()));
        }, (_, _) => { }, said.Add, stop.Token, TimeSpan.FromMilliseconds(300));
        for (var i = 0; i < 100 && tape.Secs < 30; i++) await Task.Delay(50);
        stop.Cancel(); try { await run; } catch (OperationCanceledException) { }
        Assert.True(asked >= 1);
        using var r = tape.Open((_, _) => { })!; var got = new MemoryStream(); var buf = new byte[4096];
        while (got.Length < 30_000) got.Write(buf, 0, await r.ReadAsync(buf));
        Assert.Equal(all[..30_000], got.ToArray()[..30_000]);   // nothing missing, nothing twice
        Assert.Contains(said, x => x.Contains("at the very place"));
    }

    // ---- a station that hands a new listener none of its old sound (29 Dec, 4t6) ----
    /// <summary>A station on the clock, 5000 bytes a second, every four of them a number one higher: what is missing shows. A line begins where the station is now.</summary>
    sealed class Air
    {
        readonly DateTime t0 = DateTime.UtcNow; public DateTime HeldUntil; public int Lines;
        int Now => (int)((DateTime.UtcNow - t0).TotalSeconds * 1250) * 4;
        public IcyStream.Opened Line(double lives = 1e6) { Lines++; return new(new Of(this, Now, DateTime.UtcNow.AddSeconds(lives)), "audio/mpeg", 0, new MemoryStream()); }
        sealed class Of(Air air, int at, DateTime until) : Stream
        {
            public override async ValueTask<int> ReadAsync(Memory<byte> to, CancellationToken ct = default)
            {
                while (air.Now <= at || DateTime.UtcNow < air.HeldUntil || DateTime.UtcNow > until) await Task.Delay(20, ct);
                var n = Math.Min(air.Now - at, to.Length / 4 * 4); for (var i = 0; i < n; i += 4) BitConverter.TryWriteBytes(to.Span[i..], (at + i) / 4);
                at += n; return n;
            }
            public override bool CanRead => true; public override bool CanSeek => false; public override bool CanWrite => false; public override long Length => 0; public override long Position { get; set; }
            public override void Flush() { } public override int Read(byte[] b, int o, int c) => throw new NotSupportedException(); public override long Seek(long o, SeekOrigin s) => 0; public override void SetLength(long v) { } public override void Write(byte[] b, int o, int c) { }
        }
    }
    /// <summary>How many times something is missing (or heard twice) in what was taken in.</summary>
    static async Task<int> Jumps(LiveTape tape)
    {
        using var r = tape.Open((_, _) => { })!; var got = new MemoryStream(); var buf = new byte[4096]; var all = (long)(tape.Secs * tape.PerSec) / 4 * 4;
        while (got.Length < all) got.Write(buf, 0, await r.ReadAsync(buf));
        var b = got.ToArray(); var n = 0; for (var i = 4; i + 4 <= all; i += 4) if (BitConverter.ToInt32(b, i) != BitConverter.ToInt32(b, i - 4) + 1) n++;
        return n;
    }
    static async Task<(LiveTape Tape, List<string> Said)> Listen(IcyStream.Opened first, Func<IcyStream.Opened> next, double secs)
    {
        var tape = new LiveTape(5000, "audio/mpeg", _ => ""); var said = new List<string>(); using var stop = new CancellationTokenSource(TimeSpan.FromSeconds(secs));
        try { await LiveFeed.RunAsync(tape, first, _ => Task.FromResult<IcyStream.Opened?>(next()), (_, _) => { }, said.Add, stop.Token, TimeSpan.FromMilliseconds(300)); } catch (OperationCanceledException) { }
        return (tape, said);
    }
    [Fact]
    public async Task A_station_that_holds_its_sound_back_goes_on_where_it_was()
    {
        var air = new Air(); var first = air.Line(); air.HeldUntil = DateTime.UtcNow.AddSeconds(1.5);
        var (tape, said) = await Listen(first, () => air.Line(), 3);
        Assert.True(air.Lines > 1, "it was asked again meanwhile"); Assert.True(tape.Secs > 2, $"{tape.Secs:0.0} s came in");
        Assert.True(await Jumps(tape) == 0, string.Join("; ", said));
    }
    [Fact]
    public async Task A_station_whose_line_stops_again_and_again_loses_sound_only_once()
    {
        var air = new Air(); var (tape, said) = await Listen(air.Line(2), () => air.Line(2), 11);
        Assert.True(said.Count >= 3, "it stopped several times: " + string.Join("; ", said));
        Assert.True(await Jumps(tape) <= 1, string.Join("; ", said));
    }
    [Fact]
    public void A_station_is_asked_again_as_soon_as_it_is_quieter_than_it_ever_is()
    {
        Assert.Equal(LiveFeed.Silence, LiveFeed.Patience([0.5, 0.5]));   // not known yet
        Assert.Equal(1.2, LiveFeed.Patience([.. Enumerable.Repeat(0.5, 20)]).TotalSeconds, 2);
        Assert.Equal(1.2, LiveFeed.Patience([.. Enumerable.Repeat(0.5, 20), 2.4]).TotalSeconds, 2);   // one hiccup
        Assert.Equal(LiveFeed.Silence, LiveFeed.Patience([.. Enumerable.Repeat(1.6, 20)]));
    }
}
