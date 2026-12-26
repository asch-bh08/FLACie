using System.Collections.Concurrent;
using FLACie.Core;

namespace FLACie.Server;

/// <summary>This person may not import playlist files on this server (see <see cref="DownloadPolicy.MayBulk"/>).</summary>
public sealed class ImportNotAllowedException() : InvalidOperationException("Importing playlists is turned off for your account on this server. Ask the person who runs it.");

/// <summary>
/// Playlist import that runs entirely on the server. The phone or browser only hands over the file and later asks how far it got: the
/// searching and downloading happen here, a few songs at a time, and the songs are put into the account's playlists as they arrive. A song
/// the library already has is simply added. It pauses while the music storage is nearly full and carries on after a restart.
/// </summary>
public sealed class ImportManager(DownloadManager downloads, UserStateStore states, StorageGuard guard, JellyfinClient jf, ILogger<ImportManager> log, Notifier notify, ActivityLog activity)
{
    /// <summary>The imports running now, each with its Stop.</summary>
    readonly ConcurrentDictionary<string, CancellationTokenSource> cancels = new();
    public event Action<UserSession>? Changed;

    /// <summary>Reads the file and starts the import. Throws a message-carrying exception if nothing in it looks like songs.</summary>
    public ImportJob Start(UserSession s, string fileName, byte[] bytes, bool replace = false)
    {
        // anyone may import (owner, 30 Nov: "…"): the songs they have are added; fetching the rest is for
        // those the server lets download whole lists (DownloadPolicy.MayBulk), checked per song below
        List<ImportedPlaylist> lists;
        try { lists = PlaylistImport.Parse(fileName, bytes); }
        catch (Exception e) { throw new InvalidDataException("Couldn't read that file: " + e.Message); }
        if (lists.Count == 0) throw new InvalidDataException("No songs found in that file. It can be an iTunes Library.xml, an M3U playlist, a Spotify CSV, or a text list with one “Artist - Title” per line.");
        return StartLists(s, fileName, lists, replace);
    }

    /// <summary>Starts an import of lists already read (a playlist link from another service, PlaylistLinkReader). [title] names the job.</summary>
    public ImportJob StartLists(UserSession s, string title, List<ImportedPlaylist> lists, bool replace = false)
    {
        var fileName = title;
        var job = new ImportJob
        {
            File = fileName, Replace = replace,
            Lists = lists.Select(l => new ImportList { Name = l.Name, Items = l.Tracks.Select(t => new ImportItem { Artist = t.Artist, Title = t.Title, Album = t.Album }).ToList() }).ToList(),
        };
        var st = states.For(s);
        lock (st) { st.Imports.Insert(0, job); while (st.Imports.Count > 30) st.Imports.RemoveAt(st.Imports.Count - 1); }
        states.Save(s);
        Launch(s, job);
        return job;
    }

    /// <summary>A Spotify or Deezer link, as the Import page and the phone's <c>POST /api/import/link</c> both start it (see <see cref="LinkImport"/>).</summary>
    public async Task<ImportJob> StartLinkAsync(UserSession s, PlaylistLinkReader reader, string? url, bool replace = false, CancellationToken ct = default)
    {
        url = await reader.FollowAsync(url ?? "", ct);
        return await LinkImport.StartAsync(reader, list =>
        {
            var job = StartLists(s, list.Name, [list], replace);
            job.Source = PlaylistLinks.Recognise(url)?.Service.ToString().ToLowerInvariant();
            return job;
        }, url, ct, s.Services);
    }

    /// <summary>Picks up unfinished imports after a restart.</summary>
    public void Resume(UserSession s)
    {
        foreach (var job in states.For(s).Imports.Where(j => j.State is "running" or "waiting").ToList()) Launch(s, job);
    }

