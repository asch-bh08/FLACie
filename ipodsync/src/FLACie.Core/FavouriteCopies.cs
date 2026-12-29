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

    /// <summary>The Jellyfin ids FLACie hearted for this account's likes (<see cref="HeartSync"/>): not a sign that the person knows the song.</summary>
    public static HashSet<string> HeartedByFlacie(JsonObject profile, string userId) => HeartSync.AgreedOf(profile, userId)?.Put ?? [];

    /// <param name="own">Whether the account knows the song itself (played or hearted it): such a copy stays (4u4).</param>
    /// <param name="mixedUntilMs">Until when hearts were copied: a song of both from before then is a copy too, though [source] hearted it again since.</param>
    public static (JsonObject Profile, int Removed) RemoveCopied(JsonObject source, JsonObject target, long nowMs, Func<string, bool>? own = null, long mixedUntilMs = 0)
    {
        static string Song(JsonObject f) => Matching.MatchKey(f["t"]?.GetValue<string>() ?? "", f["a"]?.GetValue<string>() ?? "");
        var theirs = (source["favorites"] as JsonArray ?? []).OfType<JsonObject>().ToLookup(Song, FavoriteSync.LikedAt);
        bool Copied(JsonObject f) { var w = FavoriteSync.LikedAt(f); return theirs[Song(f)].Any(x => x == w || w < mixedUntilMs) && own?.Invoke(Song(f)) != true; }
        var outProfile = (JsonObject)target.DeepClone();
        var favs = outProfile["favorites"] as JsonArray ?? [];
        var gone = outProfile["favgone"] as JsonArray ?? [];
        var keep = new JsonArray(); var removed = 0;
        foreach (var f in favs.OfType<JsonObject>())
        {
            if (!Copied(f)) { keep.Add(f.DeepClone()); continue; }
            removed++;
            var g = (JsonObject)f.DeepClone(); g["w"] = nowMs; gone.Insert(0, g);
        }
        outProfile["favorites"] = keep;
        outProfile["favgone"] = (JsonArray)gone.DeepClone();
        if (removed > 0) outProfile["updated"] = nowMs;
        return (outProfile, removed);
    }
}
