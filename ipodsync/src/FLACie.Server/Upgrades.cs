using FLACie.Core;

namespace FLACie.Server;

/// <summary>One song waiting for a Hi-Res copy (saved in <c>data/upgrades.json</c>): the song, the file it has now, and when it is next looked for.</summary>
public sealed class UpgradeEntry
{
    /// <summary>Whose download it was: their download services do the looking, and their log proves FLACie filed the file.</summary>
    public string UserId { get; set; } = "";
    public string Artist { get; set; } = "";
    public string Title { get; set; } = "";
    public string Album { get; set; } = "";
    public long DurationMs { get; set; }
    /// <summary>The file it has now, relative to the file mover's root (as the download log keeps it).</summary>
    public string File { get; set; } = "";
    /// <summary>Its format as far as is known when it was added (the extension: m4a, mp3, flac ...).</summary>
    public string Format { get; set; } = "";
    /// <summary>The source that delivered the file now in the library (ytdl, soulseek, archive ...).</summary>
    public string? Source { get; set; }
    public DateTime AddedAt { get; set; } = DateTime.UtcNow;
    public int Attempts { get; set; }
    public DateTime NextTry { get; set; } = DateTime.UtcNow;
    /// <summary>A lossy copy was swapped for a lossless one after the first look found no Hi-Res: it stays on the list for Hi-Res, but that step is done.</summary>
    public bool LosslessTaken { get; set; }
    public string LastNote { get; set; } = "";
    /// <summary>An old file of the library's own (a WMA or low bit rate rip) that an administrator put on the list on purpose: not in the download log,
    /// upgraded all the same (owner, 12 Nov: "Music for the Jilted Generation is low quality, it should be changed"). Its old file is moved aside like any other.</summary>
    public bool OwnRip { get; set; }
    /// <summary>Put on the list by the library pass (<see cref="LibraryUpgradePass"/>), not by a download: looked for only while nobody is playing and
    /// nothing is downloading, and left alone for two weeks after a look that found nothing.</summary>
    public bool FromLibrary { get; set; }

    public string Key => Matching.MatchKey(Title, Artist);
}

/// <summary>The upgrade list's rules that don't need a server.</summary>
public static class UpgradeList
{
    /// <summary>
    /// The songs due a look now, in the order they are looked for: songs in someone's queue first (they are about to be heard), then the most recently
    /// played (so a song played again moves up), then the oldest on the list. A song still waiting out its retry time is left out, queued or not.
    /// </summary>
    public static List<UpgradeEntry> Order(IEnumerable<UpgradeEntry> entries, IReadOnlySet<string> queued, IReadOnlyDictionary<string, long> lastPlayedMs, DateTime now) =>
        entries.Where(e => e.NextTry <= now)
            .OrderByDescending(e => queued.Contains(e.Key))
            .ThenByDescending(e => lastPlayedMs.TryGetValue(e.Key, out var at) ? at : long.MinValue)
            .ThenBy(e => e.AddedAt)
            .ToList();
}

/// <summary>The upgrade list as saved in the data folder (<c>upgrades.json</c>). The entries handed out are the live ones: change one, then <see cref="Save"/>.</summary>
public sealed class UpgradeStore
{
    public const string FileName = "upgrades.json";
    readonly string file; readonly object gate = new();
    readonly List<UpgradeEntry> entries;

    public UpgradeStore(DataPaths paths)
    {
        file = Path.Combine(paths.Root, FileName);
        List<UpgradeEntry>? read = null;
        try { if (System.IO.File.Exists(file)) read = System.Text.Json.JsonSerializer.Deserialize<List<UpgradeEntry>>(System.IO.File.ReadAllText(file)); } catch (Exception) { }
        entries = read ?? [];
    }

    public IReadOnlyList<UpgradeEntry> All() { lock (gate) return entries.ToList(); }

    /// <summary>Puts a song on the list, once: false when this person's song is already there (it keeps its place and its retry times).</summary>
    public bool Add(UpgradeEntry e)
    {
        lock (gate)
        {
            if (entries.Any(x => x.UserId == e.UserId && x.Key == e.Key)) return false;
            entries.Add(e);
            SaveLocked();
            return true;
        }
    }