    /// <summary>
    /// An imported playlist made exactly like its source: the source's songs in its order, a song it lists twice twice (owner, 7 Nov: "…"), each one the playlist already had kept as it is, one the library has but the playlist lost put back (owner, 6 Nov: 25 of
    /// 99 dropped out of "…" after their Hi-Res swap). Songs the person added themselves stay, after the source's. A song not in the library
    /// yet waits for its download. A playlist the person deleted is left deleted. Returns how many places changed (0: it was already exact).
    /// </summary>
    public static int Heal(UserSession s, ImportList list)
    {
        if (list.PlaylistId is not { } id || s.Playlists.FirstOrDefault(p => p.Id == id) is not { } pl) return 0;
        var left = pl.Entries.ToList();
        var exact = new List<PlaylistEntry>();
        foreach (var item in list.Items)
        {
            var t = item.State is "owned" or "done" ? Have(s, item) : null;
            var i = left.FindIndex(e => Same(s, e, item, t));
            if (i >= 0) { exact.Add(left[i]); left.RemoveAt(i); }
            else if (t is not null) exact.Add(new PlaylistEntry(t.Path, t.Title, t.Artist));
        }
        exact.AddRange(left);
        var changed = Math.Max(0, pl.Entries.Count - exact.Count) + exact.Where((e, i) => i >= pl.Entries.Count || pl.Entries[i] != e).Count();
        if (changed > 0) s.SetPlaylistEntries(id, exact);
        return changed;
    }

    /// <summary>A playlist entry is this import song: the same file as its library copy, the same title and artist, or a copy of it by the import's loose match.</summary>
    static bool Same(UserSession s, PlaylistEntry e, ImportItem item, Track? copy)
    {
        var key = Matching.MatchKey(e.Title, e.Artist);
        if (copy is not null && (e.Path == copy.Path || key == Matching.MatchKey(copy))) return true;
        if (key == Matching.MatchKey(item.Title, item.Artist)) return true;
        return s.ResolveEntry(e) is { } r && (r.Path == copy?.Path || Matching.SameSongLoosely(item.Title, item.Artist, r));
    }

    /// <summary>After sign-in: every finished import's playlist is checked once (see <see cref="Heal(UserSession, ImportList)"/>) and saved when one changed.</summary>
    public async Task HealAsync(UserSession s)
    {
        for (var i = 0; i < 360 && (s.Loading || s.LoadedAt == default); i++) await Task.Delay(500);
        if (s.Library.Songs.Count == 0) return;
        var healed = 0; var checkedAny = false;
        foreach (var job in states.For(s).Imports.Where(j => j.State == "done" && !(j.Healed && j.Mirrored)).ToList())
        {
            foreach (var l in job.Lists) healed += Heal(s, l);
            job.Healed = true; job.Mirrored = true; checkedAny = true;
        }
        if (checkedAny) states.Save(s);
        if (healed == 0) return;
        log.LogInformation("Imports: {Count} songs put back in their playlists", healed);
        try { await s.SaveAsync(jf); } catch (Exception e) { log.LogWarning(e, "Saving the profile after putting import songs back failed"); }
    }

    public void Cancel(UserSession s, string id)
    {
        // only the account's own imports: the id is looked up in this account's list before anything is cancelled
        if (states.For(s).Imports.FirstOrDefault(j => j.Id == id) is not { } job) return;
        if (cancels.TryGetValue(id, out var c)) c.Cancel();
        if (job.State is "running" or "waiting") { job.State = "cancelled"; states.Save(s); Changed?.Invoke(s); }
    }

    /// <summary>Tries the songs that failed again.</summary>
    public void Retry(UserSession s, string id)
    {
        if (states.For(s).Imports.FirstOrDefault(j => j.Id == id) is not { } job) return;
        // one that has ended or was stopped may still be winding down: that run is let go, and the tap is not lost
        if (cancels.ContainsKey(id)) { if (job.State is "running" or "waiting") return; cancels.TryRemove(id, out _); }
        // its playlist was deleted, and it is asked for again by hand: made again, with every song it had
        foreach (var l in job.Lists.Where(l => Left(s, l))) { l.PlaylistId = null; foreach (var i in l.Items.Where(i => i.State is "owned" or "done")) i.State = "pending"; }
        foreach (var i in job.Lists.SelectMany(l => l.Items).Where(i => i.State == "failed")) { i.State = "pending"; i.Message = null; }
        job.State = "running"; states.Save(s);
        Launch(s, job);
    }

