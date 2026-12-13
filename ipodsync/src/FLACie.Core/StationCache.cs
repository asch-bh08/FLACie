using System.Collections.Concurrent;
using System.Text.Json;

namespace FLACie.Core;

/// <summary>Themed radio stations once made (owner, 13 Dec: "they should be instnat"): fresh for 6 hours; up to two weeks old they are still
/// shown at once while a new copy is made behind them; kept in a file (data/radio-stations.json) so a restart or a deploy doesn't lose them.
/// An empty answer (nothing found, a timeout) is never kept.</summary>
public sealed class StationCache
{
    public static readonly TimeSpan FreshFor = TimeSpan.FromHours(6), KeptFor = TimeSpan.FromDays(14);
    sealed record Entry(DateTime At, List<RadioStations.Station> List);
    readonly ConcurrentDictionary<string, Entry> map = new();
    readonly string? file;
    readonly object saving = new();

    public StationCache(string? file = null)
    {
        this.file = file;
        if (file is null || !File.Exists(file)) return;
        try
        {
            var read = JsonSerializer.Deserialize<Dictionary<string, Entry>>(File.ReadAllText(file));
            if (read is not null) foreach (var (k, v) in read) map[k] = v;
        }
        catch (Exception e) when (e is JsonException or IOException) { }   // a damaged file: start empty, it is rewritten on the next station
    }

    public (IReadOnlyList<RadioStations.Station>? List, bool Fresh) Get(string key, DateTime now)
    {
        if (!map.TryGetValue(key, out var e) || now - e.At > KeptFor) return (null, false);
        return (e.List, now - e.At <= FreshFor);
    }

    public void Put(string key, IReadOnlyList<RadioStations.Station> list, DateTime now)
    {
        if (list.Count == 0) return;
        map[key] = new Entry(now, [.. list]);
        if (file is null) return;
        lock (saving)
        {
            try
            {
                var keep = map.Where(kv => now - kv.Value.At <= KeptFor).ToDictionary(kv => kv.Key, kv => kv.Value);
                var tmp = file + ".tmp";
                File.WriteAllText(tmp, JsonSerializer.Serialize(keep));
                File.Move(tmp, file, true);
            }
            catch (IOException) { }
        }
    }
}
