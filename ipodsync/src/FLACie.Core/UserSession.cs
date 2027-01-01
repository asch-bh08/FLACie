using System.Text.Json.Nodes;

namespace FLACie.Core;

/// <summary>A playlist from the shared profile; entries keep path + title + artist so another device can find its own copy.</summary>
public sealed record PlaylistEntry(string Path, string Title, string Artist);
/// <param name="Public">Open to everyone on the server (owner, 17 Dec, 1y5): the playlists from before are, new ones start private.</param>
/// <param name="With">The Jellyfin user ids it is shared with, one by one (2d1).</param>
public sealed record Playlist(string Id, string Name, long Modified, string? JellyfinId, List<PlaylistEntry> Entries, bool Public = true, IReadOnlyList<string>? With = null)
{
    public IReadOnlyList<string> With { get; init; } = With ?? [];
    /// <summary>The song is in it already (4d7: Add to playlist ticks it, as on the phone). By file, or the same title and artist from another file.</summary>
    public bool Has(Track t) => Entries.Any(e => e.Path == t.Path || (string.Equals(e.Title, t.Title, StringComparison.OrdinalIgnoreCase) && string.Equals(e.Artist, t.Artist, StringComparison.OrdinalIgnoreCase)));
}

/// <summary>
/// One signed-in user: the account they signed in with (Jellyfin or NAS), the other account if the profile has it, the
/// profile itself (services, playlists, favourites; the Android app's format, so every device shares it) and the merged
/// library. The profile is read from every account the user has (newest copy wins) and written back to all of them.
/// </summary>
public sealed partial class UserSession
{
    public string Kind { get; }
    /// <summary>A stable key for this account on this server (the server keeps its own per-account files under it).</summary>
    public string Id { get; init; } = "";
    public JellyfinAccount? Jellyfin { get; private set; }
    public NasAccount? Nas { get; private set; }
    public JsonObject Profile { get; private set; } = NewProfile();
    public Library Library { get; private set; } = Library.Empty;
    public string? Problem { get; private set; }
    public bool Loading { get; private set; }
    /// <summary>Loading with nothing to show yet. A refresh of a saved library can take minutes, and everything in it can be used meanwhile (owner, 17 Dec, 1w8:
    /// the Live stations row was missing from Radio for as long as Jellyfin was being checked).</summary>
    public bool FirstLoad => Loading && Library.Songs.Count == 0;
    /// <summary>Jellyfin refused this session's sign-in (its token was dropped, e.g. by a sign-in elsewhere): open pages say "sign in again" instead of loading forever.</summary>
    public bool SignInRefused { get; private set; }
    public void MarkSignInRefused() { SignInRefused = true; Changed?.Invoke(); }
    /// <summary>Jellyfin has answered 401 to this session's token.</summary>
    public bool TokenDoubted { get; set; }
    /// <summary>A private session (owner, 17 Dec, 2c4): while on, what plays is kept out of the listening history and what FLACie learns from it. It ends
    /// when turned off, or by itself after six hours, so it is never forgotten on. Kept beside the saved library: a restarted server ended it unsaid (3v2, 22 Dec).</summary>
    public DateTime? PrivateUntil
    {
        get
        {
            if (!privateRead) { privateRead = true; try { if (PrivateFile is { } f && File.Exists(f) && long.TryParse(SafeFile.Again(() => File.ReadAllText(f)), out var ticks)) privateUntil = new DateTime(ticks, DateTimeKind.Utc); } catch (Exception) { } }
            return privateUntil;
        }
    }
    DateTime? privateUntil; bool privateRead;
    string? PrivateFile => CachePath is { } c ? Path.Combine(Path.GetDirectoryName(c)!, Id + ".private") : null;
    public void GoPrivate(bool on, DateTime? nowUtc = null)
    {
        privateRead = true; privateUntil = on ? (nowUtc ?? DateTime.UtcNow).AddHours(6) : null;
        try
        {
            if (PrivateFile is { } f)
            {
                if (privateUntil is { } until) { Directory.CreateDirectory(Path.GetDirectoryName(f)!); SafeFile.Write(f, until.Ticks.ToString()); }
                else File.Delete(f);
            }
        }
        catch (Exception) { }   // a full disk: it is on until the server restarts
        Changed?.Invoke();
    }
    public bool IsPrivate(DateTime? nowUtc = null) => PrivateUntil is { } until && (nowUtc ?? DateTime.UtcNow) < until;
    /// <summary>What Jellyfin counts this user has played (all apps), for the Quick picks. Empty for a NAS-only sign-in or until it has been read.</summary>
    public IReadOnlyList<JfPlay> PlayStats { get; private set; } = [];
    public DateTime PlayStatsAt { get; private set; }
    /// <summary>Reads the play counts again unless they are less than [maxAge] old. Never throws: the Quick picks just go without.</summary>
    public async Task RefreshPlayStatsAsync(JellyfinClient jf, TimeSpan maxAge, CancellationToken ct = default)
    {
        if (Jellyfin is not { } a || DateTime.UtcNow - PlayStatsAt < maxAge) return;
        PlayStatsAt = DateTime.UtcNow;   // set first, so a slow or failing read is not started again by every page
        using var prio = JellyfinGate.Use(GatePriority.Background);   // the Quick picks can wait for a quiet moment
        try { PlayStats = await jf.PlayStatsAsync(a, ct); Changed?.Invoke(); } catch (Exception) { }
    }
    public DateTime LoadedAt { get; private set; }
    public event Action? Changed;
    /// <summary>Jellyfin songs another device sent that the loaded library doesn't list; they can still be streamed.</summary>
    public System.Collections.Concurrent.ConcurrentDictionary<string, Track> Extra { get; } = new();
    public Track? FindByPath(string path)
    {
        for (var i = 0; i < 4 && moved.TryGetValue(path, out var now); i++) { if (Library.ByPath(now.Path) is null && Extra.GetValueOrDefault(now.Path) is null && !moved.ContainsKey(now.Path)) return now; path = now.Path; }
        return Library.ByPath(path) ?? Extra.GetValueOrDefault(path) ?? NewCopyOf(path);
    }
    // songs Jellyfin said are gone although this library still lists them, and where it has them now (4x1): asked once, then known
    readonly System.Collections.Concurrent.ConcurrentDictionary<string, Track> moved = new();
    public void Moved(string from, Track now) { if (from != now.Path) { moved.TryRemove(now.Path, out _); moved[from] = now; } }

    // songs that left the library, by path: a file swapped for a better one comes back from Jellyfin under another id, while queues and open pages still
    // hold the old one (28 Dec, 4w9: a press on such a song found nothing)
    readonly System.Collections.Concurrent.ConcurrentDictionary<string, Track> went = new();
    Track? NewCopyOf(string path)
    {
        if (!went.TryGetValue(path, out var old)) return null;
        return SameSong(old, Library.All);
    }
    /// <summary>The same recording as [old] among [songs]: title, artist and length; the one on the same album when there are more.</summary>
    public static Track? SameSong(Track old, IEnumerable<Track> songs)
    {
        var key = Matching.MatchKey(old);
        return songs.Where(t => t.Source == TrackSource.Jellyfin && t.Path != old.Path && Math.Abs(t.DurationMs - old.DurationMs) <= 3000 && Matching.MatchKey(t) == key)
            .OrderByDescending(t => string.Equals(t.Album, old.Album, StringComparison.OrdinalIgnoreCase)).FirstOrDefault();
    }
    readonly SemaphoreSlim gate = new(1, 1);

    public UserSession(string kind, JellyfinAccount? jellyfin, NasAccount? nas) { Kind = kind; Jellyfin = jellyfin; Nas = nas; }

    public string DisplayName => Kind == "nas" && Nas is { } n ? $"{(n.User.Length == 0 ? "guest" : n.User)} on {n.Host}" : Jellyfin?.UserName ?? "";

    static JsonObject NewProfile() => new() { ["v"] = 2, ["updated"] = 0L, ["services"] = new JsonObject(), ["favorites"] = new JsonArray(), ["playlists"] = new JsonArray(), ["deleted"] = new JsonArray(), ["hidden"] = new JsonArray() };

    // ---- load ----
    /// <summary>Where this account's last library is kept (set by the server), so a restart shows it at once while the fresh one loads.</summary>
    public string? CachePath { get; set; }

    /// <summary>The libraries of the other accounts signed in on this server (set by the server): a song they have too is kept in memory once.</summary>
    public Func<IEnumerable<Library>>? OtherLibraries { get; set; }
    IReadOnlyList<Library> Others => [Library, .. OtherLibraries?.Invoke() ?? []];

    void LoadCache()
    {
        if (CachePath is null || Library.Songs.Count > 0 || !File.Exists(CachePath)) return;
        try
        {
            List<Track>? list; using (var f = File.OpenRead(CachePath)) list = System.Text.Json.JsonSerializer.Deserialize<List<Track>>(f);
            if (list is { Count: > 0 }) { IReadOnlyList<Track> right = CoverVetting.Vet(list); right = DownloadCovers.Current?.Apply(right) ?? right; list = Library.Share([.. right], Others); Rebuild(_ => new Library(list)); Changed?.Invoke(); }
        }
        catch (Exception) { }
    }

    void SaveCache()
    {
        if (CachePath is null || Library.Songs.Count == 0) return;
        try
        {
            Directory.CreateDirectory(Path.GetDirectoryName(CachePath)!);
            var tmp = CachePath + ".tmp";
            using (var f = File.Create(tmp)) System.Text.Json.JsonSerializer.Serialize(f, Library.All.Where(t => t.Source != TrackSource.Cloud));
            File.Move(tmp, CachePath, true);
            // the cursor and the set of Jellyfin ids it covers travel with the library: after a restart only what changed since is asked for
            if (SyncCursor is { } cur && CursorFile is { } cfile) SafeFile.Write(cfile, cur);
            if (knownIds is { } ids && IdsFile is { } ifile) { File.WriteAllLines(ifile + ".tmp", ids); File.Move(ifile + ".tmp", ifile, true); }
        }
        catch (Exception) { }
    }

