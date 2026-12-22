namespace FLACie.Core;

/// <summary>Turns at a source that takes a few songs at a time. Songs fetched for later (a list, an import, the charts) never hold every place:
/// one is kept for a song somebody is waiting for, which would else stand behind a whole list (3s4).</summary>
public sealed class SourceTurns(int places)
{
    readonly SemaphoreSlim all = new(places), later = new(Math.Max(1, places - 1));

    /// <summary>Waits for a place; dispose the answer to give it back. [wanted] is null when somebody waits for the song now; for a song fetched for
    /// later it ends when somebody asks for it after all, and from then on it goes like any other.</summary>
    public async Task<IDisposable> TakeAsync(Task? wanted, CancellationToken ct)
    {
        var held = wanted is { IsCompleted: false } && await OrHurry(later, wanted, ct);
        try { await all.WaitAsync(ct); }
        catch { if (held) later.Release(); throw; }
        return new Place(this, held);
    }

    /// <summary>Waits for [turn] (true: give it back) or until [hurry] ends (false: nothing is held).</summary>
    public static async Task<bool> OrHurry(SemaphoreSlim turn, Task hurry, CancellationToken ct)
    {
        using var over = CancellationTokenSource.CreateLinkedTokenSource(ct);
        var mine = turn.WaitAsync(over.Token);
        if (await Task.WhenAny(mine, hurry) != mine) over.Cancel();
        try { await mine; return true; }
        catch (OperationCanceledException) when (!ct.IsCancellationRequested) { return false; }
    }

    sealed class Place(SourceTurns at, bool held) : IDisposable
    {
        int given;
        public void Dispose()
        {
            if (Interlocked.Exchange(ref given, 1) != 0) return;
            at.all.Release(); if (held) at.later.Release();
        }
    }
}
