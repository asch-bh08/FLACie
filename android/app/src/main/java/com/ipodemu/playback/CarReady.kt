package com.ipodemu.playback

import com.ipodemu.App

/**
 * When a list of the car can be answered while FLACie is still starting (3r9, 25 Dec). The car waited for the library to be read twice: as it was last shown, which is
 * whole, and again from the lists it is made of, with their covers looked over. The first is enough to answer with; the car is told if the second says anything else.
 */
object CarReady {
    /** Waits, off the main thread, until [id] can be answered or [wanted] says nobody waits any more. */
    fun list(app: App, id: String, waitMs: Long = 20_000, wanted: () -> Boolean = { true }) {
        if (!BrowseTree.needsLibrary(id)) return
        val lib = app.library; val end = System.currentTimeMillis() + waitMs
        CoverWait.until({ lib.loaded || lib.tracks.isNotEmpty() || !wanted() }, waitMs)
        if (lib.loaded || !wanted() || (lib.tracks.isNotEmpty() && whole(app, id))) return
        CoverWait.until({ lib.loaded || !wanted() }, (end - System.currentTimeMillis()).coerceAtLeast(0))
    }

    /** Every song of the playlist, the liked songs or the ones played lately is found already. A song saved under an older address is only found in the lists read
     *  second: played too soon, a playlist of 54 songs once queued 20, so such a list waits as before. */
    private fun whole(app: App, id: String): Boolean {
        val user = app.userData; val list = BrowseTree.listBehind(id)
        val paths = when {
            list.startsWith("pl:") -> steady { user.playlists.toList() }.firstOrNull { "pl:" + it.id == list }?.let { pl -> steady { pl.paths.toList() } } ?: return false
            list == BrowseTree.FAVORITES -> steady { user.favorites.toList() }
            list == BrowseTree.RECENT -> steady { user.recents.toList() }.take(100)
            else -> return true
        }
        // (one with no length and no album is only what the playlist remembered of it)
        return paths.all { p -> app.library.resolve(p, user.meta[p])?.let { it.durationMs > 0 || it.album.isNotEmpty() } == true }
    }

    /** The playlist tiles' covers, once there is a library to find them in: a car that started FLACie found hardly any, and showed placeholders. */
    fun covers(app: App, load: (String) -> Unit) {
        list(app, BrowseTree.PLAYLISTS, 60_000)
        val src = AppBrowseSource(app)
        for ((id, _) in src.playlists()) src.playlistSummary(id).second?.let(load)
    }
}
