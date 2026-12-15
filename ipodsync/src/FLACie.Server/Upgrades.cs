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
    /// <summary>The file mover's own reason when a swap step failed (kept here, as the log is cleared by a restart), or empty.</summary>
    public string LastError { get; set; } = "";
    /// <summary>An old file of the library's own (a WMA or low bit rate rip) that an administrator put on the list on purpose: not in the download log,
    /// upgraded all the same (owner, 12 Nov: "Music for the Jilted Generation is low quality, it should be changed"). Its old file is moved aside like any other.</summary>
    public bool OwnRip { get; set; }
    /// <summary>Put on the list by the library pass (<see cref="LibraryUpgradePass"/>), not by a download: looked for with all three lanes while nobody is
    /// playing or downloading, with one lane while someone is, and left alone for two weeks after a look that found nothing.</summary>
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

/// <summary>
/// Songs of one album on the list are looked for together (owner, 10 Dec: "search by album"): one Soulseek search for "artist album" and a lossless
/// folder that covers them, instead of one search per song. Same person, same lead artist, same album once "(Remastered)" and the like are dropped.
/// </summary>
public static class UpgradeAlbums
{
    /// <summary>The most songs one album search looks for (a big box set is taken a part at a time).</summary>
    public const int MaxGroup = 20;
    /// <summary>Album names that are not one release: the songs in them are looked for one by one.</summary>
    static readonly HashSet<string> NotAnAlbum = ["", "singles", "single", "unknown", "unknown album", "various", "misc", "music", "downloads"];

    /// <summary>The album's key, or null for a song with no real album.</summary>
    public static string? Key(UpgradeEntry e)
    {
        var album = System.Text.RegularExpressions.Regex.Replace(e.Album ?? "", @"\s*[(\[][^)\]]*[)\]]", "").Trim().ToLowerInvariant();
        return NotAnAlbum.Contains(album) ? null : e.UserId + "\n" + Matching.MatchKey(album, e.Artist);
    }

    /// <summary>[e] and the songs among [due] from the same album (in [due]'s order), at most <see cref="MaxGroup"/>; just [e] when it has no album.</summary>
    public static List<UpgradeEntry> Group(UpgradeEntry e, IEnumerable<UpgradeEntry> due)
    {
        if (Key(e) is not { } k) return [e];
        return [e, .. due.Where(x => !ReferenceEquals(x, e) && Key(x) == k).Take(MaxGroup - 1)];
    }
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

    /// <summary>Soulseek files that turned out to be fakes (an MP3 written out as FLAC), as "peer\nfile", kept in <c>upgrade-fakes.json</c>: never
    /// fetched again, and a peer with two of them is not asked for anything more.</summary>
    public const string FakesName = "upgrade-fakes.json";
    HashSet<string>? fakes;
    HashSet<string> Fakes() => fakes ??= ReadFakes();
    HashSet<string> ReadFakes()
    {
        try { var f = Path.Combine(Path.GetDirectoryName(file)!, FakesName); if (System.IO.File.Exists(f)) return System.Text.Json.JsonSerializer.Deserialize<HashSet<string>>(System.IO.File.ReadAllText(f)) ?? []; }
        catch (Exception) { }
        return [];
    }

    public void MarkFake(string peer, string remoteFile)
    {
        lock (gate)
        {
            if (!Fakes().Add(peer + "\n" + remoteFile)) return;
            try
            {
                var f = Path.Combine(Path.GetDirectoryName(file)!, FakesName);
                Directory.CreateDirectory(Path.GetDirectoryName(f)!);
                System.IO.File.WriteAllText(f + ".tmp", System.Text.Json.JsonSerializer.Serialize(fakes));
                System.IO.File.Move(f + ".tmp", f, true);
            }
            catch (Exception) { }
        }
    }

