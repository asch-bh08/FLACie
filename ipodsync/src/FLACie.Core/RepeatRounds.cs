namespace FLACie.Core;

/// <summary>The repeat-one line, as on the phone (owner, 6 Dec; web 12 Dec): the times round since repeat-one was switched on (the first is 1),
/// the plays of the song in the history in all, and the numbered beads (the last eight rounds).</summary>
public static class RepeatRounds
{
    public static int Total(IEnumerable<PlayedEntry> history, string path) => history.Count(h => h.Path == path);

    public static int Round(IEnumerable<PlayedEntry> history, string path, long since) => Math.Max(1, history.Count(h => h.Path == path && h.At >= since));

    public static int[] Beads(int round) => Enumerable.Range(Math.Max(1, round - 7), Math.Min(round, 8)).ToArray();
}
