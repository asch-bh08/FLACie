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

    /// <summary>Not one line agreed, but too few words were heard to call the lyrics wrong (a remix's long instrumental build-up filled the stretch
    /// heard: Heads Will Roll (A-Trak Remix), 0 of 55, owner 21 Dec, 3m7): the whole song is heard and the lines lined up to it instead.</summary>
    public static bool HearWhole(Result r, int heardWords, int linesHeard) => r.Agreeing == 0 && linesHeard >= 4 && !Mismatch(r, heardWords, linesHeard);

    /// <summary>The offset to use: only a sure one, and only when it is at least a quarter of a second (less is within what anyone hears).</summary>
    /// <remarks>[linesHeard]: as for <see cref="Mismatch"/>, sure is judged by the lines in the stretch heard (DJ BoBo's 4 of 14 heard were "not
    /// sure" against all 71, and the lyrics stayed 10 s out: 3k3).</remarks>
    public static long Use(Result r, int? linesHeard = null) => (linesHeard is { } n ? r with { Lines = n } : r).Sure && Math.Abs(r.OffsetMs) >= 250 ? r.OffsetMs : 0;

    /// <summary>
    /// Lyrics timed for another version of the song (a remix's long intro, a chorus sung twice) lined up line by line to the words Whisper heard in the
    /// whole song (owner, 21 Dec, 3l3): each line, in order, takes the moment its opening words are sung after the line before; a line Whisper missed
    /// sits evenly between its neighbours. Null when too few lines are found (they are not these lyrics): they show as plain words then.
    /// </summary>
    public static List<LyricLine>? Fit(IReadOnlyList<LyricLine> lines, IReadOnlyList<Heard> heard)
    {
        var sung = lines.Where(x => x.Text.Length > 0).ToList();
        if (sung.Count < 4 || heard.Count < 10) return null;
        var keys = heard.Select(h => Key(h.Word)).ToList();
        var at = new long?[sung.Count];
        var from = 0;
        for (var i = 0; i < sung.Count; i++)
        {
            var w = Words(sung[i].Text).Take(4).ToList();
            if (w.Count == 0) continue;
            var need = Math.Min(w.Count, w.Count >= 3 ? 3 : w.Count);
            // the nearest place after the line before where enough of its opening words are sung in order (within the next few hundred words)
            for (var j = from; j < Math.Min(keys.Count, from + 400); j++)
            {
                if (keys[j] != w[0] && (w.Count < 2 || keys[j] != w[1])) continue;
                int k = j, got = 0;
                foreach (var word in w) { var f = keys.IndexOf(word, k, Math.Min(3, keys.Count - k)); if (f < 0) continue; got++; k = f + 1; }
                if (got < need) continue;
                at[i] = heard[j].AtMs; from = j + 1; break;
            }
        }
        var found = at.Count(x => x is not null);
        if (found < Math.Max(4, sung.Count * 2 / 5)) return null;
        // the missed lines: evenly between the lines found either side (before the first: 3 s apart, after the last: 3 s apart)
        var times = new long[sung.Count];
        for (var i = 0; i < sung.Count; i++)
        {
            if (at[i] is { } t) { times[i] = t; continue; }
            int p = i - 1, n = i + 1;
            while (p >= 0 && at[p] is null) p--;
            while (n < sung.Count && at[n] is null) n++;
            times[i] = p < 0 ? Math.Max(0, at[n]!.Value - (n - i) * 3000)
                : n >= sung.Count ? at[p]!.Value + (i - p) * 3000
                : at[p]!.Value + (at[n]!.Value - at[p]!.Value) * (i - p) / (n - p);
        }
        for (var i = 1; i < times.Length; i++) times[i] = Math.Max(times[i], times[i - 1]);
        return [.. sung.Select((x, i) => new LyricLine(times[i], x.Text))];
    }

    /// <summary>
    /// Whether the song does follow these lines, going by how the words sound (3l3: both Heads Will Roll remixes had the right times, but over a loud beat
    /// Whisper heard "crumbling" for "chrome", so no words agreed and the misheard ones were shown instead). [heard]: the lines made by ear. True when at
    /// least three lines sound alike at their own time, and twice as many as at any other moment (a chorus sung over and over sounds alike everywhere).
    /// With eight or more at their own time half as many again is enough: a verse sung twice fits a second moment too (30 Dec, 4z0: 11 lines in time and 6
    /// of them ten seconds on, and the song lost its right timing).
    /// </summary>
    public static bool SoundsRight(IReadOnlyList<LyricLine> lines, IReadOnlyList<LyricLine> heard)
    {
        const int near = 1500, step = 500, farthest = 60_000;
        var pairs = new List<(int Line, int Heard, long Off)>();
        for (var i = 0; i < lines.Count; i++)
            for (var j = 0; lines[i].TimeMs >= 0 && j < heard.Count; j++)
                if (heard[j].TimeMs - lines[i].TimeMs is var off && Math.Abs(off) <= farthest + near && Alike(lines[i].Text, heard[j].Text) >= .55) pairs.Add((i, j, off));
        int At(long o) { var p = pairs.Where(x => Math.Abs(x.Off - o) <= near).ToList(); return Math.Min(p.Select(x => x.Line).Distinct().Count(), p.Select(x => x.Heard).Distinct().Count()); }
        var own = At(0);
        if (own < 3) return false;
        for (long o = 2 * near + step; o <= farthest; o += step) if (Math.Max(At(o), At(-o)) is var other && (own >= 8 ? other * 3 > own * 2 : other * 2 > own)) return false;
        return true;
    }

    /// <summary>
    /// What was heard in this recording, said in the song's own words (4p6): [heard] gives the times, [own] the text. Heard words were shown as they were in
    /// place of lyrics that are known, and over a loud beat many are misheard: wrong lyrics. A line that sounds like none of the song's is left out; null
    /// when fewer than six (all, of a shorter text), or under half of the lines, are the song's own: then its plain words are shown, without times.
    /// </summary>
    public static List<LyricLine>? InOwnWords(IReadOnlyList<LyricLine> own, IReadOnlyList<LyricLine> heard)
    {
        var sung = own.Select(x => x.Text).Where(x => Key(x).Length > 0).Distinct().ToList();
        var said = heard.Where(x => x.TimeMs >= 0 && Key(x.Text).Length >= 5).ToList();
        var res = new List<LyricLine>();
        foreach (var h in said)
            if (sung.Select(x => (Text: x, Like: Alike(x, h.Text))).MaxBy(x => x.Like) is { Like: >= .55 } best) res.Add(new(h.TimeMs, best.Text));
        return res.Count >= Math.Clamp(sung.Count, 1, 6) && res.Count * 2 >= said.Count ? res : null;
    }

    /// <summary>How alike two lines are written, 0 to 1: the pairs of letters they share (Dice). Lines of a word or two say nothing: 0.</summary>
    public static double Alike(string a, string b)
    {
        static List<string> Pairs(string s) { var k = Key(s); return [.. Enumerable.Range(0, Math.Max(0, k.Length - 1)).Select(i => k.Substring(i, 2))]; }
        var (x, y) = (Pairs(a), Pairs(b)); var all = x.Count + y.Count;
        if (x.Count < 4 || y.Count < 4) return 0;
        return 2.0 * x.Count(y.Remove) / all;
    }

    /// <summary>Whisper made out too few of the song's words to say anything about its lyrics (chopped or buried singing; Bangarang: 28 Dec, 4x2): less than half as
    /// many different words as the lyrics have. Lyrics are then not called wrong for not being heard; they keep their own times.</summary>
    public static bool HardlyHeard(IReadOnlyList<LyricLine> own, IReadOnlyList<LyricLine> heard)
    {
        static int Different(IReadOnlyList<LyricLine> l) => l.SelectMany(x => Words(x.Text)).Distinct().Count();
        return Different(heard) * 2 < Different(own);
    }

    static IEnumerable<(int Line, long Offset)> Near(Dictionary<long, List<(int Line, long Offset)>> byBin, long b) =>
        new[] { b - 1, b, b + 1 }.SelectMany(k => byBin.TryGetValue(k, out var l) ? l : []);

    static List<string> Words(string s) => s.Split([' ', '\t', '-', '/', ',', '.', '!', '?', ';', ':', '"', '(', ')', '[', ']'], StringSplitOptions.RemoveEmptyEntries)
        .Select(Key).Where(w => w.Length > 0).ToList();

    static readonly (string Code, string[] Words)[] Common =
    [
        ("en", ["the", "and", "you", "my", "i'm", "it's", "of", "to", "is", "your", "that", "with", "for", "this", "don't"]),
        ("de", ["ich", "und", "nicht", "du", "das", "der", "ist", "mich", "dich", "ein", "wir", "mir", "auf", "mit", "wenn"]),
        ("nl", ["ik", "het", "niet", "een", "van", "je", "jij", "mij", "dat", "en", "voor", "maar", "wij", "naar", "ook"]),
        ("fr", ["je", "et", "les", "pas", "tu", "est", "une", "dans", "pour", "moi", "que", "toi", "qui", "mais", "c'est"]),
        ("es", ["que", "el", "los", "no", "te", "mi", "por", "una", "y", "con", "tu", "como", "pero", "yo", "para"]),
        ("it", ["che", "non", "di", "il", "per", "sono", "ma", "mi", "ti", "una", "come", "io", "della", "gli", "questo"]),
        ("pt", ["que", "eu", "não", "você", "uma", "com", "meu", "pra", "mais", "o", "e", "minha", "por", "os", "em"]),
        ("sv", ["jag", "och", "det", "att", "är", "inte", "du", "som", "på", "min", "mig", "dig", "vi", "för", "har"]),
    ];
    /// <summary>What lyrics are written in, by their most common small words ("en", "de"...), or null when it isn't plain (3z5). The listener was always told
    /// English, so a German song's lines were hardly ever found in it.</summary>
    public static string? Language(IEnumerable<string> lines)
    {
        var words = lines.SelectMany(l => l.ToLowerInvariant().Replace('\u2019', '\'').Split([' ', ',', '.', '!', '?', '(', ')', '"', '-', ';', ':'], StringSplitOptions.RemoveEmptyEntries)).ToList();
        var count = Common.Select(c => (c.Code, N: words.Count(c.Words.Contains))).OrderByDescending(c => c.N).ToList();
        return count[0].N >= 4 && count[0].N * 2 >= count[1].N * 3 ? count[0].Code : null;
    }

    /// <summary>A word as compared: lower case letters and digits, an apostrophe's ending dropped ("it's" = "its", "comin'" = "comin").</summary>
    public static string Key(string w) => new([.. w.Where(char.IsLetterOrDigit).Select(char.ToLowerInvariant)]);
}