    /// <summary>Whether this file is a known fake, or its peer has sent two.</summary>
    public bool IsFake(string peer, string remoteFile)
    {
        lock (gate)
        {
            var all = Fakes();
            return all.Contains(peer + "\n" + remoteFile) || all.Count(x => x.StartsWith(peer + "\n", StringComparison.Ordinal)) >= 2;
        }
    }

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
/// The one background worker that upgrades songs on the list (spec section 2), three songs (or albums) at a time since 11 Dec, while downloads are
/// allowed and the music storage has room. Each look asks Soulseek for Hi-Res copies only, with no time limit on a peer that is sending. A copy is filed next to the old file and read
/// back (ffprobe through the file mover): only when it is complete, the same length within 3 s and really Hi-Res is the old file retired (moved into
/// <c>.flacie-replaced/</c> by the file mover, nothing deleted) and Jellyfin asked to look again. A copy that fails is moved aside instead and the old
/// file stays. Nothing found: tried again after an hour, six hours, a day, then weekly. A YouTube or lossy copy with no Hi-Res anywhere on its first
/// look is swapped for a lossless copy, and stays on the list for Hi-Res.
/// <para>Only files in the download log are ever touched (FLACie filed them), and nothing runs at all while the file mover has no /retire: an older
/// file mover would leave two copies of every upgraded song in the library.</para>
/// </summary>
public sealed class UpgradeWorker(
    UpgradeStore store, DownloadLog log, Func<bool> allowed, Func<string, UserSession?> sessionOf, Func<UserSession, bool> roomFor,
    Func<UserSession, IFileMover> fileMover, Func<UserSession, UpgradeEntry, bool, CancellationToken, Task<UpgradeCopy?>> fetch, Func<UserSession, string?, Task> rescan,
    Func<UserSession, IReadOnlySet<string>>? queuedOf = null, ILogger<UpgradeWorker>? logger = null, Func<bool>? quiet = null,
    Func<UserSession, IReadOnlyList<UpgradeEntry>, CancellationToken, Task<IReadOnlyList<UpgradeCopy?>>>? fetchAlbum = null) : BackgroundService
{
    /// <summary>Albums already searched for as a whole lately (their key, when): the songs that search did not find are then looked for one by one.</summary>
    readonly Dictionary<string, DateTime> albumsTried = [];
    static readonly TimeSpan AlbumRest = TimeSpan.FromDays(1);
    /// <summary>A fake is turned away and the song looked for again this soon: another peer may well have the real thing.</summary>
    public static readonly TimeSpan AfterFake = TimeSpan.FromMinutes(15);

    static readonly HashSet<string> Lossy = ["m4a", "mp3", "opus", "ogg", "aac", "webm", "wma", "mp4"];

    /// <summary>How long to wait before reading a just-arrived copy again when the file mover could not read it yet (10 Dec: five upgrades gave up at once).</summary>
    public TimeSpan ReadBackWait { get; init; } = TimeSpan.FromSeconds(5);

    /// <summary>The most one song (or album) may take before it is given up and tried again in an hour (12 Dec: the lanes sat 9 hours on searches and
    /// transfers lost when slskd restarted).</summary>
    public TimeSpan SongCap { get; init; } = TimeSpan.FromMinutes(20);
    public static readonly TimeSpan AfterTooLong = TimeSpan.FromHours(1);

    /// <summary>Songs (or albums) worked on at once (owner, 11 Dec: "the FLAC upgrade needs to be quicker"; it was one at a time). Soulseek is still asked
    /// politely whatever this is: <see cref="SlskdClient"/> lets one search start at a time, two seconds apart, whoever asks.</summary>
    public const int Lanes = 4;
    /// <summary>At night, while nobody plays, this many lanes work (owner, 11 Dec ~23:20: "get the flac upgrades going quick when it's night also it
    /// doesn't matter about using franks resources"); the lanes past <see cref="Lanes"/> rest by day.</summary>
    public const int NightLanes = 12;
    /// <summary>By day, while nobody plays or downloads, this many lanes work (owner, 12 Dec: "cant you go so much quikcer").</summary>
    public const int QuietLanes = 8;
    /// <summary>Whether lane [number] works now.</summary>
    public static bool LaneWorks(int number, bool night, bool quiet) => number < (!quiet ? Lanes : night ? NightLanes : QuietLanes);
    /// <summary>A lane's rest after it worked on something, before it takes the next (it was five seconds).</summary>
    public static readonly TimeSpan BetweenSongs = TimeSpan.FromSeconds(1);
    /// <summary>How often a lane with nothing to do looks again for anything that became due (it was five minutes).</summary>
    public static readonly TimeSpan LookEvery = TimeSpan.FromMinutes(1);
    /// <summary>A song whose old file the file mover could not read is left alone this long, with a note saying so, and the worker carries on with the
    /// next song (11 Dec: 578 old rips were probed and skipped on every pass, which left nothing done).</summary>
    public static readonly TimeSpan UnreadableRest = TimeSpan.FromHours(1);

    /// <summary>Songs a lane is working on now, so two lanes never take the same one; and how many of them came from the library pass.</summary>
    readonly HashSet<UpgradeEntry> inFlight = new(ReferenceEqualityComparer.Instance);
    readonly object lanes = new();

    /// <summary>Takes [e] for this lane: false when another lane has it, or (while someone plays) when another lane is already on a library song.</summary>
    bool TryClaim(UpgradeEntry e, bool calm)
    {
        lock (lanes)
        {
            if (inFlight.Contains(e)) return false;
            if (e.FromLibrary && !calm && inFlight.Any(x => x.FromLibrary)) return false;
            inFlight.Add(e);
            return true;
        }
    }

    void Release(IEnumerable<UpgradeEntry> claimed) { lock (lanes) foreach (var e in claimed) inFlight.Remove(e); }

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
        // lanes start a few seconds apart, so they do not all read the same list in the same breath
        await Task.WhenAll(Enumerable.Range(0, NightLanes).Select(i => Lane(i, stop)));
    }

