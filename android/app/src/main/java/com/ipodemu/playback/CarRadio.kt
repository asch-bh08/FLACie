package com.ipodemu.playback

import com.ipodemu.App
import com.ipodemu.library.FlacieWebClient
import com.ipodemu.library.LiveRadio
import com.ipodemu.library.RadioStations
import com.ipodemu.library.TapToEar
import com.ipodemu.library.Track
import com.ipodemu.player.SavedStations
import com.ipodemu.player.radioCache
import com.ipodemu.player.radioSeeds
import com.ipodemu.player.stationCovers
import java.util.concurrent.ConcurrentHashMap
import kotlinx.coroutines.launch

/**
 * Radio for the car (owner, 13 Dec, queue 1d0: "…"): the same stations and mixes the phone's Radio page shows (Your stations, Local radio
 * for the area picked there, Popular near you, Mixes for you), and "…". Called on the browse thread: the lists from the web are kept for ten
 * minutes, so the car's Radio tab opens at once after the first time, and with no signal it shows what it had (never waits for a time-out).
 */
object CarRadio {
    /** How long the car waits for the web: the Radio tab for its lists, a search for the stations and songs it adds to the library's own. */
    private const val WAIT_MS = 2_500L; const val SEARCH_WAIT_MS = 2_000L
    @Volatile private var online: () -> Boolean = { false }
    /** A list of the Radio tab came after the car was answered: it is told to look again (set by PlaybackService). */
    @Volatile var onNews: (() -> Unit)? = null
    private const val FRESH_MS = 10 * 60_000L
    private val lists = WebLists<LiveRadio.Station>(WAIT_MS, FRESH_MS, { online() }) { onNews?.invoke() }
    private val found = WebLists<LiveRadio.Station>(SEARCH_WAIT_MS, FRESH_MS, { online() })
    @Volatile private var savedAskedAt = 0L

    private fun country() = java.util.Locale.getDefault().country.uppercase()

    /** The area Local radio is for, as picked on the phone's Radio page. */
    fun area(app: App): String? = app.getSharedPreferences("radio", 0).getString("region", "")?.takeIf { it.isNotBlank() }

    /** FLACie Web's address when stations play through it (it then says the song on air), else "". */
    fun server(app: App): String = FlacieWebClient(app.prefs).let { if (it.available) app.prefs.flacieWebUrl else "" }

    private fun cached(app: App, key: String, fetch: () -> List<LiveRadio.Station>): List<LiveRadio.Station> {
        online = { app.player.online() }
        return lists.get(key) { fetch().also(LiveRadio::remember) }
    }

    fun stations(app: App, list: String): List<LiveRadio.Station> =
        if (list == BrowseTree.SAVED) saved(app) else fromWeb(app, list)?.let { (key, fetch) -> cached(app, key, fetch) } ?: emptyList()

    /** What to ask the web for one of the tab's lists: the name it is kept under and the asking; null when there is nothing to ask. */
    private fun fromWeb(app: App, list: String): Pair<String, () -> List<LiveRadio.Station>>? {
        val web = FlacieWebClient(app.prefs)
        return when (list) {
            BrowseTree.LOCAL -> area(app)?.takeIf { web.available }?.let { r -> "local:$r" to { web.radioLocal(country(), r) } }
            BrowseTree.POPULAR -> "popular" to {
                (if (web.available) try { web.radioLive(country(), "", "") } catch (_: Exception) { emptyList() } else emptyList()).ifEmpty { LiveRadio.fetch(country(), "", "") }
            }
            else -> null
        }
    }

    /** The tab is being opened: all its lists are asked for at once. One after the other they held it for up to three waits on a weak line (3r9, 25 Dec). */
    fun coming(app: App) {
        online = { app.player.online() }
        for (l in listOf(BrowseTree.LOCAL, BrowseTree.POPULAR)) fromWeb(app, l)?.let { (key, fetch) -> lists.start(key) { fetch().also(LiveRadio::remember) } }
    }

    /** Your stations: the phone's copy, loaded once from the phone and the server when the Radio page hasn't been opened yet. */
    private fun saved(app: App): List<LiveRadio.Station> {
        if (SavedStations.list.isEmpty() && System.currentTimeMillis() - savedAskedAt > FRESH_MS) {
            savedAskedAt = System.currentTimeMillis()
            // the phone's own copy is there at once; the server's, on a weak line, is not waited for longer than the tab's other lists
            try { kotlinx.coroutines.runBlocking { kotlinx.coroutines.withTimeoutOrNull(WAIT_MS) { savedScope.launch { SavedStations.load(app) }.join() } } } catch (_: Exception) { }
        }
        return SavedStations.list
    }

    private val savedScope = kotlinx.coroutines.CoroutineScope(kotlinx.coroutines.SupervisorJob() + kotlinx.coroutines.Dispatchers.IO +
        kotlinx.coroutines.CoroutineExceptionHandler { _, _ -> })

    private fun askNames(app: App, q: String): List<LiveRadio.Station> {
        val web = FlacieWebClient(app.prefs)
        return (if (web.available) try { web.radioLive(country(), "", q) } catch (_: Exception) { emptyList() } else emptyList()).ifEmpty { LiveRadio.fetch(country(), "", q) }.also(LiveRadio::remember)
    }
    /** A search is coming: the directory is asked now. */
    fun findComing(app: App, q: String) { online = { app.player.online() }; found.start(q.lowercase()) { askNames(app, q) } }

