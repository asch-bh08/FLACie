namespace FLACie.Core;

/// <summary>
/// 4x1 (28 Dec): whose turn it is among the songs a whole list or album asked for. While the server is calm [calm] go at once, in the order they were asked;
/// while it is busy (someone plays, Jellyfin answers slowly) two at a time, the one with the highest worth first (<see cref="Worth"/>); the songs
/// of a list somebody has open are worth more than all others and equal among themselves, so it fills from the top (4x8, 29 Dec). A song somebody
/// presses never waits here at all: its [hurry] ends the wait.
/// </summary>
public sealed class ListTurns(int calm, Func<bool> busy)
{
    sealed class Waiter(Func<double> worth) { public readonly Func<double> Worth = worth; public readonly TaskCompletionSource Go = new(TaskCreationOptions.RunContinuationsAsynchronously); }
    readonly LinkedList<Waiter> line = new();
    int running;

    public int Waiting { get { lock (line) return line.Count; } }

    /// <summary>Waits for a turn (true: give it back with <see cref="Release"/>) or until [hurry] ends (false: nothing is held).</summary>
    public async Task<bool> WaitAsync(Func<double> worth, Task hurry, CancellationToken ct)
    {
        var me = new Waiter(worth);
        lock (line) line.AddLast(me);
        Next();
        var gone = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        using var _ = ct.Register(() => gone.TrySetResult());
        // (the server going quiet says nothing by itself: looked at again every few seconds)
        while (await Task.WhenAny(me.Go.Task, hurry, gone.Task, Task.Delay(Look)) is var first && first != me.Go.Task && first != hurry && first != gone.Task) Next();
        bool given; lock (line) given = !line.Remove(me);
        if (!given) { ct.ThrowIfCancellationRequested(); return false; }
        if (!ct.IsCancellationRequested && !hurry.IsCompleted) return true;
        Release();   // its turn came in the same moment: the next one has it
        ct.ThrowIfCancellationRequested();
        return false;
    }
    public TimeSpan Look { get; init; } = TimeSpan.FromSeconds(3);

    public void Release() { lock (line) running--; Next(); }

    void Next()
    {
        var held = busy();
        lock (line)
            while (line.Count > 0 && running < (held ? Math.Min(2, calm) : calm))
            {
                var w = held ? line.MaxBy(x => x.Worth())! : line.First!.Value;   // (equal ones: the first asked)
                line.Remove(w); running++; w.Go.TrySetResult();
            }
    }

    /// <summary>A song of a list that is open on somebody's screen.</summary>
    public const double OnScreen = 10;

    /// <summary>0 to 2: how well known the song is (Deezer's rank, up to a million) and how much of this account's listening is its artist
    /// ([artistPlays] of [mostPlays], the artist played most), a little more for an artist with a favourite.</summary>
    public static double Worth(long rank, double artistPlays, double mostPlays, bool hearted) =>
        Math.Clamp(rank / 1_000_000d, 0, 1) + (mostPlays > 0 ? .8 * Math.Sqrt(Math.Clamp(artistPlays / mostPlays, 0, 1)) : 0) + (hearted ? .2 : 0);
}
