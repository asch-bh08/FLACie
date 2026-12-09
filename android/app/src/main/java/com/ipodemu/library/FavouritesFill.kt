package com.ipodemu.library

import com.ipodemu.playback.OfflineFirst
import com.ipodemu.playback.SignalState
import kotlin.random.Random

/**
 * What Autoplay adds when the queue is the person's favourites: more favourites, never other songs (owner, 9 Dec: "I ask it to play my favs ... why is
 * it playing songs not in my favs?"; Autoplay filled the end of the favourites with similar songs, picked from the whole library even with no signal).
 * Pure, unit-tested.
 */
object FavouritesFill {
    /** The songs the person chose for the queue (Autoplay's own left out) are all favourites, and more than one. */
    fun applies(chosen: List<String>, isFavourite: (String) -> Boolean): Boolean = chosen.size >= 2 && chosen.all(isFavourite)

    /**
     * Up to [n] favourites, shuffled: those not [seen] in this queue or lately first; when every one has played, they go round again (except [justPlayed]).
     * With no signal only downloaded ones; on a weak line the downloaded ones first.
     */
    fun <T> pick(favourites: List<T>, key: (T) -> String, seen: Set<String>, isLocal: (T) -> Boolean, state: SignalState, n: Int, random: Random = Random.Default,
                 justPlayed: Set<String> = emptySet()): List<T> {
        val fresh = favourites.filter { key(it) !in seen }
        var pool = fresh.ifEmpty { favourites.filter { key(it) !in justPlayed } }
        if (state == SignalState.OFFLINE) pool = pool.filter(isLocal).ifEmpty { favourites.filter { isLocal(it) && key(it) !in justPlayed } }
        val shuffled = pool.distinctBy(key).shuffled(random)
        return (if (state == SignalState.WEAK) OfflineFirst.list(shuffled, isLocal) else shuffled).take(n)
    }
}
