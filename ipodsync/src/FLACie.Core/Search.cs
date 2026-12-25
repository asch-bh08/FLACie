using System.Globalization;
using System.Text;

namespace FLACie.Core;

/// <summary>
/// Search that ranks. The old matcher glued title, artist and album into one string and looked for each typed word inside it, so
/// "no ma" matched "Bruno Mars" (across the join), a one-letter word matched almost everything, nothing was ranked beyond the
/// title, and one typo meant no results. This one works on whole words:
///   exact word > word start > inside a word > glued across a dotted name (will.i.am, P!nk) > one or two typos,
/// weighted by where it hit (title, then artist, then album), with a bonus when the whole query is the title or "artist title".
/// Every typed word has to hit something. Typos only count when nothing matches cleanly. Ported to Kotlin (library/Track.kt) so
/// the phone ranks the same way.
/// </summary>
public static class SearchRank
{
    public sealed class Doc
    {
        public readonly string[] Title, Artist, Album;
        public readonly string TitleGlue, ArtistGlue, AlbumGlue, All;
        public Doc(string title, string artist, string album) : this(title, artist, album, null) { }

        /// <summary>[names] holds the words of the artists and albums met so far, for a whole library's songs: a name on 200 songs is worked out and kept once.</summary>
        public Doc(string title, string artist, string album, Dictionary<string, (string[] Words, string Glue)>? names)
        {
            (string[], string) Of(string s)
            {
                if (names is not null && names.TryGetValue(s, out var had)) return had;
                var w = Words(s); var r = (w, string.Concat(w));
                if (names is not null) names[s] = r;
                return r;
            }
            Title = Words(title); TitleGlue = string.Concat(Title);
            (Artist, ArtistGlue) = Of(artist); (Album, AlbumGlue) = Of(album);
            All = TitleGlue + ArtistGlue + AlbumGlue;
        }
    }

    public sealed class Query
    {
        public readonly string[] Tokens;
        public readonly string Glued, Spaced;
        public Query(string q) { Tokens = Words(q); Glued = string.Concat(Tokens); Spaced = string.Join(' ', Tokens); }
        public bool Empty => Tokens.Length == 0;
    }

    /// <summary>Lower-case words with accents dropped; "&amp;" and "+" read as "and"; the dots and apostrophes inside a name are joiners
    /// ("will.i.am" is one word, "don't" is "dont").</summary>
    public static string[] Words(string s)
    {
        if (string.IsNullOrEmpty(s)) return [];
        var d = s.ToLowerInvariant().Replace("&", " and ").Replace("+", " and ").Normalize(NormalizationForm.FormD);
        var words = new List<string>(); var sb = new StringBuilder();
        void Flush() { if (sb.Length > 0) { words.Add(sb.ToString()); sb.Clear(); } }
        foreach (var c in d)
        {
            var cat = CharUnicodeInfo.GetUnicodeCategory(c);
            if (cat == UnicodeCategory.NonSpacingMark) continue;
            if (char.IsLetterOrDigit(c)) sb.Append(c);
            else if (c is '.' or '\'' or '’' or '`') continue;
            else Flush();
        }
        Flush();
        return [.. words];
    }

    /// <summary>0 = not a match. Higher is better. [fuzzy] also accepts a typo or two.</summary>
    public static int Score(Query q, Doc d, bool fuzzy)
    {
        if (q.Empty) return 0;
        var total = 0;
        // a three-letter word may have a typo when other words are typed with it ("lana del ray" is Lana Del Rey; owner, 12 Nov)
        var shortOk = q.Tokens.Length >= 2;
        foreach (var t in q.Tokens)
        {
            var best = Best(t, d.Title, d.TitleGlue, 10, fuzzy, shortOk);
            best = Math.Max(best, Best(t, d.Artist, d.ArtistGlue, 8, fuzzy, shortOk));
            best = Math.Max(best, Best(t, d.Album, d.AlbumGlue, 4, fuzzy, shortOk));
            if (best == 0) { total = -1; break; }
            total += best;
        }
        // "will i am": no single word, but the typed letters run on through a dotted name
        if (total < 0 && q.Glued.Length >= 4 && (Runs(d.Artist, q.Glued) || Runs(d.Title, q.Glued) || Runs(d.Album, q.Glued))) total = 6 * q.Tokens.Length;
        if (total <= 0) return 0;
        var title = d.TitleGlue;
        if (title == q.Glued) total += 60;
        else if (Joined(d.ArtistGlue, title, q.Glued) || Joined(title, d.ArtistGlue, q.Glued)) total += 50;
        else if (title.StartsWith(q.Glued, StringComparison.Ordinal)) total += 25;
        else if (d.ArtistGlue == q.Glued) total += 20;
        return total;
    }

