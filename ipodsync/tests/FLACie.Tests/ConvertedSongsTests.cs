using System.Net;
using FLACie.Server;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace FLACie.Tests;

// 3q8 (22 Dec): a song Jellyfin converts on the way is kept as an ordinary file while it plays.
public class ConvertedSongsTests
{
    static byte[] Mp3(int bytes) { var b = new byte[bytes]; b[0] = 0xFF; b[1] = 0xFB; b[2] = 0xD0; return b; }   // 256 kbit/s: 32 bytes a millisecond
    static HttpResponseMessage Ok(Stream s) => new(HttpStatusCode.OK) { Content = new StreamContent(s) };
    static readonly TimeSpan Soon = TimeSpan.FromSeconds(10);

    /// <summary>Gives its first half, then waits for the word to go on.</summary>
    sealed class Slow(byte[] all, Task go) : MemoryStream(all)
    {
        public override async ValueTask<int> ReadAsync(Memory<byte> to, CancellationToken ct = default)
        {
            if (Position >= Length / 2) await go.WaitAsync(ct);
            return await base.ReadAsync(to[..(int)Math.Min(to.Length, Math.Max(1, Length / 2))], ct);
        }
    }

    [Fact]
    public async Task Two_listeners_share_one_conversion_and_hear_it_as_it_comes()
    {
        using var songs = new ConvertedSongs(); var asked = 0; var go = new TaskCompletionSource(); var all = Mp3(32_000);
        Task<HttpResponseMessage> Open(CancellationToken _) { asked++; return Task.FromResult(Ok(new Slow(all, go.Task))); }
        using var a = songs.Want("s", 1000, Open); using var b = songs.Want("s", 1000, Open);
        Assert.True(await a.Job.Opened.WaitAsync(Soon));
        var heard = new MemoryStream(); var follow = ConvertedSongs.FollowAsync(a.Job, heard, default);
        for (var i = 0; i < 200 && heard.Length == 0; i++) await Task.Delay(10);
        Assert.True(heard.Length > 0); Assert.False(a.Job.Done.IsCompleted);   // sound before the whole song is there
        go.SetResult();
        Assert.True(await follow.WaitAsync(Soon)); Assert.Equal(all, heard.ToArray());
        Assert.True(b.Job.Complete); Assert.Equal(all.Length, new FileInfo(b.Job.Path).Length); Assert.Equal(1, asked);
    }

    [Fact]
    public async Task One_that_broke_off_is_not_kept_and_is_asked_for_again()
    {
        using var songs = new ConvertedSongs(); var asked = 0;
        Task<HttpResponseMessage> Open(CancellationToken _) => Task.FromResult(asked++ == 0 ? Ok(new MemoryStream(Mp3(9_000))) : Ok(new MemoryStream(Mp3(32_000))));
        using (var a = songs.Want("s", 1000, Open)) Assert.False(await a.Job.Done.WaitAsync(Soon));
        using var b = songs.Want("s", 1000, Open); Assert.True(await b.Job.Done.WaitAsync(Soon));
    }

    [Fact]
    public async Task One_nobody_waits_for_any_more_is_stopped()
    {
        using var songs = new ConvertedSongs { Unwanted = TimeSpan.FromMilliseconds(50) };
        var a = songs.Want("s", 1000, _ => Task.FromResult(Ok(new Slow(Mp3(32_000), new TaskCompletionSource().Task))));
        await a.Job.Opened.WaitAsync(Soon); a.Dispose();
        Assert.False(await a.Job.Done.WaitAsync(Soon));
    }

    [Fact]
    public async Task The_least_used_go_when_there_are_too_many()
    {
        using var songs = new ConvertedSongs { MaxBytes = 70_000 }; var jobs = new List<ConvertedSongs.Job>();
        foreach (var k in new[] { "a", "b", "c" }) { using var l = songs.Want(k, 1000, _ => Task.FromResult(Ok(new MemoryStream(Mp3(32_000))))); await l.Job.Done.WaitAsync(Soon); jobs.Add(l.Job); }
        for (var i = 0; i < 100 && File.Exists(jobs[0].Path); i++) await Task.Delay(20);
        Assert.False(File.Exists(jobs[0].Path)); Assert.True(File.Exists(jobs[1].Path)); Assert.True(File.Exists(jobs[2].Path));
    }

