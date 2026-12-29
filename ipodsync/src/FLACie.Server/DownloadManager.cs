using System.Runtime.CompilerServices;
using FLACie.Core;

namespace FLACie.Server;

/// <summary>Runs downloads in the background for the signed-in user (they keep going when the tab closes) and keeps their progress for
/// the page. The Soulseek and Lidarr addresses and keys come from the user's profile and never reach the browser.
/// Every download on the server comes through here (Search, Download all, charts, imports, Autoplay, Alexa, the DJ), so this is also where the
/// server-wide "Allow downloads" switch (<see cref="DownloadPolicy"/>) is checked: while it is off nothing is fetched, whoever or whatever asks.
/// Without a policy (the tests) downloads are allowed.</summary>
public sealed class DownloadManager(IHttpClientFactory hf, WebCatalog catalog, DownloadLog log, JellyfinClient jf, DownloadDigest digest, DownloadPolicy? policy = null, UpgradeStore? upgrades = null, LibraryScans? libraryScans = null, LyricsAhead? lyricsAhead = null, PlaybackActivity? activity = null, FLACie.Server.Dj.DjPickPopularity? popularity = null) : IDownloads
{
    /// <summary>What a fetch answers while the server's downloads are switched off.</summary>
    public const string OffMessage = "Downloads are turned off on this server";

    public bool Allowed => policy?.Allowed ?? true;
    public bool Ready(UserSession s) => Allowed && s.Services.Any;
    public bool MayBulk(UserSession s) => policy?.MayBulk(s) ?? true;

    sealed class Jobs
    {
        public readonly List<DownloadJob> List = [];
        public readonly Dictionary<string, Flight> InFlight = [];
        public readonly Dictionary<string, DateTime> Failed = [];
        public readonly RecentKeys Succeeded = new(500);
        /// <summary>For the tags under songs (see <see cref="DownloadManager.StatusOf"/>): the song downloads running now, and when each song last finished or failed
        /// (unix ms, by match key), kept only for the "recent" window. Under <see cref="Sync"/>.</summary>
        public readonly object Sync = new();
        public readonly HashSet<DownloadJob> Active = [];
        public readonly Dictionary<string, long> LastDone = [];
        public readonly Dictionary<string, long> LastFailed = [];
        public bool Seeded;
        public event Action? Changed;
        public void Raise() => Changed?.Invoke();
    }
    readonly ConditionalWeakTable<UserSession, Jobs> table = new();

    /// <summary>One song on its way, shared by everyone who asked for it (a tap, an import, Autoplay). It stops only when all of them gave up, and
    /// one that waits its turn in a list starts at once when someone taps it (<see cref="Hurry"/>).</summary>
    sealed class Flight(DownloadJob job)
    {
        public readonly DownloadJob Job = job;
        public readonly CancellationTokenSource Stop = new();
        public readonly TaskCompletionSource Hurry = new(TaskCreationOptions.RunContinuationsAsynchronously);
        public Task<DownloadResult> Task = null!;
        int wanted;

        /// <summary>One more who wants it. Under the InFlight lock; the answer comes at once as "Cancelled" when [ct] is.</summary>
        public Task<DownloadResult> Join(Jobs jobs, CancellationToken ct)
        {
            wanted++;
            return ct.CanBeCanceled ? Until(jobs, ct) : Task;
        }

        async Task<DownloadResult> Until(Jobs jobs, CancellationToken ct)
        {
            var left = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
            using var _ = ct.Register(() =>
            {
                bool last; lock (jobs.InFlight) last = --wanted == 0;
                if (last) Stop.Cancel();
                left.TrySetResult();
            });
            return await System.Threading.Tasks.Task.WhenAny(Task, left.Task) == Task ? await Task : new(false, [], "Cancelled");
        }
    }

    /// <summary>What a background fetch came to: the songs now playable (empty when Lidarr took it, which arrives through the next library scan).</summary>
    public sealed record DownloadResult(bool Ok, IReadOnlyList<Track> Tracks, string Message);