    static bool Joined(string a, string b, string glued) => a.Length + b.Length == glued.Length && glued.StartsWith(a, StringComparison.Ordinal) && glued.EndsWith(b, StringComparison.Ordinal);

    /// <summary>Some run of whole words, written together, spells [glued] ("will" "i" "am" against the words of "Will I Am").</summary>
    static bool Runs(string[] words, string glued)
    {
        for (var i = 0; i < words.Length; i++)
        {
            var acc = "";
            for (var j = i; j < words.Length; j++)
            {
                acc += words[j];
                if (acc == glued) return true;
                if (!glued.StartsWith(acc, StringComparison.Ordinal)) break;
            }
        }
        return false;
    }

    static int Best(string t, string[] words, string glue, int weight, bool fuzzy, bool shortOk = false)
    {
        // the whole field typed without its spaces is as good as the word ("golddust" is "Gold Dust": owner, 3 Dec)
        var best = words.Length > 1 && glue == t ? weight * 3 : 0;
        foreach (var w in words)
        {
            int s;
            if (w == t) s = weight * 3;
            else if (t.Length >= 2 && w.StartsWith(t, StringComparison.Ordinal)) s = weight * 2;
            else if (t.Length >= 3 && w.Contains(t, StringComparison.Ordinal)) s = weight;
            else if (fuzzy && (t.Length >= 4 || (shortOk && t.Length == 3 && w.Length == 3)) && Near(t, w)) s = Math.Max(1, weight / 2);
            else continue;
            if (s > best) best = s;
        }
        return best;
    }

    /// <summary>Within one typo for short words, two for long ones; also a typo in a word the user is still typing (a prefix).</summary>
    static bool Near(string a, string b)
    {
        if (a[0] != b[0]) return false; // slips of the finger rarely change the first letter
        var max = a.Length >= 9 ? 2 : 1;
        if (Math.Abs(a.Length - b.Length) <= max && Distance(a, b, max) <= max) return true;
        return b.Length > a.Length && Distance(a, b.AsSpan(0, a.Length), max) <= max;
    }

    /// <summary>Damerau-Levenshtein distance, giving up once it passes [limit].</summary>
    public static int Distance(ReadOnlySpan<char> a, ReadOnlySpan<char> b, int limit)
    {
        if (Math.Abs(a.Length - b.Length) > limit) return limit + 1;
        // (thousands of words are compared for one search with a typo in it: no memory taken for any of them)
        var w = b.Length + 1; Span<int> rows = w <= 64 ? stackalloc int[3 * w] : new int[3 * w];
        var prev2 = rows[..w]; var prev = rows.Slice(w, w); var cur = rows[(2 * w)..];
        for (var j = 0; j <= b.Length; j++) prev[j] = j;
        for (var i = 1; i <= a.Length; i++)
        {
            cur[0] = i; var rowMin = cur[0];
            for (var j = 1; j <= b.Length; j++)
            {
                var cost = a[i - 1] == b[j - 1] ? 0 : 1;
                var v = Math.Min(Math.Min(prev[j] + 1, cur[j - 1] + 1), prev[j - 1] + cost);
                if (i > 1 && j > 1 && a[i - 1] == b[j - 2] && a[i - 2] == b[j - 1]) v = Math.Min(v, prev2[j - 2] + 1);
                cur[j] = v; if (v < rowMin) rowMin = v;
            }
            if (rowMin > limit) return limit + 1;
            var t = prev2; prev2 = prev; prev = cur; cur = t;
        }
        return prev[b.Length];
    }

