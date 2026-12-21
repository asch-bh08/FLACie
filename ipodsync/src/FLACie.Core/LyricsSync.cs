namespace FLACie.Core;

/// <summary>
/// Lines a song's synced lyrics up with its own recording, for every song (owner, 6 Dec: "…"). Speech recognition (Whisper) says when words are heard in the song; each lyric line's first words are looked for among them, and
/// every match votes for how far off the lyrics are (heard time minus the line's time). The votes pile up at the true offset, wherever a chorus
/// repeats; a lone or scattered match doesn't move anything. The lyrics are moved only when enough lines agree. Pure, unit-tested; LyricsSyncService
/// gets the words and keeps the answer per song.
/// </summary>
public static class LyricsSync
{
    /// <summary>One word Whisper heard, and when it started (ms into the song).</summary>
    public sealed record Heard(string Word, long AtMs);

    /// <summary>The offset to add to every line (ms; positive = shown later), how many lines agreed, how many could vote.</summary>
    public sealed record Result(long OffsetMs, int Agreeing, int Lines)
    {
        /// <summary>Enough lines agree that the offset can be trusted: four at least, and a quarter of the lines that were matched.</summary>
        public bool Sure => Agreeing >= Math.Max(4, Lines / 4);
    }

    /// <summary>How far a line may be off and still be matched (a Jellyfin .lrc for another edition ran 7 s late: Alessia Cara's "Here", 1 Dec).</summary>
    public const long MaxOffsetMs = 15_000;
    /// <summary>The votes are counted in steps of this, then the best step's votes are averaged to the exact offset.</summary>
    const long BinMs = 100;

    /// <summary>
    /// The offset for [lines] from [heard] words. A line votes when two of its first three words (three letters or more, or its only words) are heard in
    /// that order within 2.5 s of each other; the time of the first of them, minus the line's time (and the word's place in the line, at about 300 ms a
    /// word), is its vote. Each line casts at most one vote per possible offset, so a chorus heard four times cannot outvote the rest.
    /// </summary>
    public static Result Offset(IReadOnlyList<LyricLine> lines, IReadOnlyList<Heard> heard)
    {
        var words = heard.Select(h => (W: Key(h.Word), h.AtMs)).Where(h => h.W.Length > 0).ToList();
        var votes = new List<(int Line, long Offset)>();
        var voting = 0;
        for (var li = 0; li < lines.Count; li++)
        {
            var l = lines[li];
            if (l.TimeMs < 0) continue;
            var lw = Words(l.Text);
            if (lw.Count == 0) continue;
            var firsts = lw.Take(4).Select((w, i) => (W: w, I: i)).Where(x => x.W.Length >= 3 || lw.Count <= 2).Take(3).ToList();
            if (firsts.Count == 0) continue;
            voting++;
            var mine = new HashSet<long>();
            for (var hi = 0; hi < words.Count; hi++)
            {
                var off = words[hi].AtMs - l.TimeMs;
                if (off < -MaxOffsetMs - 3000 || off > MaxOffsetMs + 3000) continue;
                foreach (var (w, i) in firsts)
                {
                    if (words[hi].W != w) continue;
                    // a second of the line's first words follows within 2.5 s, in order: the line itself, not one word that happens to match
                    var confirmed = firsts.Count == 1 || firsts.Any(o => o.I > i && words.Skip(hi + 1).TakeWhile(x => x.AtMs - words[hi].AtMs <= 2500).Any(x => x.W == o.W));
                    if (!confirmed) continue;
                    var v = off - i * 300;
                    if (Math.Abs(v) > MaxOffsetMs) continue;
                    var bin = (long)Math.Round(v / (double)BinMs);
                    if (mine.Add(bin)) votes.Add((li, v));
                }
            }
        }
        if (votes.Count == 0) return new Result(0, 0, voting);
        // the step with the most lines voting (a step either side counted with it, so a vote on a step's edge isn't lost)
        var byBin = votes.GroupBy(v => (long)Math.Round(v.Offset / (double)BinMs)).ToDictionary(g => g.Key, g => g.ToList());
        long best = 0; var bestLines = -1;
        foreach (var b in byBin.Keys)
        {
            var n = Near(byBin, b).Select(v => v.Line).Distinct().Count();
            if (n > bestLines || (n == bestLines && Math.Abs(b) < Math.Abs(best))) { best = b; bestLines = n; }
        }
        var agree = Near(byBin, best).ToList();
        // one vote per line (its nearest), then the middle one: the exact offset
        var perLine = agree.GroupBy(v => v.Line).Select(g => g.OrderBy(v => Math.Abs(v.Offset - best * BinMs)).First().Offset).OrderBy(x => x).ToList();
        var offset = perLine[perLine.Count / 2];
        return new Result((long)Math.Round(offset / 50.0) * 50, perLine.Count, voting);
    }

