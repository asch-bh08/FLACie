using System.Text.Json.Nodes;

namespace FLACie.Core;

/// <summary>
/// An account's hearts in Jellyfin and its liked songs in FLACie are one thing (4u8). What both sides agreed on last is kept in the profile ("hearts": whose, when,
/// the Jellyfin ids), so a heart missing on one side is known to be taken away there or new on the other. Rules, the same as the phone's (HeartSync.kt):
/// the first time the two are only joined; a like goes only for a song Jellyfin itself says is no longer hearted, a heart only for a known un-like; a Jellyfin
/// without any heart, or one that lost most of them at once, takes no like away. A heart carries no time: one from before the first time comes after the dated likes.
/// </summary>
public static class HeartSync
{
    public const string ProfileKey = "hearts";
    /// <summary>How many hearts are given or taken in one go: the account can save nothing else meanwhile.</summary>
    public const int AtOnce = 40;

    /// <param name="Id">The song's Jellyfin id, <see cref="Norm"/>.</param>
    public sealed record Heart(string Id, string Path, string Title, string Artist);
    /// <param name="Put">Those of [Ids] FLACie hearted itself, for a like: they say nothing of what the person did in Jellyfin (<see cref="FavouriteCopies"/>).</param>
    public sealed record Agreed(long At, HashSet<string> Ids, HashSet<string> Put);
    /// <param name="Waiting">Agreed hearts Jellyfin did not show although nobody can say they were taken away: asked about again next time.</param>
    public sealed record Plan(JsonArray Likes, JsonArray Gone, bool Changed, List<string> Put, List<string> Take, HashSet<string> Waiting);

    public static string Norm(string? id) => (id ?? "").Replace("-", "").ToLowerInvariant();

    /// <summary>What was agreed last for this account; null when that was never, or was another account's.</summary>
    public static Agreed? AgreedOf(JsonObject profile, string userId)
    {
        if (profile[ProfileKey] is not JsonObject o || Norm(Text(o["u"])) != Norm(userId) || o["ids"] is not JsonArray ids) return null;
        static HashSet<string> Set(JsonArray? a) => (a ?? []).Select(x => Norm(Text(x))).Where(x => x.Length > 0).ToHashSet();
        return new(At(o), Set(ids), Set(o["put"] as JsonArray));
    }
    static string? Text(JsonNode? n) => n is JsonValue v && v.TryGetValue<string>(out var s) ? s : null;
    static long At(JsonObject o) => o["at"] is JsonValue v && v.TryGetValue<long>(out var at) ? at : 0;

    public static JsonObject ToJson(string userId, Agreed a)
    {
        static JsonArray List(IEnumerable<string> s) => new(s.Order(StringComparer.Ordinal).Select(x => (JsonNode)JsonValue.Create(x)!).ToArray());
        return new() { ["u"] = Norm(userId), ["at"] = a.At, ["ids"] = List(a.Ids), ["put"] = List(a.Put) };
    }

    /// <summary>Of two devices' copies of what was agreed, the later one that is this account's.</summary>
    public static JsonNode? Later(JsonNode? here, JsonNode? there, string userId)
    {
        static bool Mine(JsonNode? n, string u) => n is JsonObject o && Norm(Text(o["u"])) == Norm(u);
        if (!Mine(there, userId)) return Mine(here, userId) ? here : null;
        return !Mine(here, userId) || At((JsonObject)there!) > At((JsonObject)here!) ? there : here;
    }

    sealed class Songs
    {
        readonly HashSet<string> ids = [], keys = [];
        public void Add(Heart h) { ids.Add(h.Id); if (h.Title.Length > 0) keys.Add(Matching.MatchKey(h.Title, h.Artist)); }
        public void Add(JsonObject like) { if (IdIn(like) is { } id) ids.Add(id); keys.Add(FavoriteSync.Key(like)); }
        public bool Has(JsonObject like) => IdIn(like) is { } id && ids.Contains(id) || keys.Contains(FavoriteSync.Key(like));
        public bool Has(Heart h) => ids.Contains(h.Id) || h.Title.Length > 0 && keys.Contains(Matching.MatchKey(h.Title, h.Artist));
    }
    static string? IdIn(JsonObject like) => Matching.JellyfinIdIn(Text(like["p"]) ?? "") is { Length: > 0 } id ? Norm(id) : null;
    static bool Same(JsonObject like, Heart h) => IdIn(like) == h.Id || h.Title.Length > 0 && FavoriteSync.Key(like) == Matching.MatchKey(h.Title, h.Artist);

