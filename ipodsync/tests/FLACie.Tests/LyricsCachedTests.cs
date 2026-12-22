using FLACie.Core;
using Xunit;

namespace FLACie.Tests;

/// <summary>Queue item 9: the rerun of the by-ear timing starts only from lyrics already saved on the server (no outside lookups to find them).</summary>
public class LyricsCachedTests
{
    static Track T(string title) => new($"/m/{title}.flac", title, "Artist", "Album", "Artist", 1, 1, 200_000, 2000, null, 0, TrackSource.Jellyfin);

    [Fact]
    public void Only_songs_with_saved_lyrics_count_and_a_saved_miss_does_not()
    {
        var dir = Path.Combine(Path.GetTempPath(), "lyr-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(dir);
        try
        {
            var svc = new LyricsService(new HttpClient(), null!, dir);
            File.WriteAllText(Path.Combine(dir, LyricsService.CacheKey(T("Have")) + ".lrc"), "LRCLIB\n[00:01.00]hello\n");
            File.WriteAllText(Path.Combine(dir, LyricsService.CacheKey(T("Miss")) + ".lrc"), "#none\n");
            Assert.True(svc.HasSaved(T("Have")));
            Assert.False(svc.HasSaved(T("Miss")));
            Assert.False(svc.HasSaved(T("Never")));
        }
        finally { Directory.Delete(dir, true); }
    }

    [Fact]
    public async Task Only_the_latest_songs_words_are_held_in_memory_and_the_rest_come_from_the_disk()
    {
        var dir = Path.Combine(Path.GetTempPath(), "lyr-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(dir);
        try
        {
            var svc = new LyricsService(new HttpClient(), null!, dir);
            for (var i = 0; i < 900; i++)
            {
                File.WriteAllText(Path.Combine(dir, LyricsService.CacheKey(T("Song " + i)) + ".lrc"), $"LRCLIB\t3\t\n[00:01.00]line of {i}\n");
                Assert.Equal($"line of {i}", (await svc.GetAsync(T("Song " + i), null))!.Lines[0].Text);
            }
            Assert.InRange(svc.Held, 250, 400);
            Assert.Equal("line of 0", (await svc.GetAsync(T("Song 0"), null))!.Lines[0].Text);
        }
        finally { Directory.Delete(dir, true); }
    }
}