    void Launch(UserSession s, ImportJob job)
    {
        // one run per import: a second sign-in's Resume leaves the running one, and its Stop button, alone
        var cts = new CancellationTokenSource();
        if (!cancels.TryAdd(job.Id, cts)) return;
        _ = Task.Run(async () =>
        {
            try { await RunAsync(s, job, cts.Token); }
            catch (OperationCanceledException) { }
            catch (Exception e)
            {
                log.LogWarning(e, "Import {File} stopped", job.File);
                job.State = "cancelled"; job.Note = e.Message; states.Save(s); Changed?.Invoke(s);   // not "running" with nothing running
            }
            finally { cancels.TryRemove(KeyValuePair.Create(job.Id, cts)); }
        });
    }

    async Task RunAsync(UserSession s, ImportJob job, CancellationToken ct)
    {
        // wait for the library to load, or "already have it" would be answered wrongly for every song
        for (var i = 0; i < 360 && (s.Loading || s.LoadedAt == default); i++) await Task.Delay(500, ct);
        var gate = new SemaphoreSlim(3);
        if (job.Replace && !job.Consolidated) { foreach (var l in job.Lists) Consolidate(s, l); job.Consolidated = true; states.Save(s); }
        // first everything the library already has, so playlists fill at once; downloads (slow) come after
        foreach (var list in job.Lists)
        {
            ct.ThrowIfCancellationRequested();
            if (Left(s, list)) continue;
            var plId = EnsurePlaylist(s, list, job.Replace);
            foreach (var item in list.Items.Where(i => i.State == "pending"))
            {
                var have = Have(s, item);
                if (have is null) continue;
                s.AddToPlaylist(plId, have); item.State = "owned";
            }
            Touch(s, job);
        }
        await FlushAsync(s, job);
        foreach (var list in job.Lists)
        {
            ct.ThrowIfCancellationRequested();
            var tasks = new List<Task>();
            foreach (var item in list.Items.Where(i => i.State == "pending").ToList())
            {
                await gate.WaitAsync(ct);
                tasks.Add(Task.Run(async () =>
                {
                    try { await HandleAsync(s, job, list, item, ct); }
                    catch (OperationCanceledException) { }
                    catch (Exception e) { item.State = "failed"; item.Message = e.Message; }
                    finally { gate.Release(); }
                }, ct));
            }
            await Task.WhenAll(tasks);
            await FlushAsync(s, job);
        }
        if (ct.IsCancellationRequested) return;
        // the first time it finishes, the playlist takes the source's order and repeats (the downloads were added as they came in, at the end)
        if (!job.Mirrored) { foreach (var list in job.Lists) Heal(s, list); job.Mirrored = true; job.Healed = true; }
        await FlushAsync(s, job);
        job.Note = job.Failed == 0 ? null : $"{job.Failed} song{(job.Failed == 1 ? "" : "s")} couldn't be found";
        job.State = "done";
        activity.Add("import", s.DisplayName, $"Import finished: {job.File}, {job.Total - job.Failed} of {job.Total} songs");
        _ = notify.NotifyAsync("imports", "Imports finished", $"{job.File}: {job.Total - job.Failed} of {job.Total} songs ({s.DisplayName})", job.Failed == 0 ? 3 : 4, job.Failed == 0 ? "white_check_mark" : "warning");
        states.Save(s); Changed?.Invoke(s);
        s.Tell(new(DoneWords(FileEnd.Replace(job.File, ""), job.Total - job.Failed, job.Total), "check"));   // (wherever the person is by now: only the Import page showed it)
    }
    static readonly System.Text.RegularExpressions.Regex FileEnd = new(@"\.(xml|m3u8?|csv|txt|json|zip|xspf|pls)$", System.Text.RegularExpressions.RegexOptions.IgnoreCase);
    /// <summary>What the open pages say when an import finished, short enough for the chip and the bar's second line.</summary>
    public static string DoneWords(string name, int got, int of)
    {
        var count = got == of ? $"{of} song{(of == 1 ? "" : "s")}" : $"{got} of {of} songs";
        var full = $"Imported “{name}”: {count}";
        return name.Length > 0 && full.Length <= 80 ? full : $"Your import is ready: {count}";
    }

