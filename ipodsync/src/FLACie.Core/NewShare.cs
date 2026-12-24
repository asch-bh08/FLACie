namespace FLACie.Core;

/// <summary>
/// How much of what a person listens to is new to them (4j9, 24 Dec): of the songs they really heard in the last sixty days, the share heard for the first
/// time. Someone who plays the same songs gets few new ones among theirs, someone who keeps finding gets more. Pulled towards three in ten while little is
/// known, and never under one in ten or over six in ten.
/// </summary>
public static class NewShare
{
    public const double Usual = 0.3, Least = 0.1, Most = 0.6;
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
