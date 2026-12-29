using System.Text.Json.Nodes;

namespace FLACie.Core;

/// <summary>Keeps this account's Jellyfin hearts and its liked songs the same (<see cref="HeartSync"/>): after a load, soon after a like, and when Jellyfin says a heart changed.</summary>
public sealed partial class UserSession
{
    public static int HeartsAfterMs = 1500;
    /// <summary>The hearts are looked at again at least this often: a heart given while Jellyfin's messages were not heard is found then.</summary>
    static readonly TimeSpan HeartsEvery = TimeSpan.FromMinutes(15);
    readonly SemaphoreSlim hearting = new(1, 1);
    int heartsSoon;
    string heartsStamp = "";
    DateTime heartsNext;
    volatile bool heartsAsked;
    /// <summary>Songs Jellyfin took no heart for (it no longer has them): not sent again before the next start, nor in the way of the others.</summary>
    readonly HashSet<string> heartless = [];

    string LikesStamp() { lock (listLock) return (Profile["favorites"]?.ToJsonString() ?? "") + (Profile["favgone"]?.ToJsonString() ?? ""); }
    public bool HeartsDue => ProfileLoaded && !Loading && Jellyfin is not null && SongsKnown && (heartsAsked || DateTime.UtcNow >= heartsNext);

    /// <summary>A UserDataChanged message from Jellyfin: every play sends one, so only a heart that is not as agreed counts.</summary>
    public void HeardHearts(JsonNode? data)
    {
        if (Jellyfin is not { } a || data is not JsonObject o || HeartSync.Norm(o["UserId"]?.ToString()) is { Length: > 0 } u && u != HeartSync.Norm(a.UserId)) return;
        HeartSync.Agreed? agreed; lock (listLock) agreed = HeartSync.AgreedOf(Profile, a.UserId);
        if (agreed is null) return;
        foreach (var d in (o["UserDataList"] as JsonArray ?? []).OfType<JsonObject>())
            if (d["IsFavorite"] is JsonValue v && v.TryGetValue<bool>(out var on) && Library.ByJellyfinId(d["ItemId"]?.ToString() ?? "") is not null
                && agreed.Ids.Contains(HeartSync.Norm(d["ItemId"]?.ToString())) != on) { heartsAsked = true; heartsNext = default; return; }
    }

    /// <summary>Carries a like to Jellyfin in a moment, in the background; many together go once.</summary>
    void HeartsSoon(JellyfinClient jf)
    {
        if (Jellyfin is null || !SongsKnown || LikesStamp() == heartsStamp || Interlocked.Exchange(ref heartsSoon, 1) == 1) return;
        _ = Task.Run(async () =>
        {
            try { await Task.Delay(HeartsAfterMs); Volatile.Write(ref heartsSoon, 0); await SyncHeartsAsync(jf); }
            catch (Exception) { }   // (heartsNext says when it is tried again)
            finally { Volatile.Write(ref heartsSoon, 0); }
        });
    }

    /// <summary>Makes the hearts in Jellyfin and the liked songs the same. True when the liked songs changed. Throws when Jellyfin does not answer: then nothing changed.</summary>
    public async Task<bool> SyncHeartsAsync(JellyfinClient jf, CancellationToken ct = default)
    {
        if (!ProfileLoaded || Jellyfin is not { } a || !SongsKnown) return false;
        await hearting.WaitAsync(ct);
        try
        {
            heartsNext = DateTime.UtcNow.AddMinutes(1);   // (a try that fails; set further off below)
            using var prio = JellyfinGate.Use(GatePriority.Visible);
            var any = false;
            for (var round = 0; round < 100; round++)
            {
                var (changed, more) = await HeartsOnceAsync(jf, a, ct);
                any |= changed;
                if (!more) break;
            }
            heartsNext = DateTime.UtcNow + HeartsEvery;
            return any;
        }
        finally { hearting.Release(); }
    }