    Jobs For(UserSession s) => table.GetValue(s, _ => new Jobs());
    public IReadOnlyList<DownloadJob> JobsOf(UserSession s) { var j = For(s); lock (j.List) return j.List.ToList(); }
    public void Subscribe(UserSession s, Action a) => For(s).Changed += a;
    public void Unsubscribe(UserSession s, Action a) => For(s).Changed -= a;

    public void DismissFinished(UserSession s) { var j = For(s); lock (j.List) j.List.RemoveAll(x => x.Finished); j.Raise(); }

    DownloadJob Add(UserSession s, string label, string? artUrl, string kind = "Search", string artist = "", string title = "", string album = "", long durationMs = 0, bool isAlbum = false)
    {
        var j = For(s); var job = new DownloadJob(Guid.NewGuid().ToString("N"), label, artUrl is null ? null : Art.ExternalKey(artUrl), kind, artist, title, album, durationMs, artUrl, isAlbum);
        lock (j.List) { j.List.Insert(0, job); while (j.List.Count > 400) { var i = j.List.FindLastIndex(x => x.Finished); if (i < 0) break; j.List.RemoveAt(i); } }
        if (!isAlbum && job.Key.Length > 0) lock (j.Sync) j.Active.Add(job);
        j.Raise();
        return job;
    }

    /// <summary>A version the remix studio is making (RemixService): shown in Downloads like a download, as "Remix", with the song's own cover. Its
    /// work reports through the same statuses; when it is done the made file is scanned in like a download (no lyrics, upgrade or retry).</summary>
    public DownloadJob StartRemix(UserSession s, string label, string? artKey, Func<Action<DownloadStatus>, Task> work)
    {
        var j = For(s); var job = new DownloadJob(Guid.NewGuid().ToString("N"), label, artKey, RemixKind);
        lock (j.List) j.List.Insert(0, job);
        j.Raise();
        Run(s, job, (_, on) => work(on));
        return job;
    }

    public const string RemixKind = "Remix";

    void Run(UserSession s, DownloadJob job, Func<DownloadCoordinator, Action<DownloadStatus>, Task> work)
    {
        var jobs = For(s);
        var coordinator = new DownloadCoordinator(hf.CreateClient("downloads"), catalog, s.Services, hf.CreateClient("downloads-long"));
        _ = Task.Run(async () =>
        {
            try
            {
                await work(coordinator, st =>
                {
                    job.Apply(st);
                    if (st.NewTracks is { Count: > 0 } t) { s.AddDownloaded(t); NoteDone(jobs, t); }
                    jobs.Raise();
                });
            }
            catch (Exception e) { job.Apply(new(DownloadStage.Failed, e.Message)); }
            if (!job.Finished) job.Apply(new(DownloadStage.Failed, "Stopped"));
            Finish(s, job, jobs);
        });
    }

    // ---- a finished download is only a file on the NAS until Jellyfin scans it: ask for a scan (LibraryScans never cancels one that's running) ----
    readonly LibraryScans scans = libraryScans ?? LibraryScans.For(jf);
    void ScanSoon(UserSession s, string? file)
    {
        if (s.Jellyfin is { } a) scans.Ask(a, file);
    }

    /// <summary>The short message for a finished download; a very long name is left out, so the chip or the bar can still say it.</summary>
    public static string DoneWords(string name) => name.Length is > 0 and <= 60 ? $"Downloaded “{name}”" : "Your download is ready";

