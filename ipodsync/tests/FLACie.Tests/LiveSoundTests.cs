using FLACie.Core;
using Xunit;

namespace FLACie.Tests;

/// <summary>Live lyrics lined up by the sound itself (owner, 16 Dec, queue 1s7: "the lyrics start from the start of the song no matter when you join").</summary>
public class LiveSoundTests
{
    static readonly DateTime T0 = new(2026, 12, 17, 12, 0, 0, DateTimeKind.Utc);
    static LiveSound With(double secs, double per = 1000)
    {
        var s = new LiveSound();
        for (var i = 1; i <= secs; i++) s.Keep(new byte[(int)per], per, i);
        return s;
    }

    [Fact]
    public void A_clip_is_the_last_ten_seconds_and_says_where_it_began()
    {
        var c = With(40).Clip();
        Assert.NotNull(c);
        Assert.Equal(10_000, c.Value.Sound.Length);
        Assert.Equal(30, c.Value.From, 3);
        Assert.Null(With(5).Clip());   // too little to know a song by
    }

    [Fact]
    public void The_song_began_where_the_sound_says_it_did()
    {
        var s = new LiveSound();
        Assert.True(s.Due("A - B", 30, T0));
        s.Trying("A - B", T0);
        s.Placed("A - B", from: 30, at: 95);   // tuned in 65 s into the song: it began 65 s before the stream
        Assert.Equal(-65, s.StartOf("A - B", 40));
        Assert.False(s.Due("A - B", 45, T0.AddMinutes(1)));
        Assert.Null(s.StartOf("C - D", 40));
    }

    [Fact]
    public void It_tries_again_while_the_presenter_talks_and_gives_up_in_the_end()
    {
        var s = new LiveSound(); var now = T0;
        for (var i = 0; i < LiveSound.MaxTries; i++)
        {
            Assert.True(s.Due("A - B", 10, now)); Assert.True(s.Unsure("A - B"));
            s.Trying("A - B", now);
            Assert.False(s.Due("A - B", 10, now.AddSeconds(2)));
            now = now.AddSeconds(LiveSound.EverySecs + 1);
        }
        Assert.False(s.Due("A - B", 10, now));
        Assert.False(s.Unsure("A - B"));   // the station's own word is used from here
        Assert.True(s.Due("C - D", 10, now));   // the next song has its own tries
    }

    [Fact]
    public void The_same_song_hours_later_is_lined_up_afresh()
    {
        var s = new LiveSound();
        s.Trying("A - B", T0); s.Placed("A - B", 30, 95);
        Assert.Null(s.StartOf("A - B", 7200));
        Assert.True(s.Due("A - B", 7200, T0.AddHours(2)));
    }

    [Theory]
    [InlineData("Choice", "MK ft. Kareen Lomax", "Choice (feat. Kareen Lomax)", "MK", true)]
    [InlineData("Waiting All Night", "Rudimental", "Rudimental", "Waiting All Night", true)]   // sent the other way round
    [InlineData("Choice", "MK", "Rhyme Dust", "MK", false)]   // the song before, still in the sound
    public void Only_the_song_the_station_named_counts(string title, string artist, string gotTitle, string gotArtist, bool same) =>
        Assert.Equal(same, LiveSound.Same((artist, title), (gotArtist, gotTitle)));
}