    /// <summary>The Jellyfin id of every song seen in the listings and deltas so far (before the library merged duplicates away), normalised. Lets a restart tell what Jellyfin
    /// removed without listing every song again. Null when not known (an older cache): the next sync lists everything once.</summary>
    HashSet<string>? knownIds;
    string? IdsFile => CachePath is null ? null : CachePath + ".ids";
    public int KnownSongCount => knownIds?.Count ?? 0;

    /// <summary>Drops the saved library, cursor and id list (the Clear cache button): the next start lists everything again.</summary>
    public void ForgetCache()
    {
        foreach (var f in new[] { CachePath, CursorFile, IdsFile }) try { if (f is not null && File.Exists(f)) File.Delete(f); } catch (Exception) { }
    }


    /// <summary>How long a page shows its loading cards alone. After that it shows what there is and says what it waits for (3w6: Home stood on
    /// "Loading your music" for as long as Jellyfin gave no answer, a minute for each question).</summary>
    public static int SlowAfterMs = 10_000;
    public const string SlowMessage = "Jellyfin is taking a long time to answer. FLACie is still trying.";
    /// <summary>True while a load goes on that has not brought the profile or the first songs in <see cref="SlowAfterMs"/>.</summary>
    public bool Overdue { get; private set; }
    void InTime(string? problem) { if (!Overdue && Problem != SlowMessage) return; Overdue = false; if (Problem == SlowMessage) Problem = problem; }

    public async Task LoadAsync(JellyfinClient jf, CancellationToken ct = default)
    {
        await gate.WaitAsync(ct);
        Loading = true; LoadCache(); Changed?.Invoke();
        using var over = new CancellationTokenSource();
        _ = Task.Delay(SlowAfterMs, over.Token).ContinueWith(_ =>
        {
            if (over.IsCancellationRequested || (ProfileLoaded && Library.Songs.Count > 0)) return;
            Overdue = true; Problem ??= SlowMessage; Changed?.Invoke();
        }, CancellationToken.None, TaskContinuationOptions.OnlyOnRanToCompletion, TaskScheduler.Default);
        // with a saved library to show, the refresh is background work; with nothing to show yet, the person is waiting for it
        using var prio = JellyfinGate.Use(Library.Songs.Count > 0 ? GatePriority.Background : GatePriority.Visible);
        try
        {
            // newest profile copy from every account this user has
            JsonObject? own = null, nasCopy = null; var profileOk = true; string? profileProblem = null;
            // (a profile not read yet is what the person waits for, also with songs known: as background work it waited for as long as anybody streamed, 24 Dec)
            if (Jellyfin is { } a) try { using var first = JellyfinGate.Use(ProfileLoaded ? JellyfinGate.Current : GatePriority.Visible); own = await jf.PullProfileAsync(a, ct); } catch (UnauthorizedAccessException) when (Kind == "nas") { Jellyfin = null; } catch (Exception e) when (e is not UnauthorizedAccessException) { profileOk = false; profileProblem = "Couldn't load your profile: " + e.Message; }
            if (Nas is { } n) try { if (NasClient.ReadText(n, n.ProfilePath) is { } s && JsonNode.Parse(s) is JsonObject p) nasCopy = p; } catch (Exception) when (Kind == "jellyfin") { }
            if (ChooseProfile(own, nasCopy, Jellyfin?.UserId) is { } chosen) Profile = chosen;
            // until the profile has really been read, nothing is saved back (an empty one would wipe the real one)
            if (own is not null) lock (listLock) { atAccount = ListsOf(own); looksAtAccount = LooksOf(own); }
            if (own is not null) TellHeld(own);
            if (profileOk) { ProfileLoaded = true; profileSeen = Profile["updated"]?.GetValue<long>() ?? 0; ProfileRev++; Changed?.Invoke(); }
            // (songs known from last time and the profile read: nothing is waited for any more. The refresh is background work, held for as long as anybody
            // streams, and the page went on saying that the server is slow all that time: 24 Dec)
            if (ProfileLoaded && Library.Songs.Count > 0 && (Overdue || Problem == SlowMessage)) { InTime(profileProblem); Changed?.Invoke(); }
            // others' playlists shared with this account: background, never in the way of the library (owner, 18 Dec, 2g2)
            var lists = Jellyfin is { } sa ? Task.Run(() => ReadServerListsAsync(jf, sa, CancellationToken.None)) : null;
            // (asked beside the library, not before it: each question may take a minute when Jellyfin hangs)
            var admin = Jellyfin is { } adm ? AdminAsync(adm) : Task.CompletedTask;
            async Task AdminAsync(JellyfinAccount adm)
            {
                if (await CheckAdminAsync(jf, adm, ct)) return;
                // Jellyfin did not answer (just after a restart it often can't): asked again a few times, instead of counting an administrator as not one for
                // the whole session (the owner lost the Alexa settings that way after a deploy)
                _ = Task.Run(async () => { foreach (var wait in new[] { 5, 20, 60 }) { await Task.Delay(TimeSpan.FromSeconds(wait)); if (await CheckAdminAsync(jf, adm, CancellationToken.None)) { Changed?.Invoke(); return; } } });
            }

            // the other account comes back from the profile: a NAS sign-in gets the Jellyfin account and vice versa
            if (Jellyfin is null && Profile["account"] is JsonObject acc && acc["token"]?.GetValue<string>() is { Length: > 0 } tok)
                Jellyfin = new JellyfinAccount(acc["server"]!.GetValue<string>(), acc["userId"]!.GetValue<string>(), acc["user"]?.GetValue<string>() ?? "", tok);
            if (Nas is null && Profile["services"]?["nas"] is JsonObject ns && ns["host"]?.GetValue<string>() is { Length: > 0 } host)
                Nas = new NasAccount(host, S(ns, "share"), S(ns, "folder"), S(ns, "user"), S(ns, "pass"), S(ns, "domain"));

            List<Track> jfTracks = [], nasTracks = []; bool jfFailed = false, nasFailed = false;
            if (Problem != SlowMessage || profileProblem is not null) Problem = profileProblem;   // (still waiting for the songs: it goes on saying so)
            if (Jellyfin is { } ja)
                try
                {
                    // a first sync (nothing saved from last time) shows songs as the pages arrive; a refresh waits and swaps in the whole list
                    var firstSync = Library.Songs.Count == 0; var published = 0;
                    // a refresh is background work (held while a song is being served or Jellyfin is slow). A first listing is what the person is looking at: held,
                    // Home stayed without songs for as long as anybody on the server was listening (3w6)
                    using var listingPrio = JellyfinGate.Use(firstSync ? GatePriority.Visible : GatePriority.Background);
                    // a library kept from last time with a cursor: ask only for what changed since, and trust it when the ids still add up to Jellyfin's count
                    var merged = firstSync ? null : await TryDeltaAsync(jf, ja, ct);
                    if (merged is not null) jfTracks = merged;
                    else
                    {
                        var listing = await jf.ListAudioAsync(ja, null, ct, firstSync ? partial =>
                        {
                            if (partial.Count <= published) return;
                            published = partial.Count; Rebuild(_ => Library.Merge(partial, [])); InTime(profileProblem); Changed?.Invoke();
                        } : null, FactsSink);
                        jfTracks = listing.Tracks; SyncCursor = listing.MaxSaved;
                        knownIds = listing.Tracks.Select(t => Norm(t.JellyfinId)).Where(s => s.Length > 0).ToHashSet();
                    }
                }
                catch (UnauthorizedAccessException) { if (Kind == "nas") Jellyfin = null; else throw; }
                catch (Exception e) { Problem = $"Jellyfin: {e.Message}"; jfFailed = true; }
            InTime(profileProblem);
            if (Nas is { } na)
                try { nasTracks = await Task.Run(() => NasClient.Scan(na), ct); }
                catch (Exception e) { Problem = (Problem is null ? "" : Problem + " · ") + $"NAS: {e.Message}"; nasFailed = true; }
            // a failed fetch must not replace the library kept from last time with nothing
            if (!(jfTracks.Count == 0 && nasTracks.Count == 0 && Problem is not null && Library.Songs.Count > 0)) Rebuild(old => Fresh(old, jfTracks, jfFailed, nasTracks, nasFailed, Others));
            LoadedAt = DateTime.UtcNow; SaveCache();
            // (the play counts for the Quick picks are read by the Home page when it is opened, not here: two big requests nobody may ever need)
            if (StripQualityTags()) try { await SaveAsync(jf, ct); } catch (Exception) { }
            // the account's own playlists against Jellyfin's, now that the songs are there (2d1)
            _ = Task.Run(() => LookAtListsAsync(jf, lists));
            await admin;
        }
        finally { over.Cancel(); InTime(null); Loading = false; gate.Release(); Changed?.Invoke(); }
    }

    /// <summary>The library after a load. A source that could not be read just now keeps the songs it had: with Jellyfin and the music drive both, one of them
    /// away for a minute took all its songs out of the library (and the import sweep would fetch them again as missing).</summary>
    public static Library Fresh(Library old, IReadOnlyList<Track> jellyfin, bool jellyfinFailed, IReadOnlyList<Track> nas, bool nasFailed, IReadOnlyList<Library>? others = null)
    {
        List<Track> Kept(TrackSource source) => old.All.Where(t => t.Source == source).ToList();
        return Library.Merge(jellyfinFailed ? Kept(TrackSource.Jellyfin) : jellyfin, nasFailed ? Kept(TrackSource.Nas) : nas, others);
    }