    /// <summary>A job is over: stamp it and write it to the log.</summary>
    void Finish(UserSession s, DownloadJob job, Jobs jobs)
    {
        job.FinishedAt ??= DateTime.UtcNow;
        try { log.Add(job.ToRecord(s)); } catch (Exception) { }
        NoteFinished(jobs, job);
        if (job.Stage == DownloadStage.Done && job.File is not null) ScanSoon(s, job.File);
        // a single song's lyrics are made once Jellyfin has it, before its first play (LyricsAhead; owner, 10 Dec: remixes they download)
        if (job is { Stage: DownloadStage.Done, IsAlbum: false } && job.Kind != RemixKind && job.File is not null && lyricsAhead is not null) lyricsAhead.Soon(s, job.Artist, job.Title, job.File);
        // smart downloads: a song that arrived below Hi-Res (YouTube, a 320, a CD-quality FLAC) goes on the upgrade list, once, and the background worker
        // swaps it for a verified Hi-Res copy when one turns up. An album's songs and Lidarr's (no file of ours) are not on it.
        // only a copy that is not FLAC already (YouTube's, an MP3, an M4A ...): a CD-quality FLAC is kept as it is (owner, 3 Dec: "…", Gold Dust was swapped for a 24-bit copy on its own); Hi-Res for those is only on request
        if (job is { Stage: DownloadStage.Done, HiRes: false, IsAlbum: false, File: { Length: > 0 } file } && job.Title.Length > 0 && upgrades is not null
            && UpgradeWorker.WantsUpgrade(Path.GetExtension(file).TrimStart('.'), job.Source))
            try
            {
                upgrades.Add(new UpgradeEntry
                {
                    UserId = s.Id, Artist = job.Artist, Title = job.Title, Album = job.Album, DurationMs = job.DurationMs, File = file, Source = job.Source,
                    Format = Path.GetExtension(file).TrimStart('.').ToLowerInvariant(),
                });
            }
            catch (Exception) { }
        // "Dad downloaded ...": only what the user asked for (searches), not songs fetched ahead for the queue, charts or imports (those have their own messages)
        if (job.Stage == DownloadStage.Done && job.Kind == "Search") s.Tell(new(DoneWords(job.Title.Length > 0 ? job.Title : job.Label), "check"));
        if (job.Stage == DownloadStage.Done && job.Kind == "Search") digest.Done(s.Id, s.DisplayName, job.Title.Length > 0 ? $"{job.Title} - {job.Artist}" : job.Label);
        jobs.Raise();
    }

    /// <summary>The newest job (running or finished this session) for this song, so a search result can show how its download is going.</summary>
    public DownloadJob? JobFor(UserSession s, string artist, string title)
    {
        var key = Matching.MatchKey(title, artist);
        var j = For(s);
        lock (j.List) return j.List.FirstOrDefault(x => x.Title.Length > 0 && x.Key == key);
    }

    // ---- the tag under a song: "Downloading · <stage>", "Recently downloaded · 1m ago", "Couldn't download" ----

    static long NowMs() => DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
    static long Ms(DateTime t) => new DateTimeOffset(t.Kind == DateTimeKind.Unspecified ? DateTime.SpecifyKind(t, DateTimeKind.Utc) : t.ToUniversalTime()).ToUnixTimeMilliseconds();

    /// <summary>Keeps only what is still inside the window, so the two maps stay as small as the downloads of the last hour.</summary>
    static void Prune(Dictionary<string, long> map, long nowMs)
    {
        if (map.Count < 2000) return;
        foreach (var k in map.Where(kv => nowMs - kv.Value > DownloadTags.RecentWindowMs).Select(kv => kv.Key).ToList()) map.Remove(k);
    }

    static void Newest(Dictionary<string, long> map, string key, long ms) { if (key.Length > 0 && (!map.TryGetValue(key, out var old) || ms > old)) map[key] = ms; }

    /// <summary>A job is over: it is no longer "running", and its end is remembered for the tag (a success or a failure, by song).</summary>
    void NoteFinished(Jobs j, DownloadJob job)
    {
        if (job.IsAlbum || job.Key.Length == 0) return;
        var at = Ms(job.FinishedAt ?? DateTime.UtcNow);
        lock (j.Sync)
        {
            j.Active.Remove(job);
            if (job.Stage == DownloadStage.Done) { Newest(j.LastDone, job.Key, at); j.Succeeded.Add(job.Key); }
            else if (job.Message != "Cancelled") Newest(j.LastFailed, job.Key, at);   // a fetch nobody wants any more is not a failure to show
            Prune(j.LastDone, at); Prune(j.LastFailed, at);
        }
    }

