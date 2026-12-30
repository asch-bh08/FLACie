using System.Text.Json.Nodes;

namespace FLACie.Core;

/// <summary>A playlist as Jellyfin has it. [Mine]: this account made it. [Known]: Jellyfin said whose it is and who may see it (10.9 and later); without that nothing of it is written. [Name]: null when only this one was asked for (Jellyfin leaves it out then). [Editors]: those of [Shares] who may change it.</summary>
public sealed record ServerPlaylist(string Id, string? Name, bool Known, bool Mine, bool Open, IReadOnlyList<string> Shares, IReadOnlyList<string> Editors, IReadOnlyList<string> ItemIds)
{
    /// <summary>When it was made; null when Jellyfin does not say.</summary>
    public DateTimeOffset? Made { get; init; }
    /// <summary>Two that look for a copy at the same moment both find none and both make one: whoever made the later one always sees the earlier, takes that up and deletes its own. No time, no answer. The phone's rule too (PlaylistMerge.madeBefore).</summary>
    public bool MadeBefore(ServerPlaylist o) => Made is { } a && o.Made is { } b && (a < b || a == b && string.CompareOrdinal(Id.Replace("-", "").ToLowerInvariant(), o.Id.Replace("-", "").ToLowerInvariant()) < 0);
}

/// <summary>
/// The account's playlists carried to Jellyfin by the web itself (2d1 and 1y5, 25 Dec): their name, songs, Make public and the people they are shared with, new ones made
/// and deleted ones taken away. Before, only the phone did it, so for someone who uses only the web a playlist said "Shared" and nobody saw it. The rules are the
/// phone's (AccountSync.mirrorPlaylists): the account's copy is the one that counts, and somebody else's playlist is never written.
/// </summary>
public sealed partial class UserSession
{
    /// <summary>Set by the server: who sees this account's playlists may have changed ([people]: their Jellyfin user ids; null: everyone on that server), so their open pages and phones look again.</summary>
    public static Action<UserSession, IReadOnlyCollection<string>?>? ListsShared { get; set; }

    /// <summary>Something could not be carried to Jellyfin yet (it was away, or the songs were not loaded); it is tried again by itself.</summary>
    public bool ListsBehind { get => listsBehind; private set { if (listsBehind == value) return; listsBehind = value; Changed?.Invoke(); } }
    bool listsBehind;
    /// <summary>The account itself could not be saved: saved again with the next try, or the phone would not know the Jellyfin copy and make a second one.</summary>
    bool unsaved;
    /// <summary>This playlist is not on Jellyfin as it is here, and a try to bring it there failed (the Share sheet says so until it is).</summary>
    public bool StillToGo(string id) => ListsBehind && (unsaved || (ListNow(id) is { } p && !Done(p) && !Refused(p)));
    /// <summary>Jellyfin refused this playlist as it is here (403): nobody sees the change, and asking again by itself would not help. Tried again once it is changed, or with the next full look.</summary>
    public bool TurnedDown(string id) => ListNow(id) is { } p && Refused(p);
    readonly System.Collections.Concurrent.ConcurrentDictionary<string, string> refused = new();
    bool Refused(Playlist p) => refused.TryGetValue(p.Id, out var was) && was == Stamp(p);
    /// <summary>This Jellyfin cannot share a playlist at all (from before 10.9).</summary>
    public bool CannotShare => cannotShare;

    /// <summary>What each playlist looked like when Jellyfin last had it right.</summary>
    readonly Dictionary<string, string> carried = [];
    /// <summary>Who could see it then, to tell them when it changes.</summary>
    readonly Dictionary<string, (bool Open, string[] With)> audience = [];
    /// <summary>Jellyfin playlists that are not this account's: somebody else's (the phone keeps those it was shown in the account), or ones Jellyfin no longer has.</summary>
    readonly System.Collections.Concurrent.ConcurrentDictionary<string, byte> notMine = new();
    /// <summary>Playlists with songs Jellyfin did not have when they were carried (a download it has yet to find): looked at again once the library is another one.</summary>
    readonly System.Collections.Concurrent.ConcurrentDictionary<string, Library> thin = new();
    /// <summary>Every playlist has been held against Jellyfin's once; until then a save carries nothing by itself (it would ask for each of them alone).</summary>
    bool looked;
    /// <summary>This Jellyfin is from before 10.9: it has no sharing, and says of no playlist whose it is.</summary>
    bool cannotShare;
    DateTime nextTry;
    int carrySoon;

