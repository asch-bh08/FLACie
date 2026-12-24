using FLACie.Server;
using Xunit;

namespace FLACie.Tests;

/// <summary>3s4 (24 Dec): a server admin reads that the music storage runs full before a download fails on it.</summary>
public class StorageWordsTests
{
    const long Gb = 1L << 30;
    [Theory]
    [InlineData(200 * Gb, 5, null)]
    [InlineData(8 * Gb, 5, null)]
    [InlineData(6 * Gb, 5, "Nearly full: room for about 34 more songs before downloads stop.")]
    [InlineData(5 * Gb, 5, "Nearly full: room for about one more song before downloads stop.")]
    [InlineData(4 * Gb, 5, "Less than 5 GB free: songs are no longer downloaded by themselves. Make room, or lower the limit.")]
    [InlineData(0L, 5, "The music storage is full: no song can be saved until there is room.")]
    [InlineData(0L, 0, "The music storage is full: no song can be saved until there is room.")]
    public void The_music_storage(long free, int minGb, string? said) => Assert.Equal(said, StorageService.MusicLow(free, minGb));

    [Theory]
    [InlineData(20 * Gb, 50 * Gb, null)]
    [InlineData(500L << 20, 50 * Gb, "Only 500 MB free: playlists, settings and covers may not be saved.")]
    [InlineData(0L, 0L, null)]   // the disk could not be asked: nothing is claimed
    public void The_servers_own_disk(long free, long total, string? said) => Assert.Equal(said, StorageService.DiskLow(free, total));
}