    public void Remove(UpgradeEntry e) { lock (gate) { entries.Remove(e); SaveLocked(); } }

    /// <summary>
    /// Songs swapped for a lossless copy lately (match key, when). The library pass leaves them alone for a while: another account's view of the
    /// same library still shows the old mp3 until Jellyfin has looked again, and it put a song just upgraded back on the list (9 Dec).
    /// </summary>
    readonly System.Collections.Concurrent.ConcurrentDictionary<string, DateTime> swapped = new();
    public void Swapped(UpgradeEntry e) { swapped[e.Key] = DateTime.UtcNow; Remove(e); }
    public bool SwappedLately(string key, TimeSpan within) => swapped.TryGetValue(key, out var at) && DateTime.UtcNow - at < within;
    public void Save() { lock (gate) SaveLocked(); }

    void SaveLocked()
    {
        try
        {
            Directory.CreateDirectory(Path.GetDirectoryName(file)!); var tmp = file + ".tmp";
            System.IO.File.WriteAllText(tmp, System.Text.Json.JsonSerializer.Serialize(entries, new System.Text.Json.JsonSerializerOptions { WriteIndented = true }));
            System.IO.File.Move(tmp, file, true);
        }
        catch (Exception) { }
    }
}

/// <summary>
/// The one background worker that upgrades songs on the list (spec section 2), one song at a time, while downloads are allowed and the music storage
/// has room. Each look asks Soulseek for Hi-Res copies only, with no time limit on a peer that is sending. A copy is filed next to the old file and read
/// back (ffprobe through the file mover): only when it is complete, the same length within 3 s and really Hi-Res is the old file retired (moved into
/// <c>.flacie-replaced/</c> by the file mover, nothing deleted) and Jellyfin asked to look again. A copy that fails is moved aside instead and the old
/// file stays. Nothing found: tried again after an hour, six hours, a day, then weekly. A YouTube or lossy copy with no Hi-Res anywhere on its first
/// look is swapped for a lossless copy, and stays on the list for Hi-Res.
/// <para>Only files in the download log are ever touched (FLACie filed them), and nothing runs at all while the file mover has no /retire: an older
/// file mover would leave two copies of every upgraded song in the library.</para>
/// </summary>
public sealed class UpgradeWorker(
    UpgradeStore store, DownloadLog log, Func<bool> allowed, Func<string, UserSession?> sessionOf, Func<UserSession, bool> roomFor,
    Func<UserSession, IFileMover> fileMover, Func<UserSession, UpgradeEntry, bool, CancellationToken, Task<UpgradeCopy?>> fetch, Func<UserSession, Task> rescan,
    Func<UserSession, IReadOnlySet<string>>? queuedOf = null, ILogger<UpgradeWorker>? logger = null, Func<bool>? quiet = null) : BackgroundService
{
    static readonly HashSet<string> Lossy = ["m4a", "mp3", "opus", "ogg", "aac", "webm", "wma", "mp4"];

    /// <summary>How long to wait before reading a just-arrived copy again when the file mover could not read it yet (10 Dec: five upgrades gave up at once).</summary>
    public TimeSpan ReadBackWait { get; init; } = TimeSpan.FromSeconds(5);

    /// <summary>A copy that can still be improved without Hi-Res: YouTube's, or any lossy file.</summary>
    /// <summary>Whether the lossless step may settle for a 320 kbps copy when there is no lossless one: only for a streamed copy (YouTube, SoundCloud), which
    /// is worse than that. Soulseek's own lossy copy was already the best its race had, and an old rip of the library's own is lossless or nothing (13 Nov).</summary>
    public static bool MayTakeBetterLossy(UpgradeEntry e) => !e.OwnRip && e.Source is not null && e.Source != "soulseek" && LossyCopy(e);

    static bool LossyCopy(UpgradeEntry e) => e.Source == OpenSourceSettings.YtdlId || Lossy.Contains(e.Format.ToLowerInvariant());

    /// <summary>Whether a finished download goes on the upgrade list: only a copy that is not FLAC (or another lossless file) already. A CD-quality FLAC is
    /// kept as it is, and Hi-Res for it is only on request (owner, 3 Dec: "keep the auto upgrades for files that aren't already FLAC").</summary>
    public static bool WantsUpgrade(string ext, string? source) => source == OpenSourceSettings.YtdlId || Lossy.Contains((ext ?? "").ToLowerInvariant());

    protected override async Task ExecuteAsync(CancellationToken stop)
    {
        // the Windows app's copy leaves this to the always-on server, as it does the daily charts
        if (ChartsService.InDesktopShell) return;
        // whatever an upgrade asks of Jellyfin waits behind anything someone is playing or looking at
        using var _ = JellyfinGate.Use(GatePriority.Background);
        try { await Task.Delay(TimeSpan.FromMinutes(2), stop); } catch (OperationCanceledException) { return; }
        while (!stop.IsCancellationRequested)
        {
            var did = false;
            try
            {
                var note = await RunOnceAsync(stop);
                did = !note.StartsWith("idle", StringComparison.Ordinal);
                if (did) logger?.LogInformation("Upgrade: {Note}", note);
            }
            catch (OperationCanceledException) { break; }
            catch (Exception e) { logger?.LogWarning(e, "Upgrade pass failed"); }
            // straight on to the next song after one was worked on; otherwise a look every few minutes for anything that became due
            try { await Task.Delay(did ? TimeSpan.FromSeconds(5) : TimeSpan.FromMinutes(5), stop); } catch (OperationCanceledException) { break; }
        }
    }

    /// <summary>One pass: the first due song (songs in a queue first, then each person's order) whose owner can be served now is worked on. Returns what
    /// happened ("idle: ..." when nothing was).</summary>
    public async Task<string> RunOnceAsync(CancellationToken ct)
    {
        if (!allowed()) return "idle: downloads are off";
        var now = DateTime.UtcNow;
        var all = store.All();
        if (all.Count == 0) return "idle: nothing on the list";
        var ordered = new List<(UpgradeEntry E, UserSession S, bool Queued)>();
        foreach (var mine in all.GroupBy(e => e.UserId))
        {
            // nobody signed in with this account since the server started: their download services are not known yet
            if (sessionOf(mine.Key) is not { } s) continue;
            var queued = queuedOf?.Invoke(s) ?? new HashSet<string>();
            var played = new Dictionary<string, long>();
            foreach (var h in s.History) played.TryAdd(Matching.MatchKey(h.Title, h.Artist), h.At);
            ordered.AddRange(UpgradeList.Order(mine, queued, played, now).Select(e => (e, s, queued.Contains(e.Key))));
        }
        // the library pass is the slow, polite one: its songs wait while anyone is playing or downloading, asked once for the whole pass
        var calm = quiet?.Invoke() ?? true;
        // a song in anyone's queue goes before everyone else's, keeping each person's own order
        foreach (var (e, s, _) in ordered.OrderByDescending(x => x.Queued).ToList())
        {
            ct.ThrowIfCancellationRequested();
            if (e.FromLibrary && !calm) continue;
            if (!s.Services.SoulseekReady || !roomFor(s)) continue;
            var fm = fileMover(s);
            if (!await fm.CanRetireAsync(ct)) return "idle: the file mover has no /retire yet (it needs redeploying); the list is kept";
            // the old file's tags and cover go onto the new copy (10 Dec: the library fixer's corrections must survive): never an upgrade without that
            if (!await fm.CanCarryTagsAsync(ct)) return "idle: the file mover has no /carry-tags yet (it and the helper need redeploying); the list is kept";
            if (!e.OwnRip && !log.For(e.UserId).Any(r => r.Done && r.File == e.File)) { store.Remove(e); continue; }
            // a FLAC already (put on the list before 3 Dec, or swapped for a lossless copy since): nothing more to do on its own
            if (!e.OwnRip && !LossyCopy(e)) { store.Remove(e); continue; }
            var old = await fm.ProbeAsync(e.File, ct);
            if (old is { Gone: true }) { store.Remove(e); continue; }   // gone from the library: nothing left to upgrade
            if (old is null) continue;                                   // the file mover could not read it just now: another time
            return await TryAsync(s, fm, e, old, ct);
        }
        return "idle: nothing due";
    }

    async Task<string> TryAsync(UserSession s, IFileMover fm, UpgradeEntry e, ProbeFacts old, CancellationToken ct)
    {
        var name = $"{e.Title} · {e.Artist}";
        // lossless first, Hi-Res only a bonus (owner, 10 Dec: "idc if it's not hi res, at least FLAC"; aim 80%+ of the library lossless): one search for
        // any lossless copy, a Hi-Res one preferred when it is there. It was a Hi-Res-only search first, then a lossless one: twice the asking for fewer finds
        var copy = await fetch(s, e, true, ct);
        var lossless = copy is not null;
        if (copy is null) return Later(e, "no lossless copy on Soulseek yet");
        var facts = await fm.ProbeAsync(copy.File, ct);
        // a copy just moved into the library can't always be read at once: three more tries a few seconds apart before giving up on it
        for (var i = 0; i < 3 && facts is null; i++)
        {
            await Task.Delay(ReadBackWait, ct);
            facts = await fm.ProbeAsync(copy.File, ct);
        }
        var oldMs = old.DurationMs > 0 ? old.DurationMs : e.DurationMs;
        var why = facts is null || facts.Gone ? "the new copy could not be read back"
            : SmartDownloads.Verify(copy.ExpectedBytes, facts.Size, oldMs, facts.DurationMs, facts.Codec, facts.BitDepth, facts.SampleRate, wantHiRes: !lossless, lossyOk: copy.BetterLossy);
        if (why is not null)
        {
            // the old file stays where it is; the copy that failed must not sit next to it as a second song in the library
            await fm.RetireAsync(copy.File, ct);
            return Later(e, why);
        }
        // the old file's tags (as the library fixer left them) and cover onto the new copy; the sharer's own stay only where the old file had none
        if (!await fm.CarryTagsAsync(e.File, copy.File, ct))
        {
            await fm.RetireAsync(copy.File, ct);
            return Later(e, "the old file's tags could not be copied onto the new one");
        }
        if (!await fm.RetireAsync(e.File, ct))
        {
            await fm.RetireAsync(copy.File, ct);
            return Later(e, "the old file could not be moved aside");
        }
        var at = DateTime.UtcNow;
        try
        {
            log.Add(new DownloadRecord
            {
                Id = Guid.NewGuid().ToString("N"), UserId = e.UserId, UserName = s.DisplayName, Label = name, Title = e.Title, Artist = e.Artist, Album = e.Album, DurationMs = e.DurationMs,
                Kind = "Upgrade", StartedAt = at, FinishedAt = at, Outcome = "done", Source = "soulseek", File = copy.File,
                Message = copy.BetterLossy ? $"“{e.Title}” was swapped for a 320 kbps copy (no lossless one yet)" : HiRes(facts!) ? $"“{e.Title}” was upgraded to Hi-Res ({facts!.BitDepth}-bit / {facts.SampleRate / 1000.0:0.#} kHz)" : $"“{e.Title}” was swapped for a lossless copy",
            });
        }
        catch (Exception) { }
        // the song plays from the new file at once (before Jellyfin has looked again), and FLACie playlists find it by title and artist
        s.ReplaceDownloaded(e.File, copy.Track);
        s.RepointPlaylists(copy.Track, e.File);
        try { await rescan(s); } catch (Exception) { }
        if (copy.BetterLossy)
        {
            // better than the stream, still not lossless: kept on the list, now pointing at the new copy, and Soulseek's own copy is never swapped sideways again
            e.File = copy.File; e.Format = Path.GetExtension(copy.File).TrimStart('.').ToLowerInvariant(); e.Source = "soulseek";
            Later(e, "kept a 320 kbps copy; still looking for a lossless one");
            return $"swapped {name} for a 320 kbps copy";
        }
        if (lossless && e.OwnRip) { store.Swapped(e); return $"swapped {name} for a lossless copy"; }
        if (lossless)
        {
            e.File = copy.File; e.Format = Path.GetExtension(copy.File).TrimStart('.').ToLowerInvariant(); e.Source = "soulseek"; e.LosslessTaken = true;
            // lossless now: done (no Hi-Res on its own any more, owner 3 Dec)
            store.Swapped(e);
            return $"swapped {name} for a lossless copy";
        }
        store.Remove(e);
        return $"upgraded {name} to Hi-Res";
    }

    static bool HiRes(ProbeFacts f) => f.BitDepth > 16 || f.SampleRate > 48_000;

    string Later(UpgradeEntry e, string why)
    {
        e.Attempts++;
        // a library song stays on the list after a miss, which is how the pass knows not to ask Soulseek about it again for a fortnight
        e.NextTry = DateTime.UtcNow + (e.FromLibrary ? LibraryUpgrades.RetryAfterMiss : SmartDownloads.RetryAfter(e.Attempts));
        e.LastNote = why;
        store.Save();
        return $"{e.Title} · {e.Artist}: {why}";
    }
}