    /// <summary>There is something to carry that did not go the first time. At most once a minute.</summary>
    public bool CarryDue => ProfileLoaded && !Loading && Jellyfin is not null && (!cannotShare || unsaved) && DateTime.UtcNow >= nextTry && (ListsBehind || thin.Any(t => !ReferenceEquals(t.Value, Library)));
    public Task CarryAgainAsync(JellyfinClient jf, CancellationToken ct = default) { nextTry = DateTime.UtcNow.AddMinutes(1); return looked ? CarryListsAsync(jf, null, ct) : LookAtListsAsync(jf, null, ct); }

    /// <summary>Reads all of Jellyfin's playlists and holds the account's against them. [read]: them, when they are being read already.</summary>
    public async Task LookAtListsAsync(JellyfinClient jf, Task<List<ServerPlaylist>>? read = null, CancellationToken ct = default)
    {
        if (Jellyfin is not { } a) return;
        // a look at everything may wait for its turn, but not with one to share still to go
        using var prio = OwnLists().Any(p => p.JellyfinId is null && (p.Public || p.With.Count > 0)) ? JellyfinGate.Use(GatePriority.Visible) : null;
        if (prio is not null) read = null;   // (that one may be waiting for its turn)
        try { await CarryListsAsync(jf, await (read ?? ReadServerListsAsync(jf, a, ct)), ct); looked = true; }
        catch (Exception) { ListsBehind = true; nextTry = DateTime.UtcNow.AddMinutes(1); }
    }
    async Task<List<ServerPlaylist>> ReadServerListsAsync(JellyfinClient jf, JellyfinAccount a, CancellationToken ct)
    {
        var all = await jf.ServerPlaylistsAsync(a, null, ct);
        ListOwners.Shared.Set(a, all.Where(p => p is { Known: true, Mine: true }).Select(p => p.Id));
        SharedPlaylists = PlaylistOwner.Others(a.Server, all); Changed?.Invoke();
        return all;
    }

    bool Done(Playlist p) { bool same; lock (carried) same = carried.GetValueOrDefault(p.Id) == Stamp(p); return same && (!thin.TryGetValue(p.Id, out var l) || ReferenceEquals(l, Library)); }
    /// <summary>Nothing of this one goes to Jellyfin as it is now.</summary>
    void LeaveAlone(Playlist p) { lock (carried) carried[p.Id] = Stamp(p); thin.TryRemove(p.Id, out _); }

    static string Stamp(Playlist p) => p.JellyfinId + "|" + p.Name + "|" + p.Public + "|" + string.Join(',', p.With.Order(StringComparer.Ordinal)) + "|" + string.Join('\n', p.Entries.Select(e => e.Path + "\t" + e.Title + "\t" + e.Artist));

    /// <summary>The Jellyfin song ids of a playlist, in its order; null while the library is not there to tell (a playlist must never be emptied by a look that came too early).</summary>
    List<string>? SongIds(Playlist p)
    {
        if (p.Entries.Count == 0) return [];
        var lib = Library;
        if (!SongsKnown) return null;
        var ids = p.Entries.Select(e => lib.Resolve(e.Path, e.Title, e.Artist)).Select(t => t is null ? null : t.JellyfinId is { Length: > 0 } id ? id : CopyOnJellyfin(lib, t)).OfType<string>().ToList();
        return ids.Count == 0 ? null : ids;   // (none of its songs is on Jellyfin: nothing to say about its songs there)
    }
    /// <summary>How many of its songs Jellyfin does not have, so the people it is shared with do not get them (the Share sheet says so); 0 while that is not known.</summary>
    public int NotOnJellyfin(Playlist p) => Jellyfin is null || !SongsKnown ? 0 : p.Entries.Count - (SongIds(p)?.Count ?? 0);
    /// <summary>The library has been read to its end: in the first load the songs come in pages, and a playlist would be written with only those so far.</summary>
    bool SongsKnown => LoadedAt != default && Library.All.Any(t => t.Source == TrackSource.Jellyfin);
    (Library Of, Dictionary<string, string> Ids)? copies;
    /// <summary>A song played from the music drive that Jellyfin has too.</summary>
    string? CopyOnJellyfin(Library lib, Track t)
    {
        if (copies?.Of != lib)
        {
            var d = new Dictionary<string, string>();
            foreach (var x in lib.All) if (x.Source == TrackSource.Jellyfin && x.JellyfinId is { Length: > 0 } id) d.TryAdd(Matching.MatchKey(x), id);
            copies = (lib, d);
        }
        return copies.Value.Ids.GetValueOrDefault(Matching.MatchKey(t));
    }

