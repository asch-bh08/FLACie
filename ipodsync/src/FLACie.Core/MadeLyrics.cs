using System.Text.RegularExpressions;

namespace FLACie.Core;

/// <summary>
/// Lyrics made by ear for a song no source has words for (owner, 9 Dec: remixes and little-known songs showed "No lyrics"): Whisper's timed segments
/// of the whole song become synced lines. What Whisper makes up over music (an instrumental's "…", a lone "♪") is dropped,
/// and a song with too few sung lines left is taken to be an instrumental: no lyrics rather than wrong ones.
/// </summary>
public static partial class MadeLyrics
{
    /// <summary>What every made-by-ear lyric says it is.</summary>
    public const string Source = "Made by ear";
    /// <summary>Fewer sung lines than this: an instrumental (or nothing Whisper could hear), so none.</summary>
    public const int MinLines = 4;
    /// <summary>A segment Whisper is nearly sure holds no voice is dropped. Its number is for a whole 30 s window and runs high over music: a real
    /// sung window of Fancy read .62 (9 Dec), so only the clearest are dropped; voice detection (vad_filter) has already skipped the music.</summary>
    public const double MaxNoSpeech = .85;

    /// <summary>One stretch Whisper heard: when it starts (s), its words, how sure Whisper is it was not voice at all.</summary>
    public sealed record Segment(double Start, string Text, double NoSpeech = 0);

    [GeneratedRegex(@"^(?:thank(?:s| you) for (?:watching|listening)|please subscribe|subtitles? by\b|transcri(?:bed|ption) by\b|amara\.org|you$)", RegexOptions.IgnoreCase)]
    private static partial Regex MadeUp();

    /// <summary>A word Whisper garbled over a loud beat (owner, 21 Dec, 3o8: "YOUmyeon2"): letters and digits run together, or capitals running into
    /// small letters inside one word ("YOUm"); "McDonald's" and shouted lines in capitals are fine.</summary>
    [GeneratedRegex(@"\b(?=\w*\p{L})(?=\w*\d)\w+\b|\p{Lu}{2,}\p{Ll}")]
    private static partial Regex Garbled();

    /// <summary>The synced lines, or none.</summary>
    /// <summary>Lines saved before the garbled-word rule (3o8), cleaned as they are read.</summary>
    public static List<LyricLine> Clean(IEnumerable<LyricLine> lines) => [.. lines.Where(l => !Garbled().IsMatch(l.Text))];

    public static List<LyricLine> Lines(IEnumerable<Segment> segments)
    {
        var lines = new List<LyricLine>();
        string? last = null; var repeats = 0;
        foreach (var s in segments)
        {
            var text = Regex.Replace(s.Text.Replace("♪", "").Replace("♫", ""), @"\s+", " ").Trim().Trim('-', ' ');
            if (text.Length < 2 || s.NoSpeech > MaxNoSpeech || MadeUp().IsMatch(text) || !text.Any(char.IsLetter) || Garbled().IsMatch(text)) continue;
            // the same line over and over is Whisper stuck in a loop past a few times (a real chorus repeats, but not ten times in a row)
            if (string.Equals(text, last, StringComparison.OrdinalIgnoreCase)) { if (++repeats >= 4) continue; } else repeats = 0;
            last = text;
            lines.Add(new((long)Math.Round(s.Start * 1000), text));
        }
        return lines.Count >= MinLines ? lines : [];
    }
}
