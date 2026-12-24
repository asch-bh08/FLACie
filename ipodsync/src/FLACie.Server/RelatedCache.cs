using System.Collections.Concurrent;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using FLACie.Core;

namespace FLACie.Server;

/// <summary>
/// The songs that go with a song (<see cref="WebCatalog.RelatedAsync"/>), kept 7 days in data/related/. Looking them up online takes seconds and can
/// fail, so a recommendation never waits for it: <see cref="Peek"/> answers at once with what is kept (or nothing) and fetches it in the background
/// when it is missing or old, for the next time.
/// </summary>
public sealed class RelatedCache(DataPaths paths, Func<string, string, CancellationToken, Task<List<CatalogSong>>> fetch)
{
    static readonly TimeSpan Keep = TimeSpan.FromDays(7), KeepPart = TimeSpan.FromDays(1), FailedWait = TimeSpan.FromMinutes(10);
    const int AtOnce = 4;
    sealed record Entry(DateTime At, List<CatalogSong> Songs)
    {
        // only the artist's own songs: the lookup of who else their listeners play did not answer, so it is asked again sooner
        public bool Old => DateTime.UtcNow - At > (Songs.DistinctBy(s => Matching.PrimaryArtist(s.Artist)).Count() > 1 ? Keep : KeepPart);
    }
    // the latest ones in memory; the rest are on the disk
    readonly ConcurrentDictionary<string, Entry> kept = new();
    const int Most = 600;
    Entry Put(string key, Entry e)
    {
        kept[key] = e;
        if (kept.Count > Most) foreach (var k in kept.Keys.Where(k => k != key).Take(Most / 3).ToList()) kept.TryRemove(k, out _);
        return e;
    }
    readonly ConcurrentDictionary<string, Task> fetching = new();
    // a lookup that failed is not tried again for ten minutes, and at most four run at once (a song asked for while all four are busy is looked up at a later Peek)
    readonly ConcurrentDictionary<string, DateTime> failed = new();
    readonly SemaphoreSlim slots = new(AtOnce, AtOnce);

    public RelatedCache(DataPaths paths, WebCatalog catalog) : this(paths, (a, t, ct) => catalog.RelatedAsync(a, t, 24, ct)) { }

    /// <summary>Done when every lookup started so far has finished (for tests).</summary>
    public Task Pending => Task.WhenAll(fetching.Values);

    string FileOf(string key) => Path.Combine(Directory.CreateDirectory(Path.Combine(paths.Root, "related")).FullName,
        Convert.ToHexString(SHA1.HashData(Encoding.UTF8.GetBytes(key))).ToLowerInvariant() + ".json");

    public IReadOnlyList<CatalogSong> Peek(string artist, string title)
    {
        var key = Matching.MatchKey(title, artist);
        var e = kept.TryGetValue(key, out var m) ? m : Load(key);
        if ((e is null || e.Old) && !(failed.TryGetValue(key, out var until) && DateTime.UtcNow < until)) Refresh(key, artist, title);
        return e?.Songs ?? [];
    }

    Entry? Load(string key)
    {
        try
        {
            var f = FileOf(key);
            if (!File.Exists(f) || JsonSerializer.Deserialize<List<CatalogSong>>(File.ReadAllText(f)) is not { } songs) return null;
            return Put(key, new Entry(File.GetLastWriteTimeUtc(f), songs));
        }
        catch (Exception) { return null; }   // a damaged file is fetched again
    }

    void Refresh(string key, string artist, string title)
    {
        var done = new TaskCompletionSource();
        if (!fetching.TryAdd(key, done.Task)) return;   // already on its way
        if (!slots.Wait(0)) { fetching.TryRemove(key, out _); done.SetResult(); return; }
        _ = Task.Run(async () =>
        {
            try
            {
                using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(30));
                var songs = await fetch(artist, title, cts.Token);
                // offline or refused, the catalog answers with nothing, not with an error: that must not wipe the songs kept from last time, nor stand for a day
                if (songs.Count == 0) { failed[key] = DateTime.UtcNow + FailedWait; return; }
                Put(key, new Entry(DateTime.UtcNow, songs));
                failed.TryRemove(key, out _);
                var f = FileOf(key);
                File.WriteAllText(f + ".tmp", JsonSerializer.Serialize(songs));
                File.Move(f + ".tmp", f, true);
            }
            catch (Exception) { failed[key] = DateTime.UtcNow + FailedWait; }   // offline or refused: tried again after a while
            finally { slots.Release(); fetching.TryRemove(key, out _); done.SetResult(); }
        });
    }
}
