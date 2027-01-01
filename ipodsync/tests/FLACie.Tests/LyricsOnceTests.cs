using System.Collections.Concurrent;
using System.Globalization;
using System.Text.Json;
using FLACie.Core;
using FLACie.Server;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging.Abstractions;
using Xunit;

namespace FLACie.Tests;

/// <summary>4x0: each song is timed once; old answers are redone once, then only new songs when they are played; the pass waits while someone plays.</summary>
public sealed class LyricsOnceTests : IDisposable
{
    readonly string root = Path.Combine(Path.GetTempPath(), "flacie-once-" + Guid.NewGuid().ToString("N"));
    readonly ConcurrentQueue<string> heard = new();
    readonly UserSession s = new("jellyfin", new JellyfinAccount("http://jf", "u1", "tester", "T"), null);

    public LyricsOnceTests() => Directory.CreateDirectory(Path.Combine(root, "lyrics"));
    public void Dispose() { try { Directory.Delete(root, true); } catch (IOException) { } }

    LyricsSyncService Service() => new(new JellyfinClient(new HttpClient(), "test"), null!, new DataPaths(root),
        new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?> { ["FLACIE_WHISPER_URL"] = "http://127.0.0.1:9" }).Build(), NullLogger<LyricsSyncService>.Instance)
    { WorkInstead = t => { heard.Enqueue(t.Title); Answer(t, LyricsSyncService.Now); return Task.CompletedTask; } };

    static Track Of(string n) => new("jf:" + n, n, "The Night Bus", "Roads", "The Night Bus", 1, 1, 40_000, 2020, "k", 0, TrackSource.Jellyfin);
    static Lyrics Words => new([.. Enumerable.Range(1, 8).Select(i => new LyricLine(i * 4000, "line number " + i))], true, "LRCLIB", [1000]);
    string SyncFile(Track t) => Path.Combine(root, "lyrics", LyricsSyncService.Key(t) + ".sync");
    void Answer(Track t, int rule) => File.WriteAllText(SyncFile(t), JsonSerializer.Serialize(new LyricsSyncService.Answer(0, 6, 8, 4000, DateTime.UtcNow, Rule: rule)));
    static async Task Until(Func<bool> done, int tries = 100) { for (var i = 0; i < tries && !done(); i++) await Task.Delay(50); }

    [Fact]
    public async Task A_song_is_timed_once()
    {
        var svc = Service();
        for (var i = 0; i < 3; i++) svc.OffsetFor(s, Of("once"), Words, played: true);
        await Until(() => heard.Count > 0);
        svc.OffsetFor(s, Of("once"), Words, played: true);
        svc.Request(s, Of("once"), Words);
        await Task.Delay(300);
        Assert.Equal(["once"], heard);
    }

    [Fact]
    public async Task A_song_that_plays_does_not_wait_in_the_pass_and_is_not_done_twice()
    {
        var later = TimeSpan.Zero;
        var activity = new PlaybackActivity { Clock = () => DateTime.UtcNow + later };
        var listening = activity.BeginStream();
        var svc = Service();
        svc.OffsetFor(s, Of("queued"), Words, played: false, sweep: true);
        await Task.Delay(300);
        Assert.Empty(heard);
        svc.OffsetFor(s, Of("queued"), Words, played: true);
        await Until(() => heard.Count > 0);
        Assert.Equal(["queued"], heard);
        listening.Dispose(); later = TimeSpan.FromMinutes(1);
        await Task.Delay(16_000);   // the pass looks again every 15 s
        Assert.Equal(["queued"], heard);
    }

    [Fact]
    public async Task The_daily_pass_hears_nothing_while_a_song_plays()
    {
        var later = TimeSpan.Zero;
        var activity = new PlaybackActivity { Clock = () => DateTime.UtcNow + later };
        var listening = activity.BeginStream();
        var lyrics = new LyricsService(new HttpClient(), null!, Path.Combine(root, "lyrics"));
        Track old = Of("old answer"), left = Of("never heard");
        foreach (var t in new[] { old, left })
        {
            var file = Path.Combine(root, "lyrics", LyricsService.CacheKey(t) + ".lrc");
            File.WriteAllText(file, "LRCLIB\t3\t" + LyricsTiming.Write([1000]) + "\n" + string.Join("\n", Words.Lines.Select(x => string.Create(CultureInfo.InvariantCulture, $"[00:{x.TimeMs / 1000:00}.00]{x.Text}"))));
            File.SetLastWriteTimeUtc(file, DateTime.UtcNow.AddDays(-9));
        }
        Answer(old, LyricsSyncService.Now - 1);
        var pass = new LyricsRetimeService(null!, lyrics, Service(), new DataPaths(root), NullLogger<LyricsRetimeService>.Instance).Pass(s, [old, left], default);
        await Task.Delay(500);
        Assert.Empty(heard);
        listening.Dispose(); later = TimeSpan.FromMinutes(1);
        await pass.WaitAsync(TimeSpan.FromSeconds(40));
        await Until(() => heard.Count >= 2);
        Assert.Equal(["never heard", "old answer"], heard.Order());
    }

    [Fact]
    public async Task Old_answers_are_redone_once_then_only_new_songs_when_played()
    {
        new PlaybackActivity();   // nobody listens
        var lyrics = new LyricsService(new HttpClient(), null!, Path.Combine(root, "lyrics"));
        void Saved(Track t, DateTime at)
        {
            var file = Path.Combine(root, "lyrics", LyricsService.CacheKey(t) + ".lrc");
            File.WriteAllText(file, "LRCLIB\t3\t" + LyricsTiming.Write([1000]) + "\n" + string.Join("\n", Words.Lines.Select(x => string.Create(CultureInfo.InvariantCulture, $"[00:{x.TimeMs / 1000:00}.00]{x.Text}"))));
            File.SetLastWriteTimeUtc(file, at);
        }
        Track old = Of("old"), left = Of("left over"), fresh = Of("fresh");
        Saved(old, DateTime.UtcNow.AddDays(-9)); Answer(old, LyricsSyncService.Now - 1);
        Saved(left, DateTime.UtcNow.AddDays(-9));
        var svc = Service();
        var pass = new LyricsRetimeService(null!, lyrics, svc, new DataPaths(root), NullLogger<LyricsRetimeService>.Instance);

        await pass.Pass(s, [old, left], default);
        await Until(() => heard.Count >= 2);
        Assert.Equal(["left over", "old"], heard.Order());
        Assert.False(svc.Stale(old));

        // a song whose words were saved since (nobody played it) is left for its first play; the others are done with
        Saved(fresh, DateTime.UtcNow.AddMinutes(1));
        await pass.Pass(s, [old, left, fresh], default);
        await Task.Delay(300);
        Assert.Equal(2, heard.Count);
        svc.OffsetFor(s, fresh, Words, played: true);
        await Until(() => heard.Count >= 3);
        Assert.Equal("fresh", heard.Last());
    }
}
