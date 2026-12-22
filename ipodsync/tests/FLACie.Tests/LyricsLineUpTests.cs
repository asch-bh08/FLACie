using FLACie.Core;
using Xunit;

namespace FLACie.Tests;

/// <summary>Lyrics lined up with the whole song (3z5). The words are made up.</summary>
public class LyricsLineUpTests
{
    static readonly string[] Verse = ["seven yellow lanterns over water", "nobody remembers where they began", "carry me slowly under the bridge", "winter is folding the paper boats", "tell the captain we are leaving", "every window opens onto snow", "count the stairs and close the gate", "morning arrives without a sound"];
    static List<LyricLine> Song(int rounds) => [.. Enumerable.Range(0, rounds * Verse.Length).Select(i => new LyricLine(10_000 + i * 4000, i % 8 == 0 ? "lanterns on the water" : Verse[i % 8] + (i / 8 % 2 == 0 ? "" : " again")))];
    static IEnumerable<LyricsSync.Heard> Sing(LyricLine l, long at) => l.Text.Split(' ').Select((w, k) => new LyricsSync.Heard(w, at + k * 300));

    [Fact]
    public void OneOffsetForTheWholeSong()
    {
        var song = Song(4); var r = LyricsLineUp.Find(song, [.. song.SelectMany(l => Sing(l, l.TimeMs - 1100))], 200_000);
        Assert.True(r.Sure); Assert.Equal(-1100, Assert.Single(r.Stretches).OffsetMs); Assert.Equal(song.Count, r.Lines.Count); Assert.Equal(8900, r.Lines[0].TimeMs);
    }

    [Fact]
    public void AnotherEditionHasAnOffsetPerStretch_AndLosesTheLinesItCuts()
    {
        // the recording starts 8 s sooner and leaves out the third round (32 s)
        var song = Song(4); var heard = song.Select((l, i) => (l, i)).Where(x => x.i / 8 != 2).SelectMany(x => Sing(x.l, x.l.TimeMs - 8000 - (x.i >= 24 ? 32_000 : 0))).ToList();
        var r = LyricsLineUp.Find(song, heard, 105_000);
        Assert.True(r.Sure); Assert.Equal([-8000L, -40_000L], r.Stretches.Select(s => s.OffsetMs)); Assert.Equal(24, r.Lines.Count);
        Assert.Equal(2000, r.Lines[0].TimeMs); Assert.Equal(song[^1].TimeMs - 40_000, r.Lines[^1].TimeMs);
        Assert.True(r.Lines.Zip(r.Lines.Skip(1)).All(p => p.First.TimeMs < p.Second.TimeMs));
    }

    [Fact]
    public void HalfTheWordsMisheardIsStillEnough()
    {
        var song = Song(4); var rnd = new Random(3); var r = LyricsLineUp.Find(song, [.. song.Where((_, i) => i % 3 != 1).SelectMany(l => Sing(l, l.TimeMs + 2400)).Select(h => rnd.Next(4) == 0 ? h with { Word = "mumble" } : h)], 200_000);
        Assert.True(r.Sure); Assert.InRange(Assert.Single(r.Stretches).OffsetMs, 2100, 2700);
    }

    [Fact]
    public void AnotherSongIsNotSure()
    {
        var r = LyricsLineUp.Find(Song(4), [.. Enumerable.Range(0, 200).Select(i => new LyricsSync.Heard(new[] { "purple", "engine", "holiday", "seven", "marble", "the", "over" }[i * 5 % 7], i * 700))], 200_000);
        Assert.False(r.Sure);
    }

    [Theory]
    [InlineData("en", "I'm walking to the river and you|the night is long for my heart|this is the road that you know")]
    [InlineData("de", "ich gehe mit dir und du|das Licht ist nicht mehr da|wenn wir auf der Reise sind")]
    [InlineData("nl", "ik loop niet naar het water|een lied van jou en mij|maar dat is ook voor jou")]
    [InlineData("fr", "je marche dans la nuit et tu|les mots pour moi|c'est une chanson que tu sais")]
    [InlineData("es", "yo camino por el mar y tu|una noche para los dos|pero no como ayer con el")]
    [InlineData(null, "la la la|oh oh oh|hey hey")]
    [InlineData(null, "")]
    public void TheListenerIsToldTheSongsLanguage(string? code, string lines) => Assert.Equal(code, LyricsSync.Language(lines.Split('|')));
}
