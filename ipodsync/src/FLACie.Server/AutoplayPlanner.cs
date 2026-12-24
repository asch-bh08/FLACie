using System.Collections.Concurrent;
using FLACie.Core;

namespace FLACie.Server;

/// <summary>
/// What plays when the queue runs out. Looks up songs that go with the one playing (the artist's other well-known songs and those of
/// artists their listeners also play), never another release of a song already played or queued, and, when a song isn't in the library
/// yet, fetches it in the background a few songs ahead so it is there by the time it is needed.
/// </summary>
public sealed class AutoplayPlanner(WebCatalog catalog, DownloadManager downloads, UserStateStore states, StorageGuard guard) : IAutoplayPlanner
{
    readonly ConcurrentDictionary<string, (DateTime At, TimeSpan Keep, List<CatalogSong> Songs)> cache = new();
    public Func<DateTime> Clock { get; set; } = () => DateTime.UtcNow;

    public async Task<List<CatalogSong>> RelatedAsync(Track seed, CancellationToken ct = default)
    {
        var key = Matching.MatchKey(seed);
        if (cache.TryGetValue(key, out var c) && Clock() - c.At < c.Keep) return c.Songs;
        List<CatalogSong> songs;
        try { songs = await catalog.RelatedAsync(seed.Artist, seed.Title, 24, ct); } catch (OperationCanceledException) { throw; } catch (Exception) { songs = []; }
        // a lookup called off half way (the song started twice, or the next one came) ends with nothing as well: that says nothing about the song. Kept, it left
        // Autoplay without suggestions for a minute, as the lookup that took over found it (23 Dec)
        ct.ThrowIfCancellationRequested();
        // nothing found is as a rule a lookup that failed (offline, refused: the catalog answers those with nothing, not with an error), so it is asked again
        // a minute later, not after half an hour
        var keep = songs.Count == 0 ? TimeSpan.FromMinutes(1) : TimeSpan.FromMinutes(30);
        if (cache.Count > 300) cache.Clear();
        cache[key] = (Clock(), keep, songs);
        return songs;
    }

    /// <summary>
    /// The suggestions of the song playing that are being fetched right now (in the lookup's order): they are not in the library yet, so no list can hold them, but the
    /// queue shows each as a row saying "Downloading · ..." until it lands.
    /// </summary>
    public IReadOnlyList<CatalogSong> Fetching(UserSession s, IEnumerable<CatalogSong> suggested)
    {
        var running = downloads.RunningSongs(s);
        if (running.Count == 0) return [];
        var keys = running.Select(j => j.Key).ToHashSet();
        return suggested.Where(x => keys.Contains(Matching.MatchKey(x.Title, x.Artist))).DistinctBy(x => Matching.MatchKey(x.Title, x.Artist)).ToList();
    }

    /// <summary>Starts fetching up to [max] of the songs the library doesn't have, [onEach] called as each arrives (or fails).</summary>
    public void Prefetch(UserSession s, IEnumerable<CatalogSong> wanted, int max, Action onEach) => Prefetch(s, wanted, max, onEach, 0);

    /// <summary>The same, with [placesBefore] songs of the queue still to play before the first of [wanted]. Each song's place decides how it is fetched
    /// (smart downloads): the next song or the one after the quick way, so it is there in time; three or more places down in Hi-Res, which saves an
    /// upgrade later (and falls back to the quick way when no Hi-Res copy exists).</summary>
    public void Prefetch(UserSession s, IEnumerable<CatalogSong> wanted, int max, Action onEach, int placesBefore)
    {
        if (!states.For(s).Prefetch || !downloads.Ready(s)) return;
        var n = 0;
        foreach (var song in wanted)
        {
            if (n >= max) break;
            if (downloads.RecentlyFailed(s, song.Artist, song.Title)) continue;
            if (downloads.RecentlyFetched(s, song.Artist, song.Title)) continue;
            if (!guard.Ok(s)) break;
            n++;
            var mode = SmartDownloads.ModeFor(placesBefore + n);
            _ = downloads.FetchAsync(s, "Autoplay", song.Artist, song.Title, song.Album, song.ArtUrl, song.DurationMs, default, mode)
                .ContinueWith(_ => onEach(), TaskScheduler.Default);
        }
    }
}
