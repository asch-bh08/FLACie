using System.Text.RegularExpressions;

namespace FLACie.Core;

/// <summary>
/// When each word of a song is sung, for lyrics whose words fill with light (picked 22 Dec: only when it is timed perfectly). NetEase has word times
/// for many songs, made for karaoke on one recording. They count here only after they were heard in this very recording: <see cref="Check"/> compares
/// them with the words Whisper hears in it, and <see cref="Put"/> lays them on the lyrics shown. Anything short of sure gives nothing, and whole lines light up.
/// </summary>
public static partial class LyricsWords
{
    /// <summary>A piece of a line (a word, or part of one) and when it is sung, ms.</summary>
    public sealed record Piece(long At, long End, string Text);
    public sealed record SungLine(List<Piece> Pieces) { public long At => Pieces[0].At; public string Text => string.Concat(Pieces.Select(p => p.Text)); }

    [GeneratedRegex(@"\((\d+),(\d+),\d+\)")] private static partial Regex PieceRe();

    /// <summary>NetEase's word lyrics: "[line start,length](start,length,0)word (start,length,0)word", a line each.</summary>
    public static List<SungLine> ParseYrc(string text)
    {
        var res = new List<SungLine>();
        foreach (var raw in text.Split('\n'))
        {
            if (!raw.StartsWith('[')) continue;   // (who wrote it, as JSON)
            var m = PieceRe().Matches(raw); var line = new List<Piece>();
            for (var i = 0; i < m.Count; i++)
            {
                var from = m[i].Index + m[i].Length;
                if (!long.TryParse(m[i].Groups[1].Value, out var at) || !long.TryParse(m[i].Groups[2].Value, out var len)) continue;
                line.Add(new(at, at + len, raw[from..(i + 1 < m.Count ? m[i + 1].Index : raw.Length)].TrimEnd('\r')));
            }
            if (line.Count > 0 && line.Any(p => LyricsSync.Key(p.Text).Length > 0)) res.Add(new(line));
        }
        return res;
    }

    /// <summary>How far the word times are from what is heard, when they are this recording's: <see cref="OffsetMs"/> to add, over <see cref="Words"/> words.</summary>
    public sealed record Fit(long OffsetMs, int Words, double SpreadMs);

    /// <summary>At most this far apart from the heard word (after the offset) counts as the same moment.</summary>
    const int Near = 200;

    /// <summary>
    /// The one offset at which the words heard in the song are sung, or null when they aren't these times: at least 15 words (three letters or more) and
    /// six in ten of those heard must agree, half of them to within an eighth of a second.
    /// </summary>
    public static Fit? Check(IReadOnlyList<SungLine> lines, IReadOnlyList<LyricsSync.Heard> heard)
    {
        var at = Starts(lines).Where(w => w.Key.Length >= 3).ToLookup(w => w.Key, w => w.At);
        var words = heard.Select(h => (Key: LyricsSync.Key(h.Word), h.AtMs)).Where(h => h.Key.Length >= 3).ToList();
        if (words.Count < 15) return null;
        var votes = words.SelectMany((w, i) => at[w.Key].Select(a => (Word: i, Off: w.AtMs - a))).Where(v => Math.Abs(v.Off) <= LyricsSync.MaxOffsetMs).ToList();
        // the moment most different words agree on (a word sung again and again votes once per moment)
        var best = votes.GroupBy(v => (long)Math.Floor(v.Off / 100.0)).Select(g => g.Key)
            .Select(b => (Off: b * 100 + 50, N: votes.Where(v => Math.Abs(v.Off - (b * 100 + 50)) <= Near).Select(v => v.Word).Distinct().Count()))
            .OrderByDescending(x => x.N).ThenBy(x => Math.Abs(x.Off)).FirstOrDefault();
        if (best.N < 15) return null;
        List<long> Agreeing(long off) => [.. votes.Where(v => Math.Abs(v.Off - off) <= Near).GroupBy(v => v.Word).Select(g => g.MinBy(v => Math.Abs(v.Off - off)).Off).Order()];
        var o = Agreeing(best.Off); var offset = o[o.Count / 2]; o = Agreeing(offset);
        var spread = o.Select(x => Math.Abs(x - offset)).Order().ElementAt(o.Count / 2);
        return o.Count >= 15 && o.Count >= words.Count * .6 && spread <= 125 ? new(offset, o.Count, spread) : null;
    }

