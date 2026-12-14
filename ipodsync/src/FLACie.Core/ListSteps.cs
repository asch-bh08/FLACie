namespace FLACie.Core;

/// <summary>
/// How a list inside a page opens a bit at a time (owner, 8 Dec: "exponential, show more, even more, all"; 14 Dec: "for all lists ... based on how
/// long the list is make more steps"). Four or fewer show whole. Longer ones start at three (the Home mockup, owner 14 Dec) and double each tap ("Show more", then "Show even
/// more"), so a long list takes more steps and bigger ones; the last tap is "Show all N", and a step that would leave two or fewer is that last
/// one. The phone has the same rule (com.ipodemu.library.ListSteps).
/// </summary>
public static class ListSteps
{
    public const int Whole = 4, Start = 3;

    public static int First(int total) => total <= Whole ? total : Start;

    /// <summary>What the next tap shows and the button's words, from <paramref name="shown"/> rows of <paramref name="total"/>.</summary>
    public static (int Count, string Label) Next(int shown, int total)
    {
        var next = Math.Max(shown * 2, Start);
        if (next >= total - 2) return (total, $"Show all {total}");
        return (next, shown <= Start ? "Show more" : "Show even more");
    }

    /// <summary>The button's words, or null when everything shows.</summary>
    public static string? Label(int shown, int total) => shown >= total ? null : Next(shown, total).Label;
}
