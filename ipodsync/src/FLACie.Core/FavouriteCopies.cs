using System.Text.Json.Nodes;

namespace FLACie.Core;

/// <summary>
/// Takes another account's favourites back out of a profile they were copied into (owner, 30 Nov: before b148 his hearts were copied into his
/// dad's account; "…"). A copy is an entry identical to one of [source]'s, song and saved time ("w"…"favgone" with the time now, or the
/// other account's phone would merge it straight back (FavoriteSync: the latest of a favourite and a removal wins).
/// </summary>
public static class FavouriteCopies
{
    /// <summary>How many favourites a synced profile holds (the key is the profile's spelling, not the app's word).</summary>
    public static int Count(JsonObject profile) => (profile["favorites"] as JsonArray)?.Count ?? 0;

    public static (JsonObject Profile, int Removed) RemoveCopied(JsonObject source, JsonObject target, long nowMs)
    {
        var copied = (source["favorites"] as JsonArray ?? []).OfType<JsonObject>().Select(f => f.ToJsonString()).ToHashSet();
        var outProfile = (JsonObject)target.DeepClone();
        var favs = outProfile["favorites"] as JsonArray ?? [];
        var gone = outProfile["favgone"] as JsonArray ?? [];
        var keep = new JsonArray(); var removed = 0;
        foreach (var f in favs.OfType<JsonObject>())
        {
            if (!copied.Contains(f.ToJsonString())) { keep.Add(f.DeepClone()); continue; }
            removed++;
            var g = (JsonObject)f.DeepClone(); g["w"] = nowMs; gone.Insert(0, g);
        }
        outProfile["favorites"] = keep;
        outProfile["favgone"] = (JsonArray)gone.DeepClone();
        if (removed > 0) outProfile["updated"] = nowMs;
        return (outProfile, removed);
    }
}
