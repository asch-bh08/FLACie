using System.Net;
using System.Text.Json.Nodes;

namespace FLACie.Core;

// The account's liked songs and its hearts in Jellyfin, kept the same (4u8): the rules are HeartSync's, this asks and writes.
public sealed partial class UserSession
{
    /// <summary>Set by the server: keeps a copy of the likes and hearts as they were before the two met for the first time. Without it, or when it fails, nothing is synced.</summary>
    public static Action<UserSession, JsonObject>? HeartsBackup { get; set; }
    /// <summary>Hearts written to Jellyfin in one go; the account can save nothing else meanwhile, so the rest goes with the next.</summary>
    public const int HeartsAtOnce = 50;
    public static int HeartsAfterMs = 1500;
    static readonly TimeSpan HeartsEvery = TimeSpan.FromMinutes(10);

    bool heartsAsked = true; int heartsFailed, heartsSoon; long heartsStamp; DateTime heartsLast = DateTime.MinValue, heartsNext = DateTime.MinValue;

    bool HeartsReady => HeartsBackup is not null && ProfileLoaded && !Loading && Jellyfin is not null && SongsKnown;
    /// <summary>The likes changed since they were last held against Jellyfin's hearts, a heart changed there, a try failed, or it is a while ago.</summary>
    public bool HeartsDue => HeartsReady && DateTime.UtcNow >= heartsNext && (heartsAsked || DateTime.UtcNow - heartsLast >= HeartsEvery || heartsStamp != LikesStamp());

    long LikesStamp()
    {
        lock (listLock)
        {
            var h = new HashCode();
            foreach (var f in (Profile["favorites"] as JsonArray ?? []).OfType<JsonObject>()) { h.Add(S(f, "p")); h.Add(FavoriteSync.LikedAt(f)); }
            h.Add(Profile[HeartSync.CleanField] is not null);
            return h.ToHashCode();
        }
    }

    /// <summary>A UserDataChanged message from Jellyfin's socket: true when it is about a heart that is not as it was when the two were last the same (a play is not).</summary>
    public bool HeartHeard(JsonNode? data)
    {
        var met = HeartSync.Read(HeartsKept());
        var on = met?.On.Values.Select(b => b.Id).ToHashSet() ?? [];
        var news = (data?["UserDataList"] as JsonArray ?? []).OfType<JsonObject>().Any(o =>
            o["ItemId"] is JsonValue i && i.TryGetValue<string>(out var id) && o["IsFavorite"] is JsonValue f && f.TryGetValue<bool>(out var heart) && on.Contains(Norm(id)) != heart);
        if (news) heartsAsked = true;
        return news;
    }
    /// <summary>Jellyfin was out of hearing for a while: its hearts are asked for again.</summary>
    public void HeartsMissed() => heartsAsked = true;
    JsonNode? HeartsKept() { lock (listLock) return Profile[HeartSync.Field]?.DeepClone(); }

    /// <summary>In a moment, in the background; many changes together go once.</summary>
    public void HeartsSoon(JellyfinClient jf)
    {
        if (!HeartsDue || Interlocked.Exchange(ref heartsSoon, 1) == 1) return;
        _ = Task.Run(async () =>
        {
            try { await Task.Delay(HeartsAfterMs); Volatile.Write(ref heartsSoon, 0); await SyncHeartsAsync(jf); }
            catch (Exception) { }   // (HeartsDue says when it is tried again)
            finally { Volatile.Write(ref heartsSoon, 0); }
        });
    }

    /// <summary>The copied likes are out of this account, or were its own to begin with (Server admin): its old likes may go to Jellyfin too.</summary>
    public void MarkLikesClean() { lock (listLock) Profile[HeartSync.CleanField] = Now(); }

    /// <summary>Holds the likes against Jellyfin's hearts and brings each side what changed on the other. True when the likes here changed.</summary>
    public async Task<bool> SyncHeartsAsync(JellyfinClient jf, CancellationToken ct = default)
    {
        if (!HeartsReady || Jellyfin is not { } a) return false;
        using var prio = JellyfinGate.Use(GatePriority.Visible);
        bool changed;
        await syncing.WaitAsync(ct);
        try
        {
            var stamp = LikesStamp(); heartsAsked = false;
            changed = await HoldAgainstHeartsAsync(jf, a, ct);
            heartsLast = DateTime.UtcNow; heartsNext = DateTime.MinValue; heartsFailed = 0;
            if (!changed) heartsStamp = stamp; else heartsStamp = LikesStamp();
        }
        catch (Exception)
        {
            heartsAsked = true; heartsNext = DateTime.UtcNow.AddMinutes(Math.Min(10, 1 << Math.Min(heartsFailed++, 4)));
            throw;
        }
        finally { syncing.Release(); }
        if (changed) Changed?.Invoke();
        return changed;
    }

