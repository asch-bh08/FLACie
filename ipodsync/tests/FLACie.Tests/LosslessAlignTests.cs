using FLACie.Server;
using Xunit;

namespace FLACie.Tests;

public class LosslessAlignTests
{
    const int R = LosslessAlign.Rate;
    static float[] Music(int n, int seed) { var r = new Random(seed); return Enumerable.Range(0, n).Select(i => (float)((r.NextDouble() - .5) * (1 + Math.Sin(i / 300.0)))).ToArray(); }

    [Fact]
    public void Finds_the_same_recording_at_its_offset()
    {
        var song = Music(R * 10, 1);
        var m = LosslessAlign.BestLag(song[(R * 4 + 123)..(R * 7 + 123)], song[(R * 2)..(R * 10)])!;
        Assert.Equal(R * 2 + 123, m.LagSamples);
        Assert.True(m.Score > .99);
    }

    [Fact]
    public void Offset_is_file_time_minus_stream_time()
    {
        var song = Music(R * 10, 2);
        var file = new float[R / 4].Concat(song[(R * 2)..(R * 10)]).ToArray();   // 250 ms more silence before it
        var (off, gain) = LosslessAlign.Offset(song[(R * 5)..(R * 8)], 5_000, file, 2_000)!.Value;
        Assert.Equal(250, off);
        Assert.Equal(1, gain, 2);
    }

    [Fact]
    public void Another_version_is_not_swapped() => Assert.Null(LosslessAlign.Offset(Music(R * 3, 3), 0, Music(R * 8, 4), 0));

    [Fact]
    public void Loudness_is_matched_within_three_db()
    {
        Assert.Equal(1.41, LosslessAlign.MatchGain(1, .1), 3);
        Assert.Equal(1.25, LosslessAlign.MatchGain(.5, .4), 3);
        Assert.Equal(1, LosslessAlign.MatchGain(0, .4));
    }
}
