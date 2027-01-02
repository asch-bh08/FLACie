package com.ipodemu.library

/**
 * Merging favourites between devices, by the same rule as FLACie Web (FavoriteSync.cs): each favourite carries when it was made ("w", ms) and each
 * removal is kept with its time (the profile's "favgone"); per song (title and artist) the latest of the two wins. Before, devices only added each
 * other's favourites together, so a song unfavourited on one device came straight back from any other that still had it.
 */
object FavoriteSync {
    data class Fav(val p: String, val t: String, val a: String, val w: Long)
    const val KEEP_REMOVALS = 1000

    internal fun key(f: Fav) = if (f.t.isNotBlank()) matchKey(f.t, f.a) else "p:" + f.p

    /** The newest like first; those of one moment, and those without a time (last), by title and artist: two devices' lists put together are in no order of their
     *  own, and the phone and the web show the same one (NewestFirst in FavoriteSync.cs). [names]: each path's title and artist. */
    fun newestFirst(added: List<String>, at: Map<String, Long>, names: Map<String, Pair<String, String>>): List<String> =
        added.sortedWith(compareByDescending<String> { at[it] ?: 0L }.thenBy { names[it]?.first.orEmpty().lowercase() }.thenBy { names[it]?.second.orEmpty().lowercase() })

    /** What of this device's likes and removals the account's copy has not got yet: a like or removal it has, it has under the same path and time. */
    fun unsent(local: List<Fav>, account: List<Fav>): List<Fav> { val there = account.mapTo(HashSet()) { it.p to it.w }; return local.filter { (it.p to it.w) !in there } }

    /** The favourites to keep (in order, local first) and the removals to remember. */
    fun merge(local: List<Fav>, localGone: List<Fav>, remote: List<Fav>, remoteGone: List<Fav>): Pair<List<Fav>, List<Fav>> {
        val gone = HashMap<String, Fav>()
        for (g in localGone + remoteGone) { val k = key(g); val had = gone[k]; if (had == null || g.w > had.w) gone[k] = g }
        val favs = LinkedHashMap<String, Fav>()
        // the same song favourited on two devices: one entry, under this device's path, with the later time
        for (f in local + remote) { val k = key(f); val had = favs[k]; if (had == null) favs[k] = f else if (f.w > had.w) favs[k] = f.copy(p = had.p) }
        val out = favs.filter { (k, f) -> gone[k]?.let { f.w > it.w } ?: true }.values.toList()
        return out to gone.values.sortedByDescending { it.w }.take(KEEP_REMOVALS)
    }
}