    async Task Lane(int number, CancellationToken stop)
    {
        try { await Task.Delay(TimeSpan.FromSeconds(number * 3), stop); } catch (OperationCanceledException) { return; }
        while (!stop.IsCancellationRequested)
        {
            var did = false;
            // a night lane rests by day, and while someone plays
            if (!LaneWorks(number, LibraryUpgrades.IsNight(DateTime.Now), quiet?.Invoke() ?? true))
            {
                try { await Task.Delay(LookEvery, stop); } catch (OperationCanceledException) { break; }
                continue;
            }
            try
            {
                var note = await RunOnceAsync(stop);
                did = !note.StartsWith("idle", StringComparison.Ordinal);
                if (did) logger?.LogInformation("Upgrade: {Note}", note);
            }
            // only the server stopping ends a lane (12 Dec: a timeout ended every lane, one by one, and nothing was upgraded for 9 hours)
            catch (OperationCanceledException) when (stop.IsCancellationRequested) { break; }
            catch (Exception e) { logger?.LogWarning(e, "Upgrade pass failed"); }
            // straight on to the next song after one was worked on; otherwise a look every minute for anything that became due
            try { await Task.Delay(did ? BetweenSongs : LookEvery, stop); } catch (OperationCanceledException) { break; }
        }
    }