    async Task<bool> HoldAgainstHeartsAsync(JellyfinClient jf, JellyfinAccount a, CancellationToken ct)
    {
        // what the phone changed first: a like it took away is not brought back by its heart
        var folded = await FoldInAsync(jf, ct);
        if (!accountRead) throw new InvalidOperationException("the account could not be read");
        var lib = Library; var ids = JellyfinCopies(lib);
        IReadOnlyList<string> InLibrary(string key) => ids.TryGetValue(key, out var l) ? l : [];
        List<HeartSync.Like> likes; Dictionary<string, long> gone = []; HeartSync.Met? was; bool pending; JsonObject before;
        lock (listLock)
        {
            likes = (Profile["favorites"] as JsonArray ?? []).OfType<JsonObject>().Select(f => new HeartSync.Like(FavoriteSync.Key(f), FavoriteSync.LikedAt(f), IdOf(lib, S(f, "p")))).ToList();
            foreach (var g in (Profile["favgone"] as JsonArray ?? []).OfType<JsonObject>()) { var k = FavoriteSync.Key(g); gone[k] = Math.Max(gone.GetValueOrDefault(k), FavoriteSync.LikedAt(g)); }
            was = HeartSync.Read(Profile[HeartSync.Field]); pending = Profile[HeartSync.CleanField] is null;
            before = new() { ["favorites"] = Profile["favorites"]?.DeepClone(), ["favgone"] = Profile["favgone"]?.DeepClone() };
        }
        var songs = (await jf.HeartsAsync(a, ct)).Select(t => lib.ByJellyfinId(Norm(t.JellyfinId)) ?? t).DistinctBy(t => Norm(t.JellyfinId)).ToDictionary(t => Norm(t.JellyfinId));
        var hearts = songs.Select(s => new HeartSync.Heart(s.Key, Matching.MatchKey(s.Value))).ToList();
        var said = await jf.HeartStatesAsync(a, HeartSync.Ask(likes, was, hearts, InLibrary), ct);
        if (was is null) { before["hearts"] = new JsonArray(hearts.Select(h => (JsonNode)h.Id!).ToArray()); HeartsBackup!(this, before); }
        var plan = HeartSync.Decide(likes, gone, was, hearts, InLibrary, id => said.GetValueOrDefault(id), pending, Now());

        // Jellyfin's side; one that could not be written is not noted as being on both, so it goes with the next try
        Exception? failed = null; var on = plan.On;
        foreach (var (l, id) in plan.HeartOn.Take(HeartsAtOnce))
            try { if (await jf.SetHeartAsync(a, id, true, ct)) on[l.Key] = new(id, l.W); } catch (Exception e) when (!ct.IsCancellationRequested) { failed = e; break; }
        foreach (var (key, b, off) in plan.HeartOff)
        {
            if (failed is null) try { foreach (var id in off) await jf.SetHeartAsync(a, id, false, ct); continue; } catch (Exception e) when (!ct.IsCancellationRequested) { failed = e; }
            on[key] = b;
        }
        if (plan.HeartOn.Count > HeartsAtOnce) heartsAsked = true;

        // this side: somebody may have pressed a heart meanwhile, and that press wins
        var mine = false; var noted = false;
        lock (listLock)
        {
            var favs = Profile["favorites"] as JsonArray ?? new JsonArray();
            foreach (var l in plan.Unlike)
                foreach (var f in favs.OfType<JsonObject>().Where(f => FavoriteSync.Key(f) == l.Key && FavoriteSync.LikedAt(f) <= l.W).ToList()) { favs.Remove(f); Removed(f); mine = true; }
            var have = favs.OfType<JsonObject>().Select(FavoriteSync.Key).ToHashSet();
            var goneNow = (Profile["favgone"] as JsonArray ?? []).OfType<JsonObject>().ToLookup(FavoriteSync.Key, FavoriteSync.LikedAt);
            foreach (var (h, w) in plan.Like)
            {
                if (goneNow[h.Key].Any(g => g >= w) || !have.Add(h.Key)) continue;
                var e = EntryJson(songs[h.Id]); e["w"] = w; favs.Add(e); mine = true;
            }
            if (mine) { Profile["favorites"] = favs; own = null; }
            if (was is null || !HeartSync.Same(was.On, on)) { Profile[HeartSync.Field] = HeartSync.Write(new(Math.Max(Now(), (was?.At ?? 0) + 1), on)); noted = true; }
        }
        if (mine) ProfileRev++;
        if (mine || noted) await PushAsync(jf, ct);
        if (failed is not null) throw failed;
        return mine || folded;
    }