    /// <summary>The items that match, best first. Typos are tried only when fewer than [enough] match cleanly.</summary>
    /// <summary>[boost] adds to a match's score (never makes a match): the person's own songs (favourites, rated, played, offline) come first
    /// among close matches (owner, 3 Dec: "golddust" gave Danny Brown's "Golddust" above their own favourite "Gold Dust" by DJ Fresh).</summary>
    public static List<T> Rank<T>(IEnumerable<T> items, Func<T, Doc> doc, string query, int take, int enough = 4, Func<T, int>? boost = null)
    {
        var list = items as IList<T> ?? items.ToList();
        return Best(Hits(list, doc, query, enough), take, boost == null ? null : i => boost(list[i])).Select(i => list[i]).ToList();
    }

    /// <summary>Where in [list] the matches are, and how good each is: the part of a search that looks at everything (<see cref="Library"/> keeps it).</summary>
    public static (int At, int Score)[] Hits<T>(IList<T> list, Func<T, Doc> doc, string query, int enough = 4)
    {
        var q = new Query(query);
        if (q.Empty) return [];
        var hits = Run(list, doc, q, false);
        return [.. hits.Count < enough ? Run(list, doc, q, true) : hits];
    }

    /// <summary>The best [take] of <see cref="Hits"/>, best first, each lifted by its [boost].</summary>
    public static List<int> Best((int At, int Score)[] hits, int take, Func<int, int>? boost = null)
    {
        IEnumerable<(int At, int Score)> h = hits;
        if (boost != null)
        {
            // only a song that the most it can be lifted would bring among the best is asked about ("song" matches a whole library)
            var least = hits.Length <= take ? 0 : hits.Select(x => x.Score).OrderDescending().ElementAt(take - 1) - MaxBoost;
            h = hits.Where(x => x.Score >= least).Select(x => (x.At, x.Score + Math.Clamp(boost(x.At), 0, MaxBoost)));
        }
        return h.OrderByDescending(x => x.Score).Take(take).Select(x => x.At).ToList();
    }

    /// <summary>The most a person's own song is lifted: enough to pass a slightly better match by a stranger, not an exact title over a word start.</summary>
    public const int MaxBoost = 40;

    static List<(int, int)> Run<T>(IList<T> list, Func<T, Doc> doc, Query q, bool fuzzy)
    {
        // a whole library is read by a few processors at once, in pieces put back in their order (every letter typed asks for this; 4i2, 24 Dec)
        if (list.Count <= Piece || Environment.ProcessorCount < 2) return Part(list, doc, q, fuzzy, 0, list.Count);
        var parts = new List<(int, int)>[(list.Count + Piece - 1) / Piece];
        Parallel.For(0, parts.Length, AFew, n => parts[n] = Part(list, doc, q, fuzzy, n * Piece, Math.Min(list.Count, (n + 1) * Piece)));
        var res = parts[0]; for (var n = 1; n < parts.Length; n++) res.AddRange(parts[n]);
        return res;
    }
    const int Piece = 2_000;
    static readonly ParallelOptions AFew = new() { MaxDegreeOfParallelism = Math.Clamp(Environment.ProcessorCount, 1, 4) };
    static List<(int, int)> Part<T>(IList<T> list, Func<T, Doc> doc, Query q, bool fuzzy, int from, int to)
    {
        var res = new List<(int, int)>();
        for (var i = from; i < to; i++) { var s = Score(q, doc(list[i]), fuzzy); if (s > 0) res.Add((i, s)); }
        return res;
    }

    /// <summary>True when every typed word hits, with typos allowed: for filtering online catalog results.</summary>
    public static bool Matches(string query, string title, string artist, string album = "") =>
        Score(new Query(query), new Doc(title, artist, album), true) > 0;
}
