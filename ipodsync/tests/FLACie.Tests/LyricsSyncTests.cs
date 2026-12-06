using FLACie.Core;
using Xunit;

namespace FLACie.Tests;

/// <summary>Owner, 6 Dec: "fix it for every song": lyrics lined up with the song itself from the words speech recognition hears in it.</summary>
public class LyricsSyncTests
{
    const string Lrc = """
        [00:00.66] It's like gold dust
        [00:02.96] You hear me coming through your speakers
        [00:05.10] Gold dust, make it feel brand new
        [00:12.00] Light it up and watch it burn
        [00:20.00] Everybody move your feet now
        [00:28.00] It's like gold dust
        [00:30.30] You hear me coming through your speakers
        [00:40.00] Never felt a feeling like this
        [00:48.00] Turn the music up and let it play
        """;

    static IReadOnlyList<LyricLine> Lines => LyricsService.Parse(Lrc, "LRCLIB")!.Lines;

    /// <summary>What a recogniser would hear if the song sang each line [offsetMs] after its stamp, a word every 280 ms; some words missed or misheard.</summary>
    static List<LyricsSync.Heard> HeardAt(long offsetMs, int dropEvery = 0, int jitterMs = 60)
    {
        var rnd = new Random(7); var heard = new List<LyricsSync.Heard>(); var n = 0;
        foreach (var l in Lines.Where(x => x.Text.Length > 0))
        {
            var t = l.TimeMs + offsetMs;
            foreach (var w in l.Text.Split(' '))
            {
                n++;
                if (dropEvery > 0 && n % dropEvery == 0) heard.Add(new("uh", t)); else heard.Add(new(w, t + rnd.Next(-jitterMs, jitterMs)));
                t += 280;
            }
        }
        return heard;
    }

    [Theory]
    [InlineData(1500)]
    [InlineData(-700)]
    [InlineData(7000)]
    [InlineData(0)]
    public void The_offset_the_song_sings_at_is_found(long off)
    {
        var r = LyricsSync.Offset(Lines, HeardAt(off));
        Assert.True(r.Sure, $"{r}");
        Assert.InRange(r.OffsetMs, off - 150, off + 150);
    }

    [Fact]
    public void Misheard_words_dont_stop_it()
    {
        var r = LyricsSync.Offset(Lines, HeardAt(1500, dropEvery: 3));
        Assert.True(r.Sure, $"{r}");
        Assert.InRange(r.OffsetMs, 1350, 1650);
    }

    [Fact]
    public void Nothing_heard_or_another_song_moves_nothing()
    {
        Assert.Equal(0, LyricsSync.Use(LyricsSync.Offset(Lines, [])));
        var other = new List<LyricsSync.Heard>();
        for (var i = 0; i < 200; i++) other.Add(new(new[] { "baby", "tonight", "dance", "love", "forever", "yeah" }[i % 6], i * 300));
        Assert.Equal(0, LyricsSync.Use(LyricsSync.Offset(Lines, other)));
    }

    [Fact]
    public void A_tiny_offset_is_left_alone()
    {
        var r = LyricsSync.Offset(Lines, HeardAt(120));
        Assert.Equal(0, LyricsSync.Use(r));
    }

    [Fact]
    public void A_chorus_heard_many_times_does_not_outvote_the_true_offset()
    {
        // the whole song sung 2 s late, plus the chorus line's words heard again and again at other times (a repeated hook)
        var heard = HeardAt(2000);
        for (var t = 60_000; t < 120_000; t += 4000) { heard.Add(new("It's", t)); heard.Add(new("like", t + 300)); heard.Add(new("gold", t + 600)); }
        var r = LyricsSync.Offset(Lines, heard.OrderBy(h => h.AtMs).ToList());
        Assert.InRange(r.OffsetMs, 1850, 2150);
    }
}
