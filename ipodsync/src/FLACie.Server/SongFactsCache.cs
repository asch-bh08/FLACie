using System.Collections.Concurrent;
using FLACie.Core;

namespace FLACie.Server;

/// <summary>The catalog's facts about songs on live radio, each asked for once (every listener's Info page shows the same song). A song the catalog didn't
/// have, or couldn't be asked about, is asked again after a while.</summary>
public sealed class SongFactsCache(WebCatalog catalog)
{
    readonly ConcurrentDictionary<string, (Task<(Track Song, SongTags Tags)?> Task, DateTime At)> had = new();
    public async Task<(Track Song, SongTags Tags)?> OfAsync(string artist, string title)
    {
        var key = Matching.MatchKey(title, artist);
        if (had.Count > 500) foreach (var (k, v) in had.OrderBy(x => x.Value.At).Take(250)) had.TryRemove(k, out _);
        var (task, at) = had.GetOrAdd(key, _ => (Ask(artist, title), DateTime.UtcNow));
        var got = await task;
        if (got is null && DateTime.UtcNow - at > TimeSpan.FromMinutes(2)) had.TryRemove(key, out _);
        return got;
    }
    async Task<(Track, SongTags)?> Ask(string artist, string title)
    {
        using var soon = new CancellationTokenSource(TimeSpan.FromSeconds(12));
        try { return await catalog.FactsAsync(artist, title, soon.Token); } catch (Exception) { return null; }
    }
}
