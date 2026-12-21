using System.Text.Json;
using FLACie.Core;
using FLACie.Server;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging.Abstractions;
using Xunit;

namespace FLACie.Tests;

/// Owner, 21 Dec (3m7, Heads Will Roll (A-Trak Remix)): "…". The lyrics were timed for another version and could not be lined up to this recording, so they fell back to plain words.
/// Then the words Whisper heard in this recording, timed to it, are shown instead.
public class LyricsFitFallbackTests
{
    [Fact]
    public void Lyrics_that_could_not_be_lined_up_use_the_words_heard_in_this_recording()
    {
        var root = Path.Combine(Path.GetTempPath(), "flacie-fit-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(Path.Combine(root, "lyrics"));
        try
        {
            var t = new Track("/music/hwr.flac", "Heads Will Roll (A-Trak Remix)", "Yeah Yeah Yeahs", "Heads Will Roll", "Yeah Yeah Yeahs", 1, 1, 383_000, 2009, "k", 0, TrackSource.Jellyfin);
            var key = LyricsSyncService.Key(t);
            File.WriteAllText(Path.Combine(root, "lyrics", key + ".fit"), """{"Lines":[],"At":"2026-12-21T15:21:15Z"}""");
            File.WriteAllText(Path.Combine(root, "lyrics", key + ".made"), JsonSerializer.Serialize(new { Lines = new[] { new LyricLine(31_000, "Off with your head"), new LyricLine(35_000, "Dance, dance 'til you're dead") }, At = DateTime.UtcNow }));
            var svc = new LyricsSyncService(new JellyfinClient(new HttpClient(), "test"), null!, new DataPaths(root), new ConfigurationBuilder().Build(), NullLogger<LyricsSyncService>.Instance);
            var wrongVersion = new Lyrics([new LyricLine(10_000, "Off with your head")], true, "lrclib");
            var s = new UserSession("jellyfin", new JellyfinAccount("http://jf", "u1", "tester", "T"), null);
            var got = svc.Fitted(s, t, wrongVersion);
            Assert.NotNull(got);
            Assert.True(got!.Synced);
            Assert.Equal(31_000, got.Lines[0].TimeMs);
        }
        finally { try { Directory.Delete(root, true); } catch (IOException) { } }
    }
}

/// 3m7 again: Heads Will Roll (A-Trak Remix) was heard over 90 s of its instrumental build-up: 0 of 55 lines agreed but too few words were heard
/// to call the lyrics wrong, so they stayed out of time. Nothing agreeing at all is heard over the whole song instead.
public class LyricsUnheardTests
{
    [Fact] public void No_line_agreeing_with_few_words_heard_is_heard_over_the_whole_song() =>
        Assert.True(LyricsSync.HearWhole(new LyricsSync.Result(0, 0, 55), heardWords: 12, linesHeard: 9));
    [Fact] public void Lines_that_agree_are_left_alone() =>
        Assert.False(LyricsSync.HearWhole(new LyricsSync.Result(300, 6, 55), heardWords: 40, linesHeard: 9));
    [Fact] public void A_song_with_hardly_any_lines_in_the_stretch_is_left_alone() =>
        Assert.False(LyricsSync.HearWhole(new LyricsSync.Result(0, 0, 55), heardWords: 12, linesHeard: 2));
}