    /// <summary>Songs that arrived (an album's, or a song found under another name) are recent downloads too, and are not fetched again.</summary>
    static void NoteDone(Jobs j, IEnumerable<Track> tracks)
    {
        var now = NowMs();
        lock (j.Sync)
            foreach (var t in tracks)
            {
                var k = Matching.MatchKey(t);
                Newest(j.LastDone, k, now); j.Succeeded.Add(k);
            }
    }

    /// <summary>The last hour of the log, read once per session: downloads from before a restart, and the phone's reports, count as recent too.</summary>
    void Seed(UserSession s, Jobs j)
    {
        lock (j.Sync) { if (j.Seeded) return; j.Seeded = true; }
        var now = NowMs();
        IReadOnlyList<DownloadRecord> mine;
        try { mine = log.For(s.Id); } catch (Exception) { return; }
        lock (j.Sync)
            foreach (var r in mine.Take(600))
            {
                if (r.IsAlbum || r.Title.Length == 0) continue;
                var at = Ms(r.FinishedAt);
                if (now - at > DownloadTags.RecentWindowMs) continue;
                var k = Matching.MatchKey(r.Title, r.Artist);
                if (r.Done) { Newest(j.LastDone, k, at); j.Succeeded.Add(k); } else Newest(j.LastFailed, k, at);
            }
    }

    /// <summary>
    /// What to say under a song (the one lookup behind every tag): a download running for it now, else how long ago it finished (only within the last hour; a "new
    /// download" song also counts from the time it was added), else a recent failure, else nothing. Songs are matched by title and lead artist like the rest of the app.
    /// </summary>
    public DownloadTagStatus StatusOf(UserSession s, string artist, string title, Track? track = null, long? nowMs = null) =>
        title.Length == 0 ? DownloadTagStatus.None : StatusOfKey(s, Matching.MatchKey(title, artist), track is { Source: TrackSource.Cloud } ? track.AddedMs : 0, nowMs);

    /// <summary>The same, for a key the caller already worked out (a list that asks for every row on every change).</summary>
    public DownloadTagStatus StatusOfKey(UserSession s, string key, long cloudAddedMs = 0, long? nowMs = null)
    {
        var j = For(s);
        Seed(s, j);
        var now = nowMs ?? NowMs();
        string? running = null; long done = 0, failed = 0;
        lock (j.Sync)
        {
            foreach (var a in j.Active) if (a.Key == key && !a.Finished) { running = a.Message; break; }
            j.LastDone.TryGetValue(key, out done); j.LastFailed.TryGetValue(key, out failed);
        }
        return DownloadTags.Resolve(running, done, failed, cloudAddedMs, now);
    }

    /// <summary>The songs being downloaded for this user right now (every kind), keyed by <see cref="DownloadJob.Key"/>.</summary>
    public IReadOnlyList<DownloadJob> RunningSongs(UserSession s)
    {
        var j = For(s);
        lock (j.Sync) return j.Active.Where(a => !a.Finished).ToList();
    }

    // ---- a download the phone did itself and reported (POST /api/downloaded) ----

    static readonly object ReportLock = new();
    static readonly Dictionary<string, Queue<long>> ReportTimes = [];
    /// <summary>At most this many reports per user per hour.</summary>
    public const int ReportsPerHour = 200;

    /// <summary>True when this user may still report a download (at most <see cref="ReportsPerHour"/> in any hour); counts the call.</summary>
    public static bool TakeReportTurn(string userId, long nowMs)
    {
        lock (ReportLock)
        {
            if (!ReportTimes.TryGetValue(userId, out var q)) ReportTimes[userId] = q = new();
            while (q.Count > 0 && nowMs - q.Peek() > 3_600_000) q.Dequeue();
            if (q.Count >= ReportsPerHour) return false;
            q.Enqueue(nowMs);
            if (ReportTimes.Count > 2000) foreach (var k in ReportTimes.Where(kv => kv.Value.Count == 0).Select(kv => kv.Key).ToList()) ReportTimes.Remove(k);
            return true;
        }
    }