    async Task HandleAsync(UserSession s, ImportJob job, ImportList list, ImportItem item, CancellationToken ct)
    {
        if (Left(s, list)) { item.State = "failed"; item.Message = "Its playlist was deleted"; Touch(s, job); return; }
        var plId = EnsurePlaylist(s, list, job.Replace);
        var have = Have(s, item);
        if (have is not null) { s.AddToPlaylist(plId, have); item.State = "owned"; Touch(s, job); return; }
        if (!downloads.Allowed) { item.State = "failed"; item.Message = DownloadManager.OffMessage; Touch(s, job); return; }
        // matched, but not fetched for an account the server does not let download whole lists
        if (!downloads.MayBulk(s)) { item.State = "failed"; item.Message = "Not in your library. Getting songs you don't have is for accounts the server lets download"; Touch(s, job); return; }
        if (!s.Services.Any) { item.State = "failed"; item.Message = "Downloads aren't set up"; Touch(s, job); return; }
        // out of room: hold everything until there is some, instead of failing the rest of the file
        while (!guard.Ok(s))
        {
            job.State = "waiting"; job.Note = "Waiting for free space on the music storage"; Touch(s, job);
            await Task.Delay(TimeSpan.FromMinutes(5), ct);
        }
        if (job.State == "waiting") { job.State = "running"; job.Note = null; }
        // a playlist file is filled in the background: Hi-Res where it exists (smart downloads), the quick way where it does not
        var r = await downloads.FetchAsync(s, "Import", item.Artist, item.Title, item.Album, null, 0, ct, DownloadMode.HiRes);
        if (r.Ok && r.Tracks.Count > 0) foreach (var t in r.Tracks) s.AddToPlaylist(plId, t);
        (item.State, item.Message) = StateAfter(r);
        Touch(s, job);
    }

    /// <summary>The library's copy of an import's song: by title and artist, the import's loose match, then the same song under a longer or shorter title.</summary>
    /// <summary>A clip is not the song (a shop's 30 s preview filed as Scatman; owner, 6 Nov).</summary>
    static bool Clip(Track t) => t.DurationMs is > 0 and < 45_000;

    /// <summary>Every copy in the library of an import's song (by title and artist, the import's loose match, the same song under a longer or shorter title).</summary>
    static IEnumerable<Track> Copies(UserSession s, ImportItem item) =>
        new[] { s.Library.Find(item.Title, item.Artist), s.Library.FindLoose(item.Title, item.Artist) }.OfType<Track>()
            .Concat(s.Library.Songs.Where(x => Matching.SameSongLoosely(item.Title, item.Artist, x))).DistinctBy(t => t.Path);

    /// <summary>The person deleted the playlist this list made (and has none by its name): it stays deleted. The sweep used to make it again, songs and all.</summary>
    static bool Left(UserSession s, ImportList list) => list.PlaylistId is { } id && s.PlaylistDeleted(id)
        && !s.Playlists.Any(p => p.Name.Equals(UserSession.CleanName(list.Name), StringComparison.OrdinalIgnoreCase));

    static Track? Have(UserSession s, ImportItem item) => Copies(s, item).FirstOrDefault(t => !Clip(t));