    /// <summary>Two far apart stretches of the song agree on one offset: the words are this recording's from end to end.</summary>
    public static long? Offset(Fit? early, Fit? late) =>
        early is null || late is null || Math.Abs(early.OffsetMs - late.OffsetMs) > 120 ? null
        // Whisper hears a word's start to about a tenth of a second: that near, the times made for the song are the better ones
        : (early.OffsetMs * early.Words + late.OffsetMs * late.Words) / (early.Words + late.Words) is var off && Math.Abs(off) <= 100 ? 0 : off;

    public static List<SungLine> Shift(IReadOnlyList<SungLine> lines, long ms) =>
        [.. lines.Select(l => new SungLine([.. l.Pieces.Select(p => p with { At = Math.Max(0, p.At + ms), End = Math.Max(0, p.End + ms) })]))];

    /// <summary>
    /// [l] with the moment of each of its words (<see cref="Lyrics.Words"/>) from [sung], which are this recording's times. A line gets them when it has
    /// the same words, or nearly; the others keep their place between and light up whole. Null when under eight lines in ten do.
    /// </summary>
    public static Lyrics? Put(Lyrics l, IReadOnlyList<SungLine> sung)
    {
        if (!l.Synced || sung.Count == 0) return null;
        // all that is sung, letter by letter: the two may cut the song into lines (and "how to" into words) differently
        var song = new System.Text.StringBuilder(); var letters = new List<(long At, long End)>(); var starts = new HashSet<int>();
        foreach (var x in sung) Letters(x, song, letters, starts);
        var all = song.ToString(); var pieces = new List<Heard>();
        foreach (var p in sung.SelectMany(x => x.Pieces)) if (LyricsSync.Key(p.Text) is { Length: > 0 } k) pieces.Add(new(k, p.At, p.End, pieces.Count == 0 ? 0 : pieces[^1].From + pieces[^1].Key.Length));
        List<int> Places(string key)
        {
            var r = new List<int>();
            for (var i = all.IndexOf(key, StringComparison.Ordinal); i >= 0; i = i + 1 < all.Length ? all.IndexOf(key, i + 1, StringComparison.Ordinal) : -1) if (starts.Contains(i)) r.Add(i);
            return r;
        }
        var keys = l.Lines.Select(x => LyricsSync.Key(x.Text)).ToList();
        var places = keys.Where(k => k.Length > 0).Distinct().ToDictionary(k => k, Places);
        // how much earlier or later these lyrics are: from the lines sung equally often in both
        var offs = keys.Select((k, i) => (k, i)).Where(x => x.k.Length > 5).GroupBy(x => x.k).Where(g => places[g.Key].Count == g.Count())
            .SelectMany(g => g.Zip(places[g.Key], (x, j) => letters[j].At - l.Lines[x.i].TimeMs)).Order().ToList();
        if (offs.Count < 4) return null;
        var off = offs[offs.Count / 2];
        var lines = new List<LyricLine>(); var words = new List<IReadOnlyList<long>?>(); int next = 0, have = 0, lyric = 0;
        for (var i = 0; i < keys.Count; i++)
        {
            var at = l.Lines[i].TimeMs + off; IReadOnlyList<long>? w = null;
            if (keys[i].Length > 0)
            {
                lyric++;
                var near = places[keys[i]].Where(j => j >= next && Math.Abs(letters[j].At - at) <= 2000).OrderBy(j => Math.Abs(letters[j].At - at)).Cast<int?>().FirstOrDefault();
                if (near is { } j) { w = WordTimes(l.Lines[i].Text, letters, j); at = letters[j].At; next = j + keys[i].Length; have++; }
                // nearly the same words ("she takes" for "she's taking"): from where the line is due until the next one is
                else if (Nearly(Split(l.Lines[i].Text), pieces.Where(p => p.From >= next && p.At >= at - 1500 && p.At <= (i + 1 < keys.Count ? l.Lines[i + 1].TimeMs + off : at + 6000) + 500).ToList()) is { } n)
                { w = n.Times; at = n.Times[0]; next = n.Next; have++; }
            }
            // a "♪" from the very start stays there
            lines.Add(l.Lines[i] with { TimeMs = i == 0 && l.Lines[i].TimeMs == 0 && keys[i].Length == 0 ? 0 : Math.Max(0, at) }); words.Add(w);
        }
        if (have < lyric * .8) return null;
        // a line without times of its own never comes before the one above it, nor after the one below
        for (var i = lines.Count - 2; i >= 0; i--) if (words[i] is null && lines[i].TimeMs > lines[i + 1].TimeMs) lines[i] = lines[i] with { TimeMs = lines[i + 1].TimeMs };
        for (var i = 1; i < lines.Count; i++) if (lines[i].TimeMs < lines[i - 1].TimeMs) { if (words[i] is not null) return null; lines[i] = lines[i] with { TimeMs = lines[i - 1].TimeMs }; }
        return l with { Lines = lines, Words = words, Alts = [] };
    }