/// <summary>
/// The library pass's rules that don't need a server (owner, 9 Dec: "every song in the library should be able to have the chance to be lossless; keep
/// hi-res / lossless files a priority"). Songs FLACie downloaded go on the upgrade list as they arrive; these are the rest: old rips and copies from
/// before the list existed.
/// </summary>
public static class LibraryUpgrades
{
    /// <summary>Songs put on the list per person each pass. Only politeness to Soulseek and the file mover: over the weeks every song gets its turn.</summary>
    public const int PerPass = 3;
    public static readonly TimeSpan Every = TimeSpan.FromHours(1);
    /// <summary>How long a song just swapped for lossless is left alone (until every account's view of the library has the new file).</summary>
    public static readonly TimeSpan SwappedRest = TimeSpan.FromDays(2);
    /// <summary>A song with no lossless copy anywhere is asked about again after this long (a rare record can turn up later).</summary>
    public static readonly TimeSpan RetryAfterMiss = TimeSpan.FromDays(14);

    /// <summary>
    /// The next [count] lossy songs of this person's library to try, favourites first, then the most played, then the order of the library. Left out:
    /// a song the file mover can't reach ([moverPath] null: it could not be swapped), a song already on the list (a miss waits out its two weeks there),
    /// and a song that also has a lossless copy of the same length (that one already plays, and the clean-up moves the lossy one aside).
    /// </summary>
    public static List<UpgradeEntry> Pick(string userId, IEnumerable<Track> songs, Func<Track, string?> moverPath, IEnumerable<UpgradeEntry> listed,
        IReadOnlySet<string> favourites, IReadOnlyDictionary<string, int> plays, int count, Func<string, bool>? swappedLately = null)
    {
        var all = songs.ToList();
        // this person's own entries by song; anyone's by file: two accounts on one library put each song on the list twice, and both would
        // have swapped the same file (9 Dec). Another account's entry for its own copy elsewhere stays its own.
        var listedNow = listed.ToList();
        var onList = listedNow.Where(e => e.UserId == userId).Select(e => e.Key).ToHashSet();
        var filesListed = listedNow.Select(e => e.File).ToHashSet(StringComparer.Ordinal);
        var lossless = all.Where(t => Ext(t) is { Length: > 0 } x && !UpgradeWorker.WantsUpgrade(x, null)).ToLookup(t => Matching.MatchKey(t));
        var seen = new HashSet<string>();
        var picked = new List<(UpgradeEntry E, bool Fav, int Plays, int At)>();
        for (var i = 0; i < all.Count; i++)
        {
            var t = all[i];
            var ext = Ext(t);
            if (ext.Length == 0 || !UpgradeWorker.WantsUpgrade(ext, null)) continue;
            var key = Matching.MatchKey(t);
            if (onList.Contains(key) || !seen.Add(key) || swappedLately?.Invoke(key) == true) continue;
            if (lossless[key].Any(b => Math.Abs(b.DurationMs - t.DurationMs) <= SmartDownloads.LengthToleranceMs)) continue;
            if (moverPath(t) is not { Length: > 0 } file || filesListed.Contains(file)) continue;
            var e = new UpgradeEntry
            {
                UserId = userId, Artist = t.Artist, Title = t.Title, Album = t.Album, DurationMs = t.DurationMs, File = file, Format = ext,
                OwnRip = true, FromLibrary = true, LastNote = "found by the library pass",
            };
            picked.Add((e, favourites.Contains(key), plays.TryGetValue(key, out var n) ? n : 0, i));
        }
        return picked.OrderByDescending(p => p.Fav).ThenByDescending(p => p.Plays).ThenBy(p => p.At).Take(count).Select(p => p.E).ToList();
    }