    /// <summary>
    /// The phone finished a download on its own and says so: it is written to the log (so the Downloads page and the tag see it, and it survives a restart), the song counts as
    /// fetched (Autoplay and Search do not fetch it again) and, when <paramref name="track"/> is given, it is a playable "new download" song in this session at once.
    /// A library scan is asked for, like after a download of our own.
    /// </summary>
    public void Reported(UserSession s, string artist, string title, string album, long durationMs, string? source, long finishedMs, string? file, Track? track)
    {
        var j = For(s);
        var at = DateTimeOffset.FromUnixTimeMilliseconds(finishedMs).UtcDateTime;
        var label = $"{title} · {artist}";
        try
        {
            log.Add(new DownloadRecord
            {
                Id = Guid.NewGuid().ToString("N"), UserId = s.Id, UserName = s.DisplayName, Label = label, Title = title, Artist = artist, Kind = "Phone", StartedAt = at, FinishedAt = at,
                Outcome = "done", Source = source, Message = $"“{title}” was downloaded on the phone", File = file, Album = album, DurationMs = durationMs,
                ArtKey = track?.ArtKey,
            });
        }
        catch (Exception) { }
        var key = Matching.MatchKey(title, artist);
        lock (j.Sync) { Newest(j.LastDone, key, finishedMs); j.Succeeded.Add(key); }
        if (track is not null) s.AddDownloaded([track]);
        ScanSoon(s, file);
        j.Raise();
    }

    public void Song(UserSession s, CatalogSong song, bool hiRes = false, bool fallbackToNormal = true, string kind = "Search")
    {
        if (!Allowed) return;
        // asked for from search: the cover it was shown with stays its cover (a playlist's songs fetched as interest shows were not shown with one)
        if (kind == "Search") DownloadCovers.Current?.Remember(song.Title, song.Artist, song.ArtUrl);
        // asked for twice (a double tap, the web and the phone, a list and a tap) it is one download; a Hi-Res copy by hand is one of its own
        if (!hiRes) { Begin(s, kind, song.Artist, song.Title, song.Album, song.ArtUrl, song.DurationMs, default, DownloadMode.Quick, byHand: true, inTurn: OfAList(kind)); return; }
        Run(s, Add(s, $"{song.Title} · {song.Artist} (Hi-Res)", song.ArtUrl, kind, song.Artist, song.Title, song.Album, song.DurationMs),
            (c, on) => c.DownloadHiResAsync(song.Artist, song.Title, song.Album, song.ArtUrl, song.DurationMs, on, default, fallbackToNormal));
    }

    /// <summary>The song at a SoundCloud or YouTube link (owner, 8 Nov), as a Search download; its artist and title come from the page.</summary>
    public void Link(UserSession s, string url, string? title = null, string? artist = null, string? art = null) => StartLink(s, url, title, artist, art);

    /// <summary>As <see cref="Link"/>, answering the job (null when downloads are off or it isn't a song link): the phone follows it by id.</summary>
    public DownloadJob? StartLink(UserSession s, string url, string? title = null, string? artist = null, string? art = null)
    {
        if (!Allowed || PlaylistLinks.SongLink(url) is not { } link) return null;
        // named as the song when the row knew it, like every other download; never the address (9 Dec, owner: no source lines)
        var name = title is { Length: > 0 } ? (artist is { Length: > 0 } ? $"{title} · {artist}" : title) : $"Song from {link.Service}";
        var job = Add(s, name, art, "Search", artist ?? "", link.Url);
        Run(s, job, (c, on) => c.DownloadLinkAsync(link.Url, on));
        return job;
    }

    public void Album(UserSession s, CatalogAlbum album)
    {
        if (!Allowed) return;
        Run(s, Add(s, $"{album.CleanTitle} · {album.Artist}", album.ArtUrl, "Search", album.Artist, album.CleanTitle, isAlbum: true), (c, on) => c.DownloadAlbumAsync(album, on));
    }

    // ---- trying a failed download again ----

    // a list or Retry all can start dozens at once; slskd and the file mover time out when asked for that much together, so they go through three at a time,
    // and two at a time while someone listens or Jellyfin is slow, a list on someone's screen from its top, then the best known and best fitting first (4x1)
    readonly ListTurns listTurn = new(3, () => activity?.Busy == true || jf.Gate.Metrics() is { } g && (g.Breaker != BreakerState.Closed || g.LatencyMs > jf.Gate.Options.SlowMs));