    /// <summary>Where each song's real audio facts (from the library listing) are handed to, normally the server's format index.</summary>
    public Action<Track, MediaInfo>? FactsSink { get; set; }
    /// <summary>The newest DateLastSaved seen in the Jellyfin listing: the next sync asks only for songs saved after it.</summary>
    public string? SyncCursor { get; private set; }

    string? CursorFile => CachePath is null ? null : CachePath + ".cursor";

    async Task<List<Track>?> TryDeltaAsync(JellyfinClient jf, JellyfinAccount a, CancellationToken ct)
    {
        try
        {
            SyncCursor ??= CursorFile is { } cf && File.Exists(cf) ? File.ReadAllText(cf).Trim() : null;
            knownIds ??= IdsFile is { } idf && File.Exists(idf) ? File.ReadAllLines(idf).Where(s => s.Length > 0).ToHashSet() : null;
            if (SyncCursor is not { Length: > 0 } cursor || knownIds is null) return null;   // nothing to build on (a first run, or an older cache): list everything once
            var known = knownIds;
            var l = await jf.ListAudioAsync(a, cursor, ct, null, FactsSink, id => known.Contains(id));
            var changed = new HashSet<string>(l.Tracks.Select(t => Norm(t.JellyfinId)));
            var merged = Library.All.Where(t => t.Source == TrackSource.Jellyfin && !changed.Contains(Norm(t.JellyfinId))).Concat(l.Tracks).ToList();
            var ids = new HashSet<string>(knownIds); ids.UnionWith(changed);
            // one tiny request: does Jellyfin's count still match the songs we know? If not, something was removed (or never seen): find out which (ids only)
            var total = await JellyfinSongCountAsync(jf, ct);
            if (total >= 0 && total != ids.Count)
            {
                var now = (await jf.ListAudioIdsAsync(a, ct)).Select(Norm).ToHashSet();
                if (ListingTrusted(now.Count, total, ids.Count))   // a short or empty id listing drops nothing (the 15-minute check asks again)
                {
                    if (now.Any(id => !ids.Contains(id))) return null;   // songs this library never saw: list everything again
                    ids.IntersectWith(now);
                    merged = merged.Where(t => now.Contains(Norm(t.JellyfinId))).ToList();
                }
            }
            knownIds = ids;
            if (l.MaxSaved is not null) SyncCursor = l.MaxSaved;
            return merged;
        }
        catch (UnauthorizedAccessException) { throw; }
        catch (OperationCanceledException) when (ct.IsCancellationRequested) { throw; }
        // Jellyfin refused the question itself (a cursor it cannot read): start over with a full listing
        catch (HttpRequestException h) when (h.StatusCode == System.Net.HttpStatusCode.BadRequest) { return null; }
        // Jellyfin is slow, failing or its breaker is open: keep what we have (it is background work), the next change message or the
        // 15-minute check asks again. Listing 10,000 songs again now, against a server that is struggling, is the one thing not to do.
        catch (Exception) { return Library.All.Where(t => t.Source == TrackSource.Jellyfin).ToList(); }
    }

    static string Norm(string? id) => (id ?? "").Replace("-", "").ToLowerInvariant();

    /// <summary>Folds a delta into the library: songs Jellyfin saved again replace their old record (or are added), removed ones disappear. NAS songs and downloads stay.</summary>
    public void ApplyDelta(IReadOnlyList<Track> changed, IReadOnlyCollection<string> removedIds)
    {
        var gone = removedIds.Select(Norm).ToHashSet();
        var drop = new HashSet<string>(gone.Concat(changed.Select(t => Norm(t.JellyfinId))));
        Rebuild(l =>
        {
            var jfNow = l.All.Where(t => t.Source == TrackSource.Jellyfin && !drop.Contains(Norm(t.JellyfinId))).Concat(changed).ToList();
            var nas = l.All.Where(t => t.Source == TrackSource.Nas).ToList();
            return Library.Merge(jfNow, nas, Others);
        });
        if (knownIds is { } ids) { ids.ExceptWith(gone); foreach (var t in changed) { var n = Norm(t.JellyfinId); if (n.Length > 0) ids.Add(n); } }
        Changed?.Invoke();
    }

    /// <summary>Asks Jellyfin only for what changed since the last sync (background priority), folds it in and moves the cursor on. Returns how many songs changed or went.
    /// <paramref name="removedIds"/> are songs a LibraryChanged message from Jellyfin's socket said were removed.</summary>
    public async Task<int> SyncDeltaAsync(JellyfinClient jf, IReadOnlyCollection<string>? removedIds = null, CancellationToken ct = default)
    {
        if (Jellyfin is not { } a || SyncCursor is null || Loading) return 0;
        using var prio = JellyfinGate.Use(GatePriority.Background);
        var known = knownIds;
        var listing = await jf.ListAudioAsync(a, SyncCursor, ct, null, FactsSink, known is null ? null : id => known.Contains(id));
        var gone = removedIds ?? [];
        if (listing.Tracks.Count == 0 && gone.Count == 0) return 0;
        ApplyDelta(listing.Tracks, gone);
        if (listing.MaxSaved is not null) SyncCursor = listing.MaxSaved;
        SaveCache();
        return listing.Tracks.Count + gone.Count;
    }

    /// <summary>Checks that the songs this library knows are the ones Jellyfin has: one tiny count request and a listing of ids (no streams, no pictures). The ids are
    /// listed even when the count matches: a song removed while another arrived unseen kept the count equal and the removed one listed (owner, 2 Nov).
    /// Songs Jellyfin no longer has are dropped (their number is returned). -1 when Jellyfin has songs this library never saw (the caller lists again).
    /// Nothing is dropped when the id listing is shorter than the count or empty (a glitch, a partial page): one stale song is better than a lost library.</summary>
    public async Task<int> ReconcileAsync(JellyfinClient jf, CancellationToken ct = default, int? count = null)
    {
        if (Jellyfin is not { } a || knownIds is not { } known || Loading) return 0;
        using var prio = JellyfinGate.Use(GatePriority.Background);
        // [count]: the song count the caller has just asked for (the library sync), so it isn't asked twice
        var total = count ?? await JellyfinSongCountAsync(jf, ct);
        if (total < 0) return 0;
        var now = (await jf.ListAudioIdsAsync(a, ct)).Select(Norm).ToHashSet();
        if (!ListingTrusted(now.Count, total, known.Count)) return 0;
        if (now.Any(id => !known.Contains(id))) return -1;
        var gone = known.Where(id => !now.Contains(id)).ToList();
        if (gone.Count == 0) return 0;
        ApplyDelta([], gone);
        SaveCache();
        return gone.Count;
    }

    /// <summary>Whether an id listing of <paramref name="listed"/> songs may drop songs: not empty while the library has songs, and not shorter than the
    /// <paramref name="count"/> Jellyfin gave a moment before (the phone's JellyfinSync.listingTrusted is the same rule).</summary>
    public static bool ListingTrusted(int listed, int count, int have) => !(listed == 0 && have > 0) && listed >= count;

    /// <summary>How many songs Jellyfin says the user has (one tiny request), to notice removals a socket message missed.</summary>
    public async Task<int> JellyfinSongCountAsync(JellyfinClient jf, CancellationToken ct = default)
    {
        if (Jellyfin is not { } a) return -1;
        using var prio = JellyfinGate.Use(GatePriority.Background);
        return (await jf.GetAsync(a, $"/Users/{a.UserId}/Items?IncludeItemTypes=Audio&Recursive=true&Limit=1&EnableImages=false&EnableUserData=false&Fields=", ct))?["TotalRecordCount"]?.GetValue<int>() ?? -1;
    }

    static string S(JsonObject o, string k) => o[k]?.GetValue<string>() ?? "";

    static readonly System.Text.RegularExpressions.Regex QualityTag = new(@"\s*\((f?lac|alac|mp3|aac|wav|ogg|opus)\)\s*$", System.Text.RegularExpressions.RegexOptions.IgnoreCase);
    /// <summary>A playlist name without a trailing quality tag such as "(LAC)" or "(FLAC)".</summary>
    public static string CleanName(string name) => QualityTag.Replace(name, "").Trim() is { Length: > 0 } c ? c : name;

    /// <summary>Drops the quality tag from every playlist name. True when anything was renamed.</summary>
    bool StripQualityTags()
    {
        var changed = false;
        lock (listLock)
            foreach (var o in (Profile["playlists"] as JsonArray ?? []).OfType<JsonObject>())
                if (o["n"]?.GetValue<string>() is { } n && CleanName(n) != n) { o["n"] = CleanName(n); o["m"] = Now(); changed = true; }
        return changed;
    }


    // ---- downloads ----

    readonly List<Track> downloaded = [];
    public DownloadServices Services => Helpers is { } h ? h.Check(DownloadServices.From(Profile), AdminCheck is { } admin && admin(this)) : DownloadServices.From(Profile);
    /// <summary>Set by the server at start: the admins' remembered download helpers, and who is an admin (queue 1q5)</summary>
    public static HelperHosts? Helpers { get; set; }
    public static Func<UserSession, bool>? AdminCheck { get; set; }

    /// <summary>Songs downloaded in this session play at once; a later library reload finds them again through Jellyfin or the NAS.</summary>
    public void AddDownloaded(IEnumerable<Track> tracks)
    {
        lock (downloaded) downloaded.AddRange(tracks);
        Rebuild(l => l);
        Changed?.Invoke();
    }

