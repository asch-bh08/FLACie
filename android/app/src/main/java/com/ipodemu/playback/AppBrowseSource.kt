package com.ipodemu.playback

import com.ipodemu.App
import com.ipodemu.library.Group
import com.ipodemu.library.Track
import com.ipodemu.library.offline.DownloadMark
import com.ipodemu.library.offline.DownloadMarks
import com.ipodemu.library.offline.OfflineState

/** The app's own lists, as [BrowseSource]. Called on a background thread by the media library service. */
class AppBrowseSource(private val app: App) : BrowseSource {
    private fun resolve(paths: Collection<String>): List<Track> = paths.mapNotNull { app.library.resolve(it, app.userData.meta[it]) }

    override fun recent(): List<Track> = resolve(steady { app.userData.recents.toList() }.take(100))
    override fun favorites(): List<Track> = resolve(steady { app.userData.favorites.toList() }.asReversed().take(BrowseTree.MAX_QUEUE))
    override fun downloaded(): List<Track> = app.offline.entries.filter { it.state == OfflineState.DONE }.map { it.toTrack() }
    /** The playlists with songs on the phone, as Offline music shows them (in-memory look-ups only: a car asks for all the playlists at once). A playlist
     *  90% downloaded used to be left out until its last songs came (owner, 2 Nov). */
    override fun downloadedPlaylists(): List<Pair<String, String>> {
        if (app.offline.doneCount == 0) return emptyList()
        val hidden = app.prefs.hiddenPlaylists
        return steady { app.userData.playlists.toList() }.filter { it.id !in hidden && steady { it.paths.toList() }.any { p -> app.offline.stateOf(p) == com.ipodemu.library.offline.OfflineState.DONE } }.map { it.id to it.name }
    }
    override fun downloadedAlbums(): List<Group> {
        if (app.offline.doneCount == 0) return emptyList()
        return app.library.albums().filter { g -> DownloadMarks.ofList(g.tracks.map { it.path }) { p -> app.offline.stateOf(p) } == DownloadMark.DOWNLOADED }
    }
    override fun isDownloaded(path: String): Boolean = app.offline.isDownloaded(path)
    override fun quality(t: Track): String? = CarLabel.qualityOf(t)
    override fun playlists(): List<Pair<String, String>> { val hidden = app.prefs.hiddenPlaylists; return steady { app.userData.playlists.toList() }.filter { it.id !in hidden }.map { it.id to it.name } }
    override fun playlistTracks(id: String): List<Track> = steady { app.userData.playlists.toList() }.firstOrNull { it.id == id }?.let { pl -> resolve(steady { pl.paths.toList() }) } ?: emptyList()
    override fun playlistSummary(id: String): Pair<Int, String?> = steady { app.userData.playlists.toList() }.firstOrNull { it.id == id }?.let { pl ->
        val paths = steady { pl.paths.toList() }; paths.size to BrowseTree.playlistCover(paths.asSequence().take(30).mapNotNull { app.library.resolve(it, app.userData.meta[it]) }.toList())
    } ?: (0 to null)
    override fun allSongs(): List<Track> = app.library.songs()
    override fun resume(): Track? = app.player.carryOnSong()
    override fun quickPicks(): List<Track> = com.ipodemu.player.quickPicksForCar(app)
    // the phone's More music, for the car's search (a guest has no downloads, and offline the catalog can't be asked)
    // (no signal: not asked at all, so the car's search answers at once from the phone instead of waiting out a network timeout: owner, 5 Dec)
    override fun catalog(query: String): List<BrowseTree.CatalogSong> =
        if (app.ui.guest || !app.player.online()) emptyList() else catalogLists(app).get(query.trim()) { askCatalog(query.trim()) }
    private fun askCatalog(query: String) = com.ipodemu.library.WebCatalog.songs(query, 10).map { BrowseTree.CatalogSong(it.artist, it.title, it.album, it.durationMs) }
    /** The catalog and the station directory are asked at the same time, not one after the other. */
    override fun searchComing(query: String) {
        if (query.isEmpty()) return
        if (!app.ui.guest) catalogLists(app).start(query) { askCatalog(query) }
        CarRadio.findComing(app, query)
    }
    override fun song(path: String): Track? = resolve(listOf(path)).firstOrNull()
    override fun station(id: String) = com.ipodemu.library.LiveRadio.known[id]
    private val owned by lazy { app.library.songs().mapTo(HashSet()) { com.ipodemu.library.matchKey(it.title, it.artist) } }
    override fun owns(title: String, artist: String): Boolean = com.ipodemu.library.matchKey(title, artist) in owned
    override fun albums(): List<Group> = app.library.albums()
    override fun artists(): List<Group> = app.library.artists()
    override fun newAlbums(): List<Group> = app.library.recentAlbums(BrowseTree.NEW_ALBUMS)
    override fun search(query: String): List<Track> {
        val q = query.trim().lowercase(); if (q.isEmpty()) return emptyList()
        // spaces ignored too ("golddust" finds "Gold Dust", as the phone's Search); with no signal only the songs on the phone, which can play (owner, 5 Dec:
        // search in the car offline)
        val glued = q.replace(" ", "")
        val offline = offline()
        fun hit(t: Track) = t.title.lowercase().contains(q) || t.artist.lowercase().contains(q) || t.album.lowercase().contains(q) ||
            (glued.length >= 3 && t.title.lowercase().replace(" ", "").contains(glued))
        return app.library.songs().asSequence().filter { (!offline || BrowseTree.onPhone(it, this)) && hit(it) }.take(50).toList()
    }

    // Radio, as the phone's Radio page has it (owner, 13 Dec, queue 1d0)
    override fun offline() = !app.player.online()
    override fun radioComing() = CarRadio.coming(app)
    override fun stations(list: String) = CarRadio.stations(app, list)
    override fun localArea() = CarRadio.area(app)
    override fun mixes() = CarRadio.mixes(app)
    override fun mixCover(query: String) = CarRadio.mixCover(app, query)
    override fun mixTracks(query: String) = CarRadio.mixTracks(app, query)
    override fun findStations(query: String) = CarRadio.find(app, query)
    override fun radioServer() = CarRadio.server(app)
    override fun hasGenre(query: String) = app.library.songs().any { it.genre.equals(query, ignoreCase = true) }

    private companion object {
        @Volatile private var lists: WebLists<BrowseTree.CatalogSong>? = null
        fun catalogLists(app: App) = lists ?: synchronized(this) { lists ?: WebLists<BrowseTree.CatalogSong>(CarRadio.SEARCH_WAIT_MS, 10 * 60_000L, { app.player.online() }).also { lists = it } }
    }
}