    /// <summary>
    /// The sweep of a finished import: its songs that are no longer in the library (moved, swapped, deleted) or are there only as a clip go back in the
    /// queue, and the clips are named so they can be taken out (owner, 6 Nov: "…").
    /// </summary>
    public static (List<ImportItem> Again, List<Track> Clips) Sweep(UserSession s, ImportList list)
    {
        var again = new List<ImportItem>(); var clips = new List<Track>();
        if (Left(s, list)) return (again, clips);
        // asked for from Lidarr, and here now: it goes in the playlist
        again.AddRange(list.Items.Where(i => i.State == "requested" && Have(s, i) is not null));
        foreach (var item in list.Items.Where(i => i.State is "owned" or "done"))
        {
            if (Have(s, item) is not null) continue;
            again.Add(item);
            clips.AddRange(Copies(s, item).Where(Clip));
        }
        return (again, clips.DistinctBy(t => t.Path).ToList());
    }

    /// <summary>
    /// After sign-in and every 6 hours: every finished import is swept. Its clips leave its playlist and, when FLACie downloaded them (the download log has
    /// the file), leave the library too; its missing songs are fetched again.
    /// </summary>
    public async Task SweepAsync(UserSession s, Func<string, Task>? retire = null)
    {
        for (var i = 0; i < 360 && (s.Loading || s.LoadedAt == default); i++) await Task.Delay(500);
        if (s.Library.Songs.Count == 0 || !downloads.MayBulk(s)) return;
        foreach (var job in states.For(s).Imports.Where(j => j.State == "done").ToList())
        {
            var again = 0;
            foreach (var list in job.Lists)
            {
                var (items, clips) = Sweep(s, list);
                foreach (var c in clips)
                {
                    if (list.PlaylistId is { } pl) s.RemoveFromPlaylist(pl, c);
                    if (retire is not null && c.FilePath is { Length: > 0 } f) try { await retire(f); } catch (Exception e) { log.LogWarning(e, "Moving a clip out of the library failed"); }
                }
                foreach (var item in items) { item.State = "pending"; item.Message = null; again++; }
            }
            if (again == 0) continue;
            log.LogInformation("Imports: {Count} songs of {File} fetched again (missing or only a clip)", again, job.File);
            job.State = "running"; job.Note = null;
            states.Save(s);
            Launch(s, job);
        }
    }

    /// <summary>What a song of an import becomes after its fetch. A fetch that was cancelled (FLACie Web restarting, a deploy) goes back in the queue
    /// and the import picks it up again: it was kept as failed, and the owner's playlist lost 3 songs to deploys (5 Nov).</summary>
    public static (string State, string? Message) StateAfter(DownloadManager.DownloadResult r) =>
        r.Ok && r.Tracks.Count > 0 ? ("done", null)
        : r.Ok ? ("requested", "Requested from Lidarr; it appears after the next scan")
        : r.Message == "Cancelled" ? ("pending", null)
        : ("failed", r.Message);

    readonly ConcurrentDictionary<string, object> listLocks = new();
    static readonly System.Text.RegularExpressions.Regex QualityTag = new(@"\s*\((f?lac|alac|mp3|aac|wav|ogg|opus)\)\s*$",System.Text.RegularExpressions.RegexOptions.IgnoreCase);
    static string Base(string n) => QualityTag.Replace(n, "").Trim().ToLowerInvariant();

    /// <summary>Replace mode, once per playlist: every account playlist with this name (a quality tag such as "(LAC)" ignored) is one and the same list.
    /// The one that is also a Jellyfin playlist (else the first) is kept, renamed to the file's name and emptied; the others are removed; the file's songs
    /// go back in. Items are reset so songs already in the library are simply added again.</summary>
    void Consolidate(UserSession s, ImportList list)
    {
        lock (listLocks.GetOrAdd(s.Id, _ => new object()))
        {
            var group = s.Playlists.Where(p => Base(p.Name) == Base(list.Name)).ToList();
            if (group.Count == 0) return;
            var keep = group.FirstOrDefault(p => p.JellyfinId is not null) ?? group.First();
            foreach (var p in group.Where(p => p.Id != keep.Id)) s.DeletePlaylist(p.Id);
            if (keep.Name != UserSession.CleanName(list.Name)) s.RenamePlaylist(keep.Id, UserSession.CleanName(list.Name));
            s.ReplacePlaylistTracks(keep.Id, []);
            list.PlaylistId = keep.Id;
            foreach (var i in list.Items) { i.State = "pending"; i.Message = null; }
        }
    }

