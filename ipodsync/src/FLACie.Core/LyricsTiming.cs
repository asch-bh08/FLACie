namespace FLACie.Core;

/// <summary>
/// Checks a song's synced lyrics against the song (owner, 6 Dec: Gold Dust "slightly out of sync, can we add a check for this"). LRCLIB often has
/// the same song timed more than one way (Gold Dust's first line at 0.66 s on the single, 2.16 s on the compilations, both 192 s long): the other
/// timings are offered beside the lyrics as "another version is 1.5 s later", and every song can be nudged earlier or later by hand.
/// The phone has the same rules (library/LyricsTiming.kt).
/// </summary>
public static class LyricsTiming
{
    /// <summary>One press of "Lyrics early" / "Lyrics late".</summary>
    public const long NudgeStepMs = 500;
    /// <summary>The furthest a nudge goes either way.</summary>
    public const long NudgeMaxMs = 10_000;
    /// <summary>Another version timed closer than this is the same timing.</summary>
    public const long SameMs = 300;

    /// <summary>
    /// How much later [other] has the same words than [chosen] (negative: earlier): the middle value over the lines both have, matched by their words
    /// (the n-th "It's like gold dust" with the n-th). Null with fewer than three lines in common (a different song or translation).
    /// </summary>
    public static long? Shift(IReadOnlyList<LyricLine> chosen, IReadOnlyList<LyricLine> other)
    {
        var at = new Dictionary<string, List<long>>();
        foreach (var l in other)
        {
            var k = Key(l.Text);
            if (k.Length == 0 || l.TimeMs < 0) continue;
            if (!at.TryGetValue(k, out var list)) at[k] = list = [];
            list.Add(l.TimeMs);
        }
        var seen = new Dictionary<string, int>();
        var diffs = new List<long>();
        foreach (var l in chosen)
        {
            var k = Key(l.Text);
            if (k.Length == 0 || l.TimeMs < 0) continue;
            var n = seen.GetValueOrDefault(k);
            seen[k] = n + 1;
            if (at.TryGetValue(k, out var times) && n < times.Count) diffs.Add(times[n] - l.TimeMs);
        }
        if (diffs.Count < 3) return null;
        diffs.Sort();
        return diffs[diffs.Count / 2];
    }

    /// <summary>
    /// The other timings of the same song worth offering, as shifts from [chosen] (rounded to 0.1 s): at least <see cref="SameMs"/> away and from each
    /// other, nearest first, at most three.
    /// </summary>
    public static IReadOnlyList<long> Alternatives(IReadOnlyList<LyricLine> chosen, IEnumerable<IReadOnlyList<LyricLine>> others)
    {
        var shifts = new List<long>();
        foreach (var o in others)
            if (Shift(chosen, o) is { } s && Math.Abs(s) >= SameMs)
            {
                var r = (long)Math.Round(s / 100.0) * 100;
                if (shifts.All(x => Math.Abs(x - r) >= SameMs)) shifts.Add(r);
            }
        return shifts.OrderBy(Math.Abs).Take(3).ToList();
    }

    /// <summary>The last sung line starts after the song has ended: timed for a longer edition, so it runs late.</summary>
    public static bool RunsPastEnd(IReadOnlyList<LyricLine> lines, long durationMs) =>
        durationMs > 0 && lines.LastOrDefault(l => l.TimeMs >= 0 && Key(l.Text).Length > 0) is { } last && last.TimeMs > durationMs + 1000;

    /// <summary>A nudge one step further: "Lyrics early" moves them later (+), "Lyrics late" earlier (-), kept within <see cref="NudgeMaxMs"/>.</summary>
    public static long Step(long nudgeMs, bool lyricsEarly) => Math.Clamp(nudgeMs + (lyricsEarly ? NudgeStepMs : -NudgeStepMs), -NudgeMaxMs, NudgeMaxMs);

    /// <summary>"1.5 s later", "0.5 s earlier", or "" for none.</summary>
    public static string Describe(long ms) => ms == 0 ? "" : $"{Math.Abs(ms) / 1000.0:0.0} s {(ms > 0 ? "later" : "earlier")}";

    /// <summary>The cache file's list of other timings ("1500,-200"), and back.</summary>
    public static string Write(IReadOnlyList<long> alts) => string.Join(",", alts);
    public static IReadOnlyList<long> Read(string s) =>
        s.Split(',', StringSplitOptions.RemoveEmptyEntries).Select(x => long.TryParse(x, out var v) ? v : (long?)null).OfType<long>().ToList();

    /// <summary>Words only: lower case letters and digits ("Spe-ea-kers" and "speakers" stay different, which is right: they are sung differently).</summary>
    static string Key(string s) => new([.. s.Where(char.IsLetterOrDigit).Select(char.ToLowerInvariant)]);
}