    /// <summary>The copy that gives the most lines of [l] their words, or null when none gives enough.</summary>
    public static List<SungLine>? Best(Lyrics l, IEnumerable<List<SungLine>> copies) =>
        copies.Select(c => (c, n: Put(l, c)?.Words!.Count(w => w is not null) ?? 0)).Where(x => x.n > 0).OrderByDescending(x => x.n).FirstOrDefault().c;

    readonly record struct Heard(string Key, long At, long End, int From);

    /// <summary>
    /// The times of a line whose words are nearly those sung: the longest run of words both have in order. Seven in ten must be there, and never more than
    /// two in a row missing; those share the moment between the words either side of them, where something is sung in their place.
    /// </summary>
    static (List<long> Times, int Next)? Nearly(string[] text, List<Heard> sung)
    {
        var mine = text.Select(LyricsSync.Key).ToList(); int n = mine.Count, m = sung.Count;
        var real = mine.Count(k => k.Length > 0);
        if (real < 3 || m == 0) return null;
        var best = new int[n + 1, m + 1];
        for (var i = n - 1; i >= 0; i--) for (var j = m - 1; j >= 0; j--)
            best[i, j] = mine[i].Length > 0 && mine[i] == sung[j].Key ? best[i + 1, j + 1] + 1 : Math.Max(best[i + 1, j], best[i, j + 1]);
        if (best[0, 0] < real * .7) return null;
        var at = new Heard?[n];
        for (int i = 0, j = 0; i < n && j < m;)
            if (mine[i].Length > 0 && mine[i] == sung[j].Key) at[i++] = sung[j++];
            else if (best[i + 1, j] >= best[i, j + 1]) i++; else j++;
        var res = new long[n * 2];
        for (var i = 0; i < n; i++)
        {
            if (at[i] is { } a) { res[2 * i] = a.At; res[2 * i + 1] = Math.Max(a.At, a.End); continue; }
            int from = i, to = i; while (to < n && at[to] is null) to++;
            var count = to - from; if (count > 2) return null;
            var end = to < n ? at[to]!.Value.At : res[2 * from - 1] + 300 * count; var start = from > 0 ? Math.Min(end, res[2 * from - 1]) : end - 300 * count;
            for (var k = 0; k < count; k++) { res[2 * (from + k)] = start + (end - start) * k / count; res[2 * (from + k) + 1] = start + (end - start) * (k + 1) / count; }
            i = to - 1;
        }
        if (res[0] < 0) return null;
        for (var i = 1; i < res.Length; i++) res[i] = Math.Max(res[i], res[i - 1]);
        var last = at.Last(x => x is not null)!.Value;
        return ([.. res], last.From + last.Key.Length);
    }

    /// <summary>The words of a line as they are shown: what stands between spaces.</summary>
    public static string[] Split(string text) => text.Split(' ', StringSplitOptions.RemoveEmptyEntries);

    /// <summary>A line's letters and digits added to [song], when each is sung, and where its pieces start.</summary>
    static void Letters(SungLine line, System.Text.StringBuilder song, List<(long At, long End)> at, HashSet<int> starts)
    {
        foreach (var p in line.Pieces)
        {
            var k = LyricsSync.Key(p.Text); if (k.Length > 0) starts.Add(song.Length);
            song.Append(k);
            for (var i = 0; i < k.Length; i++) at.Add((p.At + (p.End - p.At) * i / k.Length, p.At + (p.End - p.At) * (i + 1) / k.Length));
        }
    }

    /// <summary>Start and end of each word of [text] (start, end, start, end ...), whose letters are those from [from] on.</summary>
    static List<long> WordTimes(string text, List<(long At, long End)> letters, int from)
    {
        var res = new List<long>(); var c = from; var last = letters[from].At;
        foreach (var w in Split(text))
        {
            var n = LyricsSync.Key(w).Length;
            if (n == 0) { res.Add(last); res.Add(last); continue; }   // (a dash of its own)
            res.Add(Math.Max(last, letters[c].At)); last = Math.Max(res[^1], letters[c + n - 1].End); res.Add(last); c += n;
        }
        return res;
    }

    // a piece is a word, or with others up to the next space (some copies leave the space out: "how""to"; each is then its own)
    static IEnumerable<(string Key, long At)> Starts(IReadOnlyList<SungLine> lines) => lines.SelectMany(l => l.Pieces).Select(p => (LyricsSync.Key(p.Text), p.At));
}