    /// <param name="hearts">Every song hearted in Jellyfin now.</param>
    /// <param name="unhearted">The agreed ones that Jellyfin, asked about each, has and says are not hearted.</param>
    /// <param name="idOf">The Jellyfin song a like stands for, null when Jellyfin has none.</param>
    public static Plan Of(JsonArray likes, JsonArray gone, Agreed? agreed, IReadOnlyList<Heart> hearts, IReadOnlyList<Heart> unhearted, Func<JsonObject, string?> idOf, long now)
    {
        var there = new Songs(); foreach (var h in hearts) there.Add(h);
        // no heart at all, or most of them gone at once, is a Jellyfin that lost its records sooner than somebody's choice: nothing is un-liked for it
        var empty = agreed is { Ids.Count: > 0 } && hearts.Count == 0;
        var lost = agreed is not null && unhearted.Count > 2 && unhearted.Count * 2 > agreed.Ids.Count;
        var taken = new Songs(); if (agreed is not null && !empty && !lost) foreach (var h in unhearted) taken.Add(h);
        var waiting = empty ? agreed!.Ids.ToHashSet() : [];

        var outLikes = new JsonArray(); var outGone = (JsonArray)gone.DeepClone(); var put = new List<string>(); var changed = false;
        var here = new Songs();
        foreach (var l in likes.OfType<JsonObject>())
        {
            here.Add(l);
            if (!there.Has(l))
            {
                // (liked again since the two agreed: that is the later word)
                if (taken.Has(l) && FavoriteSync.LikedAt(l) <= agreed!.At)
                {
                    var g = (JsonObject)l.DeepClone(); g["w"] = Math.Max(now, FavoriteSync.LikedAt(l) + 1); outGone.Insert(0, g); changed = true;
                    continue;
                }
                if (idOf(l) is { Length: > 0 } id && Norm(id) is var n && !waiting.Contains(n) && !put.Contains(n)) put.Add(n);
            }
            outLikes.Add(l.DeepClone());
        }
        while (outGone.Count > FavoriteSync.KeepRemovals) outGone.RemoveAt(outGone.Count - 1);

        var take = new List<Heart>(); var added = new Songs();
        foreach (var h in hearts)
        {
            if (here.Has(h) || added.Has(h)) continue;
            var known = agreed?.Ids.Contains(h.Id) == true;
            var unliked = gone.OfType<JsonObject>().Where(g => Same(g, h)).Select(g => (long?)FavoriteSync.LikedAt(g)).Max();
            if (agreed is not null && unliked is { } w && (known || w > agreed.At)) { take.Add(h); continue; }
            var like = new JsonObject { ["p"] = h.Path, ["t"] = h.Title, ["a"] = h.Artist, ["w"] = Math.Max(agreed is null || known ? 0 : now, unliked + 1 ?? 0) };
            outLikes.Insert(0, like); added.Add(h); changed = true;
        }
        return new(outLikes, outGone, changed, put, take.Where(h => !added.Has(h)).Select(h => h.Id).ToList(), waiting);
    }

    /// <summary>What the two agree on after [plan], of which [put] and [took] got through.</summary>
    public static Agreed After(Plan plan, Agreed? was, IReadOnlyList<Heart> hearts, IReadOnlyCollection<string> put, IReadOnlyCollection<string> took, long now)
    {
        var ids = hearts.Select(h => h.Id).Concat(put).Concat(plan.Waiting).Except(took).ToHashSet();
        // (never earlier than a like it covers: another device's clock may run ahead)
        return new(plan.Likes.OfType<JsonObject>().Select(FavoriteSync.LikedAt).Append(now).Max(), ids, (was?.Put ?? []).Concat(put).Where(ids.Contains).ToHashSet());
    }
}