    string EnsurePlaylist(UserSession s, ImportList list, bool replace)
    {
        lock (listLocks.GetOrAdd(s.Id, _ => new object()))
        {
            if (list.PlaylistId is { } id && s.Playlists.Any(p => p.Id == id)) return id;
            var name = UserSession.CleanName(list.Name);
            var existing = s.Playlists.FirstOrDefault(p => p.Name.Equals(name, StringComparison.OrdinalIgnoreCase));
            if (existing is null && replace)
            {
                // "2026" in the account and "2026(LAC)" in the file are the same playlist: it takes the file's songs, and the name without the tag
                existing = s.Playlists.FirstOrDefault(p => Base(p.Name) == Base(list.Name));
                if (existing is not null) s.RenamePlaylist(existing.Id, name);
            }
            if (existing is not null && replace) s.ReplacePlaylistTracks(existing.Id, []);
            list.PlaylistId = (existing ?? s.CreatePlaylist(name)).Id;
            return list.PlaylistId;
        }
    }

    long lastSave, lastProfileSave;
    void Touch(UserSession s, ImportJob job)
    {
        Changed?.Invoke(s);
        if (Environment.TickCount64 - lastSave > 3_000) { lastSave = Environment.TickCount64; states.Save(s); }
        // the account itself is saved every half minute while songs arrive, so a restart never loses a playlist's progress
        if (Environment.TickCount64 - lastProfileSave > 30_000) { lastProfileSave = Environment.TickCount64; _ = Task.Run(async () => { try { await s.SaveAsync(jf); } catch (Exception) { } }); }
    }

    async Task FlushAsync(UserSession s, ImportJob job)
    {
        states.Save(s);
        try { await s.SaveAsync(jf); } catch (Exception e) { log.LogWarning(e, "Saving the profile after an import step failed"); }
    }
}

/// <summary>
/// The import sweep (owner, 6 Nov): every signed-in account's finished imports are checked a few minutes after the server starts and then every 6
/// hours; songs gone from the library or there only as a clip are fetched again (ImportManager.SweepAsync). A clip leaves the library only when the
/// download log says FLACie filed it.
/// </summary>
public sealed class ImportSweepService(SessionStore sessions, ImportManager imports, DownloadLog downloads, IHttpClientFactory hf, ILogger<ImportSweepService> log) : BackgroundService
{
    public static readonly TimeSpan Every = TimeSpan.FromHours(6);
    readonly Dictionary<string, DateTime> swept = [];

    protected override async Task ExecuteAsync(CancellationToken stop)
    {
        try
        {
            await Task.Delay(TimeSpan.FromMinutes(3), stop);
            while (!stop.IsCancellationRequested)
            {
                foreach (var s in sessions.Active.Where(s => !s.Loading).ToList())
                {
                    if (swept.TryGetValue(s.Id, out var at) && DateTime.UtcNow - at < Every) continue;
                    swept[s.Id] = DateTime.UtcNow;
                    try { await imports.SweepAsync(s, f => Retire(s, f)); }
                    catch (Exception e) when (e is not OperationCanceledException) { log.LogWarning(e, "Import sweep failed"); }
                }
                await Task.Delay(TimeSpan.FromMinutes(15), stop);
            }
        }
        catch (OperationCanceledException) { }
    }

    /// <summary>A clip FLACie filed (the download log has it) moved out of the library by the file mover; anything else is left where it is.</summary>
    async Task Retire(UserSession s, string filePath)
    {
        if (downloads.FindByFile(filePath) is not { File: { Length: > 0 } rel } || s.Services.FileMoverUrl.Length == 0) return;
        if (await new FileMoverClient(hf.CreateClient("downloads"), s.Services.FileMoverUrl, s.Services.FileMoverKey).RetireAsync(rel))
            log.LogInformation("Imports: moved the clip {File} out of the library", rel);
    }
}
