package com.ipodemu.player

import com.ipodemu.App
import com.ipodemu.library.LiveRadio

/** Where each page the DJ can be asked for lives on the phone (the web's is PlayerBar's PageControlAsync): the names are FLACie.Core's DjControls. */
object DjPages {
    /** Now Playing's own pages, by the name of their tab. */
    val PARTS = mapOf("lyrics" to "lyrics", "visualisers" to "viz", "queue" to "queue", "info" to "info", "player" to "art")
    /** What "open the Jam" does: in one already it is shown, not left for a new one of your own (as on the web). */
    fun jam(arg: String, inJam: Boolean) = if (arg == "leave") "leave" else if (inJam) "show" else "start"
    val SCREENS: Map<String, Screen> = mapOf(
        "home" to Screen.Home, "library" to Screen.Sources, "settings" to Screen.Settings, "search" to Screen.Search, "devices" to Screen.Devices, "jam" to Screen.Jam,
        "downloads" to Screen.DownloadLog, "headphones" to Screen.Headphones, "import" to Screen.Import, "radio" to Screen.Radio, "stations" to Screen.Stations,
        "account" to Screen.Account, "playlists" to Screen.Lib(LibKind.PLAYLISTS), "albums" to Screen.Lib(LibKind.ALBUMS), "artists" to Screen.Lib(LibKind.ARTISTS),
        "songs" to Screen.Lib(LibKind.SONGS), "genres" to Screen.Lib(LibKind.GENRES), "liked" to Screen.Detail(DetailKind.FAVORITES),
        "recent" to Screen.Detail(DetailKind.RECENT), "charts" to Screen.Library,   // (a tab of Explore: openForDj)
    )
}

/** Shows what the DJ was asked for: a page, a part of Now Playing, or one of its menus. */
internal fun openForDj(app: App, nav: PlayerNav, page: String) {
    val t = app.player.current
    fun go(s: Screen) { nav.nowPlaying = false; nav.sheet = null; if (s == Screen.Home) nav.home() else nav.push(s) }
    DjPages.PARTS[page]?.let { part -> if (t != null) { nav.coverFrom = null; nav.nowPlaying = true; app.ui.djPart = part }; return }
    val song = if (t != null && LiveRadio.isLive(t)) null else t
    when (page) {
        "eq" -> nav.sheet = eqSheet(app)
        "artist" -> song?.let { go(Screen.Detail(DetailKind.ARTIST, it.albumArtist.ifEmpty { it.artist })) }
        "album" -> song?.let { go(Screen.Detail(DetailKind.ALBUM, it.albumKey)) }
        "share" -> song?.let { shareTrack(app, it) }
        "remix" -> song?.let { RemixUi.open(app, nav, it) }
        "car" -> app.ui.carOpen = true
        "dj" -> openDjSettings(nav)
        "charts" -> { app.ui.exploreTab = "Charts"; go(Screen.Library) }
        else -> DjPages.SCREENS[page]?.let(::go)
    }
}
