using System.Text.Json.Nodes;

namespace FLACie.Core;

/// <summary>
/// Likes are one thing (4u8): an account's liked songs here and its hearts in Jellyfin. This says what has to change on which side; nothing is asked or written
/// here. The account keeps which songs were on both sides when they were last held together (<see cref="Met"/>), and only those can be taken away:
/// <list type="bullet">
/// <item>the first time, the two lists are joined;</item>
/// <item>a like goes only when it was on both sides, was not given again since, and Jellyfin says of that very song that it has no heart (a list it is not in is not enough);</item>
/// <item>a heart goes only when it was on both sides and the account keeps the removal, with its time;</item>
/// <item>an empty list from Jellyfin, or one that misses a great part at once, takes nothing away.</item>
/// </list>
/// The Android app follows the same rules (HeartSync.kt).
/// </summary>
public static class HeartSync
{
    /// <param name="Id">The like's own Jellyfin song, when its path names one.</param>
    /// <param name="W">When it was liked (ms); 0 when that is not known.</param>
    public sealed record Like(string Key, long W, string? Id = null);
    public sealed record Heart(string Id, string Key);
    /// <summary>A song that was on both sides: its Jellyfin id, and when its like was given.</summary>
    public sealed record Both(string Id, long W);
    /// <summary>What was on both sides, by song, and when that was written down.</summary>
    public sealed record Met(long At, IReadOnlyDictionary<string, Both> On);
    /// <summary>What Jellyfin says of one song for this account.</summary>
    public sealed record State(bool Heart, bool Played);

    public sealed class Plan
    {
        /// <summary>Hearts that become likes, with the time to keep for them.</summary>
        public List<(Heart Heart, long W)> Like { get; } = [];
        /// <summary>Likes to take away: the heart was taken away in Jellyfin.</summary>
        public List<Like> Unlike { get; } = [];
        public List<(Like Like, string Id)> HeartOn { get; } = [];
        public List<(string Key, Both Was, List<string> Ids)> HeartOff { get; } = [];
        /// <summary>What is on both sides once <see cref="Like"/> and <see cref="Unlike"/> are done; the hearts are added as each is written.</summary>
        public Dictionary<string, Both> On { get; } = [];
        /// <summary>Likes left out for now: they may have been copied from another account (<see cref="FavouriteCopies"/>).</summary>
        public int Held { get; set; }
        /// <summary>Jellyfin's answer was not trusted to take likes away.</summary>
        public bool Doubt { get; set; }
    }

    /// <summary>More likes than this going at once (or half of them, if that is more) is not somebody taking hearts away.</summary>
    public const int ManyAtOnce = 10;

    static List<string> IdsOf(Like l, Func<string, IReadOnlyList<string>> inLibrary, Both? met)
    {
        var ids = new List<string>();
        void Add(string? id) { if (id is { Length: > 0 } && !ids.Contains(id)) ids.Add(id); }
        Add(l.Id); foreach (var id in inLibrary(l.Key)) Add(id); Add(met?.Id);
        return ids;
    }

    static (string Key, Both Was)? MetOf(string key, IEnumerable<string?> ids, Met? was, Dictionary<string, string> byId)
    {
        if (was is null) return null;
        if (was.On.TryGetValue(key, out var b)) return (key, b);
        foreach (var id in ids) if (id is not null && byId.TryGetValue(id, out var k)) return (k, was.On[k]);   // (its title was changed since)
        return null;
    }
    static Dictionary<string, string> ById(Met? was) { var d = new Dictionary<string, string>(); foreach (var (k, b) in was?.On ?? new Dictionary<string, Both>()) d.TryAdd(b.Id, k); return d; }

    /// <summary>The songs Jellyfin has to be asked about one by one before <see cref="Decide"/>: every copy of a like that is not among the hearts.</summary>
    public static List<string> Ask(IEnumerable<Like> likes, Met? was, IReadOnlyList<Heart> hearts, Func<string, IReadOnlyList<string>> inLibrary)
    {
        var byId = ById(was); var keys = hearts.Select(h => h.Key).ToHashSet(); var ids = hearts.Select(h => h.Id).ToHashSet(); var ask = new List<string>(); var seen = new HashSet<string>();
        foreach (var l in likes)
        {
            var met = MetOf(l.Key, [l.Id, .. inLibrary(l.Key)], was, byId); var mine = IdsOf(l, inLibrary, met?.Was);
            if (keys.Contains(l.Key) || mine.Any(ids.Contains)) continue;
            ask.AddRange(mine.Where(seen.Add));
        }
        return ask;
    }