    /** Stations whose names hold the words: the ones the phone knows first, then the directory's (only with signal). */
    fun find(app: App, query: String): List<LiveRadio.Station> {
        val q = query.trim(); if (q.isEmpty()) return emptyList()
        val known = LiveRadio.filter((saved(app) + LiveRadio.known.values).distinctBy { it.id }, query = q)
        online = { app.player.online() }
        val more = found.get(q.lowercase()) { askNames(app, q) }
        return (known + more).distinctBy { it.id }
    }

    @Volatile private var seedsFor = -1
    @Volatile private var seeds: List<Triple<String, String, String>> = emptyList()
    /** Mixes for you, as the phone's Radio page offers them (worked out again only when the library changes size). */
    fun mixes(app: App): List<Triple<String, String, String>> {
        val songs = app.library.tracks
        if (seedsFor != songs.size) { seeds = radioSeeds(songs); seedsFor = songs.size; mixCovers.clear() }
        return seeds
    }

    private val notWords = Regex("[^\\p{L}\\p{N}]+")
    /** The songs that can be in the mix at all: every word of it stands somewhere in the song's names. The station's own look takes four names of each song apart into
     *  words, and did so for every song, for each of ten mixes, whenever the library had grown: seconds of a phone's work behind the Radio tab (3r9, 25 Dec). */
    internal fun near(query: String, songs: List<Track>): List<Track> {
        val words = query.lowercase().split(notWords).filter { it.isNotEmpty() }
        return songs.filter { t -> words.all { w -> t.artist.contains(w, true) || t.albumArtist.contains(w, true) || t.genre.contains(w, true) || t.album.contains(w, true) } }
    }

    private fun mixSongs(app: App, query: String, take: Int): List<RadioStations.Song> =
        radioCache(app).get(query)?.stations?.firstOrNull()?.songs ?: RadioStations.fromLibrary(query, near(query, app.library.tracks), take)?.songs.orEmpty()

    /** A mix's cover: one of its songs' (the station the phone kept, else the library's songs for it). */
    // kept until the library changes size: each one is a search through every song, done for all the mixes each time the tab was opened
    fun mixCover(app: App, query: String): String? = mixCovers.getOrPut(query) { stationCovers(app, mixSongs(app, query, 40)).firstOrNull().orEmpty() }.ifEmpty { null }
    private val mixCovers = ConcurrentHashMap<String, String>()

    /**
     * A mix's songs, as the phone's station page plays them: the server's station for it (kept on the phone for ten minutes) or one made from the library,
     * the songs you have from the library and the rest streamed through FLACie Web.
     */
    fun mixTracks(app: App, query: String): List<Track> {
        val cache = radioCache(app)
        val web = FlacieWebClient(app.prefs)
        var stations = cache.get(query)?.takeIf { cache.fresh(it) || !web.available || !app.player.online() }?.stations
        // at most 6 s on the server: with a weak signal the car's Radio button waited a minute and looked dead (owner, 14 Dec); the kept mix or
        // the library's own then
        if (stations == null && web.available && app.player.online()) stations = try {
            java.util.concurrent.CompletableFuture.supplyAsync { web.radioStations(query) }.get(6, java.util.concurrent.TimeUnit.SECONDS).also { if (it.isNotEmpty()) cache.put(query, it) }
        } catch (_: Exception) { null }
        val st = stations?.firstOrNull() ?: cache.get(query)?.stations?.firstOrNull() ?: RadioStations.fromLibrary(query, near(query, app.library.tracks)) ?: return emptyList()
        val url = if (web.available) app.prefs.flacieWebUrl else ""
        return st.songs.mapNotNull { s -> app.library.findSong(s.title, s.artist) ?: if (url.isEmpty()) null else TapToEar.track(url, s.artist, s.title, "", s.durationMs) }
    }

    private val credits = Regex("\\s*(;|,|&|/|\\s+(feat\\.?|ft\\.?|featuring)\\s+)\\s*", RegexOption.IGNORE_CASE)

    /** "Start radio from this song": the song plays on and a mix of its artist follows it (of its genre when the artist's has nothing else). On the browse thread. */
    fun startFrom(app: App, t: Track) {
        val artist = t.artist.split(credits).firstOrNull { it.isNotBlank() }?.trim()?.takeIf { !it.contains("various", true) }
        var q = ""; var songs = emptyList<Track>()
        for (c in listOfNotNull(artist, t.genre.trim().ifEmpty { null })) {
            songs = mixTracks(app, c)
            if (songs.any { it.path != t.path }) { q = c; break }
        }
        android.os.Handler(android.os.Looper.getMainLooper()).post {
            if (q.isEmpty()) app.player.carNote("No radio for “${t.title}” yet")
            else { app.player.radioAfter(t, songs, CarText.mixName(q)); app.player.carNote(CarText.mixName(q) + " plays next") }
        }
    }

    /** The playing station is in Your stations. */
    fun isSaved(app: App): Boolean = app.player.current?.takeIf { LiveRadio.isLive(it) }?.let(LiveRadio::stationOf)?.let { SavedStations.isSaved(it.id) } == true

    /** Saves the playing station to Your stations or takes it off (as the ☆ on the phone does); true when it is saved now. */
    fun toggleSaved(app: App, st: LiveRadio.Station): Boolean { SavedStations.toggle(app, st); return SavedStations.isSaved(st.id) }
}
