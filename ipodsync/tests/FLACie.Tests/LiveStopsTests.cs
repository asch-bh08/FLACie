using System.Diagnostics;
using FLACie.Core;
using Xunit;

namespace FLACie.Tests;

/// <summary>A listener of a station that keeps stopping (31 Dec, 4t6: silence for minutes, the station's line stopped about every half minute). A stand-in station on the clock, the
/// server's own feed and recording, and a player that begins with ten seconds in hand: how long it hears nothing, and how much it still has in hand at the end.</summary>
public class LiveStopsTests
{
    const int PerSec = 16000, Frame = 417;
    // MP3 at 128 kbps, every frame with sound of its own
    static readonly byte[] sound = Make();
    static byte[] Make() { var b = new byte[Frame * 6000]; new Random(7).NextBytes(b); for (var i = 0; i < b.Length; i++) if (b[i] == 0xFF) b[i] = 0; for (var i = 0; i < b.Length; i += Frame) { b[i] = 0xFF; b[i + 1] = 0xFB; b[i + 2] = 0x90; b[i + 3] = 0; } return b; }

    sealed class Station(double oldSecs)
    {
        public readonly Stopwatch Clock = Stopwatch.StartNew(); public double Old = oldSecs;
        /// <summary>Everybody's sound is held back till then; new calls are refused till then; every connection made before [CutAt] has ended; those made before [PausedAt] pause till [PauseEnd].</summary>
        public double HeldTill, RefusedTill, CutAt = -1, PausedAt = -1, PauseEnd; public int Calls;
        public double Now => Clock.Elapsed.TotalSeconds;
        /// <summary>Second 20 of its sound is on as it is first heard.</summary>
        long Live => (long)((20 + Now) * 4) * PerSec / 4;
        public IcyStream.Opened? Open() { Calls++; return Now < RefusedTill ? null : new(new Listener(this, Live - (long)(Old * PerSec), Now), "audio/mpeg", 0, new MemoryStream()); }
        sealed class Listener(Station s, long from, double made) : Stream
        {
            long at = from;
            public override async ValueTask<int> ReadAsync(Memory<byte> to, CancellationToken ct = default)
            {
                while (true)
                {
                    if (made < s.CutAt) return 0;
                    if (s.Now >= s.HeldTill && !(made < s.PausedAt && s.Now < s.PauseEnd) && s.Live is var live && live > at)
                    { var n = (int)Math.Min(to.Length, live - at); for (var i = 0; i < n; i++) to.Span[i] = sound[(at + i) % sound.Length]; at += n; return n; }
                    await Task.Delay(50, ct);
                }
            }
            public override bool CanRead => true; public override bool CanSeek => false; public override bool CanWrite => false; public override long Length => 0; public override long Position { get; set; }
            public override void Flush() { } public override int Read(byte[] b, int o, int c) => throw new NotSupportedException(); public override long Seek(long o, SeekOrigin w) => 0; public override void SetLength(long v) { } public override void Write(byte[] b, int o, int c) { }
        }
    }

    /// <summary>[wrong]: what goes wrong, and at which second. [oldSecs]: the old sound a new listener is handed.</summary>
    static async Task<(double Silent, double Hand, string Said)> Listen(double secs, double oldSecs, params (double At, Action<Station> Wrong)[] wrong)
    {
        var s = new Station(10); var tape = new LiveTape(PerSec, "audio/mpeg", _ => ""); using var stop = new CancellationTokenSource(); var said = new List<string>();
        var run = Task.Run(() => LiveFeed.RunAsync(tape, s.Open()!, _ => Task.FromResult(s.Open()), (_, _) => { }, x => { lock (said) said.Add($"{s.Now:0.0} {x}"); }, stop.Token));
        while (tape.Secs < 9.5) await Task.Delay(20);
        s.Old = oldSecs;   // (what it hands a new listener from now on)
        double played = 0, silent = 0, last = s.Now, from = last; var next = 0; var dry = false;
        while (s.Now - from < secs)
        {
            if (next < wrong.Length && s.Now - from >= wrong[next].At) wrong[next++].Wrong(s);
            await Task.Delay(20); var now = s.Now; var step = now - last; last = now;
            // (dry, it wants a second in hand before it plays again, as the browser at least does)
            dry = tape.Secs - played < (dry ? 1 : step);
            if (dry) silent += step; else played += step;
        }
        var hand = tape.Secs - played; stop.Cancel(); try { await run; } catch (OperationCanceledException) { }
        return (silent, hand, $"silent {silent:0.0} s, {hand:0.0} s in hand, {s.Calls} calls; " + string.Join(" | ", said));
    }
    static (double, Action<Station>)[] Each(double every, int times, Action<Station> wrong) => [.. Enumerable.Range(0, times).Select(i => (2 + i * every, wrong))];
    static Action<Station> Held(double secs) => s => s.HeldTill = s.Now + secs;

