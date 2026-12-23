using System.Text.RegularExpressions;

namespace FLACie.Core;

/// <summary>
/// Which of LRCLIB's lyrics for a song are timed for this version of it (3l3, 23 Dec). The nearest in length is not enough: "Heads Will Roll" has about
/// twenty copies of 221 s that begin singing at 0:14 and one of 221 s, filed under the remix's album, that begins at 1:24 and is timed for the club mix; and the
/// club mix has one that begins at 0:01 among five at 1:28. So the version named in the title counts, and a copy that starts somewhere else than most copies of
/// the same length is left alone. The phone has the same rules (LyricsPick.kt).
/// </summary>
public static partial class LyricsPick
{
    /// <summary>One copy: its title, its length in seconds, and its lines when they are timed (null: only words).</summary>
    public sealed record Copy(string Title, double Secs, IReadOnlyList<LyricLine>? Lines);

    /// <summary>Lines this much further on than most copies have them are timed for another version. (A second or two is another edition: offered beside the lyrics.)</summary>
    public const long OtherVersionMs = 5000;

    [GeneratedRegex(@"[(\[]([^()\[\]]+)[)\]]|\s-\s+(.+)$")] private static partial Regex NoteRe();
    [GeneratedRegex(@"\b(remix|mix|edit|live|acoustic|unplugged|demo|instrumental|karaoke|extended|club|dub|flip|bootleg|rework|vip|mashup|nightcore|slowed|sped|reverb|orchestral|piano|session|sessions|concert|tour|hoodtrap|phonk|jersey|drill|amapiano|refix)\b", RegexOptions.IgnoreCase)]
    private static partial Regex VersionRe();
    // words that say nothing about which version it is, or that every kind of version may carry
    static readonly HashSet<string> Plain = ["remix", "mix", "edit", "version", "original", "radio", "single", "album", "the", "a", "at", "in", "from", "of", "and", "remaster", "remastered", "stereo", "mono", "explicit", "clean", "feat", "ft", "with", "official"];

    /// <summary>The words that tell this version of the song from the others: "Heads Will Roll (A-Trak Club Mix)" gives atrak, club and mix; none for the song itself
    /// (a remaster, a radio edit and a featured artist are the song itself).</summary>
    public static HashSet<string> Version(string title)
    {
        var r = new HashSet<string>();
        foreach (Match m in NoteRe().Matches(title))
        {
            var note = m.Groups[1].Success ? m.Groups[1].Value : m.Groups[2].Value;
            if (!VersionRe().IsMatch(note) || Regex.IsMatch(note.Trim(), @"^(original (mix|version)|(radio|single|album) (edit|mix|version))$", RegexOptions.IgnoreCase)) continue;
            foreach (var w in Regex.Split(Regex.Replace(note.ToLowerInvariant(), @"['’\-\u2010-\u2015](?=\p{L})", ""), @"[^\p{L}\p{N}]+")) if (w.Length > 0) r.Add(w);
        }
        return r;
    }

    /// <summary>The song's own title without the note that names the version, or null when it has none.</summary>
    public static string? SongTitle(string title)
    {
        var m = NoteRe().Matches(title).FirstOrDefault(x => VersionRe().IsMatch(x.Value));
        return m is not null && title[..m.Index].Trim() is { Length: > 0 } s ? s : null;
    }

    /// <summary>How little [copy]'s title says it is this version, in seconds of length: 0 the same version, 2 when it does not say, 3 when this song names none
    /// and the copy does, 8 when both name another one.</summary>
    public static double Strange(string song, string copy)
    {
        var (a, b) = (Version(song), Version(copy));
        if (a.SetEquals(b)) return 0;
        if (b.Count == 0) return 2;
        if (a.Count == 0) return 3;
        return a.Any(w => !Plain.Contains(w) && b.Contains(w)) || a.IsSubsetOf(b) || b.IsSubsetOf(a) ? 0.5 : 8;
    }

    /// <summary>Whether [lines] begin somewhere else than most timed copies of about the same length do: timed for another version. False when no two agree.</summary>
    public static bool OddOneOut(IReadOnlyList<LyricLine> lines, IReadOnlyList<IReadOnlyList<LyricLine>> others)
    {
        static bool Same(IReadOnlyList<LyricLine> x, IReadOnlyList<LyricLine> y) => LyricsTiming.Shift(x, y) is { } s && Math.Abs(s) < OtherVersionMs;
        var with = others.Count(o => Same(lines, o)); var most = others.Select(o => (O: o, N: others.Count(x => Same(o, x)))).OrderByDescending(x => x.N).FirstOrDefault();
        return most.O is not null && most.N >= 2 && most.N > with && LyricsTiming.Shift(lines, most.O) is { } far && Math.Abs(far) >= OtherVersionMs;
    }

    /// <summary>The copies to hold a timing against: timed ones within 3 s of the song's length.</summary>
    public static List<IReadOnlyList<LyricLine>> Peers(IEnumerable<Copy> copies, long durationMs) =>
        durationMs <= 0 ? [] : copies.Where(c => c.Lines is not null && Math.Abs(c.Secs - durationMs / 1000.0) <= 3).Select(c => c.Lines!).ToList();

    /// <summary>The number of the best copy for a song of this title and length, or -1 when none is within [withinS] seconds of it: the nearest in length, timed ones
    /// first, of the version the title names, and none that starts where no other does or whose last line comes after the song has ended.</summary>
    public static int Best(IReadOnlyList<Copy> copies, string title, long durationMs, double withinS)
    {
        double Off(Copy c) => durationMs > 0 ? Math.Abs(c.Secs - durationMs / 1000.0) : 0;
        var peers = Peers(copies, durationMs); var (best, least) = (-1, double.MaxValue);
        for (var i = 0; i < copies.Count; i++)
        {
            var c = copies[i]; if (Off(c) > withinS) continue;
            // (timed for another version is worse than only the words)
            var cost = Off(c) + Strange(title, c.Title) + (c.Lines is null ? 5 : 0) + (c.Lines is { } l && LyricsTiming.RunsPastEnd(l, durationMs) ? 4 : 0) + (c.Lines is { } m && OddOneOut(m, peers) ? 12 : 0);
            if (cost < least) (best, least) = (i, cost);
        }
        return best;
    }
}