    /// <summary>All the account's playlists, also those of others the phone put in it.</summary>
    List<Playlist> OwnLists() => ReadPlaylists().Where(p => p.JellyfinId is not { } j || !notMine.ContainsKey(Norm(j))).ToList();

    /// <summary>Set by the server: a playlist made here (its id) has its Jellyfin copy now (that id): what is kept under the one is found under the other from now on, as the DJ's switch.</summary>
    public static Action<UserSession, string, string>? ListLinked { get; set; }
    void SetJellyfinId(string id, string? jf)
    {
        lock (listLock) if (FindPlaylist(id) is { } o) o["jf"] = jf;   // (its edit time stays: nothing of the playlist itself changed)
        if (jf is not null) try { ListLinked?.Invoke(this, id, jf); } catch (Exception) { }
    }

    /// <summary>Saves the playlists and carries them to Jellyfin now: true when Jellyfin has them as they are here (the Share sheet says "Shared" only then).</summary>
    public async Task<bool> SaveSharedAsync(JellyfinClient jf, string id, CancellationToken ct = default)
    {
        try { await SaveAsync(jf, ct); } catch (Exception) when (!ct.IsCancellationRequested) { if (unsaved) return false; }   // (only the drive's copy failed: Jellyfin still gets its own)
        await syncing.WaitAsync(ct);
        try { if (await CarryAsync(jf, null, ct, looked ? null : id) || unsaved) await PushAsync(jf, ct); }
        finally { syncing.Release(); }
        return Jellyfin is null || ListNow(id) is not { } p || (Done(p) && !unsaved && !Refused(p));
    }

    /// <summary>Carries what changed in a moment, in the background; many changes together go once.</summary>
    void CarrySoon(JellyfinClient jf)
    {
        if (Jellyfin is null || !looked || cannotShare || (Pending().Count == 0 && OwnLists().All(p => Done(p) || Refused(p))) || Interlocked.Exchange(ref carrySoon, 1) == 1) return;
        _ = Task.Run(async () =>
        {
            try { await Task.Delay(CarryAfterMs); Volatile.Write(ref carrySoon, 0); await CarryListsAsync(jf); }
            catch (Exception) { ListsBehind = true; }
            finally { Volatile.Write(ref carrySoon, 0); }
        });
    }
    public static int CarryAfterMs = 1500;

    /// <summary>Carries every playlist that is not on Jellyfin as it is here. [server]: all of Jellyfin's playlists as just read, to look at every one of them.</summary>
    public async Task CarryListsAsync(JellyfinClient jf, IReadOnlyList<ServerPlaylist>? server = null, CancellationToken ct = default)
    {
        if (!ProfileLoaded || Jellyfin is null) return;
        // (somebody waits for this, and the account can save nothing else meanwhile: as background work it stood still for as long as anybody on the server was listening, 25 Dec)
        using var prio = JellyfinGate.Use(GatePriority.Visible);
        await syncing.WaitAsync(ct);
        try { if (await CarryAsync(jf, server, ct) || unsaved) await PushAsync(jf, ct); }
        finally { syncing.Release(); }
    }

    /// <summary>The account's copy with the new Jellyfin ids in it.</summary>
    async Task PushAsync(JellyfinClient jf, CancellationToken ct) { try { await SaveNowAsync(jf, ct, false); } catch (Exception) when (!ct.IsCancellationRequested) { } AccountChanged?.Invoke(); }