    /// <summary>One pass: the first due song (songs in a queue first, then each person's order) whose owner can be served now is worked on. Returns what
    /// happened ("idle: ..." when nothing was).</summary>
    public async Task<string> RunOnceAsync(CancellationToken ct)
    {
        if (!allowed()) return "idle: downloads are off";
        var now = DateTime.UtcNow;
        if (SlskdClient.Pace.RestingUntil(now) is { } rest) return $"idle: Soulseek is resting until {rest:HH:mm} UTC";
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
        int unreadable = 0, busyLanes = 0;
        // a song in anyone's queue goes before everyone else's, keeping each person's own order
        var outer = ct;
        foreach (var (e, s, _) in ordered.OrderByDescending(x => x.Queued).ToList())
        {
            ct.ThrowIfCancellationRequested();
            if (!s.Services.SoulseekReady || !roomFor(s)) continue;
            // a song another lane has; and while someone plays, library songs (the slow, polite ones) get one lane
            if (!TryClaim(e, calm)) { busyLanes++; continue; }
            var claimed = new List<UpgradeEntry> { e };
            using var cap = CancellationTokenSource.CreateLinkedTokenSource(outer);
            cap.CancelAfter(SongCap);
            ct = cap.Token;
            try
            {
                var fm = fileMover(s);
                if (!await fm.CanRetireAsync(ct)) return "idle: the file mover has no /retire yet (it needs redeploying); the list is kept";
                // the old file's tags and cover go onto the new copy (10 Dec: the library fixer's corrections must survive): never an upgrade without that
                if (!await fm.CanCarryTagsAsync(ct)) return "idle: the file mover has no /carry-tags yet (it and the helper need redeploying); the list is kept";
                if (!e.OwnRip && !log.For(e.UserId).Any(r => r.Done && r.File == e.File)) { store.Remove(e); continue; }
                // a FLAC already (put on the list before 3 Dec, or swapped for a lossless copy since): nothing more to do on its own
                if (!e.OwnRip && !LossyCopy(e)) { store.Remove(e); continue; }
                var old = await fm.ProbeAsync(e.File, ct);
                if (old is { Gone: true }) { store.Remove(e); continue; }   // gone from the library: nothing left to upgrade
                if (old is null)
                {
                    // the file mover could not read it (a WMA it has no tags for, a drive asleep): put it back for an hour with the reason, and on to the next song
                    e.NextTry = DateTime.UtcNow + UnreadableRest;
                    e.LastNote = "the file mover could not read the old file just now; trying again in an hour";
                    store.Save();
                    unreadable++;
                    continue;
                }
                // its album mates on the list go with it: one album search instead of one per song
                if (fetchAlbum is not null && UpgradeAlbums.Key(e) is { } album && !AlbumTried(album))
                {
                    var mates = ordered.Where(x => x.S == s && (!x.E.FromLibrary || calm) && (x.E.OwnRip || LossyCopy(x.E))).Select(x => x.E);
                    var group = UpgradeAlbums.Group(e, mates.Where(x => ReferenceEquals(x, e) || !InFlight(x)));
                    // only the mates no other lane has go with it
                    group = [.. group.Where(x => ReferenceEquals(x, e) || TryClaim(x, calm))];
                    claimed.AddRange(group.Skip(1));
                    if (group.Count > 1)
                    {
                        MarkAlbumTried(album);
                        if (await TryAlbumAsync(s, fm, group, old, ct) is { } said) return said;
                    }
                }
                return await TryAsync(s, fm, e, old, ct);
            }
            // the cap, or a request that timed out (HttpClient says so with a TaskCanceledException): not the server stopping, so on to the next song
            catch (OperationCanceledException) when (!outer.IsCancellationRequested)
            {
                foreach (var x in claimed) { x.NextTry = DateTime.UtcNow + AfterTooLong; x.LastNote = "took too long (or Soulseek stopped answering); trying again in an hour"; }
                store.Save();
                return $"{e.Title} · {e.Artist} took too long; trying again in an hour";
            }
            finally { ct = outer; Release(claimed); }
        }
        var why = unreadable > 0 ? $" ({unreadable} could not be read just now and wait an hour)" : busyLanes > 0 ? $" (the rest are with the other lanes)" : "";
        return "idle: nothing due" + why;
    }

    bool InFlight(UpgradeEntry e) { lock (lanes) return inFlight.Contains(e); }

    bool AlbumTried(string album)
    {
        lock (albumsTried)
        {
            foreach (var k in albumsTried.Where(x => DateTime.UtcNow - x.Value > AlbumRest).Select(x => x.Key).ToList()) albumsTried.Remove(k);
            return albumsTried.ContainsKey(album);
        }
    }

    void MarkAlbumTried(string album) { lock (albumsTried) albumsTried[album] = DateTime.UtcNow; }

    /// <summary>One album search for [group] ([group][0]'s old file already read as [first]). Null when it found none of them (the first song's own
    /// search runs instead); otherwise what came of it. The songs it did not find stay due for their own searches.</summary>
    async Task<string?> TryAlbumAsync(UserSession s, IFileMover fm, List<UpgradeEntry> group, ProbeFacts first, CancellationToken ct)
    {
        var copies = await fetchAlbum!(s, group, ct);
        if (copies.All(c => c is null)) return null;
        var swapped = 0;
        for (var i = 0; i < group.Count && i < copies.Count; i++)
        {
            if (copies[i] is not { } copy) continue;
            var e = group[i];
            var old = i == 0 ? first : await fm.ProbeAsync(e.File, ct);
            if (old is null || old.Gone) { await fm.RetireAsync(copy.File, ct); continue; }
            var said = await ApplyAsync(s, fm, e, old, copy, true, ct);
            if (said.StartsWith("swapped", StringComparison.Ordinal)) swapped++;
            logger?.LogInformation("Upgrade (album): {Note}", said);
        }
        return $"album “{group[0].Album}” by {group[0].Artist}: {swapped} of {group.Count} swapped for lossless from one album search";
    }

