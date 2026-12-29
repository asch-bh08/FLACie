using System.Text.Json;
using FLACie.Core;

namespace FLACie.Server;

/// <summary>
/// Finds the real album of songs filed under a playlist's name (<see cref="AlbumFixes.Candidates"/>; owner, 13 Nov: "Grenade" on "Pop Megahits"): the
/// catalog's (Deezer) copy of the song by the same artist, the same song within 4 s, not a remix, not on a best-of or compilation. Remembered by file
/// in data/album-fixes.json (a song with no such copy is remembered as none, so it is not asked again); one question a second, 300 songs a pass, three
/// minutes after start, then every hour until all were asked, then twice a day. The library takes the fixes the next time it is read.
/// </summary>
public sealed class AlbumFixService(SessionStore sessions, WebCatalog catalog, DataPaths paths, ILogger<AlbumFixService> log) : BackgroundService
{
    const int SongsPerPass = 300;
    readonly KeptFile<Dictionary<string, AlbumFix?>> kept = new(Path.Combine(paths.Root, "album-fixes.json"));
    Dictionary<string, AlbumFix?> fixes = [];
    readonly object gate = new();

    protected override async Task ExecuteAsync(CancellationToken stop)
    {
        await Task.Yield();
        kept.Load(Add);
        AlbumFixes.Lookup = key => { lock (gate) return fixes.GetValueOrDefault(key); };
        try
        {
            await Task.Delay(TimeSpan.FromMinutes(3), stop);
            while (!stop.IsCancellationRequested)
            {
                try { var n = await PassAsync(stop); if (n > 0) log.LogInformation("Album fixes: {N} songs given their own album", n); }
                catch (Exception e) when (e is not OperationCanceledException) { log.LogWarning(e, "Album fixes pass failed"); }
                await Task.Delay(more ? TimeSpan.FromHours(1) : TimeSpan.FromHours(12), stop);
            }
        }
        catch (OperationCanceledException) { }
    }

    async Task<int> PassAsync(CancellationToken ct)
    {
        var found = 0; var asked = 0; more = false;
        var libs = sessions.Active.Select(s => s.Library).Distinct().ToList();
        // an answer whose song no longer qualifies (the rules tightened, or the file was retagged) is dropped
        var still = libs.SelectMany(l => AlbumFixes.Standing(l.Songs, k => { lock (gate) return fixes.GetValueOrDefault(k); })).ToHashSet();
        if (libs.Count > 0) lock (gate) foreach (var k in fixes.Keys.Where(k => !still.Contains(k)).ToList()) fixes.Remove(k);
        // first the ones under a playlist's name, then those alone on an album: these move only when no catalog knows that album (4w7)
        var todo = libs.SelectMany(l => AlbumFixes.Candidates(l.Songs).Select(t => (t, lone: false))).Concat(libs.SelectMany(l => AlbumFixes.Lone(l.Songs).Select(t => (t, lone: true)))).DistinctBy(x => x.t.FilePath ?? x.t.Path);
        foreach (var (t, lone) in todo)
        {
            var key = t.FilePath ?? t.Path;
            lock (gate) if (fixes.ContainsKey(key)) continue;
            if (asked++ >= SongsPerPass || ct.IsCancellationRequested) { more = true; break; }
            var wait = 1;
            try
            {
                var away = catalog.Unanswered;
                var known = lone && (await catalog.SongsOfAsync(t.AlbumArtist.Length > 0 ? t.AlbumArtist : t.Artist, t.Album, [t.Title], ct)).Songs.Count > 0;
                if (lone) wait = known ? 2 : 12;   // (an unknown album asked iTunes several times, which answers about twenty a minute)
                var releases = known ? [] : await catalog.ReleasesAsync(t.Artist, t.Title, ct);
                if (known || releases.Count > 0 && (!lone || catalog.Unanswered == away))   // (no answer at all may be the catalog away: asked again next time)
                {
                    var fix = AlbumFixes.Own(t, releases);
                    lock (gate) fixes[key] = fix;
                    if (fix is not null) found++;
                }
            }
            catch (Exception e) when (e is HttpRequestException or JsonException or TaskCanceledException && !ct.IsCancellationRequested) { }
            if (asked % 25 == 0) Save();
            await Task.Delay(TimeSpan.FromSeconds(wait), ct);
        }
        Save();
        return found;
    }
    bool more;   // songs left for the next pass

    /// <summary>The songs given their own album, for Server admin to review (file, the fix).</summary>
    public IReadOnlyList<(string File, AlbumFix Fix)> Fixed() { lock (gate) return fixes.Where(kv => kv.Value is not null).Select(kv => (kv.Key, kv.Value!)).OrderBy(x => x.Item1).ToList(); }

    /// <summary>Takes a fix back: the song shows its tags again, and is not looked up again (the entry stays, as "no fix").</summary>
    public void Undo(string file) { lock (gate) { if (fixes.ContainsKey(file)) fixes[file] = null; } Save(); }

    void Add(Dictionary<string, AlbumFix?> d) { lock (gate) foreach (var (k, v) in d) fixes.TryAdd(k, v); }
    void Save() => kept.Save(() => fixes, gate, Add);
}
