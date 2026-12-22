namespace FLACie.Core;

/// <summary>
/// Synced lyrics lined up with the whole recording (22 Dec, 3z5). A song's lyrics are often timed for another edition of it: a shorter intro, a verse cut, a
/// chorus sung once more. Then no single offset is right: DJ BoBo's were 14 s late at the start, 3 s in the middle and 24 s at the end. Every place a line
/// could have been sung is found in the words heard, and the best way through them all is taken: many lines found, in order, with as few jumps as can be.
/// What comes out is a few stretches, each with its own offset; the lines keep their own (hand made) spacing inside one.
/// </summary>
public static class LyricsLineUp
{
    /// <summary>A run of lines moved by the same amount: from which line, how much later (ms), how many of its lines were heard.</summary>
    public sealed record Stretch(int From, long OffsetMs, int Heard);
    /// <summary>[Lines]: the lyrics in the recording's own time (a line not in this edition is left out). [Heard] of [Of] lines were found in it.</summary>
    public sealed record Result(List<LyricLine> Lines, List<Stretch> Stretches, int Heard, int Of)
    {
        /// <summary>Enough of the lines were found to trust it over the lyrics' own times.</summary>
        public bool Sure => Heard >= Math.Max(6, Of * 3 / 10);
    }

    /// <summary>Lines nearer than this in offset are one stretch.</summary>
    public const long SameMs = 900;
    const int Fewest = 3;
    sealed record Place(double Score, long At, long Offset, int PrevLine, int PrevPlace);

    public static Result Find(IReadOnlyList<LyricLine> lyrics, IReadOnlyList<LyricsSync.Heard> heardWords, long durationMs)
    {
        var lines = lyrics.Where(l => l.TimeMs >= 0).ToList();   // an empty line is a rest: it moves with its stretch, so the line before doesn't stay lit through a solo
        var sung = lines.Count(l => LyricsSync.Key(l.Text).Length > 0);
        var heard = heardWords.Select(h => (W: LyricsSync.Key(h.Word), h.AtMs)).Where(h => h.W.Length > 0).ToList();
        var alike = new Dictionary<(string, string), bool>();
        bool Like(string a, string b) { if (a == b) return true; if (!alike.TryGetValue((a, b), out var v)) alike[(a, b)] = v = Close(a, b); return v; }

        var places = new List<List<Place>>();
        for (var i = 0; i < lines.Count; i++)
        {
            var row = new List<Place>();
            foreach (var (score, at) in PlacesOf(lines[i].Text, heard, Like))
            {
                var off = at - lines[i].TimeMs;
                double best = -Math.Min(1, Math.Abs(off) / 15000.0); int bl = -1, bp = -1;
                for (var p = Math.Max(0, i - 25); p < i; p++)
                    for (var n = 0; n < places[p].Count; n++)
                    {
                        var o = places[p][n];
                        if (o.At + 400 > at) continue;   // one sung moment is one line's
                        var d = Math.Abs(off - o.Offset);
                        var v = o.Score - (d <= 700 ? .4 * d / 700 : 2 + Math.Min(2, d / 8000.0));
                        if (v > best) { best = v; bl = p; bp = n; }
                    }
                row.Add(new(best + score, at, off, bl, bp));
            }
            places.Add(row);
        }
        // back from the best end
        int li = -1, pi = -1; var top = 0.0;
        for (var i = 0; i < places.Count; i++) for (var n = 0; n < places[i].Count; n++) if (places[i][n].Score > top) { top = places[i][n].Score; li = i; pi = n; }
        var found = new List<(int Line, long Offset)>();
        while (li >= 0) { var p = places[li][pi]; found.Add((li, p.Offset)); (li, pi) = (p.PrevLine, p.PrevPlace); }
        found.Reverse();

        var runs = Runs(found);
        // one or two lines on their own are a mishearing, not a stretch
        while (runs.Count > 1 && runs.Any(r => r.Count < Fewest)) { var weak = runs.Where(r => r.Count < Fewest).SelectMany(r => r).ToHashSet(); found = [.. found.Where(f => !weak.Contains(f))]; if (found.Count == 0) break; runs = Runs(found); }
        if (found.Count == 0) return new([.. lines], [], 0, sung);
        var stretches = runs.Select(r => new Stretch(r[0].Line, Middle(r.Select(x => x.Offset)), r.Count)).ToList();
        return new(Put(lines, runs, stretches, durationMs), stretches, found.Count, sung);
    }