    /// <summary>The song plainly doesn't follow these lines (owner, 20-21 Dec, 3k3 / 3k6: Heads Will Roll's club mix had 1 of 51 lines agree, yet was
    /// shown timed): plenty of words heard, enough lines to judge, and hardly any in time. Such lyrics are shown as plain words.</summary>
    /// <remarks>[linesHeard]: how many of the lines fall in the stretch Whisper heard (about 90 s of the song); only those could agree. Judged by the
    /// whole song's count, What Is Love's right timing (6 of the 14 heard, 74 in all) was taken for wrong (owner, 21 Dec, 3l4).</remarks>
    public static bool Mismatch(Result r, int heardWords, int? linesHeard = null)
    {
        var n = linesHeard ?? r.Lines;
        return heardWords >= 30 && n >= 8 && r.Agreeing <= Math.Max(1, n / 10);
    }

    /// <summary>The offset to use: only a sure one, and only when it is at least a quarter of a second (less is within what anyone hears).</summary>
    public static long Use(Result r) => r.Sure && Math.Abs(r.OffsetMs) >= 250 ? r.OffsetMs : 0;

    static IEnumerable<(int Line, long Offset)> Near(Dictionary<long, List<(int Line, long Offset)>> byBin, long b) =>
        new[] { b - 1, b, b + 1 }.SelectMany(k => byBin.TryGetValue(k, out var l) ? l : []);

    static List<string> Words(string s) => s.Split([' ', '\t', '-', '/', ',', '.', '!', '?', ';', ':', '"', '(', ')', '[', ']'], StringSplitOptions.RemoveEmptyEntries)
        .Select(Key).Where(w => w.Length > 0).ToList();

    /// <summary>A word as compared: lower case letters and digits, an apostrophe's ending dropped ("it's" = "its", "comin'" = "comin").</summary>
    public static string Key(string w) => new([.. w.Where(char.IsLetterOrDigit).Select(char.ToLowerInvariant)]);
}

/// <summary>Works out and keeps how far each song's lyrics are off its recording (the server's LyricsSyncService); the web player and the phone show
/// lyrics moved by it.</summary>
public interface ILyricsTiming
{
    /// <summary>The offset to show [l] with (ms; 0 until worked out), starting the work for the song when it hasn't been done.</summary>
    long OffsetFor(UserSession s, Track t, Lyrics l, bool played = false);
    /// <summary>The song was heard and doesn't follow these lyrics' timing (<see cref="LyricsSync.Mismatch"/>): show them as plain words.</summary>
    bool Wrong(Track t) => false;
    /// <summary>A song's timing was worked out (its path's key is not given: listeners look again at what they show).</summary>
    event Action<string>? Done;
    /// <summary>Lyrics made by ear for a song no source has words for (<see cref="MadeLyrics"/>), or null; asking starts making them once (Done
    /// is raised when they are ready).</summary>
    Lyrics? Made(UserSession s, Track t) => null;
}
