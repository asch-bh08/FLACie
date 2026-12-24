using FLACie.Server;
using Xunit;

namespace FLACie.Tests;

/// <summary>The seek bar's exact shape as a browser sends it: the first one is kept for good, so a broken one must never be the one that is kept.</summary>
public class WaveKeepTests : IDisposable
{
    readonly string dir = Directory.CreateTempSubdirectory("flacie-wave").FullName;
    public void Dispose() { try { Directory.Delete(dir, true); } catch (Exception) { } }
    static int[] Bars(int v) => Enumerable.Repeat(v, 200).ToArray();

    [Theory]
    [InlineData(0)]    // a full disk makes the file and takes nothing
    [InlineData(37)]   // the server stopped half way
    public async Task A_shape_cut_off_half_way_is_not_shown_and_the_next_one_sent_takes_its_place(int bytes)
    {
        var file = Path.Combine(dir, "a.bin");
        await File.WriteAllBytesAsync(file, new byte[bytes]);
        Assert.Null(await RoughWaves.KeptAsync(file));
        await RoughWaves.KeepAsync(file, Bars(9));
        Assert.Equal(200, (await RoughWaves.KeptAsync(file))!.Length);
        await RoughWaves.KeepAsync(file, Bars(5));   // a whole one stays: the first is kept
        Assert.Equal(9, (await RoughWaves.KeptAsync(file))![0]);
        Assert.Single(Directory.GetFiles(dir));
    }

    [Fact]
    public async Task A_shape_that_cannot_be_written_is_only_not_kept()
    {
        var file = Path.Combine(dir, "gone", "a.bin");
        await RoughWaves.KeepAsync(file, Bars(9));
        Assert.Null(await RoughWaves.KeptAsync(file));
    }
}