    // 4n1: a FLAC sent as it is, of a known length: the jumps in it are answered from the copy as soon as that has the place
    [Fact]
    public async Task A_jump_is_answered_from_the_copy_once_it_has_the_place()
    {
        using var songs = new ConvertedSongs(); var go = new TaskCompletionSource(); var all = new byte[2_000_000]; new Random(4).NextBytes(all);
        HttpResponseMessage Known() { var r = Ok(new Slow(all, go.Task)); r.Content.Headers.ContentLength = all.Length; return r; }
        using var a = songs.Want("whole", 1000, _ => Task.FromResult(Known()));
        Assert.True(await a.Job.Opened.WaitAsync(Soon)); Assert.Equal(all.Length, a.Job.Total);
        for (var i = 0; i < 200 && !await a.Job.HoldsAsync(500_000, TimeSpan.Zero, default); i++) await Task.Delay(10);
        var part = new MemoryStream(); Assert.True(await ConvertedSongs.FollowAsync(a.Job, part, 500_000, 599_999, default).WaitAsync(Soon));
        Assert.Equal(all[500_000..600_000], part.ToArray());
        Assert.False(await a.Job.HoldsAsync(1_900_000, TimeSpan.FromMilliseconds(100), default).WaitAsync(Soon));   // not there yet: Jellyfin is asked
        go.SetResult(); Assert.True(await a.Job.Done.WaitAsync(Soon));
        Assert.True(await a.Job.HoldsAsync(1_900_000, TimeSpan.Zero, default)); Assert.False(await a.Job.HoldsAsync(all.Length, TimeSpan.Zero, default));
        var end = new MemoryStream(); Assert.True(await ConvertedSongs.FollowAsync(a.Job, end, 1_900_000, all.Length - 1, default).WaitAsync(Soon)); Assert.Equal(all[1_900_000..], end.ToArray());
    }

    [Fact]
    public async Task A_copy_of_a_file_that_was_changed_since_is_let_go()
    {
        using var songs = new ConvertedSongs(); var asked = 0;
        Task<HttpResponseMessage> Open(CancellationToken _) { asked++; var r = Ok(new MemoryStream(Mp3(32_000))); r.Content.Headers.ContentLength = 32_000; return Task.FromResult(r); }
        using (var a = songs.Want("whole", 1000, Open)) Assert.True(await a.Job.Done.WaitAsync(Soon));
        songs.Changed("whole", 32_000); using (songs.Want("whole", 1000, Open)) Assert.Equal(1, asked);
        songs.Changed("whole", 40_000); using var b = songs.Want("whole", 1000, Open); await b.Job.Done.WaitAsync(Soon); Assert.Equal(2, asked);
    }

    // Jellyfin went quiet in the middle with the connection still open: everyone who tried the song again was given the same dead conversion, silent for 15 minutes
    [Fact]
    public async Task One_that_goes_quiet_half_way_is_given_up_and_the_next_try_plays()
    {
        using var songs = new ConvertedSongs { Stalled = TimeSpan.FromMilliseconds(100) }; var asked = 0;
        Task<HttpResponseMessage> Open(CancellationToken _) => Task.FromResult(asked++ == 0 ? Ok(new Slow(Mp3(32_000), new TaskCompletionSource().Task)) : Ok(new MemoryStream(Mp3(32_000))));
        using var a = songs.Want("s", 1000, Open);
        Assert.True(await a.Job.Opened.WaitAsync(Soon));
        Assert.False(await a.Job.Done.WaitAsync(Soon));
        using var b = songs.Want("s", 1000, Open); Assert.True(await b.Job.Done.WaitAsync(Soon));
    }

    // the folder went only when the server was stopped neatly: killed or crashed, up to 600 MB stayed on the disk each time
    [Fact]
    public async Task What_a_crashed_server_left_is_cleared_and_what_a_running_one_uses_is_not()
    {
        var root = Directory.CreateTempSubdirectory("flacie-convroot").FullName;
        try
        {
            var dead = Directory.CreateDirectory(Path.Combine(root, "flacie-converted-dead")).FullName; File.WriteAllText(Path.Combine(dead, "in-use"), ""); File.WriteAllBytes(Path.Combine(dead, "a.mp3"), new byte[9]);
            var older = Directory.CreateDirectory(Path.Combine(root, "flacie-converted-older")).FullName; File.WriteAllBytes(Path.Combine(older, "a.mp3"), new byte[9]); Directory.SetLastWriteTimeUtc(older, DateTime.UtcNow.AddDays(-1));   // from before folders were marked
            var other = Directory.CreateDirectory(Path.Combine(root, "somebody-elses")).FullName; Directory.SetLastWriteTimeUtc(other, DateTime.UtcNow.AddDays(-1));
            using var running = new ConvertedSongs(root); using var l = running.Want("s", 1000, _ => Task.FromResult(Ok(new MemoryStream(Mp3(32_000)))));
            Assert.True(await l.Job.Done.WaitAsync(Soon));
            using var second = new ConvertedSongs(root);
            Assert.False(Directory.Exists(dead)); Assert.False(Directory.Exists(older));
            Assert.True(File.Exists(l.Job.Path)); Assert.True(Directory.Exists(other));
        }
        finally { Directory.Delete(root, true); }
    }

    [Fact]
    public void The_server_can_make_it_without_being_told_a_folder()
    {
        using var services = new ServiceCollection().AddSingleton<ConvertedSongs>().BuildServiceProvider();
        Assert.NotNull(services.GetRequiredService<ConvertedSongs>());
    }
}
