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

    /** The page open, as the web names it ("/album/..."), so "play this playlist" can mean the one looked at; a playlist by its name ([listName]), as its id is
     *  this phone's own. Null: a page the DJ has no word for. */
    fun pathOf(s: Screen, listName: (String) -> String?): String? = when (s) {
        Screen.Home -> "/"
        is Screen.EditPlaylist -> named("playlist", listName(s.id))
        is Screen.Detail -> when (s.kind) {
            DetailKind.ALBUM -> named("album", s.id); DetailKind.ARTIST -> named("artist", s.id); DetailKind.GENRE -> named("genre", s.id)
            DetailKind.USER -> named("playlist", listName(s.id)); DetailKind.FAVORITES -> "/liked"; DetailKind.RECENT -> "/recent"
            else -> null
        }
        else -> SCREENS.entries.firstOrNull { it.value == s && it.key != "charts" }?.let { "/" + it.key }
    }
    private fun named(page: String, name: String?): String? = name?.takeIf { it.isNotBlank() }?.let { "/" + page + "/" + java.net.URLEncoder.encode(it, "UTF-8").replace("+", "%20") }

    /** "album/<key>": one page by name, as [com.ipodemu.playback.PlayerController] found it here; null for any other word. */
    fun namedScreen(page: String): Screen? {
        val id = page.substringAfter('/', "")
        if (id.isBlank()) return null
        return when (page.substringBefore('/')) {
            "playlist" -> Screen.Detail(DetailKind.USER, id); "album" -> Screen.Detail(DetailKind.ALBUM, id)
            "artist" -> Screen.Detail(DetailKind.ARTIST, id); "genre" -> Screen.Detail(DetailKind.GENRE, id)
            else -> null
        }
    }
}

/** Shows what the DJ was asked for: a page, a part of Now Playing, or one of its menus. */
internal fun openForDj(app: App, nav: PlayerNav, page: String) {
    val t = app.player.current
    fun go(s: Screen) { nav.nowPlaying = false; nav.sheet = null; if (s == Screen.Home) nav.home() else nav.push(s) }
    DjPages.PARTS[page]?.let { part -> if (t != null) { nav.coverFrom = null; nav.nowPlaying = true; app.ui.djPart = part }; return }
    if (page.startsWith("search/")) { app.ui.searchQuery = page.substringAfter('/'); go(Screen.Search); return }
    DjPages.namedScreen(page)?.let { go(it); return }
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
