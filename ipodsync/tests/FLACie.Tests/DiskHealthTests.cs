using FLACie.Server;
using Xunit;

namespace FLACie.Tests;

/// <summary>4i9 (24 Dec): the server's own answer about its disk, asked by the watcher on another machine.</summary>
public class DiskHealthTests
{
    static readonly TimeSpan Short = TimeSpan.FromMilliseconds(150), None = TimeSpan.Zero;

    [Fact]
    public async Task A_working_disk_is_ok_and_leaves_one_small_file()
    {
        var d = Directory.CreateTempSubdirectory("disk-");
        try
        {
            var h = new DiskHealth(d.FullName, fresh: None);
            for (var i = 0; i < 3; i++) Assert.True((await h.AskAsync()).Fine);
            Assert.Single(d.GetFiles());
        }
        finally { d.Delete(true); }
    }

    [Fact]
    public async Task A_read_only_disk_a_full_one_and_a_broken_one_are_told_apart()
    {
        async Task<string> With(Exception e) => (await new DiskHealth("x", write: _ => throw e).AskAsync()).State;
        Assert.Equal("read-only", await With(new IOException("Read-only file system : '/data/.disk-check'", 30)));
        Assert.Equal("read-only", await With(new UnauthorizedAccessException()));
        Assert.Equal("full", await With(new IOException("No space left on device", 28)));
        Assert.Equal("failing", await With(new IOException("Input/output error", 5)));
    }

    [Fact]
    public async Task A_frozen_disk_is_stuck_with_one_write_waiting_and_ok_again_after()
    {
        using var frozen = new ManualResetEventSlim(); var writes = 0;
        var h = new DiskHealth("x", Short, None, _ => { Interlocked.Increment(ref writes); frozen.Wait(TimeSpan.FromSeconds(30)); });
        var all = await Task.WhenAll(Enumerable.Range(0, 20).Select(_ => h.AskAsync()));
        Assert.All(all, a => { Assert.Equal("stuck", a.State); Assert.False(a.Fine); });
        Assert.Equal("stuck", (await h.AskAsync()).State);
        Assert.Equal(1, writes);
        frozen.Set();
        for (var i = 0; i < 100 && !(await h.AskAsync()).Fine; i++) await Task.Delay(20);
        Assert.True((await h.AskAsync()).Fine);
    }

    [Fact]
    public async Task Asked_a_hundred_times_it_writes_once()
    {
        var writes = 0; var h = new DiskHealth("x", write: _ => Interlocked.Increment(ref writes));
        for (var i = 0; i < 100; i++) await h.AskAsync();
        Assert.Equal(1, writes);
    }
}