    static string? IdOf(Library lib, string path) => (lib.ByPath(path)?.JellyfinId ?? Matching.JellyfinIdIn(path)) is { Length: > 0 } id ? Norm(id) : null;

    (Library For, Dictionary<string, List<string>> Ids)? songIds;
    /// <summary>Every Jellyfin id of each song, a song's copies together.</summary>
    Dictionary<string, List<string>> JellyfinCopies(Library lib)
    {
        if (songIds is { } s && ReferenceEquals(s.For, lib)) return s.Ids;
        var d = new Dictionary<string, List<string>>();
        foreach (var t in lib.All) if (t.Source == TrackSource.Jellyfin && t.JellyfinId is { Length: > 0 } id) { var k = Matching.MatchKey(t); if (!d.TryGetValue(k, out var l)) d[k] = l = []; l.Add(Norm(id)); }
        songIds = (lib, d); return d;
    }
}

public sealed partial class JellyfinClient
{
    /// <summary>The songs this account hearted in Jellyfin, all of them or an error: an answer that is short, or that names a song without a heart (a server that does not know the question), is none.</summary>
    public async Task<List<Track>> HeartsAsync(JellyfinAccount a, CancellationToken ct = default)
    {
        const int page = 500; var res = new List<Track>();
        while (true)
        {
            var o = await Send(HttpMethod.Get, $"{a.Server}/Users/{a.UserId}/Items?IncludeItemTypes=Audio&Recursive=true&Filters=IsFavorite&SortBy=SortName&EnableUserData=true&EnableImages=false&EnableTotalRecordCount=true&StartIndex={res.Count}&Limit={page}", a.Token, null, ct);
            if (o?["Items"] is not JsonArray items || o["TotalRecordCount"] is not JsonValue v || !v.TryGetValue<int>(out var total)) throw new InvalidDataException("Jellyfin's list of hearts is no list");
            foreach (var i in items)
            {
                if (i is not JsonObject || i["Id"] is null || i["UserData"]?["IsFavorite"] is not JsonValue f || !f.TryGetValue<bool>(out var heart) || !heart) throw new InvalidDataException("Jellyfin's list of hearts has a song without one");
                res.Add(ToTrack(a.Server, i));
            }
            if (res.Count == total) return TrackTitles.CleanAll(res);
            if (items.Count == 0 || res.Count > total) throw new InvalidDataException($"Jellyfin's list of hearts is not whole: {res.Count} of {total}");
        }
    }

    /// <summary>Of each of these songs: has this account hearted it, and played it. One Jellyfin does not name is not in the answer.</summary>
    public async Task<Dictionary<string, HeartSync.State>> HeartStatesAsync(JellyfinAccount a, IReadOnlyList<string> ids, CancellationToken ct = default)
    {
        var res = new Dictionary<string, HeartSync.State>();
        foreach (var some in ids.Chunk(50))
        {
            var o = await Send(HttpMethod.Get, $"{a.Server}/Users/{a.UserId}/Items?Ids={string.Join(',', some)}&IncludeItemTypes=Audio&Recursive=true&EnableUserData=true&EnableImages=false", a.Token, null, ct);
            if (o?["Items"] is not JsonArray items) throw new InvalidDataException("Jellyfin did not say which songs have a heart");
            foreach (var i in items.OfType<JsonObject>())
                if (i["Id"] is JsonValue v && v.TryGetValue<string>(out var id) && i["UserData"] is JsonObject d && d["IsFavorite"] is JsonValue f && f.TryGetValue<bool>(out var heart))
                    res[id.Replace("-", "").ToLowerInvariant()] = new(heart, d["Played"] is JsonValue p && p.TryGetValue<bool>(out var played) && played || d["PlayCount"] is JsonValue c && c.TryGetValue<int>(out var n) && n > 0);
        }
        return res;
    }

    /// <summary>Gives or takes a song's heart. False when Jellyfin has no such song; an error when it could not be done.</summary>
    public async Task<bool> SetHeartAsync(JellyfinAccount a, string id, bool on, CancellationToken ct = default)
    {
        // the newer address first (10.9), then the older one
        foreach (var path in new[] { $"/UserFavoriteItems/{id}?userId={a.UserId}", $"/Users/{a.UserId}/FavoriteItems/{id}" })
            try { await Send(on ? HttpMethod.Post : HttpMethod.Delete, a.Server + path, a.Token, null, ct); return true; }
            catch (HttpRequestException e) when (e.StatusCode is HttpStatusCode.NotFound or HttpStatusCode.MethodNotAllowed) { }
        return false;
    }
}
