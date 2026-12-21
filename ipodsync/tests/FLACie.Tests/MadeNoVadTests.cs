using FLACie.Server;
using Xunit;

namespace FLACie.Tests;

/// 3m7, 21 Dec evening: Heads Will Roll (A-Trak Remix)'s words by ear came back empty in 3 s: Whisper's voice detection took the singing over the loud
/// beat for music and skipped it all. Nothing heard with it on: asked again with it off.
public class MadeNoVadTests
{
    [Fact] public void The_first_ask_skips_long_music() => Assert.Contains("vad_filter=true", LyricsSyncService.AsrQuery(vad: true));
    [Fact] public void The_second_ask_listens_to_everything() => Assert.DoesNotContain("vad_filter", LyricsSyncService.AsrQuery(vad: false));
    [Fact] public void Nothing_heard_is_asked_again() => Assert.True(LyricsSyncService.AskWithoutVad([]));
    [Fact] public void Words_heard_are_kept() => Assert.False(LyricsSyncService.AskWithoutVad([new FLACie.Core.MadeLyrics.Segment(12, "off with your head", 0.1)]));
}

/// 3o8 (owner, 21 Dec: "…"): Whisper's garbled words over a loud beat ("YOUmyeon2" in Heads Will Roll (A-Trak Remix)) are dropped
/// from the lines made by ear; real lines, shouted ones and names stay.
public class MadeJunkTests
{
    static List<FLACie.Core.MadeLyrics.Segment> Song(params string[] lines) => [.. lines.Select((t, i) => new FLACie.Core.MadeLyrics.Segment(i * 4, t, 0.1))];
    static readonly string[] Real = ["Silver all over everything", "Hey, dance, dance, we dance", "Have a roll, have a roll", "We will have your eyes", "Off with your head", "OH NO I SCREAM", "McDonald's in the rain"];

    [Fact] public void A_garbled_word_drops_its_line() =>
        Assert.DoesNotContain(FLACie.Core.MadeLyrics.Lines(Song([.. Real, "YOUmyeon2"])), l => l.Text.Contains("YOUmyeon"));
    [Fact] public void Real_lines_stay() =>
        Assert.Equal(Real.Length, FLACie.Core.MadeLyrics.Lines(Song(Real)).Count);
    [Fact] public void Lines_saved_before_are_cleaned_when_read() =>
        Assert.Single(FLACie.Core.MadeLyrics.Clean([new(1000, "We will have your eyes"), new(5000, "YOUmyeon2")]));
}
