namespace FLACie.Core;

/// <summary>
/// Search's ask-ahead for stream links (cold tap, 9 Dec: "tapping Download should start playing in a normal loading time"). Every row on screen gets
/// its link found before the tap, not only the top few; but politely, as each ask is a YouTube or SoundCloud look-up behind a rate limit:
/// at most <c>limit</c> at once, the rows that came into view last go first (they are what the eye is on), a row scrolled away is dropped or its
/// ask cancelled, and a new search cancels the lot. A finger or mouse going down on a row's Download starts its ask at once, past the limit,
/// because a tap is about to wait on it. The phone has the same class (library/AheadQueue.kt).
/// </summary>
public sealed class AheadQueue(Func<string, CancellationToken, Task> run, int limit = 3)
{
    sealed class Ask(string key, bool pressed) { public readonly string Key = key; public readonly bool Pressed = pressed; public readonly CancellationTokenSource Cts = new(); }

    readonly object gate = new();
    readonly List<string> waiting = [];               // front = next to start
    readonly Dictionary<string, Ask> running = [];
    readonly HashSet<string> done = [];               // found (or failed) once this search: not asked again

    public int InFlight { get { lock (gate) return running.Count; } }

    /// <summary>The rows on screen now, top to bottom. New ones go to the front of the line; rows gone from the screen leave it.</summary>
    public void Show(IReadOnlyList<string> visible)
    {
        var seen = visible.ToHashSet();
        List<Ask> drop = [];
        lock (gate)
        {
            waiting.RemoveAll(k => !seen.Contains(k));
            foreach (var a in running.Values) if (!a.Pressed && !seen.Contains(a.Key)) drop.Add(a);
            foreach (var a in drop) running.Remove(a.Key);
            var fresh = visible.Where(k => !done.Contains(k) && !running.ContainsKey(k) && !waiting.Contains(k)).Distinct().ToList();
            waiting.InsertRange(0, fresh);
        }
        foreach (var a in drop) a.Cts.Cancel();
        Pump();
    }

    /// <summary>A finger or mouse went down on this row's Download: its ask starts now (the tap's own ask then joins it on the server).</summary>
    public void Now(string key)
    {
        Ask a;
        lock (gate)
        {
            if (done.Contains(key) || running.ContainsKey(key)) return;
            waiting.Remove(key);
            a = new Ask(key, pressed: true);
            running[key] = a;
        }
        Start(a);
    }

    /// <summary>A new search: every ask cancelled and forgotten.</summary>
    public void Reset()
    {
        List<Ask> drop;
        lock (gate) { drop = [.. running.Values]; running.Clear(); waiting.Clear(); done.Clear(); }
        foreach (var a in drop) a.Cts.Cancel();
    }

    /// <summary>The next search's rows: asks for songs in both are kept (found, or on their way), the rest cancelled and forgotten. Typing one
    /// more letter often brings the same songs back, and asking for them again would only spend the helper's YouTube allowance.</summary>
    public void Retain(IEnumerable<string> keys)
    {
        var keep = keys.ToHashSet();
        List<Ask> drop;
        lock (gate)
        {
            drop = [.. running.Values.Where(a => !keep.Contains(a.Key))];
            foreach (var a in drop) running.Remove(a.Key);
            waiting.RemoveAll(k => !keep.Contains(k));
            done.RemoveWhere(k => !keep.Contains(k));
        }
        foreach (var a in drop) a.Cts.Cancel();
        Pump();
    }

    void Pump()
    {
        while (true)
        {
            Ask a;
            lock (gate)
            {
                if (running.Count >= limit || waiting.Count == 0) return;
                var k = waiting[0]; waiting.RemoveAt(0);
                a = new Ask(k, pressed: false);
                running[k] = a;
            }
            Start(a);
        }
    }

    void Start(Ask a)
    {
        Task t;
        try { t = run(a.Key, a.Cts.Token); }
        catch (Exception e) { t = Task.FromException(e); }
        _ = t.ContinueWith(_ => Ended(a), TaskScheduler.Default);
    }

    void Ended(Ask a)
    {
        lock (gate)
        {
            // cancelled by a scroll or a new search: already out of running, and not done (it may come back on screen)
            if (!running.TryGetValue(a.Key, out var cur) || cur != a) return;
            running.Remove(a.Key);
            done.Add(a.Key);
        }
        Pump();
    }
}
