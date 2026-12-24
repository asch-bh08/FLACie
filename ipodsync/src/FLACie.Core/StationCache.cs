using System.Collections.Concurrent;
using System.Text.Json;

namespace FLACie.Core;

/// <summary>Themed radio stations once made (owner, 13 Dec: "…"): fresh for 6 hours; up to two weeks old they are still
/// shown at once while a new copy is made behind them; kept in a file (data/radio-stations.json) so a restart or a deploy doesn't lose them.
/// An empty answer (nothing found, a timeout) is never kept.</summary>
public sealed class StationCache
{
    public static readonly TimeSpan FreshFor = TimeSpan.FromHours(6), KeptFor = TimeSpan.FromDays(14);
    sealed record Entry(DateTime At, List<RadioStations.Station> List);
    readonly ConcurrentDictionary<string, Entry> map = new();
    readonly KeptFile<Dictionary<string, Entry>> kept;

    public StationCache(string? file = null)
    {
        kept = new(file, copy: false);   // made again by itself: a damaged file starts empty
        kept.Load(Add);
    }
    void Add(Dictionary<string, Entry> d) { foreach (var (k, v) in d) map.TryAdd(k, v); }

    public (IReadOnlyList<RadioStations.Station>? List, bool Fresh) Get(string key, DateTime now)
    {
        if (!map.TryGetValue(key, out var e) || now - e.At > KeptFor) return (null, false);
        return (e.List, now - e.At <= FreshFor);
    }

    public void Put(string key, IReadOnlyList<RadioStations.Station> list, DateTime now)
    {
        if (list.Count == 0) return;
        map[key] = new Entry(now, [.. list]);
        kept.Save(() => map.Where(kv => now - kv.Value.At <= KeptFor).ToDictionary(kv => kv.Key, kv => kv.Value), adopt: Add);   // not written: still in memory, written with the next one
    }
}