    // all at once: each is a listen of its own, and one after another they were four minutes
    static readonly Dictionary<string, Lazy<Task<(double Silent, double Hand, string Said)>>> listens = new()
    {
        ["held 5 s"] = new(() => Listen(20, 10, (2, Held(5)))),
        ["held 15 s"] = new(() => Listen(30, 10, (2, Held(15)))),
        ["held 30 s"] = new(() => Listen(45, 10, (2, Held(30)))),
        ["hung up, away 15 s"] = new(() => Listen(30, 10, (2, s => { s.CutAt = s.Now; s.RefusedTill = s.HeldTill = s.Now + 15; }))),
        ["ends every 6 s"] = new(() => Listen(40, 10, Each(6, 6, s => s.CutAt = s.Now))),
        ["ends every 4 s, no old sound"] = new(() => Listen(44, 0, Each(4, 10, s => s.CutAt = s.Now))),
        ["ends every 4 s, half a second of old sound"] = new(() => Listen(44, 0.5, Each(4, 10, s => s.CutAt = s.Now))),
        ["freezes every 9 s, no old sound"] = new(() => Listen(44, 0, Each(9, 4, s => { s.PausedAt = s.Now; s.PauseEnd = double.MaxValue; }))),
        ["pauses 4 s every 8 s, no old sound"] = new(() => Listen(44, 0, Each(8, 5, s => { s.PausedAt = s.Now; s.PauseEnd = s.Now + 4; }))),
        ["slow, in pieces of 3.5 s"] = new(() => Listen(40, 10, Each(4, 9, Held(3.5)))),
    };
    static readonly Lazy<bool> begin = new(() => { foreach (var l in listens.Values) _ = l.Value; return true; });

    [Theory]
    [InlineData("held 5 s", 0, 8.5)]
    [InlineData("held 15 s", 7, 6)]   // ten in hand, so five of silence cannot be helped
    [InlineData("held 30 s", 22, 6)]
    [InlineData("hung up, away 15 s", 7.5, 6)]
    [InlineData("ends every 6 s", 0, 8.5)]
    [InlineData("ends every 4 s, no old sound", 0, 7)]   // (what was lost is made up for: else each drop takes some of what is in hand, for good)
    [InlineData("ends every 4 s, half a second of old sound", 0, 7)]
    [InlineData("freezes every 9 s, no old sound", 0, 6)]
    [InlineData("pauses 4 s every 8 s, no old sound", 0, 8)]   // the old connection goes on: nothing is lost
    [InlineData("slow, in pieces of 3.5 s", 0, 5)]
    public async Task No_silence_that_could_be_spared(string what, double most, double hand)
    {
        Assert.True(begin.Value); var r = await listens[what].Value;
        Assert.True(r.Silent <= most + 0.1 && r.Hand >= hand, $"{what}: at most {most} s of silence, at least {hand} s in hand: {r.Said}");
    }

    // the old connection's sound after a pause is the very sound that was missing: nothing left out, nothing twice
    [Fact]
    public async Task A_station_that_only_paused_loses_nothing()
    {
        var s = new Station(0); var tape = new LiveTape(PerSec, "audio/mpeg", _ => ""); using var stop = new CancellationTokenSource(); var began = 20 * PerSec;
        var run = Task.Run(() => LiveFeed.RunAsync(tape, s.Open()!, _ => Task.FromResult(s.Open()), (_, _) => { }, null, stop.Token));
        await Task.Delay(1500); s.PausedAt = s.Now; s.PauseEnd = s.Now + 3.8; await Task.Delay(5500);
        using var r = tape.Open((_, _) => { })!; var got = new byte[5 * PerSec]; for (var n = 0; n < got.Length;) n += await r.ReadAsync(got.AsMemory(n));
        stop.Cancel(); try { await run; } catch (OperationCanceledException) { }
        var first = Enumerable.Range(0, 8).Select(i => began + i * PerSec / 4).First(i => sound.AsSpan(i % sound.Length, 64).SequenceEqual(got.AsSpan(0, 64)));
        Assert.Equal(Enumerable.Range(first, got.Length).Select(i => sound[i % sound.Length]).ToArray(), got);
    }

    // the station says 128 kbps and sends 122 or 134: the player's seconds are real ones, the recording's went by the 128. After five minutes its place was past the end, or seconds off
    [Theory]
    [InlineData(16800)]
    [InlineData(16400)]
    [InlineData(15200)]
    public void A_place_in_the_sound_is_found_by_its_real_seconds(int says)
    {
        var tape = new LiveTape(says, "audio/mpeg", _ => ""); const double frameSecs = 1152 / 44100.0; var frames = (int)(400 / frameSecs);
        for (var i = 0; i < frames; i++) tape.Add(sound.AsSpan(i % 6000 * Frame, Frame));
        tape.Given("a", 0); var heard = 393.0;   // seven seconds in hand
        var at = tape.HeardAt("a", heard)!.Value; using var r = tape.Rejoin((_, _) => { }, at)!;
        var hand = (tape.Secs - r.Began) * says / Frame * frameSecs;
        Assert.InRange(hand, 6.5, 7.6);
        tape.Given("b", r.Began); Assert.InRange((tape.Secs - tape.HeardAt("b", 3)!.Value) * says / Frame * frameSecs, 3.5, 4.6);   // and counted on from a later connection
    }
}