    /// <summary>A playlist made here gets its Jellyfin copy before the account is saved: the phone hears of the save at once and would make a second one.</summary>
    async Task MakeCopiesAsync(JellyfinClient jf, CancellationToken ct)
    {
        if (Jellyfin is not { } a) return;
        // (not for long: the account itself still has to be saved)
        using var soon = CancellationTokenSource.CreateLinkedTokenSource(ct); soon.CancelAfter(TimeSpan.FromSeconds(8));
        foreach (var p in OwnLists().Where(p => p.JellyfinId is null && !Done(p) && !Refused(p)))
            try { await MakeCopyAsync(jf, a, p, soon.Token); }
            catch (HttpRequestException e) when (e.StatusCode == System.Net.HttpStatusCode.Forbidden) { refused[p.Id] = Stamp(p); }
            catch (Exception) when (!ct.IsCancellationRequested) { ListsBehind = true; return; }
    }

    /// <summary>The playlist's Jellyfin copy: one the phone made that the account does not name yet, else a new one. False when there is nothing to put in it.</summary>
    async Task<bool> MakeCopyAsync(JellyfinClient jf, JellyfinAccount a, Playlist p, CancellationToken ct)
    {
        var ids = SongIds(p);
        if (ids is null or { Count: 0 } && !p.Public && p.With.Count == 0) return false;   // empty and nobody else's business yet
        if (ids is null && p.Entries.Count > 0 && !SongsKnown) throw new InvalidOperationException("the songs are not loaded yet");
        ids ??= [];
        var linked = ReadPlaylists().Select(x => Norm(x.JellyfinId)).Where(x => x.Length > 0).ToHashSet();
        var want = ids.Select(Norm).ToHashSet();
        // (asked now, not taken from a list read a while ago: at the first sign-in the phone makes its copies at the same moment, and there were two of each, 25 Dec)
        // (only one whose songs are all in this one: another playlist that happens to have the same name keeps its own)
        bool Copy(ServerPlaylist x) => x is { Known: true, Mine: true } && x.Name == p.Name && !linked.Contains(Norm(x.Id)) && x.ItemIds.All(i => want.Contains(Norm(i)));
        var there = (await jf.ServerPlaylistsAsync(a, p.Name, ct)).FirstOrDefault(Copy);
        if (there is not null) { SetJellyfinId(p.Id, there.Id); await WriteAsync(jf, a, p with { JellyfinId = there.Id }, there, ct); return true; }
        var made = await jf.PostAsync(a, "/Playlists", new JsonObject
        {
            ["Name"] = p.Name, ["Ids"] = new JsonArray(ids.Select(i => (JsonNode)i!).ToArray()), ["UserId"] = a.UserId, ["MediaType"] = "Audio", ["IsPublic"] = p.Public, ["Users"] = Shares(p, null),
        }, ct);
        if (made?["Id"]?.GetValue<string>() is not { Length: > 0 } id) throw new InvalidOperationException("Jellyfin gave no playlist");
        // the phone made one in that same moment: the older one stays, the one made here just now goes
        try
        {
            var all = await jf.ServerPlaylistsAsync(a, p.Name, ct); var mine = all.FirstOrDefault(x => Norm(x.Id) == Norm(id));
            if (mine is not null && all.FirstOrDefault(x => Copy(x) && x.MadeBefore(mine)) is { } first)
            {
                await jf.DeleteAsync(a, "/Items/" + id, ct);
                SetJellyfinId(p.Id, id = first.Id); ListOwners.Shared.Add(a, id); await WriteAsync(jf, a, p with { JellyfinId = id }, first, ct); return true;
            }
        }
        catch (Exception) when (ListNow(p.Id)?.JellyfinId is null) { }   // (not known now: the one just made is kept)
        ListOwners.Shared.Add(a, id);   // (before the others are told of it)
        SetJellyfinId(p.Id, id); Carried(p with { JellyfinId = id }, ids.Count);
        return true;
    }