    /// <summary>Something finished in the background that this person should hear about in a few words (3s5): the open pages say it (<c>PlayerBar</c>).</summary>
    public event Action<News>? NewsCame;
    /// <param name="SongKey">Only told where this song (<see cref="Matching.MatchKey(Track)"/>) is playing; null for everywhere.</param>
    public sealed record News(string Text, string Icon, string? SongKey = null);
    public void Tell(News n) { try { NewsCame?.Invoke(n); } catch (Exception) { } }   // a page that is going away must not fail the work that is telling it

    /// <summary>A download's file was swapped for a better copy (the upgrade worker): the song plays from the new file at once, before Jellyfin has
    /// looked again. [oldFile] is the old path under the file mover's root; a song that was not a new download here (Jellyfin has it) is left alone.</summary>
    public void ReplaceDownloaded(string oldFile, Track now)
    {
        var tail = "/file?path=" + Uri.EscapeDataString(oldFile);
        lock (downloaded)
        {
            var i = downloaded.FindIndex(t => t.Path.EndsWith(tail, StringComparison.Ordinal));
            if (i < 0) return;
            downloaded[i] = now;
        }
        Rebuild(l => new Library(l.All.Where(t => !t.Path.EndsWith(tail, StringComparison.Ordinal)).ToList()));
        Changed?.Invoke();
    }

    // every change to the library starts from the library as it is (every file of it, the hidden second copies too: Library.All) and ends with the downloads added, one at a time: two downloads landing together (Autoplay
    // fetches several) each rebuild it, and a rebuild that began before the other's finished would otherwise throw that other song away
    readonly object rebuilding = new();
    void Rebuild(Func<Library, Library> change)
    {
        lock (rebuilding)
        {
            var before = Library;
            Library = WithDownloads(change(before));
            foreach (var t in before.All) if (t.Source == TrackSource.Jellyfin && Library.ByPath(t.Path) is null) went[t.Path] = t;
        }
    }

    Library WithDownloads(Library l)
    {
        List<Track> mine; lock (downloaded) mine = downloaded.ToList();
        if (mine.Count == 0) return l;
        var seen = l.All.Select(Matching.MergeKey).ToHashSet();
        var add = mine.Where(t => seen.Add(Matching.MergeKey(t))).ToList();
        return add.Count == 0 ? l : new Library(l.All.Concat(add).ToList());
    }
    // ---- save ----

    /// <summary>Writes the profile to every account this user has, with the accounts themselves in it.</summary>
    public bool ProfileLoaded { get; private set; }
    /// <summary>The account is an administrator of its Jellyfin server.</summary>
    public bool IsAdmin { get; private set; }
    /// <summary>Asks Jellyfin whether this account administers it; false when Jellyfin did not answer (then <see cref="IsAdmin"/> is left as it was).</summary>
    public Task<bool> CheckAdminAsync(JellyfinClient jf, CancellationToken ct) => Jellyfin is { } a ? CheckAdminAsync(jf, a, ct) : Task.FromResult(false);
    async Task<bool> CheckAdminAsync(JellyfinClient jf, JellyfinAccount a, CancellationToken ct)
    {
        try { IsAdmin = (await jf.GetAsync(a, "/Users/Me", ct))?["Policy"]?["IsAdministrator"]?.GetValue<bool>() == true; return true; }
        catch (Exception) { return false; }
    }
    /// <summary>
    /// Share my playlists (owner, 29 Nov): whether the phone's Jellyfin copies of this account's playlists are open to everyone on the server. On by
    /// default; kept in the profile's services (the phone reads the same field), so it follows the account. Favourites are never shared.
    /// </summary>
    public bool SharePlaylists
    {
        get { lock (listLock) return Profile["services"]?["shareplaylists"] is JsonValue v && v.TryGetValue<bool>(out var b) ? b : true; }
        set { lock (listLock) { var sv = Profile["services"] as JsonObject ?? new JsonObject(); sv["shareplaylists"] = value; Profile["services"] = sv; } }
    }

    /// <summary>Goes up each time the profile is read from the account (pages that show it start again).</summary>
    public int ProfileRev { get; private set; }

    public async Task SaveAsync(JellyfinClient jf, CancellationToken ct = default)
    {
        if (!ProfileLoaded) return;
        await syncing.WaitAsync(ct);
        try { await SaveNowAsync(jf, ct); } finally { syncing.Release(); }
        // the account is saved where the phones read it: any phone waiting on it is told now (owner, 3 Dec: "…")
        AccountChanged?.Invoke();
        CarrySoon(jf);
        HeartsSoon(jf);
    }
    // the account is read or written by one at a time: a read that began before a save and ended after it would take the older copy for what the account holds
    readonly SemaphoreSlim syncing = new(1, 1);

    async Task SaveNowAsync(JellyfinClient jf, CancellationToken ct, bool copies = true)
    {
        // what another device saved since is folded in first: this copy goes over the account's whole
        await FoldInAsync(jf, ct);
        if (copies) await MakeCopiesAsync(jf, ct);
        // one save at a time touches the shared profile object: an import saves from several tasks at once, and a JsonObject read from Jellyfin is initialised lazily,
        // so two threads setting a key together wrote it twice (an unreadable profile: the next sign-in failed to load the library)
        string compact, indented;
        lock (listLock)
        {
            Profile["updated"] = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(); profileSeen = Math.Max(profileSeen, Profile["updated"]!.GetValue<long>());
            Profile["v"] = 2;
            if (Jellyfin is { } a) Profile["account"] = new JsonObject { ["server"] = a.Server, ["userId"] = a.UserId, ["user"] = a.UserName, ["token"] = a.Token };
            var services = Profile["services"] as JsonObject ?? new JsonObject();
            if (Nas is { } n) services["nas"] = new JsonObject { ["host"] = n.Host, ["share"] = n.Share, ["folder"] = n.Folder, ["user"] = n.User, ["pass"] = n.Password, ["domain"] = n.Domain };
            Profile["services"] = services;
            compact = Profile.ToJsonString();
            indented = Nas is null ? "" : Profile.ToJsonString(new System.Text.Json.JsonSerializerOptions { WriteIndented = true });
        }
        Exception? failure = null;
        if (Nas is { } na) try { await Task.Run(() => NasClient.WriteText(na, na.ProfilePath, indented), ct); } catch (Exception e) { failure = e; }
        if (Jellyfin is { } ja) try { await jf.PushProfileAsync(ja, compact, ct); var saved = JsonNode.Parse(compact)!.AsObject(); lock (listLock) { atAccount = ListsOf(saved); looksAtAccount = LooksOf(saved); } TellHeld(saved); unsaved = false; } catch (Exception e) { if (!ct.IsCancellationRequested) { unsaved = true; ListsBehind = true; } failure = e; }
        if (failure is not null) throw failure;
    }

    /// <summary>The account changed and is saved (this device saved it, or another device's change was read in): a phone waiting on
    /// <c>/api/account/wait</c> is answered at once.</summary>
    public event Action? AccountChanged;
    /// <summary>Tells the phones waiting on this account that it changed (after another device's change was read in).</summary>
    public void NotifyAccountChanged() => AccountChanged?.Invoke();

    long profileSeen;
    /// <summary>The playlists as the account held them when it was last read or saved, by id: what has changed here and there since (<see cref="PlaylistSync"/>).</summary>
    Dictionary<string, JsonObject> atAccount = [];
    /// <summary>The looks turned back as the account held them then, the same way.</summary>
    string looksAtAccount = "[]";
    static string LooksOf(JsonObject profile) => (profile["oldLooks"] as JsonArray ?? []).ToJsonString();
    /// <summary>Set by the server: the account's playlists as they were just read or saved, and those the person deleted, so lists that vanish by themselves are noticed (4m7).</summary>
    public static Action<string, IEnumerable<string>, IEnumerable<string>>? ListsHeld { get; set; }
    void TellHeld(JsonObject p)
    {
        if (ListsHeld is not { } tell || Jellyfin is not { } a) return;
        try
        {
            // (somebody else's list that the phone keeps in the account goes when it is no longer shared)
            tell(a.Server + "|" + a.UserId, (p["playlists"] as JsonArray ?? []).OfType<JsonObject>().Where(o => S2(o, "jf") is not { Length: > 0 } jf || S(o, "id") != "jf" + jf).Select(o => S(o, "id")).ToList(),
                (p["deleted"] as JsonArray ?? []).Select(d => d?.GetValue<string>()).OfType<string>().ToList());
        }
        catch (Exception) { }
    }
    static Dictionary<string, JsonObject> ListsOf(JsonObject profile)
    {
        var res = new Dictionary<string, JsonObject>();
        foreach (var o in (profile["playlists"] as JsonArray ?? []).OfType<JsonObject>()) res[S(o, "id")] = o.DeepClone().AsObject();
        return res;
    }

    /// <summary>
    /// The profile to use: the newer of the account's own copy and the NAS copy. The NAS copy is a file named after the NAS login, which the family
    /// share (everyone had the same NAS connection with no username, so all wrote profile-guest.json), so with a Jellyfin account it is only taken
    /// when it says it belongs to that account. Taking the newest regardless gave hms Dad's whole profile, play history and all.
    /// </summary>
    public static JsonObject? ChooseProfile(JsonObject? own, JsonObject? nas, string? jellyfinUserId)
    {
        static string Id(string? s) => (s ?? "").Replace("-", "").ToLowerInvariant();
        // the copy's owner must be the person signing in: a Jellyfin account's own id, or (signed in with the NAS alone) no Jellyfin account at all.
        // A NAS-only sign-in took a Jellyfin account's copy, hearts and playlists included (owner, 29 Nov: "…")
        if (nas is not null && Id(nas["account"]?["userId"]?.GetValue<string>()) != Id(jellyfinUserId)) nas = null;
        if (own is null || nas is null) return own ?? nas;
        return (nas["updated"]?.GetValue<long>() ?? 0) > (own["updated"]?.GetValue<long>() ?? 0) ? nas : own;
    }