    static List<List<(int Line, long Offset)>> Runs(List<(int Line, long Offset)> found)
    {
        var runs = new List<List<(int Line, long Offset)>>();
        foreach (var f in found)
            if (runs.Count > 0 && Math.Abs(Middle(runs[^1].Select(x => x.Offset)) - f.Offset) <= SameMs) runs[^1].Add(f); else runs.Add([f]);
        return runs;
    }

    static List<LyricLine> Put(List<LyricLine> lines, List<List<(int Line, long Offset)>> runs, List<Stretch> st, long durationMs)
    {
        var res = new List<LyricLine>();
        for (var i = 0; i < lines.Count; i++)
        {
            var s = st.FindLastIndex(x => x.From <= i); if (s < 0) s = 0;
            var t = lines[i].TimeMs + st[s].OffsetMs;
            // after a stretch's last line heard, before the next one's first: with whichever it fits, or it isn't in this edition
            if (s + 1 < st.Count && i > runs[s][^1].Line)
            {
                var next = lines[st[s + 1].From].TimeMs + st[s + 1].OffsetMs;
                if (t > next - 400) { t = lines[i].TimeMs + st[s + 1].OffsetMs; if (res.Count > 0 && t < res[^1].TimeMs + 400) continue; }
            }
            if (t < 0 || (durationMs > 0 && t > durationMs - 300)) continue;
            if (res.Count > 0 && t < res[^1].TimeMs) continue;
            res.Add(new(t, lines[i].Text));
        }
        return res;
    }

    /// <summary>Everywhere the line's first words are heard in order (half of them at least), and when it would start there.</summary>
    static IEnumerable<(double Score, long At)> PlacesOf(string text, List<(string W, long AtMs)> heard, Func<string, string, bool> like)
    {
        var words = text.Split(' ', StringSplitOptions.RemoveEmptyEntries).Select(LyricsSync.Key).Where(w => w.Length > 0).Take(7).ToList();
        if (words.Count == 0) yield break;
        for (var j = 0; j < heard.Count; j++)
        {
            (double Score, long At)? best = null;
            for (var s = 0; s < Math.Min(2, words.Count); s++)
            {
                if (!like(words[s], heard[j].W)) continue;
                int got = 1, k = j;
                for (var q = s + 1; q < words.Count; q++)
                    for (var z = k + 1; z < Math.Min(k + 4, heard.Count) && heard[z].AtMs - heard[k].AtMs < 2500; z++)
                        if (like(words[q], heard[z].W)) { got++; k = z; break; }
                if (words.Count > 1 && got < Math.Max(2, words.Count / 2.0)) continue;
                var score = got * (double)got / words.Count;
                if (best is null || score > best.Value.Score) best = (score, heard[j].AtMs - s * 250);
            }
            if (best is { } b) yield return b;
        }
    }

    /// <summary>Two words that sound like one another: the same first letter and most letters shared ("mother" / "mothers", "flying" / "fly in").</summary>
    static bool Close(string a, string b)
    {
        if (a.Length < 4 || b.Length < 4 || a[0] != b[0]) return false;
        var d = new int[b.Length + 1]; for (var j = 0; j <= b.Length; j++) d[j] = j;
        for (var i = 1; i <= a.Length; i++) { var diag = d[0]; d[0] = i; for (var j = 1; j <= b.Length; j++) { var up = d[j]; d[j] = Math.Min(Math.Min(d[j] + 1, d[j - 1] + 1), diag + (a[i - 1] == b[j - 1] ? 0 : 1)); diag = up; } }
        return d[b.Length] <= Math.Max(a.Length, b.Length) / 4;
    }
    static long Middle(IEnumerable<long> v) { var s = v.OrderBy(x => x).ToList(); return s[s.Count / 2]; }
}
