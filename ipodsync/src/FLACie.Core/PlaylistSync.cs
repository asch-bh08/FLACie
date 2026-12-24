using System.Text.Json.Nodes;

namespace FLACie.Core;

/// <summary>
/// One playlist changed on two devices before either saw the other's change. The newer copy used to win whole, so a song just added on the phone went when one was
/// added on the web. What the account held when it was last read or saved ([was]) says what each side did since: both sides' additions and removals count.
/// </summary>
public static class PlaylistSync
{
    static string S(JsonObject o, string k) => o[k] is JsonValue v && v.TryGetValue<string>(out var s) ? s : "";
    public static long Edited(JsonObject? o) => o?["m"] is JsonValue v && v.TryGetValue<long>(out var m) ? m : 0;
    static string Key(JsonObject e) => S(e, "t").Length > 0 ? Matching.MatchKey(S(e, "t"), S(e, "a")) : "p:" + S(e, "p");
    static List<JsonObject> Songs(JsonObject list) => (list["tracks"] as JsonArray ?? []).OfType<JsonObject>().ToList();
    static bool Same(JsonNode? a, JsonNode? b) => (a?.ToJsonString() ?? "") == (b?.ToJsonString() ?? "");

    /// <summary>Folds the account's copy ([theirs]) into [mine]; true when mine changed.</summary>
    public static bool Merge(JsonObject mine, JsonObject theirs, JsonObject? was)
    {
        var (m, t) = (Edited(mine), Edited(theirs));
        if (m == t) return false;
        if (was is null || Edited(was) == m || Edited(was) == t)
        {
            // only one side changed it since (or there is nothing to tell by): the newer one
            if (t <= m) return false;
            foreach (var k in Fields) if (theirs.ContainsKey(k)) mine[k] = theirs[k]?.DeepClone();
            mine["m"] = t;
            return true;
        }
        var (newer, older) = t > m ? (theirs, mine) : (mine, theirs);
        // the newer copy's songs in its order, without what the other took out, then what the other added
        var before = Songs(was).Select(Key).ToHashSet(); var kept = Songs(older).Select(Key).ToHashSet();
        var songs = Songs(newer).Where(e => !before.Contains(Key(e)) || kept.Contains(Key(e))).ToList();
        var have = songs.Concat(Songs(newer)).Select(Key).ToHashSet();
        songs.AddRange(Songs(older).Where(e => !before.Contains(Key(e)) && have.Add(Key(e))));
        var tracks = new JsonArray(songs.Select(e => e.DeepClone()).ToArray());
        foreach (var k in Fields.Where(k => k != "tracks"))
        {
            // the name and who may see it: the side that changed it, the newer when both did
            var from = Same(newer[k], was[k]) && older.ContainsKey(k) ? older : newer;
            if (from.ContainsKey(k) && !ReferenceEquals(from, mine)) mine[k] = from[k]?.DeepClone();
        }
        mine["tracks"] = tracks;
        mine["m"] = Math.Max(m, t) + 1;   // newer than either, so every device takes it
        return true;
    }
    static readonly string[] Fields = ["n", "tracks", "pub", "with"];
}