public static class LyricsShown
{
    /// <summary>[l] as it is shown anywhere but on the lyrics page itself (the mini player, Retro): in this recording's own time, moved by the person's nudge;
    /// plain words when the song doesn't follow them (3z5: these places left the timing out).</summary>
    public static Lyrics? Shown(this ILyricsTiming? timing, UserSession s, Track t, Lyrics? l, long nudge)
    {
        if (l is not { Synced: true } || LiveRadio.IsLive(t)) return l;
        // the word times heard to be right are what the lyrics page shows: these places left them out, and their lines ran seconds beside it (4p2)
        if (nudge == 0 && timing?.Worded(s, t, l) is { } worded) return worded;
        var shift = nudge;
        if (timing?.Wrong(t) == true) { if (timing.Fitted(s, t, l) is { Synced: true } fit) l = fit; else return l with { Synced = false }; }
        else shift += timing?.OffsetFor(s, t, l, played: true) ?? 0;
        return shift == 0 ? l : l with { Lines = [.. l.Lines.Select(x => x.TimeMs < 0 ? x : x with { TimeMs = Math.Max(0, x.TimeMs + shift) })], Words = null };
    }

    /// <summary>Lyrics that are known but have no times, in time with the song: their own words at the moments heard (4p6: the phone showed the heard words
    /// themselves). Null until the song was heard, and when what was heard is not this text.</summary>
    public static Lyrics? ByEar(this ILyricsTiming? timing, UserSession s, Track t, Lyrics plain) =>
        timing?.Made(s, t) is { } made && LyricsSync.InOwnWords(plain.Lines, made.Lines) is { } own ? new Lyrics(own, true, plain.Source) : null;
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
    /// <summary>For a song whose lyrics are timed for another version (<see cref="Wrong"/>): those lyrics lined up line by line to the whole song by
    /// ear (<see cref="LyricsSync.Fit"/>), or null (not yet: asking starts it once, Done is raised when ready; or they could not be lined up).</summary>
    Lyrics? Fitted(UserSession s, Track t, Lyrics l) => null;
    /// <summary>[l] with the moment of every word, in this recording's own time (no offset to add), once those were heard to be right in it
    /// (<see cref="LyricsWords"/>); null until then, or for good. Asking starts the check once (Done is raised when it found them right).</summary>
    Lyrics? Worded(UserSession s, Track t, Lyrics l) => null;
}