    /// <summary>
    /// Looks at the account's copy of the profile again and folds in what other devices changed since (a song added to a playlist on the phone, a favourite,
    /// a playlist made or deleted): playlists by id (<see cref="PlaylistSync"/>), deletions, favourites added. Without this the web only ever read the profile
    /// once at sign-in, never showed the phone's edits, and its next save wrote its old copy back over them. True when something changed.
    /// </summary>
    public async Task<bool> RefreshProfileAsync(JellyfinClient jf, CancellationToken ct = default)
    {
        await syncing.WaitAsync(ct);
        bool changed;
        try { changed = await FoldInAsync(jf, ct); } finally { syncing.Release(); }
        if (changed) CarrySoon(jf);
        HeartsSoon(jf);
        return changed;
    }

    /// <summary>The account answered when it was last asked for.</summary>
    bool accountRead;

    async Task<bool> FoldInAsync(JellyfinClient jf, CancellationToken ct)
    {
        if (!ProfileLoaded || Jellyfin is not { } a) return false;
        JsonObject? remote;
        accountRead = false;
        try { remote = await jf.PullProfileAsync(a, ct); } catch (Exception) { return false; }
        accountRead = true;
        var seen = remote?["updated"]?.GetValue<long>() ?? 0;
        if (remote is null || seen == 0 || seen == profileSeen) return false;   // (not "older": the other device's clock may be behind this one's)
        TellHeld(remote);
        bool changed = false, played = false;
        lock (listLock)
        {
            var mine = Profile["playlists"] as JsonArray ?? new JsonArray();
            var deleted = Profile["deleted"] as JsonArray ?? new JsonArray();
            var gone = deleted.Select(d => d?.GetValue<string>()).ToHashSet();
            foreach (var id in (remote["deleted"] as JsonArray ?? []).Select(d => d?.GetValue<string>()).OfType<string>())
            {
                if (!gone.Add(id)) continue;
                deleted.Add(id); changed = true;
                if (mine.OfType<JsonObject>().FirstOrDefault(o => S(o, "id") == id) is { } dead) mine.Remove(dead);
            }
            foreach (var rp in (remote["playlists"] as JsonArray ?? []).OfType<JsonObject>())
            {
                var id = S(rp, "id"); if (id.Length == 0 || gone.Contains(id)) continue;
                if (S2(rp, "jf") is { Length: > 0 } foreign && id == "jf" + foreign && notMine.ContainsKey(Norm(foreign))) continue;   // (somebody else's, which the phone keeps in the account: shown from Jellyfin)
                var lp = mine.OfType<JsonObject>().FirstOrDefault(o => S(o, "id") == id);
                if (lp is null) { mine.Add(JsonNode.Parse(rp.ToJsonString())); changed = true; }
                else
                {
                    if (PlaylistSync.Merge(lp, rp, atAccount.GetValueOrDefault(id))) changed = true;
                    if (S2(lp, "jf").Length == 0 && S2(rp, "jf").Length > 0) { lp["jf"] = S2(rp, "jf"); changed = true; }   // (its Jellyfin copy was made there: never a second one)
                }
            }
            atAccount = ListsOf(remote);
            // favourites: per song the latest of favouriting and removing wins, on every device (FavoriteSync)
            var before = (Profile["favorites"] as JsonArray ?? []).ToJsonString();
            var (favs, favGone) = FavoriteSync.Merge(Profile["favorites"] as JsonArray ?? [], Profile["favgone"] as JsonArray ?? [], remote["favorites"] as JsonArray ?? [], remote["favgone"] as JsonArray ?? []);
            if (favs.ToJsonString() != before) changed = true;
            Profile["playlists"] = mine; Profile["deleted"] = deleted; Profile["favorites"] = favs; Profile["favgone"] = favGone;
            // which songs were liked on both sides, FLACie and Jellyfin (4u8): the one written last; and that the copied likes are out (4u4)
            if (HeartSync.At(remote[HeartSync.Field]) > HeartSync.At(Profile[HeartSync.Field])) Profile[HeartSync.Field] = remote[HeartSync.Field]!.DeepClone();
            if (Profile[HeartSync.CleanField] is null && remote[HeartSync.CleanField] is { } clean) Profile[HeartSync.CleanField] = clean.DeepClone();
            // ratings: per song the newest choice wins
            var ratings = Profile["ratings"] as JsonArray ?? new JsonArray();
            // (found by file or by song: each held against every other cleaned millions of titles)
            var byFile = new Dictionary<string, JsonObject>(); var bySong = new Dictionary<string, JsonObject>();
            void Known(JsonObject r) { if (S(r, "p").Length > 0) byFile.TryAdd(S(r, "p"), r); bySong.TryAdd(Matching.MatchKey(S(r, "t"), S(r, "a")), r); }
            foreach (var r in ratings.OfType<JsonObject>()) Known(r);
            foreach (var rr in (remote["ratings"] as JsonArray ?? []).OfType<JsonObject>())
            {
                if ((byFile.GetValueOrDefault(S(rr, "p")) ?? bySong.GetValueOrDefault(Matching.MatchKey(S(rr, "t"), S(rr, "a")))) is not { } lr) { var add = rr.DeepClone().AsObject(); ratings.Add(add); Known(add); changed = true; }
                else if ((rr["w"]?.GetValue<long>() ?? 0) > (lr["w"]?.GetValue<long>() ?? 0)) { lr["r"] = rr["r"]?.DeepClone(); lr["w"] = rr["w"]?.DeepClone(); changed = true; }
            }
            Profile["ratings"] = ratings; own = null;
            // settings: per key the one set last wins; the next save here wrote the old ones back over them
            foreach (var (k, v) in remote["settings"] as JsonObject ?? [])
                if (v is JsonObject rs && rs["json"] is JsonValue rj && rj.TryGetValue<string>(out var json) && rs["at"] is JsonValue ra && ra.TryGetValue<long>(out var at) && at > (GetSetting(k)?.At ?? -1))
                { SetSetting(k, json, at); changed = true; }
            // the looks turned back: the account's list, as on the phone, unless a switch was set here since and is only now being saved
            if (remote["oldLooks"] is JsonArray looks && LooksOf(Profile) == looksAtAccount && LooksOf(remote) != looksAtAccount) { Profile["oldLooks"] = looks.DeepClone(); changed = true; }
            looksAtAccount = LooksOf(remote);
            // plays: both lists together, newest first, the same play once (the phone may name its file differently)
            var plays = (Profile["history"] as JsonArray ?? []).OfType<JsonObject>().ToList();
            var had = plays.Select(PlayKey).ToHashSet();
            var theirs = (remote["history"] as JsonArray ?? []).OfType<JsonObject>().Where(o => had.Add(PlayKey(o))).ToList();
            if (theirs.Count > 0)
            {
                Profile["history"] = new JsonArray(plays.Concat(theirs).OrderByDescending(PlayedAt).Take(200).Select(o => (JsonNode)o.DeepClone()).ToArray());
                played = true;
            }
        }
        profileSeen = seen;
        if (changed) ProfileRev++;
        if (changed || played) Changed?.Invoke();   // (a play alone is no news for the phone that sent it: not in the answer)
        return changed;
    }

    static long PlayedAt(JsonObject o) => o["w"] is JsonValue v && v.TryGetValue<long>(out var w) ? w : 0;
    static string PlayKey(JsonObject o) => PlayedAt(o) + "|" + (S(o, "t").Length > 0 ? Matching.MatchKey(S(o, "t"), S(o, "a")) : S(o, "p"));

    /// <summary>A music drive's login without a name: everyone who uses it has this one session, with its likes and playlists.</summary>
    public bool IsSharedGuest => Kind == "nas" && Nas is { User.Length: 0 };
    public const string GuestSaysNo = "This guest login is shared by everyone who uses it. Sign out, then sign in with your Jellyfin account.";
    /// <summary>Adds the other kind of account, so the profile is kept in both. Not to a shared guest login: everybody's likes would go into that account, and its own to everybody (4u4).</summary>
    public void AddJellyfin(JellyfinAccount a) { if (IsSharedGuest) throw new InvalidDataException(GuestSaysNo); Jellyfin = a; Changed?.Invoke(); }
    public void AddNas(NasAccount n) { Nas = n; Changed?.Invoke(); }

    // ---- small settings kept with the account (in the profile under "settings": key -> { json, at }), so they follow the person to every device ----

    /// <summary>A setting kept with the account (its JSON, and when it was set, in Unix ms); null when there is none.</summary>
    public (string Json, long At)? GetSetting(string key)
    {
        lock (listLock)
            return Profile["settings"]?[key] is JsonObject o && o["json"] is JsonValue j && j.TryGetValue<string>(out var json)
                ? (json, o["at"] is JsonValue a && a.TryGetValue<long>(out var at) ? at : 0) : null;
    }

    /// <summary>Keeps a setting with the account (saved with the profile: SaveAsync). One set earlier than the one kept is ignored.</summary>
    public void SetSetting(string key, string json, long at)
    {
        lock (listLock)
        {
            var all = Profile["settings"] as JsonObject ?? new JsonObject();
            if (all[key] is JsonObject old && old["at"] is JsonValue a && a.TryGetValue<long>(out var was) && was > at) return;
            all[key] = new JsonObject { ["json"] = json, ["at"] = at };
            Profile["settings"] = all;
        }
    }

    // ---- the first-run welcome (once per account, on any device) ----

