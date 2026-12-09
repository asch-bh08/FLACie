using FLACie.Core;
using Xunit;

namespace FLACie.Tests;

// Lyrics made by ear (9 Dec): Whisper's segments become lines; what it makes up over music is dropped; an instrumental gets none.
public class MadeLyricsTests
{
    static MadeLyrics.Segment S(double at, string text, double noSpeech = .1) => new(at, text, noSpeech);

    [Fact]
    public void Sung_segments_become_timed_lines()
    {
        var l = MadeLyrics.Lines([S(12.4, " I've been waiting all night "), S(15.9, "For you to call me back"), S(19.2, "♪ Say my name ♪"), S(22.0, "Say it again")]);
        Assert.Equal([12_400L, 15_900, 19_200, 22_000], l.Select(x => x.TimeMs));
        Assert.Equal("Say my name", l[2].Text);
    }

    [Fact]
    public void Sung_lines_Whisper_rates_as_maybe_music_are_kept()
    {
        // Fancy, heard on the server (9 Dec): every sung window read .62
        Assert.Equal(4, MadeLyrics.Lines([S(8.3, "First things first, I'm the realest", .62), S(10.3, "Drop this and let the whole world feel it", .62),
            S(13.3, "And I'm still in the murder business", .62), S(15.3, "I can hold you down", .62)]).Count);
    }

    [Fact]
    public void An_instrumental_gets_none_rather_than_made_up_words()
    {
        Assert.Empty(MadeLyrics.Lines([S(1, "♪"), S(30, "Thank you for watching!"), S(60, "Music", .9), S(90, "Please subscribe")]));
    }

    [Fact]
    public void Music_heard_as_words_and_a_stuck_loop_are_dropped()
    {
        var segs = new List<MadeLyrics.Segment> { S(1, "Line one"), S(2, "Line two"), S(3, "noise", .95) };
        for (var i = 0; i < 10; i++) segs.Add(S(10 + i, "Over and over"));
        segs.Add(S(30, "Line three"));
        var l = MadeLyrics.Lines(segs);
        Assert.DoesNotContain(l, x => x.Text == "noise");
        Assert.Equal(4, l.Count(x => x.Text == "Over and over"));
        Assert.Equal("Line three", l[^1].Text);
    }
}
