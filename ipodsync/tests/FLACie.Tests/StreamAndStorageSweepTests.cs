using FLACie.Core;
using FLACie.Server;
using Microsoft.AspNetCore.DataProtection;
using Xunit;

namespace FLACie.Tests;

// 3s4: playing Apple Lossless and the storage numbers.
public class StreamAndStorageSweepTests : IDisposable
{
    readonly string dir = Directory.CreateTempSubdirectory("flacie-sweep").FullName;
    public void Dispose() { try { Directory.Delete(dir, true); } catch (Exception) { } }

    // skipping a song while the server was still looking at its file: the cancelled look was kept, and the song never played again until a restart
    [Fact]
    public async Task A_song_skipped_while_its_file_was_being_looked_at_still_plays_the_next_time()
    {
        var cache = new AlacCache(); using var skipped = new CancellationTokenSource();
        var go = new TaskCompletionSource(); var looked = 0;
        async Task<AlacInfo?> Look(CancellationToken ct) { looked++; await go.Task.WaitAsync(ct); return null; }
        var first = cache.Get("song", Look, skipped.Token);
        skipped.Cancel();
        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => first);
        go.SetResult();
        Assert.Null(await cache.Get("song", Look, default).WaitAsync(TimeSpan.FromSeconds(5)));
        Assert.Equal(1, looked);   // the look went on, and served this play
    }

    [Fact]
    public async Task A_look_that_failed_or_ran_out_of_time_is_done_again()
    {
        var cache = new AlacCache();
        await Assert.ThrowsAsync<IOException>(() => cache.Get("song", _ => throw new IOException("busy"), default));
        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => cache.Get("song", _ => throw new TaskCanceledException("no answer"), default));
        Assert.Null(await cache.Get("song", _ => Task.FromResult<AlacInfo?>(null), default));
    }

    [Fact]
    public async Task One_listener_skipping_does_not_stop_the_look_another_waits_for()
    {
        var cache = new AlacCache(); using var skipped = new CancellationTokenSource();
        var go = new TaskCompletionSource();
        async Task<AlacInfo?> Look(CancellationToken ct) { await go.Task.WaitAsync(ct); return null; }
        var one = cache.Get("song", Look, skipped.Token); var two = cache.Get("song", Look, default);
        skipped.Cancel();
        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => one);
        go.SetResult();
        Assert.Null(await two.WaitAsync(TimeSpan.FromSeconds(5)));
    }

    sealed class Made(long length) : IRangeSource
    {
        public long Length => length;
        public Task<byte[]> ReadAsync(long offset, int count, CancellationToken ct) => Task.FromResult(Array.Empty<byte>());
    }

    // 23 Dec: the layout of a song's old file was kept by its name, so a replaced file was read with it and never played until a restart
    [Fact]
    public async Task A_song_whose_file_was_replaced_is_looked_at_again_and_an_unchanged_one_is_not()
    {
        var cache = new AlacCache(); long size = 1000; var looks = 0;
        Task<(IRangeSource Src, AlacInfo Info)?> Play() => cache.OpenAsync("song", _ => Task.FromResult<IRangeSource>(new Made(size)), (src, _) => { looks++; return Task.FromResult<AlacInfo?>(new AlacInfo { TotalSamples = src.Length }); }, default);
        Assert.Equal(1000, (await Play())!.Value.Info.TotalSamples);
        await Play(); Assert.Equal(1, looks);
        size = 2000;
        Assert.Equal(2000, (await Play())!.Value.Info.TotalSamples);
    }

    [Fact]
    public async Task A_song_that_is_not_Apple_Lossless_is_asked_about_once_in_ten_minutes()
    {
        var now = new DateTime(2026, 12, 23, 0, 0, 0, DateTimeKind.Utc); var cache = new AlacCache(() => now); var opened = 0; AlacInfo? found = null;
        Task<(IRangeSource Src, AlacInfo Info)?> Play() => cache.OpenAsync("song", _ => { opened++; return Task.FromResult<IRangeSource>(new Made(1000 + opened)); }, (_, _) => Task.FromResult(found), default);
        Assert.Null(await Play()); Assert.Null(await Play()); Assert.Equal(1, opened);
        found = new AlacInfo(); now = now.AddMinutes(11);   // since then replaced by an Apple Lossless one
        Assert.NotNull(await Play());
    }

    [Fact]
    public void The_folder_is_measured_once_a_minute_not_at_every_redraw()
    {
        var paths = new DataPaths(dir); var now = new DateTime(2026, 12, 22, 0, 0, 0, DateTimeKind.Utc);
        Directory.CreateDirectory(Path.Combine(dir, "art")); File.WriteAllBytes(Path.Combine(dir, "art", "a"), new byte[1000]); File.WriteAllBytes(Path.Combine(dir, "b"), new byte[10]);
        var states = new UserStateStore(paths, new EphemeralDataProtectionProvider());
        var storage = new StorageService(paths, new StorageGuard(states), new JellyfinClient(new HttpClient(), "dev"), () => now);
        var s = new UserSession("nas", null, null) { Id = "u" };
        var r = storage.Quick(s);
        Assert.Equal(1010, r.DataBytes);
        Assert.Equal([("art", 1000L), ("other", 10L)], r.DataParts);
        File.WriteAllBytes(Path.Combine(dir, "art", "c"), new byte[500]);
        Assert.Equal(1010, storage.Quick(s).DataBytes);
        now = now.AddSeconds(61);
        Assert.Equal(1510, storage.Quick(s).DataBytes);
    }

    [Theory]
    [InlineData("Song.aiff", true)] [InlineData("Song.AIF", true)] [InlineData("Song.dsf", true)] [InlineData("Song.mpc", true)] [InlineData("Song.wma", true)] [InlineData("Song.ape", true)]
    [InlineData("Song.flac", false)] [InlineData("Song.mp3", false)] [InlineData("Song.m4a", false)] [InlineData("Song.opus", false)] [InlineData("Song.wav", false)]
    public void A_format_no_browser_plays_is_converted_and_the_others_are_sent_as_they_are(string file, bool converted) =>
        Assert.Equal(converted, MediaInfo.NotPlayableInBrowsers.Contains(MediaInfo.FromExtension(file)));

    [Theory]
    [InlineData("Song.opus", "opus.webm", true)] [InlineData("Song.ogg", "opus.webm", false)] [InlineData("Song.oga", "opus.ogg.webm", true)] [InlineData("Song.opus", "", false)] [InlineData("Song.opus", null, false)]
    [InlineData("Song.flac", "flac.opus", false)] [InlineData("Song.wma", null, true)]
    public void A_format_this_browser_says_it_cannot_play_is_converted_too(string file, string? cant, bool converted) => Assert.Equal(converted, MediaInfo.Converts(file, cant));

    [Fact]
    public void A_station_without_a_logo_is_never_looked_up_as_a_song()
    {
        LiveRadio.Station St(string logo) => new("a", "Lab Rock USA", "https://x/a", logo, ["rock"], "United States", "US", "english", "AAC", 128, 1);
        Assert.Null(Art.KeyFor(LiveRadio.AsTrack(St("")))); Assert.StartsWith("ex", Art.KeyFor(LiveRadio.AsTrack(St("https://x/logo.png"))));
        Assert.StartsWith("it", Art.KeyFor(new Track("p", "Song", "Artist", "Artist", "Album", 0, 0, 0, 0, null, 0, TrackSource.Cloud)));
    }
}