    /// <summary>How much [title] is worth to [s] among the songs waiting: how well known it is, looked up while it waits, and how much they play its artist.</summary>
    Func<double> WorthOf(UserSession s, string artist, string title)
    {
        var song = new Track("", title, artist, "", artist, 0, 0, 0, 0, null, 0, TrackSource.Cloud);
        if (popularity is not null && popularity.Of(song) == 0) _ = Task.Run(async () => { await ranks.WaitAsync(); try { await popularity.LookUpAsync([song], CancellationToken.None); } catch (Exception) { } finally { ranks.Release(); } });
        var (plays, most, hearted) = ArtistShare(s, Matching.PrimaryArtist(artist));
        return () => ListTurns.Worth(popularity?.Of(song) ?? 0, plays, most, hearted);
    }
    readonly SemaphoreSlim ranks = new(2);   // (Deezer turns away a whole album asked for in one breath)
    static (double Plays, double Most, bool Hearted) ArtistShare(UserSession s, string lead)
    {
        try
        {
            var by = new Dictionary<string, double>();
            var songs = s.Library.All.Where(t => t.JellyfinId is not null).GroupBy(t => t.JellyfinId!, StringComparer.OrdinalIgnoreCase).ToDictionary(g => g.Key, g => g.First(), StringComparer.OrdinalIgnoreCase);
            foreach (var p in s.PlayStats) if (p.Plays > 0 && songs.TryGetValue(p.Id, out var t)) { var k = Matching.PrimaryArtist(t.Artist); by[k] = by.GetValueOrDefault(k) + p.Plays; }
            return (by.GetValueOrDefault(lead), by.Count == 0 ? 0 : by.Values.Max(), s.Favorites.Any(f => Matching.PrimaryArtist(f.Artist) == lead));
        }
        catch (Exception) { return (0, 0, false); }   // (the library changing under it: it goes in the order asked)
    }
    public const string WaitingTurn = "Waiting for its turn…";
    /// <summary>A whole list's songs, fetched for later. Anything else is one song somebody wants, or paced by whoever asks (an import, the charts).</summary>
    static bool OfAList(string kind) => kind is "Playlist" or "Shared" or OpenList;
    /// <summary>The kind of a song asked for by the list or album somebody has open: from the top, before other waiting songs (4x8).</summary>
    public const string OpenList = "Open list";

    /// <summary>True when this failed record can be asked for again (a song: a whole album can't be rebuilt from the log).</summary>
    public static bool CanRetry(DownloadRecord r) => !r.Done && !r.IsAlbum && r.Kind != RemixKind && r.Title.Length > 0 && r.Artist.Length > 0;

    /// <summary>Asks for a failed song again, as a new download that starts now. Nothing happens when that song is already being fetched.</summary>
    public bool Retry(UserSession s, DownloadRecord r)
    {
        if (!Allowed || !CanRetry(r) || JobFor(s, r.Artist, r.Title) is { Finished: false }) return false;
        var j = For(s); lock (j.Failed) j.Failed.Remove(Key(r.Artist, r.Title));
        Begin(s, r.Kind == "Autoplay" ? "Autoplay" : "Search", r.Artist, r.Title, r.Album, r.ArtUrl, r.DurationMs, default, DownloadMode.Quick, byHand: true, inTurn: true);
        return true;
    }

    /// <summary>Retries every song whose latest try failed (one per song, newest failure), at most [max]. Returns how many were started.</summary>
    public int RetryAll(UserSession s, IEnumerable<DownloadRecord> mine, int max = 100)
    {
        var done = new Dictionary<string, DateTime>();
        foreach (var r in mine.Where(r => r.Done)) { var dk = Key(r.Artist, r.Title); if (!done.TryGetValue(dk, out var at) || r.FinishedAt > at) done[dk] = r.FinishedAt; }
        var n = 0; var seen = new HashSet<string>();
        foreach (var r in mine.Where(CanRetry).OrderByDescending(r => r.FinishedAt))
        {
            var k = Key(r.Artist, r.Title);
            if (!seen.Add(k) || (done.TryGetValue(k, out var got) && got >= r.FinishedAt)) continue;
            if (n >= max) break;
            if (Retry(s, r)) n++;
        }
        return n;
    }

