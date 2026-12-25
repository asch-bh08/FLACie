namespace FLACie.Core;

/// <summary>
/// How much of what a person listens to is new to them (4j9, 24 Dec): of the songs they really heard in the last sixty days, the share heard for the first
/// time. Someone who plays the same songs gets few new ones among theirs, someone who keeps finding gets more. Pulled towards three in ten while little is
/// known, and never under one in ten or over six in ten.
/// </summary>
public static class NewShare
{
    public const double Usual = 0.3, Least = 0.1, Most = 0.6;

    /// <summary>What was measured to be best for a usual listener: a fifth new songs in what plays next (replaying real listening, tools/receval, 9 Dec: the
    /// song really played next was found 80 times in 800, with half new songs 67), half on Home, which is there to find music.</summary>
    public const double UsualNext = 0.2, UsualHome = 0.5;
    /// <summary>The part of what plays next that is new to this person: the measured fifth, less or more as they find less or more than is usual.</summary>
    public static double Next(IReadOnlyList<ListenEvent>? events) => Math.Clamp(Of(events) / Usual * UsualNext, 0.05, 0.4);
    /// <summary>The same for Home; never under a quarter, or Discover would have nothing left to show.</summary>
    public static double Home(IReadOnlyList<ListenEvent>? events) => Math.Clamp(Of(events) / Usual * UsualHome, 0.25, 0.75);

    const long Window = 60L * 86_400_000; const int Doubt = 40;

    public static double Of(IReadOnlyList<ListenEvent>? events)
    {
        if (events is null || events.Count == 0) return Usual;
        var last = events.Max(e => e.At); var seen = new HashSet<string>(StringComparer.Ordinal); int all = 0, first = 0;
        foreach (var e in events.Where(e => e.Kind == ListenKind.Play && !ListenClass.IsSkip(e)).OrderBy(e => e.At))
        {
            var isFirst = seen.Add(Matching.MatchKey(e.Title, e.Artist));
            // (the log begins with old plays folded together or carried over: they say what was known before, not what was found)
            if (e.At < last - Window || e.Id.StartsWith("day:", StringComparison.Ordinal) || e.Id.StartsWith("seed:", StringComparison.Ordinal)) continue;
            all++; if (isFirst) first++;
        }
        return Math.Clamp((first + Usual * Doubt) / (all + Doubt), Least, Most);
    }
}