    public bool Welcomed => Profile["welcomed"] is JsonValue v && v.TryGetValue<bool>(out var b) && b;
    /// <summary>A favourite station was added or taken off: every open part of the page redraws (the bar's heart, the Radio page).</summary>
    public void StationsChanged() => Changed?.Invoke();
    public void MarkWelcomed() { lock (listLock) Profile["welcomed"] = true; Changed?.Invoke(); }
    /// <summary>The administrator's setup guide was read (AdminGuide; owner, 30 Nov).</summary>
    public bool AdminGuided => Profile["adminGuided"] is JsonValue v && v.TryGetValue<bool>(out var b) && b;
    public void MarkAdminGuided() { lock (listLock) Profile["adminGuided"] = true; Changed?.Invoke(); }

    // ---- recent searches (in the profile, so every device sees them) ----

    public IReadOnlyList<string> RecentSearches { get { lock (listLock) return (Profile["searches"] as JsonArray ?? []).Select(x => x?.GetValue<string>() ?? "").Where(x => x.Length > 0).ToList(); } }

    /// <summary>The new looks this person turned back to the old ones (<see cref="Looks"/>), kept in the profile so the phone follows.</summary>
    public IReadOnlyList<string> OldLooks { get { lock (listLock) return (Profile["oldLooks"] as JsonArray ?? []).Select(x => x?.GetValue<string>() ?? "").Where(Looks.Known).Distinct().ToList(); } }
    public bool LookOn(string id) => !OldLooks.Contains(id);
    public void SetLook(string id, bool on)
    {
        lock (listLock)
        {
            var now = OldLooks.Where(x => x != id).ToList();
            if (!on) now.Add(id);
            Profile["oldLooks"] = new JsonArray(now.Select(x => (JsonNode)JsonValue.Create(x)!).ToArray());
        }
        Changed?.Invoke();
    }

    /// <summary>Remembers a search: newest first, each once (any case), the half-typed steps to it ("beat" before "beatles") dropped, the last ten kept.</summary>
    public void AddRecentSearch(string q)
    {
        q = q.Trim();
        if (q.Length < 2) return;
        lock (listLock)
        {
        var keep = RecentSearches.Where(x => !x.Equals(q, StringComparison.OrdinalIgnoreCase) && !q.StartsWith(x, StringComparison.OrdinalIgnoreCase)).Take(9);
        Profile["searches"] = new JsonArray(new[] { q }.Concat(keep).Select(x => (JsonNode)JsonValue.Create(x)!).ToArray());
        }
        Changed?.Invoke();
    }

    public void ClearRecentSearches() { lock (listLock) Profile["searches"] = new JsonArray(); Changed?.Invoke(); }

    // ---- favourites and playlists (in the profile) ----

    /// <summary>The liked songs, the newest like first (4u4): the lists of two devices put together were in no order. One without a time comes last, as it stood.</summary>
    public IReadOnlyList<PlaylistEntry> Favorites { get { lock (listLock) return FavoriteSync.NewestFirst((Profile["favorites"] as JsonArray ?? []).OfType<JsonObject>()).Select(Entry).ToList(); } }

    /// <summary>The favourites and stars, found by a song's path or by its title and artist. A search asks about every song it matches and a page about every
    /// row: going through the lists each time, cleaning every title again, took 4.8 s for one search with 500 ratings and 30,000 songs (3y8, 23 Dec).</summary>
    sealed class OwnSongs
    {
        public readonly JsonArray? Favs, Rates; public readonly int FavCount, RateCount;
        readonly HashSet<string> favPaths = [], favKeys = [];
        readonly Dictionary<string, (int At, int Stars)> ratePaths = [], rateKeys = [];
        public OwnSongs(JsonArray? favs, JsonArray? rates)
        {
            Favs = favs; Rates = rates; FavCount = favs?.Count ?? 0; RateCount = rates?.Count ?? 0;
            foreach (var f in (favs ?? []).OfType<JsonObject>()) { favPaths.Add(S(f, "p")); favKeys.Add(Matching.MatchKey(S(f, "t"), S(f, "a"))); }
            var at = 0;   // the newest first: of two entries for a song, the first in the list is the one meant
            foreach (var r in (rates ?? []).OfType<JsonObject>())
            {
                var x = (at++, Ratings.Clamp(r["r"]?.GetValue<int>() ?? 0));
                ratePaths.TryAdd(S(r, "p"), x); rateKeys.TryAdd(Matching.MatchKey(S(r, "t"), S(r, "a")), x);
            }
        }
        public bool Favourite(Track t) => favPaths.Contains(t.Path) || favKeys.Contains(Matching.MatchKey(t));
        public int Stars(Track t) =>
            (ratePaths.TryGetValue(t.Path, out var p), rateKeys.TryGetValue(Matching.MatchKey(t), out var k)) switch { (true, true) => p.At <= k.At ? p.Stars : k.Stars, (true, _) => p.Stars, (_, true) => k.Stars, _ => 0 };
    }
    OwnSongs? own;
    /// <summary>Made again when a list was replaced, grew or shrank; an entry changed in place sets <see cref="own"/> to null.</summary>
    OwnSongs Own
    {
        get
        {
            lock (listLock)
            {
                var (f, r) = (Profile["favorites"] as JsonArray, Profile["ratings"] as JsonArray);
                return own is { } o && ReferenceEquals(o.Favs, f) && ReferenceEquals(o.Rates, r) && o.FavCount == (f?.Count ?? 0) && o.RateCount == (r?.Count ?? 0) ? o : own = new(f, r);
            }
        }
    }

    /// <summary>How far a search lifts this person's own song among close matches (<see cref="SearchRank.MaxBoost"/>): a favourite most, a good rating some.
    /// The lists are gone through once, not once per song (<see cref="OwnSongs"/>).</summary>
    public Func<Track, int> SearchBoost()
    {
        // (the same one each time while the hearts and ratings are the same: Library.Search keeps its answers by it)
        var mine = Own; if (boost is { } b && ReferenceEquals(b.For, mine)) return b.Boost;
        Func<Track, int> now = t => (mine.Favourite(t) ? 30 : 0) + (mine.Stars(t) >= 4 ? 10 : 0);
        boost = new(mine, now); return now;
    }
    sealed record BoostOf(object For, Func<Track, int> Boost);
    volatile BoostOf? boost;
    /// <summary>This person's own song for search's Top result: a favourite, rated well, or played (the phone also counts one kept offline).</summary>
    public bool IsOwnSong(Track t) => SearchBoost()(t) > 0 || (t.JellyfinId is { } id && PlayStats.Any(p => p.Plays > 0 && string.Equals(p.Id, id, StringComparison.OrdinalIgnoreCase)));
    public bool IsFavorite(Track t) => Own.Favourite(t);

    public void ToggleFavorite(Track t)
    {
        lock (listLock)
        {
            var arr = Profile["favorites"] as JsonArray ?? new JsonArray();
            var hit = arr.OfType<JsonObject>().FirstOrDefault(f => S(f, "p") == t.Path || Matching.MatchKey(S(f, "t"), S(f, "a")) == Matching.MatchKey(t));
            if (hit is not null) { arr.Remove(hit); Removed(hit); }
            else
            {
                // later than its last removal, also when both fell in one thousandth of a second or the other device's clock runs ahead: or the merge takes it away again
                var goneAt = (Profile["favgone"] as JsonArray ?? []).OfType<JsonObject>().Where(g => S(g, "p") == t.Path || Matching.MatchKey(S(g, "t"), S(g, "a")) == Matching.MatchKey(t)).Select(FavoriteSync.LikedAt).DefaultIfEmpty(0).Max();
                // (and later than the like just before it, so two of one moment keep their order)
                var now = Now(); var last = arr.OfType<JsonObject>().Select(FavoriteSync.LikedAt).Where(w => w < now + 1_000).DefaultIfEmpty(0).Max();
                var e = EntryJson(t); e["w"] = Math.Max(Math.Max(now, last + 1), goneAt + 1); arr.Insert(0, e);
            }
            Profile["favorites"] = arr; own = null;
        }
        Changed?.Invoke();
    }

    /// <summary>A favourite taken away, kept with its time so other devices take it away too (FavoriteSync) instead of bringing it back.</summary>
    void Removed(JsonObject fav)
    {
        var gone = Profile["favgone"] as JsonArray ?? new JsonArray();
        gone.Insert(0, new JsonObject { ["p"] = S(fav, "p"), ["t"] = S(fav, "t"), ["a"] = S(fav, "a"), ["w"] = Math.Max(Now(), FavoriteSync.LikedAt(fav) + 1) });
        while (gone.Count > FavoriteSync.KeepRemovals) gone.RemoveAt(gone.Count - 1);
        Profile["favgone"] = gone;
    }

    /// <summary>Takes away every favourite (each recorded as removed, so other devices follow); the list comes back for Undo.</summary>
    public IReadOnlyList<PlaylistEntry> ClearFavorites()
    {
        List<PlaylistEntry> was;
        lock (listLock)
        {
            var arr = Profile["favorites"] as JsonArray ?? new JsonArray();
            was = FavoriteSync.NewestFirst(arr.OfType<JsonObject>()).Select(Entry).ToList();
            foreach (var f in arr.OfType<JsonObject>().ToList()) Removed(f);
            Profile["favorites"] = new JsonArray();
        }
        Changed?.Invoke();
        return was;
    }

    /// <summary>Undo for <see cref="ClearFavorites"/>: the same songs favourited again, in the same order.</summary>
    public void RestoreFavorites(IEnumerable<PlaylistEntry> entries)
    {
        lock (listLock)
        {
            var all = entries.ToList(); var now = Now();
            // (a moment each, so every device shows them in that order)
            Profile["favorites"] = new JsonArray(all.Select((e, i) => (JsonNode)new JsonObject { ["p"] = e.Path, ["t"] = e.Title, ["a"] = e.Artist, ["w"] = now + all.Count - i }).ToArray());
            own = null;
        }
        Changed?.Invoke();
    }