    async Task<string> TryAsync(UserSession s, IFileMover fm, UpgradeEntry e, ProbeFacts old, CancellationToken ct)
    {
        // lossless first, Hi-Res only a bonus (owner, 10 Dec: "idc if it's not hi res, at least FLAC"; aim 80%+ of the library lossless): one search for
        // any lossless copy, a Hi-Res one preferred when it is there. It was a Hi-Res-only search first, then a lossless one: twice the asking for fewer finds
        var copy = await fetch(s, e, true, ct);
        if (copy is null) return Later(e, "no lossless copy on Soulseek yet");
        return await ApplyAsync(s, fm, e, old, copy, true, ct);
    }

    /// <summary>A copy that arrived for [e]: read back and checked, then swapped in (or moved aside with the reason).</summary>
    async Task<string> ApplyAsync(UserSession s, IFileMover fm, UpgradeEntry e, ProbeFacts old, UpgradeCopy copy, bool lossless, CancellationToken ct)
    {
        var name = $"{e.Title} · {e.Artist}";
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
        // a "lossless" file that is an MP3 written out as FLAC (owner, 10 Dec: "spectral fake check"): moved aside, its file never asked for again,
        // and the song back on the list soon for a real copy from someone else
        if (!copy.BetterLossy && await fm.SpectrumAsync(copy.File, ct) is { Fake: true } sp)
        {
            await fm.RetireAsync(copy.File, ct);
            if (copy.Peer is { Length: > 0 } peer && copy.RemoteFile is { Length: > 0 } remote) store.MarkFake(peer, remote);
            logger?.LogInformation("Upgrade: a fake lossless copy of {Name} from {Peer} (cut off at {Hz} Hz, {Db} dB cliff) was turned away", name, copy.Peer, sp.CutoffHz, sp.CliffDb);
            e.Attempts++;
            e.NextTry = DateTime.UtcNow + AfterFake;
            e.LastNote = $"a fake lossless copy (an MP3 cut off at {sp.CutoffHz / 1000.0:0.#} kHz) was turned away; looking for a real one";
            store.Save();
            return $"{name}: {e.LastNote}";
        }
        // the old file's tags (as the library fixer left them) and cover onto the new copy; the sharer's own stay only where the old file had none
        if (!await fm.CarryTagsAsync(e.File, copy.File, ct))
        {
            await fm.RetireAsync(copy.File, ct);
            logger?.LogWarning("Upgrade: {Name}: {Why} ({Said})", name, "the old file's tags could not be copied onto the new one", fm.LastError ?? "no reason given");
            e.LastError = fm.LastError ?? "";
            return Later(e, "the old file's tags could not be copied onto the new one");
        }
        if (!await fm.RetireAsync(e.File, ct))
        {
            await fm.RetireAsync(copy.File, ct);
            logger?.LogWarning("Upgrade: {Name}: {Why} ({Said})", name, "the old file could not be moved aside", fm.LastError ?? "no reason given");
            e.LastError = fm.LastError ?? "";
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
        try { await rescan(s, e.File); } catch (Exception) { }   // only the song's own folder is looked at again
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
    /// <summary>Songs put on the list per person each pass while someone is playing or searching Soulseek (a dozen an hour, which used to be none while
    /// someone played and three while Soulseek was busy). Only politeness to Soulseek and the file mover: over the weeks every song gets its turn.</summary>
    public const int PerPass = 12;
    public static readonly TimeSpan Every = TimeSpan.FromHours(1);
    /// <summary>While frank is idle (nobody playing, nothing downloading, nobody searching Soulseek lately) a pass tops the list up to this many
    /// waiting songs, every <see cref="IdleEvery"/>: 4,845 lossy songs took 67 days at three an hour. Soulseek is still asked politely: one search
    /// at a time, two seconds apart (<see cref="SlskdClient"/>), and the worker's own pause between songs.</summary>
    public const int IdlePerPass = 60;
    public static readonly TimeSpan IdleEvery = TimeSpan.FromMinutes(5);

    /// <summary>How many songs a pass puts on the list: while idle enough to bring the songs already waiting their turn ([waiting]) up to
    /// <see cref="IdlePerPass"/>; while someone plays or Soulseek is busy a dozen an hour (<see cref="PerPass"/>), never past that same top.</summary>
    public static int PassSize(bool quiet, bool slskdBusy, int waiting, bool night = false) =>
        Math.Max(0, !quiet || slskdBusy ? Math.Min(PerPass, IdlePerPass - waiting) : (night ? NightPerPass : IdlePerPass) - waiting);

    /// <summary>At night a quiet frank keeps this many songs waiting (owner, 11 Dec ~23:20: quick at night, frank's resources don't matter).</summary>
    public const int NightPerPass = 200;
    /// <summary>Night: midnight to seven, frank's own clock.</summary>
    public static bool IsNight(DateTime local) => local.Hour < 7;

    /// <summary>When the next pass runs.</summary>
    public static TimeSpan NextPassIn(bool idle) => idle ? IdleEvery : Every;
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
/// The library pass: while downloads are allowed, up to sixty lossy songs of each person's library are put on the upgrade list every five minutes when
/// nobody is playing or downloading (a dozen an hour when someone is; <see cref="LibraryUpgrades.Pick"/>). The <see cref="UpgradeWorker"/> then races Soulseek for a lossless copy and swaps
/// the file exactly as it does for an old rip: verified first, the old file moved aside, never deleted.
/// </summary>
public sealed class LibraryUpgradePass(UpgradeStore store, Func<IEnumerable<UserSession>> everyone, Func<UserSession, IReadOnlyList<Track>> songsOf,
    Func<Track, string?> moverPath, Func<bool> allowed, Func<bool> quiet, ILogger<LibraryUpgradePass>? logger = null, Func<bool>? slskdBusy = null, Func<DateTime>? clock = null) : BackgroundService
{
    /// <summary>Busy unless told otherwise: today's three an hour.</summary>
    bool Busy() => slskdBusy?.Invoke() ?? true;

    protected override async Task ExecuteAsync(CancellationToken stop)
    {
        // the Windows app's copy leaves this to the always-on server, as it does the upgrades themselves
        if (ChartsService.InDesktopShell) return;
        try { await Task.Delay(TimeSpan.FromMinutes(10), stop); } catch (OperationCanceledException) { return; }
        while (!stop.IsCancellationRequested)
        {
            try { SeedOnce(); }
            catch (Exception e) { logger?.LogWarning(e, "Library upgrade pass failed"); }
            try { await Task.Delay(LibraryUpgrades.NextPassIn(quiet() && !Busy()), stop); } catch (OperationCanceledException) { break; }
        }
    }

    /// <summary>One pass: returns how many songs went on the list.</summary>
    public int SeedOnce()
    {
        if (!allowed()) return 0;
        var calm = quiet();
        var busy = Busy();
        var added = 0;
        foreach (var s in everyone().ToList())
        {
            // without Soulseek and a file mover there is nobody to ask and nothing to swap with
            if (!s.Services.SoulseekReady || s.Loading) continue;
            var favs = s.Favorites.Select(f => Matching.MatchKey(f.Title, f.Artist)).ToHashSet();
            var plays = s.History.GroupBy(h => Matching.MatchKey(h.Title, h.Artist)).ToDictionary(g => g.Key, g => g.Count());
            var now = DateTime.UtcNow;
            var waiting = store.All().Count(e => e.UserId == s.Id && e.FromLibrary && e.NextTry <= now);
            var size = LibraryUpgrades.PassSize(calm, busy, waiting, LibraryUpgrades.IsNight((clock ?? (() => DateTime.Now))()));
            if (size == 0) continue;
            foreach (var e in LibraryUpgrades.Pick(s.Id, songsOf(s), moverPath, store.All(), favs, plays, size, k => store.SwappedLately(k, LibraryUpgrades.SwappedRest)))
                if (store.Add(e))
                {
                    added++;
                    logger?.LogInformation("Library upgrade pass: {Title} · {Artist} ({Format}) will be looked for in lossless", e.Title, e.Artist, e.Format);
                }
        }
        return added;
    }
}