    async Task<(bool Changed, bool More)> HeartsOnceAsync(JellyfinClient jf, JellyfinAccount a, CancellationToken ct)
    {
        // what other devices liked, un-liked and agreed on first; asked outside the lock that saves wait for
        await syncing.WaitAsync(ct);
        try { await FoldInAsync(jf, ct); } finally { syncing.Release(); }
        heartsAsked = false;
        HeartSync.Agreed? agreed; lock (listLock) agreed = HeartSync.AgreedOf(Profile, a.UserId);
        var lib = Library;
        HeartSync.Heart Of(Track t) { var mine = lib.Resolve(t.Path, t.Title, t.Artist) ?? t; return new(HeartSync.Norm(t.JellyfinId), mine.Path, mine.Title, mine.Artist); }
        var hearts = (await jf.HeartsAsync(a, ct)).Select(Of).ToList();
        var have = hearts.Select(h => h.Id).ToHashSet();
        var missing = agreed is null || hearts.Count == 0 ? [] : agreed.Ids.Where(id => !have.Contains(id)).ToList();
        // the list alone takes nothing away: each missing song is asked for itself (a song Jellyfin no longer has is no un-like either)
        var said = missing.Count == 0 ? [] : await jf.HeartedAsync(a, missing, ct);
        hearts.AddRange(said.Where(x => x.Hearted).Select(x => Of(x.Song)));
        var unhearted = said.Where(x => !x.Hearted).Select(x => Of(x.Song)).ToList();

        await syncing.WaitAsync(ct);
        try
        {
            HeartSync.Plan plan; var now = Now(); string stamp;
            lock (listLock)
            {
                // (signed in as another, or another device agreed on something meanwhile: from the start)
                if (Jellyfin?.UserId != a.UserId) return (false, false);
                if (HeartSync.AgreedOf(Profile, a.UserId)?.At != agreed?.At) return (false, true);
                var likes = Profile["favorites"] as JsonArray ?? []; var gone = Profile["favgone"] as JsonArray ?? [];
                if (agreed is null) KeepLikesBefore(likes, gone, hearts);
                plan = HeartSync.Of(likes, gone, agreed, hearts, unhearted, l => (lib.ByPath(S(l, "p")) is { JellyfinId: { Length: > 0 } id } ? id : null) ?? LikedOnJellyfin(lib, l), now);
                if (plan.Changed) { Profile["favorites"] = plan.Likes; Profile["favgone"] = plan.Gone; own = null; }
                stamp = LikesStamp();
            }
            List<string> put = [], took = []; Exception? failed = null;
            var left = plan.Put.Where(id => !heartless.Contains(id)).ToList(); var wantPut = left.Take(HeartSync.AtOnce).ToList(); var wantTake = plan.Take.Take(HeartSync.AtOnce).ToList();
            try
            {
                foreach (var id in wantPut) if (await jf.SetHeartAsync(a, id, true, ct)) put.Add(id); else heartless.Add(id);
                foreach (var id in wantTake) if (await jf.SetHeartAsync(a, id, false, ct)) took.Add(id);
            }
            catch (Exception e) { failed = e; }
            var after = HeartSync.After(plan, agreed, hearts, put, took, now);
            var news = agreed is null || !after.Ids.SetEquals(agreed.Ids);
            if (news || plan.Changed)
            {
                lock (listLock) Profile[HeartSync.ProfileKey] = HeartSync.ToJson(a.UserId, after);
                if (plan.Changed) { ProfileRev++; Changed?.Invoke(); }
                await PushAsync(jf, ct);
            }
            if (failed is not null) throw failed;
            heartsStamp = stamp;
            return (plan.Changed, left.Count > wantPut.Count || took.Count > 0 && plan.Take.Count > wantTake.Count);
        }
        finally { syncing.Release(); }
    }

    string? LikedOnJellyfin(Library lib, JsonObject like) =>
        lib.Resolve(S(like, "p"), S(like, "t"), S(like, "a")) is not { } t || Matching.MatchKey(t) != Matching.MatchKey(S(like, "t"), S(like, "a")) ? null
        : t.JellyfinId is { Length: > 0 } id ? id : CopyOnJellyfin(lib, t);

    /// <summary>Both lists as they were before they were first joined, kept once beside the saved library. When that cannot be written, nothing is joined.</summary>
    void KeepLikesBefore(JsonArray likes, JsonArray gone, IEnumerable<HeartSync.Heart> hearts)
    {
        if (CachePath is not { } c) return;
        var file = Path.Combine(Path.GetDirectoryName(c)!, Id + ".likes-before.json");
        if (File.Exists(file)) return;
        Directory.CreateDirectory(Path.GetDirectoryName(file)!);
        SafeFile.Write(file, new JsonObject
        {
            ["at"] = Now(), ["favorites"] = likes.DeepClone(), ["favgone"] = gone.DeepClone(),
            ["hearts"] = new JsonArray(hearts.Select(h => (JsonNode)new JsonObject { ["id"] = h.Id, ["t"] = h.Title, ["a"] = h.Artist }).ToArray()),
        }.ToJsonString());
    }
}