    // ---- downloads nobody is watching: autoplay look-ahead, playlist imports, charts ----

    static string Key(string artist, string title) => Matching.MatchKey(title, artist);

    /// <summary>True when this song was fetched successfully lately (the last 500 per user), so autoplay does not download it again.</summary>
    public bool RecentlyFetched(UserSession s, string artist, string title) => For(s).Succeeded.Contains(Key(artist, title));

    /// <summary>True when this song was tried a little while ago and nothing was found, so it isn't searched for again at once.</summary>
    public bool RecentlyFailed(UserSession s, string artist, string title)
    {
        var j = For(s);
        lock (j.Failed) return j.Failed.TryGetValue(Key(artist, title), out var at) && DateTime.UtcNow - at < FailedFor;
    }
    static readonly TimeSpan FailedFor = TimeSpan.FromHours(6);

    /// <summary>Fetches one song for [kind] and tells when it is done. A song already on its way is shared, not fetched twice.</summary>
    Task IDownloads.FetchSongAsync(UserSession s, string kind, string artist, string title, string album, string? artUrl, long durationMs, CancellationToken ct) => FetchAsync(s, kind, artist, title, album, artUrl, durationMs, ct);

    /// <param name="mode">Quick (every source at once, the first playable copy plays) or Hi-Res (Hi-Res copies only, quick when there is none): the
    /// fetch ahead for songs further down a queue, Autoplay's look-ahead, imports and charts ask for Hi-Res, since nobody is waiting on them this minute.</param>
    public Task<DownloadResult> FetchAsync(UserSession s, string kind, string artist, string title, string album, string? artUrl, long durationMs, CancellationToken ct = default, DownloadMode mode = DownloadMode.Quick) =>
        Begin(s, kind, artist, title, album, artUrl, durationMs, ct, mode, inTurn: OfAList(kind)).Task;

    /// <summary>Starts fetching one song and hands back its job, so its progress can be followed by id (the phone's POST /api/download). A song already on
    /// its way gives the job that is fetching it. Null while downloads are off.</summary>
    public DownloadJob? Start(UserSession s, string kind, string artist, string title, string album, long durationMs, DownloadMode mode) =>
        Begin(s, kind, artist, title, album, null, durationMs, default, mode, byHand: OfAList(kind), inTurn: OfAList(kind)).Job;

    /// <param name="byHand">A person asked for this song: it is fetched whatever it looks like, and again when it was fetched before.</param>
    /// <param name="inTurn">One of many: it waits its turn, unless someone asks for it on its own meanwhile.</param>
    (Task<DownloadResult> Task, DownloadJob? Job) Begin(UserSession s, string kind, string artist, string title, string album, string? artUrl, long durationMs, CancellationToken ct, DownloadMode mode, bool byHand = false, bool inTurn = false)
    {
        if (!Allowed) return (Task.FromResult(new DownloadResult(false, [], OffMessage)), null);
        // FLACie never fetches something that isn't music by itself (a list someone opened, Autoplay): nine clips of a film did (owner, 13 Nov).
        // Asked for by hand, it is fetched
        if (!byHand && kind is "Playlist" or OpenList or "Autoplay" && !MusicCheck.LooksLikeSong(title, artist))
            return (Task.FromResult(new DownloadResult(false, [], "Not fetched by itself: it doesn't look like music")), null);
        var j = For(s); var key = Key(artist, title);
        lock (j.InFlight)
        {
            if (!byHand && kind == "Autoplay" && j.Succeeded.Contains(key)) return (Task.FromResult(new DownloadResult(true, [], "Fetched recently")), null);
            if (j.InFlight.TryGetValue(key, out var running) && !running.Stop.IsCancellationRequested)
            {
                if (!inTurn) running.Hurry.TrySetResult();
                return (running.Join(j, ct), running.Job);
            }
            // the job is there before this returns, so whoever started it can follow it by id at once
            var job = Add(s, $"{title} · {artist}", artUrl, kind, artist, title, album, durationMs);
            var flight = new Flight(job);
            flight.Task = Task.Run(() => FetchCore(s, j, job, artist, title, album, artUrl, durationMs, flight.Stop.Token, mode, inTurn, flight.Hurry.Task));
            j.InFlight[key] = flight;
            _ = flight.Task.ContinueWith(_ => { lock (j.InFlight) if (j.InFlight.TryGetValue(key, out var now) && now == flight) j.InFlight.Remove(key); });
            return (flight.Join(j, ct), job);
        }
    }