    // ---- star ratings (in the profile: 1 to 5, kept with the song's path and title so they follow it across sources) ----

    JsonObject? RatingEntry(Track t) => (Profile["ratings"] as JsonArray ?? []).OfType<JsonObject>().FirstOrDefault(r => S(r, "p") == t.Path || Matching.MatchKey(S(r, "t"), S(r, "a")) == Matching.MatchKey(t));

    /// <summary>The song's stars, 0 when it is not rated.</summary>
    public int Rating(Track t) => Own.Stars(t);

    /// <summary>Rates a song (0 clears it). The time is kept so the newest choice wins when two devices disagree.</summary>
    public void SetRating(Track t, int stars)
    {
        stars = Ratings.Clamp(stars);
        lock (listLock)
        {
            var arr = Profile["ratings"] as JsonArray ?? new JsonArray();
            var hit = RatingEntry(t);
            if (hit is not null) arr.Remove(hit);
            if (stars > 0) arr.Insert(0, new JsonObject { ["p"] = t.Path, ["t"] = t.Title, ["a"] = t.Artist, ["r"] = stars, ["w"] = Now() });
            else arr.Insert(0, new JsonObject { ["p"] = t.Path, ["t"] = t.Title, ["a"] = t.Artist, ["r"] = 0, ["w"] = Now() });   // a cleared rating is kept (with its time) so the clearing wins over an older rating elsewhere
            while (arr.Count > 5000) arr.RemoveAt(arr.Count - 1);
            Profile["ratings"] = arr; own = null;
        }
        Changed?.Invoke();
    }

    /// <summary>The rated songs, newest rating first (cleared ones left out).</summary>
    public IReadOnlyList<(PlaylistEntry Entry, int Stars)> Rated { get { lock (listLock) return (Profile["ratings"] as JsonArray ?? []).OfType<JsonObject>()
        .Where(r => (r["r"]?.GetValue<int>() ?? 0) > 0).Select(r => (Entry(r), r["r"]!.GetValue<int>())).ToList(); } }

    // ---- play history (in the profile, so Listen again follows the account) ----

    public IReadOnlyList<PlayedEntry> History { get { lock (listLock) return (Profile["history"] as JsonArray ?? []).OfType<JsonObject>()   // (read while a song starts on another page)
        .Select(o => new PlayedEntry(S(o, "p"), S(o, "t"), S(o, "a"), o["w"]?.GetValue<long>() ?? 0)).ToList(); } }

    /// <summary>Notes that a song started. Returns true when the history changed enough to be worth saving (at most about every two minutes).
    /// [again]: a repeat-one round, always another play (a start of the same song within a minute is otherwise taken as the same start).</summary>
    public bool RecordPlay(Track t, bool again = false)
    {
        if (IsPrivate()) return false;
        lock (listLock)
        {
            var arr = Profile["history"] as JsonArray ?? (JsonArray)(Profile["history"] = new JsonArray());
            if (!again && arr.Count > 0 && arr[0] is JsonObject last && S(last, "p") == t.Path && Now() - (last["w"]?.GetValue<long>() ?? 0) < 60_000) return false;
            arr.Insert(0, new JsonObject { ["p"] = t.Path, ["t"] = t.Title, ["a"] = t.Artist, ["w"] = Now() });
            while (arr.Count > 200) arr.RemoveAt(arr.Count - 1);
        }
        Changed?.Invoke();
        if (Now() - lastHistorySave < 120_000) return false;
        lastHistorySave = Now();
        return true;
    }
    long lastHistorySave;

    /// <summary>The account's own playlists. Somebody else's that the phone keeps among them are in <see cref="SharedPlaylists"/>.</summary>
    public IReadOnlyList<Playlist> Playlists => notMine.IsEmpty ? ReadPlaylists() : ReadPlaylists().Where(p => p.JellyfinId is not { } j || p.Id != "jf" + j || !notMine.ContainsKey(Norm(j))).ToList();

    IReadOnlyList<Playlist> ReadPlaylists()
    {
        {
            lock (listLock)   // (read while an import adds to them: a list changed half way through reading threw)
            {
            var hidden = (Profile["hidden"] as JsonArray ?? []).Select(x => x?.GetValue<string>()).ToHashSet();
            return (Profile["playlists"] as JsonArray ?? []).OfType<JsonObject>().Where(o => !hidden.Contains(S(o, "id")))
                .Select(o => new Playlist(S(o, "id"), S(o, "n"), o["m"]?.GetValue<long>() ?? 0, o["jf"] is JsonValue v && v.TryGetValue<string>(out var jfId) && jfId.Length > 0 ? jfId : null,
                    (o["tracks"] as JsonArray ?? []).OfType<JsonObject>().Select(Entry).ToList(),
                    // no "pub" = a playlist from before per-person playlists: public, as the owner asked
                    o["pub"] is not JsonValue pv || !pv.TryGetValue<bool>(out var pb) || pb,
                    (o["with"] as JsonArray ?? []).Select(x => x is JsonValue w && w.TryGetValue<string>(out var id) ? id : "").Where(x => x.Length > 0).ToList()))
                .OrderBy(p => p.Name, StringComparer.OrdinalIgnoreCase).ToList();
            }
        }
    }

    /// <summary>
    /// A short stamp of the playlists as they are now (names, edit times, songs, the deleted ones): it differs after any playlist change, so the phone asks this cheap
    /// question every few seconds and fetches the playlists only when it has changed (owner, 5 Nov: a song added on the web did not show on the phone).
    /// </summary>
    public string PlaylistsRevision
    {
        get
        {
            string text;
            lock (listLock)
            {
                var sb = new System.Text.StringBuilder();
                foreach (var o in (Profile["playlists"] as JsonArray ?? []).OfType<JsonObject>())
                {
                    sb.Append(S(o, "id")).Append('|').Append(S(o, "n")).Append('|').Append(o["m"]?.GetValue<long>() ?? 0).Append('|');
                    foreach (var t in (o["tracks"] as JsonArray ?? []).OfType<JsonObject>()) sb.Append(S(t, "p")).Append(',');
                    sb.Append('|').Append(o["pub"]?.ToJsonString()).Append('|').Append(o["with"]?.ToJsonString());
                    sb.Append(';');
                }
                foreach (var d in Profile["deleted"] as JsonArray ?? []) sb.Append('-').Append(d?.ToString());
                foreach (var h in Profile["hidden"] as JsonArray ?? []) sb.Append('~').Append(h?.ToString());
                // everything else the account keeps too (favourites, ratings, recent searches, settings...): any saved change reaches the phone at once, as
                // Spotify's (owner, 3 Dec: "…"); the save time and the
                // sign-in details are left out (they change on every save without anything to show)
                foreach (var (k, v) in Profile) if (k is not ("playlists" or "deleted" or "deljf" or "hidden" or "updated" or "account" or "v" or HeartSync.Field)) sb.Append('#').Append(k).Append('=').Append(v?.ToJsonString());
                text = sb.Append('$').Append(sharedStamp).ToString();
            }
            return Convert.ToHexString(System.Security.Cryptography.SHA1.HashData(System.Text.Encoding.UTF8.GetBytes(text)))[..12].ToLowerInvariant();
        }
    }

    public Playlist CreatePlaylist(string name)
    {
        // new playlists are the person's own until they share them (owner, 17 Dec, 1y5)
        var o = new JsonObject { ["id"] = Guid.NewGuid().ToString("N"), ["n"] = name, ["m"] = Now(), ["jf"] = null, ["tracks"] = new JsonArray(), ["pub"] = false };
        lock (listLock) (Profile["playlists"] as JsonArray ?? (JsonArray)(Profile["playlists"] = new JsonArray())).Add(o);
        Changed?.Invoke();
        return Playlists.First(p => p.Id == S(o, "id"));
    }

    readonly object listLock = new();

    /// <summary>Makes a playlist hold exactly these songs, in this order (an automatic list such as a chart is rebuilt, not appended to).</summary>
    public void ReplacePlaylistTracks(string id, IEnumerable<Track> tracks)
    {
        lock (listLock)
        {
            if (FindPlaylist(id) is not { } o) return;
            var arr = new JsonArray();
            foreach (var t in tracks.DistinctBy(Matching.MatchKey)) arr.Add(EntryJson(t));
            o["tracks"] = arr; o["m"] = Now();
        }
        Changed?.Invoke();
    }


    /// <summary>The playlist's entries exactly as given: their order, and a song listed twice stays twice (an import mirroring its source).</summary>
    public void SetPlaylistEntries(string id, IEnumerable<PlaylistEntry> entries)
    {
        lock (listLock)
        {
            if (FindPlaylist(id) is not { } o) return;
            var arr = new JsonArray();
            foreach (var e in entries) arr.Add(new JsonObject { ["p"] = e.Path, ["t"] = e.Title, ["a"] = e.Artist });
            o["tracks"] = arr; o["m"] = Now();
        }
        Changed?.Invoke();
    }

    /// <summary>Renames a playlist.</summary>
    /// <summary>Make public: open to everyone on the server, or back to the person's own (owner, 17 Dec, 2d1).</summary>
    public void SetPlaylistPublic(string id, bool on)
    {
        lock (listLock) { if (FindPlaylist(id) is { } o) { o["pub"] = on; o["m"] = Now(); } }
        Changed?.Invoke();
    }