    /// <param name="gone">The account's removed likes, each with its time.</param>
    /// <param name="inLibrary">A song's Jellyfin ids in the library, its copies too.</param>
    /// <param name="state">Jellyfin's answer about one song (<see cref="Ask"/>); null when it did not name it.</param>
    /// <param name="copiesPending">The account may still hold likes copied from another (4u4): those it never played stay out of Jellyfin.</param>
    public static Plan Decide(IEnumerable<Like> likes, IReadOnlyDictionary<string, long> gone, Met? was, IReadOnlyList<Heart> hearts,
        Func<string, IReadOnlyList<string>> inLibrary, Func<string, State?> state, bool copiesPending, long now)
    {
        var plan = new Plan(); var byId = ById(was); var claimed = new HashSet<string>(); var off = new List<(Like Like, string Key, Both Was)>();
        var byKey = hearts.ToLookup(h => h.Key); var heartIds = hearts.Select(h => h.Id).ToHashSet();
        foreach (var l in likes.GroupBy(l => l.Key).Select(g => g.MaxBy(l => l.W)!))
        {
            var library = inLibrary(l.Key); var met = MetOf(l.Key, [l.Id, .. library], was, byId); var ids = IdsOf(l, inLibrary, met?.Was);
            var on = byKey[l.Key].Select(h => h.Id).Concat(ids.Where(heartIds.Contains)).Distinct().ToList();
            if (on.Count > 0) { claimed.UnionWith(on); plan.On[l.Key] = new(met is { } m0 && on.Contains(m0.Was.Id) ? m0.Was.Id : on[0], l.W); continue; }
            var there = ids.Where(i => state(i) is not null).ToList();
            if (there.FirstOrDefault(i => state(i)!.Heart) is { } still) { plan.On[l.Key] = new(still, l.W); continue; }   // (the list missed it)
            if (met is { } m && l.W <= m.Was.W)
            {
                if (there.Contains(m.Was.Id)) { off.Add((l, m.Key, m.Was)); continue; }
                // the song it was is not there: swapped for another file (the heart goes to that one), or only missing now, and then the like stays
                if (there.Count > 0) plan.HeartOn.Add((l, there[0]));
                else if (library.Contains(m.Was.Id)) plan.On[l.Key] = m.Was;
                continue;
            }
            if (there.Count == 0) continue;   // not in Jellyfin: a like here only, until it is
            if (copiesPending && met is null && l.W < FavouriteCopies.MixedUntilMs && !there.Any(i => state(i)!.Played)) { plan.Held++; continue; }
            plan.HeartOn.Add((l, there[0]));
        }
        plan.Doubt = off.Count > 0 && (hearts.Count == 0 || off.Count > Math.Max(ManyAtOnce, was!.On.Count / 2));
        foreach (var (l, _, b) in off) if (plan.Doubt) plan.On[l.Key] = b; else plan.Unlike.Add(l);

        foreach (var g in hearts.Where(h => !claimed.Contains(h.Id)).GroupBy(h => h.Key))
        {
            var met = MetOf(g.Key, g.Select(h => (string?)h.Id), was, byId);
            var goneAt = Math.Max(gone.GetValueOrDefault(g.Key, -1), met is { } k ? gone.GetValueOrDefault(k.Key, -1) : -1);
            if (met is { } m && goneAt > m.Was.W) { plan.HeartOff.Add((m.Key, m.Was, g.Select(h => h.Id).Distinct().ToList())); continue; }
            // Jellyfin keeps no time for a heart: one from before the two met goes below the likes that have one, a new one is of now. Later than its last removal, or a merge takes it away
            var w = was is null ? goneAt + 1 : Math.Max(now, goneAt + 1);
            plan.Like.Add((g.First(), w)); plan.On[g.Key] = new(g.First().Id, w);
        }
        return plan;
    }

    // ---- kept in the account's profile under "hearts": { at, on: { song: [id, w] } } ----

    public const string Field = "hearts";
    /// <summary>In the profile once the copied likes were taken out of this account (4u4), or it was the one they came from: nothing is held back any more.</summary>
    public const string CleanField = "likesClean";

    public static Met? Read(JsonNode? o)
    {
        if (o is not JsonObject h || h["on"] is not JsonObject on) return null;
        var d = new Dictionary<string, Both>();
        foreach (var (k, v) in on) if (v is JsonArray { Count: 2 } a && a[0] is JsonValue i && i.TryGetValue<string>(out var id) && a[1] is JsonValue t && t.TryGetValue<long>(out var w)) d[k] = new(id, w);
        return new(At(h), d);
    }
    public static JsonObject Write(Met m)
    {
        var on = new JsonObject(); foreach (var (k, b) in m.On.OrderBy(x => x.Key, StringComparer.Ordinal)) on[k] = new JsonArray(b.Id, b.W);
        return new() { ["at"] = m.At, ["on"] = on };
    }
    public static long At(JsonNode? o) => o is JsonObject h && h["at"] is JsonValue v && v.TryGetValue<long>(out var at) ? at : 0;
    public static bool Same(IReadOnlyDictionary<string, Both> a, IReadOnlyDictionary<string, Both> b) => a.Count == b.Count && a.All(x => b.TryGetValue(x.Key, out var y) && x.Value == y);
}