    async Task<DownloadResult> FetchCore(UserSession s, Jobs jobs, DownloadJob job, string artist, string title, string album, string? artUrl, long durationMs, CancellationToken ct, DownloadMode mode, bool inTurn, Task hurry)
    {
        // (a list, an import, the charts, the fetch ahead: nobody waits for it, so it leaves room at each source for a song somebody does)
        var coordinator = new DownloadCoordinator(hf.CreateClient("downloads"), catalog, s.Services, hf.CreateClient("downloads-long"), wanted: inTurn || mode == DownloadMode.HiRes ? hurry : null);
        var got = new List<Track>(); string last = ""; var turn = false;
        // how long each step takes, in the log (owner, 8 Dec: "…": where it goes, not guessed)
        var clock = System.Diagnostics.Stopwatch.StartNew();
        try
        {
            void On(DownloadStatus st)
            {
                Console.WriteLine($"Download timing: {title} · {st.Stage} after {clock.ElapsedMilliseconds} ms{(st.Source is { Length: > 0 } src ? $" ({src})" : "")}: {st.Message}");
                job.Apply(st); if (!st.Miss) last = st.Message;
                if (st.NewTracks is { Count: > 0 } t) { got.AddRange(t); s.AddDownloaded(t); NoteDone(jobs, t); }
                jobs.Raise();
            }
            if (inTurn) { job.Apply(new(DownloadStage.Requested, WaitingTurn)); jobs.Raise(); turn = await listTurn.WaitAsync(job.Kind == OpenList ? () => ListTurns.OnScreen : WorthOf(s, artist, title), hurry, ct); }
            if (mode == DownloadMode.HiRes) await coordinator.DownloadHiResAsync(artist, title, album, artUrl, durationMs, On, ct);
            else await coordinator.DownloadAsync(artist, title, album, artUrl, durationMs, On, ct);
        }
        catch (OperationCanceledException) { job.Apply(new(DownloadStage.Failed, "Cancelled")); Finish(s, job, jobs); return new(false, [], "Cancelled"); }
        catch (Exception e) { job.Apply(new(DownloadStage.Failed, e.Message)); last = e.Message; }
        finally { if (turn) listTurn.Release(); }
        if (!job.Finished) job.Apply(new(DownloadStage.Failed, "Stopped"));
        if (job.Stage == DownloadStage.Failed && got.Count == 0) 
            lock (jobs.Failed)
            {
                if (jobs.Failed.Count >= 2000) foreach (var old in jobs.Failed.Where(f => DateTime.UtcNow - f.Value > FailedFor).Select(f => f.Key).ToList()) jobs.Failed.Remove(old);
                jobs.Failed[Key(artist, title)] = DateTime.UtcNow;
            }
        Finish(s, job, jobs);
        jobs.Raise();
        return new(job.Stage == DownloadStage.Done, got, last);
    }
}

/// <summary>A bounded, thread-safe memory of keys: when full, the oldest is forgotten.</summary>
public sealed class RecentKeys(int capacity)
{
    readonly Queue<string> order = new(); readonly HashSet<string> set = [];
    public void Add(string key) { lock (set) { if (!set.Add(key)) return; order.Enqueue(key); while (order.Count > capacity) set.Remove(order.Dequeue()); } }
    public bool Contains(string key) { lock (set) return set.Contains(key); }
    public int Count { get { lock (set) return set.Count; } }
}