    /// <summary>The people as Jellyfin takes them: they can play it. One who was allowed to change it in Jellyfin still is.</summary>
    static JsonArray Shares(Playlist p, IReadOnlySet<string>? editors) => new(p.With.Select(u => (JsonNode)new JsonObject { ["UserId"] = u, ["CanEdit"] = editors?.Contains(Norm(u)) == true }).ToArray());

    /// <summary>Jellyfin has this one right; those who can see it, or no longer can, are told.</summary>
    /// <param name="songs">How many of its songs are there; null when that was not looked at.</param>
    void Carried(Playlist p, int? songs)
    {
        refused.TryRemove(p.Id, out _);
        if (songs is { } n && n >= p.Entries.Count) thin.TryRemove(p.Id, out _); else thin[p.Id] = Library;
        (bool Open, string[] With) was; bool known, same;
        lock (carried)
        {
            known = audience.TryGetValue(p.Id, out was); same = carried.GetValueOrDefault(p.Id) == Stamp(p);
            carried[p.Id] = Stamp(p); audience[p.Id] = (p.Public, [.. p.With]);
        }
        if (!same) TellPeople(p.Public || (known && was.Open), p.With.Concat(known ? was.With : []));
    }
    void TellPeople(bool everyone, IEnumerable<string> people)
    {
        var l = people.Distinct().ToList();
        if (everyone || l.Count > 0) try { ListsShared?.Invoke(this, everyone ? null : l); } catch (Exception) { }
    }

    /// <summary>True the first time this playlist is held against Jellyfin's; it is taken as carried then.</summary>
    bool FirstSeen(Playlist p, int? songs)
    {
        lock (carried)
        {
            if (carried.ContainsKey(p.Id)) return false;
            carried[p.Id] = Stamp(p); audience[p.Id] = (p.Public, [.. p.With]);
        }
        if (songs == p.Entries.Count) thin.TryRemove(p.Id, out _); else thin[p.Id] = Library;
        return true;
    }

    async Task WriteAsync(JellyfinClient jf, JellyfinAccount a, Playlist p, ServerPlaylist there, CancellationToken ct)
    {
        var ids = SongIds(p); var have = there.ItemIds.Select(Norm).ToList(); var want = ids?.Select(Norm).ToList();
        // (Jellyfin keeps a song that is in a playlist twice only once)
        var songs = want is not null && !want.SequenceEqual(have) && !want.Distinct().SequenceEqual(have);
        var people = p.With.Select(Norm).ToHashSet(); var sharing = p.Public != there.Open || !people.SetEquals(there.Shares.Select(Norm));
        if (songs || sharing || there.Name != p.Name)
        {
            var body = new JsonObject { ["Name"] = p.Name };
            if (sharing) { body["IsPublic"] = p.Public; body["Users"] = Shares(p, there.Editors.Select(Norm).ToHashSet()); }
            if (songs) body["Ids"] = new JsonArray(ids!.Select(i => (JsonNode)i!).ToArray());
            await jf.PostAsync(a, $"/Playlists/{there.Id}", body, ct);
            // (shared from Jellyfin's side until now: those people are told too)
            lock (carried) audience.TryAdd(p.Id, (there.Open, [.. there.Shares]));
        }
        else if (FirstSeen(p, ids?.Count))
        {
            // it was right already: no news for anybody, unless it was changed a moment ago. Then the phone did it and carried it itself; who saw it before is not known here, so everyone looks
            if (DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() - p.Modified < 120_000) TellPeople(true, []);
            return;
        }
        Carried(p, ids?.Count);
    }