    /// <summary>The file's extension, lower case; empty when only a stream address is known (it says nothing about the format).</summary>
    static string Ext(Track t)
    {
        var p = t.FilePath is { Length: > 0 } f ? f : t.Path.Contains("/file?path=") ? Uri.UnescapeDataString(t.Path[(t.Path.IndexOf("/file?path=", StringComparison.Ordinal) + 11)..]) : "";
        return Path.GetExtension(p).TrimStart('.').ToLowerInvariant();
    }
}

/// <summary>
/// The library pass: once an hour, while downloads are allowed, nobody is playing and nothing is downloading, a few lossy songs of each person's
/// library go on the upgrade list (<see cref="LibraryUpgrades.Pick"/>). The <see cref="UpgradeWorker"/> then races Soulseek for a lossless copy and swaps
/// the file exactly as it does for an old rip: verified first, the old file moved aside, never deleted.
/// </summary>
public sealed class LibraryUpgradePass(UpgradeStore store, Func<IEnumerable<UserSession>> everyone, Func<UserSession, IReadOnlyList<Track>> songsOf,
    Func<Track, string?> moverPath, Func<bool> allowed, Func<bool> quiet, ILogger<LibraryUpgradePass>? logger = null) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stop)
    {
        // the Windows app's copy leaves this to the always-on server, as it does the upgrades themselves
        if (ChartsService.InDesktopShell) return;
        try { await Task.Delay(TimeSpan.FromMinutes(10), stop); } catch (OperationCanceledException) { return; }
        while (!stop.IsCancellationRequested)
        {
            try { SeedOnce(); }
            catch (Exception e) { logger?.LogWarning(e, "Library upgrade pass failed"); }
            try { await Task.Delay(LibraryUpgrades.Every, stop); } catch (OperationCanceledException) { break; }
        }
    }

    /// <summary>One pass: returns how many songs went on the list.</summary>
    public int SeedOnce()
    {
        if (!allowed() || !quiet()) return 0;
        var added = 0;
        foreach (var s in everyone().ToList())
        {
            // without Soulseek and a file mover there is nobody to ask and nothing to swap with
            if (!s.Services.SoulseekReady || s.Loading) continue;
            var favs = s.Favorites.Select(f => Matching.MatchKey(f.Title, f.Artist)).ToHashSet();
            var plays = s.History.GroupBy(h => Matching.MatchKey(h.Title, h.Artist)).ToDictionary(g => g.Key, g => g.Count());
            foreach (var e in LibraryUpgrades.Pick(s.Id, songsOf(s), moverPath, store.All(), favs, plays, LibraryUpgrades.PerPass, k => store.SwappedLately(k, LibraryUpgrades.SwappedRest)))
                if (store.Add(e))
                {
                    added++;
                    logger?.LogInformation("Library upgrade pass: {Title} · {Artist} ({Format}) will be looked for in lossless", e.Title, e.Artist, e.Format);
                }
        }
        return added;
    }
}
