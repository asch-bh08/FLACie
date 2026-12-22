package com.ipodemu.player

import com.ipodemu.App
import com.ipodemu.library.FlacieWebClient
import com.ipodemu.library.JellyfinPaths
import com.ipodemu.library.Track

/**
 * Which songs "Make a version" is for (parity list 1j): only songs FLACie Web has in Jellyfin, on a phone that knows a FLACie Web. The sheet itself is
 * [makeVersionSheet].
 */
internal object RemixUi {
    /** The Jellyfin song to remix: the track's own, else your library's copy of the same song (a song FLACie just downloaded plays from its
     *  download, not from Jellyfin: 15 Dec, 1o9) */
    fun itemOf(t: Track, find: (String, String) -> Track?): String? =
        JellyfinPaths.idOf(t.path) ?: find(t.title, t.artist)?.let { JellyfinPaths.idOf(it.path) }

    private fun item(app: App, t: Track) = itemOf(t) { ti, ar -> app.library.findSong(ti, ar) }

    fun available(app: App, t: Track): Boolean = t.isMusic && !app.ui.guest && item(app, t) != null && FlacieWebClient(app.prefs).available

    fun open(app: App, nav: PlayerNav, t: Track) { item(app, t)?.let { nav.sheet = makeVersionSheet(app, nav, t, it) } }
}
