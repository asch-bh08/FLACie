using FLACie.Server;
using Xunit;

namespace FLACie.Tests;

/// <summary>3s4, 23 Dec: what the server holds is given back after a big piece of work, and whole songs are never read many at a time.</summary>
public class ServerMemoryTests
{
    const long MB = 1 << 20;

    [Fact]
    public void Memory_is_given_back_when_it_has_grown_by_half_and_not_again_and_again()
    {
        var min = TimeSpan.FromMinutes(30);
        Assert.False(Memory.Due(400 * MB, 0, false, min));             // a small server is left alone
        Assert.True(Memory.Due(970 * MB, 0, false, min));              // after the first reading of a big library
        Assert.False(Memory.Due(970 * MB, 900 * MB, false, min));      // it is really in use: no pause for nothing
        Assert.False(Memory.Due(970 * MB, 250 * MB, false, TimeSpan.FromMinutes(1)));
        Assert.False(Memory.Due(800 * MB, 250 * MB, true, min));       // music plays: only when it is a lot
        Assert.True(Memory.Due(3400 * MB, 400 * MB, true, min));
    }

    // 4l1, 25 Dec: the pause fell on whoever opened a page at that moment
    [Fact]
    public void Somebody_on_a_page_is_not_kept_waiting_for_it()
    {
        PageUse.Touch(100_000);
        Assert.True(PageUse.LatelyAt(100_000)); Assert.True(PageUse.LatelyAt(129_999)); Assert.False(PageUse.LatelyAt(130_000));
        Assert.False(Memory.Due(970 * MB, 400 * MB, PageUse.LatelyAt(110_000), TimeSpan.FromMinutes(30)));
        Assert.True(Memory.Due(970 * MB, 400 * MB, PageUse.LatelyAt(140_000), TimeSpan.FromMinutes(30)));
    }

    [Fact]
    public void Song_starts_nobody_came_for_go_by_themselves()
    {
        long now = 1000; var c = new SongHeadCache(6, 48 * MB, TimeSpan.FromMinutes(10), () => now);
        c.Put("me", "a", new byte[MB], 9 * MB, "audio/flac"); now += 6 * 60_000; c.Put("me", "b", new byte[MB], 9 * MB, "audio/flac");
        c.DropOld(); Assert.Equal(2 * MB, c.Held);
        now += 5 * 60_000; c.DropOld(); Assert.Equal(MB, c.Held); Assert.NotNull(c.Get("me", "b"));
        now += 6 * 60_000; c.DropOld(); Assert.Equal(0, c.Held);
    }

    static byte[] Flac() => File.ReadAllBytes(Path.Combine(AppContext.BaseDirectory, "TestAudio", "quiet-then-loud.flac"));

    [Fact]
    public async Task Whole_songs_are_read_two_at_a_time_and_a_song_asked_for_twice_once()
    {
        var dir = Directory.CreateTempSubdirectory().FullName; int now = 0, most = 0, reads = 0;
        async Task<byte[]?> Read()
        {
            Interlocked.Increment(ref reads); var n = Interlocked.Increment(ref now); lock (dir) most = Math.Max(most, n);
            await Task.Delay(20); Interlocked.Decrement(ref now); return Flac();
        }
        // twelve songs, each asked for by two people at once
        await Task.WhenAll(Enumerable.Range(0, 24).Select(i => RoughWaves.MakeAsync(Path.Combine(dir, $"{i % 12}.bin.rough"), Read, default)));
        Assert.InRange(most, 1, RoughWaves.AtOnce);
        Assert.InRange(reads, 12, 13);   // (the same song on both turns at the very start)
        Assert.Equal(12, Directory.GetFiles(dir).Length);   // nothing half made beside them
        Assert.All(Directory.GetFiles(dir), f => Assert.Equal(200, new FileInfo(f).Length));
    }

    [Fact]
    public async Task A_song_gone_on_from_or_that_cannot_be_kept_leaves_nothing_and_holds_up_nobody()
    {
        var dir = Directory.CreateTempSubdirectory().FullName; var file = Path.Combine(dir, "x.rough");
        using var gone = new CancellationTokenSource(); gone.Cancel();
        await RoughWaves.MakeAsync(file, () => throw new OperationCanceledException(), gone.Token);
        await RoughWaves.MakeAsync(file, () => Task.FromCanceled<byte[]?>(gone.Token), default);
        await RoughWaves.MakeAsync(file, () => Task.FromResult<byte[]?>(null), default);              // Jellyfin is away
        await RoughWaves.MakeAsync(Path.Combine(dir, "no such folder", "x.rough"), () => Task.FromResult<byte[]?>(Flac()), default);   // the disk takes nothing
        Assert.Empty(Directory.GetFiles(dir));
        await RoughWaves.MakeAsync(file, () => Task.FromResult<byte[]?>(Flac()), default).WaitAsync(TimeSpan.FromSeconds(5));
        Assert.True(File.Exists(file));
    }
}