    /// <summary>True when the account's own copy changed (a new Jellyfin id, a playlist made in Jellyfin). Runs with <see cref="syncing"/> held.</summary>
    async Task<bool> CarryAsync(JellyfinClient jf, IReadOnlyList<ServerPlaylist>? server, CancellationToken ct, string? only = null)
    {
        if (Jellyfin is not { } a) return false;
        if (cannotShare) { ListsBehind = false; return false; }
        bool changed = false, behind = false;
        changed |= await DeleteCopiesAsync(jf, a, ct);
        if (server is not null) changed |= TakeIn(server);
        foreach (var p in OwnLists().Where(p => only is null || p.Id == only))
        {
            if (server is null && (Done(p) || Refused(p))) continue;
            bool edited; lock (carried) edited = carried.TryGetValue(p.Id, out var was) && was != Stamp(p);
            if (p.Modified <= 1 && p.Id == "jf" + p.JellyfinId) { LeaveAlone(p); continue; }   // (made in Jellyfin and never changed here: it follows Jellyfin)
            try
            {
                if (p.JellyfinId is not { } id) { changed |= await MakeCopyAsync(jf, a, p, ct); if (ListNow(p.Id) is { JellyfinId: null }) LeaveAlone(p); continue; }
                var there = server?.FirstOrDefault(x => x.Known && Norm(x.Id) == Norm(id)) ?? await jf.ServerPlaylistAsync(a, id, ct);
                if (there is null)
                {
                    // Jellyfin has it no longer. Changed here since it did: made again; else it was deleted there, and is left alone
                    if (edited) { SetJellyfinId(p.Id, null); changed = true; await MakeCopyAsync(jf, a, p with { JellyfinId = null }, ct); }
                    else if (p.Id == "jf" + id) { notMine.TryAdd(Norm(id), 0); changed |= DropForeign(); }
                    else LeaveAlone(p);
                    continue;
                }
                if (!there.Known) { cannotShare = true; ListsBehind = false; return changed; }
                if (!there.Mine) { notMine.TryAdd(Norm(id), 0); changed |= DropForeign(); continue; }
                await WriteAsync(jf, a, p, there, ct);
            }
            catch (UnauthorizedAccessException) { behind = true; break; }
            catch (HttpRequestException e) when (e.StatusCode == System.Net.HttpStatusCode.Forbidden) { if (ListNow(p.Id) is { } now) refused[p.Id] = Stamp(now); }
            catch (Exception) when (!ct.IsCancellationRequested) { behind = true; }
        }
        ListsBehind = behind || Pending().Count > 0;
        if (changed) Changed?.Invoke();
        return changed;
    }
    Playlist? ListNow(string id) => ReadPlaylists().FirstOrDefault(p => p.Id == id);

    /// <summary>Somebody else's playlist that the phone put in this account goes out of it here: it is shown as theirs, from Jellyfin, for as long as they share it.</summary>
    bool DropForeign()
    {
        lock (listLock)
        {
            var arr = Profile["playlists"] as JsonArray ?? [];
            var out_ = arr.OfType<JsonObject>().Where(o => S2(o, "jf") is { Length: > 0 } j && S2(o, "id") == "jf" + j && notMine.ContainsKey(Norm(j))).ToList();
            foreach (var o in out_) arr.Remove(o);
            return out_.Count > 0;
        }
    }
    static string S2(JsonObject o, string k) => o[k] is JsonValue v && v.TryGetValue<string>(out var s) ? s : "";