    /// <summary>Shares a playlist with one person on the server (their Jellyfin user id), or stops sharing it with them.</summary>
    public void SharePlaylist(string id, string jfUserId, bool on)
    {
        lock (listLock)
        {
            if (FindPlaylist(id) is not { } o) return;
            var with = o["with"] as JsonArray ?? (JsonArray)(o["with"] = new JsonArray());
            var at = with.Select((x, i) => (x?.GetValue<string>(), i)).Where(x => x.Item1 == jfUserId).Select(x => x.i).DefaultIfEmpty(-1).First();
            if (on && at < 0) with.Add(jfUserId); else if (!on && at >= 0) with.RemoveAt(at); else return;
            o["m"] = Now();
        }
        Changed?.Invoke();
    }

    public void RenamePlaylist(string id, string name)
    {
        lock (listLock) { if (FindPlaylist(id) is { } o) { o["n"] = name; o["m"] = Now(); } }
        Changed?.Invoke();
    }
    /// <summary>The playlist with this name (any case), made if it isn't there.</summary>
    public Playlist PlaylistNamed(string name)
    {
        lock (listLock) return Playlists.FirstOrDefault(p => p.Name.Equals(name, StringComparison.OrdinalIgnoreCase)) ?? CreatePlaylist(name);
    }
    public enum PlaylistAdd { Added, Already, NoPlaylist }

    /// <summary>Adds the song unless the playlist already has it (the same file, or the same title and artist).</summary>
    public PlaylistAdd AddToPlaylist(string id, Track t)
    {
        lock (listLock)
        {
            if (FindPlaylist(id) is not { } o) return PlaylistAdd.NoPlaylist;
            var tr = o["tracks"] as JsonArray ?? new JsonArray();
            if (tr.OfType<JsonObject>().Any(x => S(x, "p") == t.Path || Matching.MatchKey(S(x, "t"), S(x, "a")) == Matching.MatchKey(t))) return PlaylistAdd.Already;
            tr.Add(EntryJson(t)); o["tracks"] = tr; o["m"] = Now();
        }
        Changed?.Invoke();
        return PlaylistAdd.Added;
    }

    /// <summary>A song swapped for a better copy (the upgrade worker): every playlist entry of that song now names the new copy, so a player that knows
    /// songs by their path does not lose it (owner, 6 Nov: 25 songs dropped out of a playlist on the phone and in Jellyfin). Returns how many changed.</summary>
    /// <paramref name="oldFile"/>: the file it replaced ("…"); an entry naming it follows too, whatever the new copy's
    /// tags call it ("…" swapped for a "…" played nothing: owner, 6 Nov).
    public int RepointPlaylists(Track now, string? oldFile = null)
    {
        var key = Matching.MatchKey(now); var n = 0;
        lock (listLock)
        {
            foreach (var o in (Profile["playlists"] as JsonArray ?? []).OfType<JsonObject>())
                foreach (var x in (o["tracks"] as JsonArray ?? []).OfType<JsonObject>())
                    if (S(x, "p") != now.Path && (Matching.MatchKey(S(x, "t"), S(x, "a")) == key || NamesFile(S(x, "p"), oldFile))) { x["p"] = now.Path; o["m"] = Now(); n++; }
        }
        if (n > 0) Changed?.Invoke();
        return n;
    }

    /// <summary>A path is the file mover's address of [file] (its path= query, URL-encoded with + or %20 for spaces) or ends with it.</summary>
    static bool NamesFile(string path, string? file)
    {
        if (string.IsNullOrEmpty(file) || string.IsNullOrEmpty(path)) return false;
        var f = file.Replace('\\', '/').TrimStart('/');
        string Decode(string s) { try { return Uri.UnescapeDataString(s.Replace('+', ' ')); } catch (UriFormatException) { return s; } }
        var q = path.IndexOf("path=", StringComparison.Ordinal);
        var named = q >= 0 ? Decode(path[(q + 5)..].Split('&')[0]) : Decode(path);
        return named.Replace('\\', '/').TrimStart('/').EndsWith(f, StringComparison.OrdinalIgnoreCase);
    }

    /// <summary>Takes a song back out (the Undo after an add).</summary>
    public void RemoveFromPlaylist(string id, Track t)
    {
        lock (listLock)
        {
            if (FindPlaylist(id) is not { } o || o["tracks"] is not JsonArray tr) return;
            var i = tr.ToList().FindIndex(x => x is JsonObject e && (S(e, "p") == t.Path || Matching.MatchKey(S(e, "t"), S(e, "a")) == Matching.MatchKey(t)));
            if (i < 0) return;
            tr.RemoveAt(i); o["m"] = Now();
        }
        Changed?.Invoke();
    }

    public void RemoveFromPlaylist(string id, int index)
    {
        lock (listLock)
        {
            if (FindPlaylist(id) is not { } o || o["tracks"] is not JsonArray tr || index < 0 || index >= tr.Count) return;
            tr.RemoveAt(index); o["m"] = Now();
        }
        Changed?.Invoke();
    }

    /// <summary>Puts an entry back at [index] (Undo after a removal); past the end, it goes last.</summary>
    public void InsertIntoPlaylist(string id, int index, PlaylistEntry e)
    {
        lock (listLock)
        {
            if (FindPlaylist(id) is not { } o) return;
            var tr = o["tracks"] as JsonArray ?? (JsonArray)(o["tracks"] = new JsonArray());
            tr.Insert(Math.Clamp(index, 0, tr.Count), new JsonObject { ["p"] = e.Path, ["t"] = e.Title, ["a"] = e.Artist });
            o["m"] = Now();
        }
        Changed?.Invoke();
    }

    /// <summary>Moves the entry at [from] to [to] (the playlist's own order, so songs missing from this library keep their place).</summary>
    public void MoveInPlaylist(string id, int from, int to)
    {
        lock (listLock)
        {
            if (FindPlaylist(id) is not { } o || o["tracks"] is not JsonArray tr || from < 0 || from >= tr.Count || to < 0 || to >= tr.Count || from == to) return;
            var item = tr[from]; tr.RemoveAt(from); tr.Insert(to, item); o["m"] = Now();
        }
        Changed?.Invoke();
    }

    /// <summary>Takes out every later copy of a song (the same file, or the same title and artist); the first stays in its place. Returns how many went.</summary>
    public int RemoveDuplicates(string id)
    {
        var n = 0;
        lock (listLock)
        {
            if (FindPlaylist(id) is not { } o || o["tracks"] is not JsonArray tr) return 0;
            var paths = new HashSet<string>(); var keys = new HashSet<string>();
            for (var i = 0; i < tr.Count; i++)
            {
                if (tr[i] is not JsonObject x) continue;
                var p = S(x, "p"); var k = Matching.MatchKey(S(x, "t"), S(x, "a"));
                // an entry with no title is known only by its file
                var seen = (p.Length > 0 && !paths.Add(p)) | (S(x, "t").Length > 0 && !keys.Add(k));
                if (seen) { tr.RemoveAt(i--); n++; }
            }
            if (n > 0) o["m"] = Now();
        }
        if (n > 0) Changed?.Invoke();
        return n;
    }

    public void DeletePlaylist(string id)
    {
        lock (listLock)
        {
            if (FindPlaylist(id) is not { } o) return;
            (Profile["playlists"] as JsonArray)!.Remove(o);
            // its Jellyfin copy goes too, or those it was shared with would keep it (and the phone would bring it back)
            if (S2(o, "jf") is { Length: > 0 } jf && !notMine.ContainsKey(Norm(jf)) && !(Profile["playlists"] as JsonArray)!.OfType<JsonObject>().Any(x => S2(x, "jf") == jf)) (Profile["deljf"] as JsonArray ?? (JsonArray)(Profile["deljf"] = new JsonArray())).Add(jf);
            (Profile["deleted"] as JsonArray ?? (JsonArray)(Profile["deleted"] = new JsonArray())).Add(id);
        }
        Changed?.Invoke();
    }

    /// <summary>The person deleted this playlist (not merely one this server has not read yet).</summary>
    public bool PlaylistDeleted(string id)
    {
        lock (listLock) return FindPlaylist(id) is null && (Profile["deleted"] as JsonArray ?? []).Any(d => d?.ToString() == id);
    }

    JsonObject? FindPlaylist(string id) => (Profile["playlists"] as JsonArray ?? []).OfType<JsonObject>().FirstOrDefault(o => S(o, "id") == id);
    static long Now() => DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
    static PlaylistEntry Entry(JsonObject o) => new(S(o, "p"), S(o, "t"), S(o, "a"));
    static JsonObject EntryJson(Track t) => new() { ["p"] = t.Path, ["t"] = t.Title, ["a"] = t.Artist };

    /// <summary>A playlist's picture, from its songs in its own order (<see cref="SearchLayout.Picture"/>): every page asks this, so a playlist has one cover (4n1).</summary>
    public IReadOnlyList<string> PictureOf(Playlist p) => SearchLayout.Picture(p.Entries.Select(ResolveEntry).OfType<Track>());
    public Track? ResolveEntry(PlaylistEntry e) => Library.Resolve(e.Path, e.Title, e.Artist) ?? Library.FindLoose(e.Title, e.Artist);
    public IReadOnlyList<Track> Resolve(IEnumerable<PlaylistEntry> entries) => entries.Select(ResolveEntry).OfType<Track>().ToList();

    /// <summary>Which of the playlist's own entries row [i] of the songs shown is, or -1. The rows leave out songs not in this library, and a song in the list twice
    /// is two rows: the second row is the second entry (3v2, 22 Dec: moving or removing it did that to the first).</summary>
    public int EntryOfRow(Playlist p, IReadOnlyList<Track> shown, int i)
    {
        if (i < 0 || i >= shown.Count) return -1;
        var copy = shown.Take(i).Count(t => t.Path == shown[i].Path); var at = -1;
        for (var n = 0; n < p.Entries.Count; n++)
            if (ResolveEntry(p.Entries[n])?.Path == shown[i].Path) { at = n; if (copy-- == 0) break; }
        return at;
    }
}
