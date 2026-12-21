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