    /// <summary>The account's playlists made in Jellyfin itself are shown here too, as on the phone, and follow it until they are changed here.</summary>
    bool TakeIn(IReadOnlyList<ServerPlaylist> server)
    {
        foreach (var x in server) if (x is { Known: true, Mine: false }) notMine.TryAdd(Norm(x.Id), 0); else if (x.Mine) notMine.TryRemove(Norm(x.Id), out _);
        var changed = DropForeign(); var lib = Library;
        if (server.Any(x => x is { Known: true, Mine: true, ItemIds.Count: > 0 }) && !lib.All.Any(t => t.Source == TrackSource.Jellyfin)) return changed;
        lock (listLock)
        {
            var arr = Profile["playlists"] as JsonArray ?? (JsonArray)(Profile["playlists"] = new JsonArray());
            var deleted = (Profile["deleted"] as JsonArray ?? []).Select(d => d?.ToString()).ToHashSet(); var going = Pending().Select(Norm).ToHashSet();
            foreach (var x in server.Where(x => x is { Known: true, Mine: true }))
            {
                var named = arr.OfType<JsonObject>().Where(o => Norm(S2(o, "jf")) == Norm(x.Id)).ToList();
                // one the account has twice: under its own id and as the phone found it on Jellyfin before it knew that
                if (named.Count > 1 && named.FirstOrDefault(o => S2(o, "id") == "jf" + x.Id) is { } twin) { arr.Remove(twin); named.Remove(twin); changed = true; }
                var o = named.FirstOrDefault();
                if (o is not null && !(S2(o, "id") == "jf" + x.Id && PlaylistSync.Edited(o) <= 1)) continue;
                if (o is null && (deleted.Contains("jf" + x.Id) || going.Contains(Norm(x.Id)) || arr.OfType<JsonObject>().Any(q => S2(q, "jf").Length == 0 && S2(q, "n") == x.Name))) continue;
                var tracks = new JsonArray(x.ItemIds.Select(i => lib.ByJellyfinId(i)).OfType<Track>().Select(t => (JsonNode)EntryJson(t)).ToArray());
                var now = new JsonObject { ["id"] = "jf" + x.Id, ["n"] = x.Name, ["m"] = 1L, ["jf"] = x.Id, ["tracks"] = tracks, ["pub"] = x.Open, ["with"] = new JsonArray(x.Shares.Select(u => (JsonNode)u!).ToArray()) };
                if (o?.ToJsonString() == now.ToJsonString()) continue;
                if (o is not null) arr.Remove(o);
                arr.Add(now); changed = true;
            }
        }
        return changed;
    }

    /// <summary>The Jellyfin copies of playlists deleted here that are still to be deleted there (kept in the account, so a restart does not bring them back).</summary>
    List<string> Pending() { lock (listLock) return (Profile["deljf"] as JsonArray ?? []).Select(x => x?.ToString() ?? "").Where(x => x.Length > 0).ToList(); }

    async Task<bool> DeleteCopiesAsync(JellyfinClient jf, JellyfinAccount a, CancellationToken ct)
    {
        var changed = false;
        foreach (var id in Pending())
            try
            {
                var there = await jf.ServerPlaylistAsync(a, id, ct);
                // never somebody else's, whatever the account says: an administrator could
                if (there is { Known: false }) { cannotShare = true; return changed; }
                if (there is { Mine: true }) { await jf.DeleteAsync(a, "/Items/" + id, ct); TellPeople(there.Open, there.Shares); }
                lock (listLock) if (Profile["deljf"] is JsonArray l && l.FirstOrDefault(x => x?.ToString() == id) is { } hit) l.Remove(hit);
                changed = true;
            }
            catch (Exception) when (!ct.IsCancellationRequested) { }   // tried again
        return changed;
    }

    /// <summary>Others' playlists read again (somebody shared one, or took it back). True when they are not what they were.</summary>
    public async Task<bool> RefreshSharedAsync(JellyfinClient jf, CancellationToken ct = default)
    {
        if (Jellyfin is not { } a) return false;
        using var prio = JellyfinGate.Use(GatePriority.Visible);   // (somebody has just shared one: it is told from the other one's background work)
        var before = sharedStamp;
        await ReadServerListsAsync(jf, a, ct);
        return sharedStamp != before;
    }

    /// <summary>Someone else's playlists shared with this account or public, from Jellyfin: "Shared with you" (owner, 18 Dec, 2g2). Read only, never saved.</summary>
    public IReadOnlyList<Playlist> SharedPlaylists
    {
        get => shared;
        set { shared = value; sharedStamp = string.Join(';', value.Select(p => p.Id + "|" + p.Name + "|" + p.Public + "|" + string.Join(',', p.Entries.Select(e => e.Path)))); }
    }
    IReadOnlyList<Playlist> shared = [];
    /// <summary>Who made one of <see cref="SharedPlaylists"/>, by name; null for your own, for one that is open to everyone on the server (nobody gave you that one, 4y9), or when FLACie does not know (4k5).</summary>
    public string? MadeBy(Playlist p) => shared.Contains(p) && !p.Public ? ListOwners.Shared.NameOf(Jellyfin, p.JellyfinId) : null;
    /// <summary>In <see cref="PlaylistsRevision"/> too: the phone looks again as soon as somebody shares a playlist, or takes it back.</summary>
    string sharedStamp = "";
}
