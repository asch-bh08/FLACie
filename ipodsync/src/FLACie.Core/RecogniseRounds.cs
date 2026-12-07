namespace FLACie.Core;

/// <summary>
/// "What's this song?" in goes (owner, 7 Dec: "it said a random song at 24%, then I said listen again and it got it, but it was very clear the first
/// time"): it listens again while no go is sure, up to <see cref="MaxRounds"/>, and the goes are made one answer here. The phone app does the same
/// (player/Recognise.kt settle).
/// </summary>
public static class RecogniseRounds
{
    public const int MaxRounds = 3;
    /// <summary>A guess less sure than this is not offered (the 24% one).</summary>
    public const int GuessMin = 35;

    public sealed record Hit(string Path, int Sure, double At);
    public sealed record Go(Hit? Found, IReadOnlyList<Hit> Guesses, bool Ready);

    /// <summary>The latest sure match; else the same song on top in two goes (found, as sure as the surer); else every go's likely guesses, surest first.</summary>
    public static Go Settle(IReadOnlyList<Go> goes)
    {
        if (goes.Count == 0) return new(null, [], true);
        if (goes.LastOrDefault(g => g.Found is not null) is { } sure) return sure;
        // (a top guess under 20% doesn't count: checks of overlapping sound agree on weak ones too)
        var twice = goes.Select(g => g.Guesses.FirstOrDefault()).OfType<Hit>().Where(h => h.Sure >= 20).GroupBy(h => h.Path).FirstOrDefault(g => g.Count() >= 2);
        if (twice is not null) { var best = twice.MaxBy(h => h.Sure)!; return new(best, [], true); }
        var guesses = goes.SelectMany(g => g.Guesses).GroupBy(h => h.Path).Select(g => g.MaxBy(h => h.Sure)!)
            .Where(h => h.Sure >= GuessMin).OrderByDescending(h => h.Sure).Take(3).ToList();
        return new(null, guesses, goes.Any(g => g.Ready));
    }

    /// <summary>Whether to listen another go: nothing found yet, and goes left.</summary>
    public static bool More(IReadOnlyList<Go> goes) => goes.Count < MaxRounds && Settle(goes).Found is null;
}
