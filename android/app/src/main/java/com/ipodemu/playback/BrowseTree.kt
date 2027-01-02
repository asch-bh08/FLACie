package com.ipodemu.playback

import com.ipodemu.library.Group
import com.ipodemu.library.LiveRadio
import com.ipodemu.library.Track

/** What the car (Android Auto), a Bluetooth head unit and voice search browse. The lists come from the library; this file only shapes them. */
interface BrowseSource {
    fun recent(): List<Track>
    fun favorites(): List<Track>
    /** Every song on the phone for listening without signal, as the Downloads folder lists them. */
    fun downloaded(): List<Track>
    /** The playlists (id to name, as [playlists] gives them) whose every song is downloaded. */
    fun downloadedPlaylists(): List<Pair<String, String>> = emptyList()
    /** The albums whose every song is downloaded. */
    fun downloadedAlbums(): List<Group> = emptyList()
    /** What the song's file is ("Hi-Res 24/96", "FLAC", "MP3 320", [CarLabel]), or null when not known. An in-memory look-up too. */
    fun quality(t: Track): String? = null
    /** This song is on the phone (an in-memory look-up: it is asked of every row of a list). */
    fun isDownloaded(path: String): Boolean = false
    /** id to name. */
    fun playlists(): List<Pair<String, String>>
    fun playlistTracks(id: String): List<Track>
    /** How many songs a playlist has and its first song's cover, without reading every song (a car asks for all the playlists at once). */
    fun playlistSummary(id: String): Pair<Int, String?> = playlistTracks(id).let { it.size to it.firstOrNull()?.artKey }
    fun albums(): List<Group>
    fun artists(): List<Group>
    fun search(query: String): List<Track>
    /** Every song, for Shuffle all. */
    fun allSongs(): List<Track>
    /** The engine's Quick picks, the same songs the phone's Home shows (only ones this phone has: a song still to be fetched can't be started from the car). */
    fun quickPicks(): List<Track> = emptyList()
    /** Songs the online catalog has for a search (as the phone's Search shows under More music); none when offline or without downloads. */
    fun catalog(query: String): List<BrowseTree.CatalogSong> = emptyList()
    /** The song the queue of last time was at (the one in the player, or the saved one), for Home's Continue; null when there is nothing to carry on with. */
    fun resume(): Track? = null
    /** The library has this song already (so the catalog's copy is not offered). */
    fun owns(title: String, artist: String): Boolean = false

    // Radio, as the phone's Radio page has it (owner, 13 Dec, queue 1d0: "…")
    /** The live stations of one of Radio's lists ([BrowseTree.SAVED], [BrowseTree.LOCAL], [BrowseTree.POPULAR]). */
    fun stations(list: String): List<LiveRadio.Station> = emptyList()
    /** The area Local radio is for ("West Midlands"), null when none is picked. */
    fun localArea(): String? = null
    /** Mixes for you: (what it is made from, its name, a line about it), as the Radio page's tiles. */
    fun mixes(): List<Triple<String, String, String>> = emptyList()
    /** A mix's cover (one of its songs'), or null. */
    fun mixCover(query: String): String? = null
    /** A mix's songs, ready to play. */
    fun mixTracks(query: String): List<Track> = emptyList()
    /** Live stations whose names hold the words, for the car's search. */
    fun findStations(query: String): List<LiveRadio.Station> = emptyList()
    /** The library has songs of this genre ("jazz"), so the car's search can offer a mix of it. */
    fun hasGenre(query: String): Boolean = false
    /** The song at this path, whatever list it is in now (one the car still shows may have left the list it was picked from). */
    fun song(path: String): Track? = allSongs().firstOrNull { it.path == path }
    /** A station the car was given earlier, also when its list has changed since. */
    fun station(id: String): LiveRadio.Station? = null
    /** The Radio tab is coming: its lists from the web are asked for now, all at once. */
    fun radioComing() {}
    /** The albums that came in last, newest first, as the phone's Recently added has them. */
    fun newAlbums(): List<Group> = emptyList()
    /** Nothing can be fetched now: only what is on the phone plays. */
    fun offline(): Boolean = false
    /** A search is coming: what must be asked of the web is asked now, all at once. */
    fun searchComing(query: String) {}
    /** FLACie Web's address when stations play through it (it then says the song on air), "" when they play from their own address. */
    fun radioServer(): String = ""
}

/**
 * One row of the browse tree: a folder you can open and/or a song or set of songs you can play. [grid]: the car shows its children as big covers (albums,
 * playlists, artists) instead of a list. [playGrid]: the same for the things in it you play straight off (Radio's stations and mixes). [group]: the heading it sits under in a list (Home's sections). [icon]: a drawable's name for a row with no cover (the tabs,
 * Favourites, Shuffle all). [offline]: the song is on the phone, so the car marks it as downloaded. [cover]: this one row is drawn as a big cover in
 * a list (Home's recent songs and playlists).
 */
class BrowseNode(
    val id: String, val title: String, val subtitle: String?, val browsable: Boolean, val playable: Boolean, val artKey: String?, val path: String? = null,
    val grid: Boolean = false, val group: String? = null, val icon: String? = null, val offline: Boolean = false, val cover: Boolean = false,
    val playGrid: Boolean = false,
)

/** A play request: the songs of the list the person picked from, and where to start. */
class Resolved(val tracks: List<Track>, val index: Int)

/**
 * The browse tree, pure and unit-tested. The car shows the root as four tabs (Android Auto's most): Home (Continue, Quick picks, your playlists, the songs played lately),
 * Radio (your stations, local radio, popular near you and mixes, as big covers), Playlists (covers) and Library (Albums, Artists, Favourites and the rest; owner, 13 Dec, queue 1d0). A song's id carries the list it was picked from, so playing it queues that list (what a person
 * expects in a car), not the one song. Lists are paged and capped: a car screen shows a handful, and the answer to one call must stay small.
 */
object BrowseTree {
    const val ROOT = "root"
    const val HOME = "home"; const val SHUFFLE = "shuffle"
    /** Carry on with the queue of last time (play pressed on the car's card before anything was picked). */
    const val RESUME = "resume"
    /** The folder of every downloaded song inside Downloads. */
    const val DOWNLOADED_SONGS = "dlsongs"
    const val RADIO = "radio"; const val LIBRARY = "library"
    /** Radio's lists of live stations. */
    const val SAVED = "saved"; const val LOCAL = "local"; const val POPULAR = "popular"
    /** How many stations each of Radio's lists shows (the phone's page shows about as many). */
    const val RADIO_EACH = 14
    /** Recently added: albums, and how many. */
    const val ADDED = "added"; const val NEW_ALBUMS = 30
    const val QUICK = "quick"; const val RECENT = "recent"; const val FAVORITES = "favorites"; const val PLAYLISTS = "playlists"; const val ALBUMS = "albums"; const val ARTISTS = "artists"; const val DOWNLOADED = "downloaded"
    private const val SEP = '\u001F'
    const val MAX_PAGE = 100
    /** A play request never queues more than this many songs (a 10,000-song list would be a bad thing to hand to anything). */
    // a car playlist of 356 songs was cut to 300 (owner, 2 Nov): room for big playlists, the car still only sees a window of it (QueueWindow)
    const val MAX_QUEUE = 1000
    /** How many recent songs Home shows under its heading (all of them are in Recently played's own list). */
    const val HOME_RECENT = 12
    /** A playlist tile's cover: the first song (of the first 30) that has one, else the catalog cover of its first song; null for an empty playlist.
     *  Only the first song once gave it, so playlists starting with songs without a picture were grey squares in the car. */
    fun playlistCover(tracks: List<Track>): String? =
        tracks.asSequence().take(30).firstNotNullOfOrNull { it.artKey } ?: tracks.firstOrNull()?.let { com.ipodemu.library.CoverLookup.key(it.artist, it.album, it.title) }

    /** How many playlists Home shows as covers: all of a usual collection (it stopped at 6 and "pop", the 7th, was missing); the Playlists tab has every one. */
    const val HOME_PLAYLISTS = 30
    /** How many of the engine's Quick picks Home shows. */
    const val HOME_QUICK = 12

    /** The lists the car is told to reload when the library or the account's lists change (PlaybackService): it keeps what it was first told, and
     * a car that connected before FLACie had loaded anything showed "No items" in every tab until it was restarted. */
    // not Radio: its lists come from the web (kept 10 minutes), not the library, and working them out (each mix's cover) on every change of the library
    // or of what was played, about once a second while a song plays, took the phone from ~5 % to ~110 % of a core with Now Playing open (smoke, 14 Dec)
    val LIVE = listOf(HOME, LIBRARY, RECENT, ADDED, FAVORITES, PLAYLISTS, ALBUMS, ARTISTS, DOWNLOADED, DOWNLOADED_SONGS)

    fun songId(parent: String, path: String) = "s:$parent$SEP$path"
    /** An id the car or a voice command asks to play, which the player resolves through [resolve]. Shuffle all, Play all and Shuffle were missing here
     * and did nothing when pressed in the car. */
    fun isPlayId(id: String) = id == SHUFFLE || id == RESUME || id == DOWNLOADED_SONGS || listOf("s:", "pl:", "al:", "ar:", "all:", "shuf:", "dl:", "st:", "mix:").any { id.startsWith(it) }

    /** A live station in one of Radio's lists (or a search's: "find:" and the words); playing it queues its list, so Next changes station. */
    fun stationId(list: String, id: String) = "st:$list$SEP$id"
    /** A mix made from [query] ("blur", "Workout"), as the phone's Radio page makes it. */
    fun mixId(query: String) = "mix:$query"

    /** A song from the online catalog that a car's search offers: picking it downloads it, and it plays when it lands (the player does that, see playBrowse). */
    data class CatalogSong(val artist: String, val title: String, val album: String, val durationMs: Long)
    /** How many catalog songs a car search offers after the library's own. */
    const val CATALOG_IN_SEARCH = 5
    fun downloadId(c: CatalogSong) = "dl:" + listOf(c.artist, c.title, c.album, c.durationMs.toString()).joinToString(SEP.toString())
    fun parseDownload(id: String): CatalogSong? {
        if (!id.startsWith("dl:")) return null
        val p = id.removePrefix("dl:").split(SEP); if (p.size != 4) return null
        return CatalogSong(p[0], p[1], p[2], p[3].toLongOrNull() ?: 0)
    }

    /** The id a voice command plays: the first song of what [searchPlay] found, with the rest of it queued after. */
    fun voiceId(query: String, path: String) = songId("voice:$query", path)

    /** A car voice request ("play my pop playlist") handed to the DJ's request reader on FLACie Web (one parser for every player); see [askWords]. */
    private const val ASK = "dj-ask:"
    fun askId(query: String) = ASK + query.trim().take(300)
    fun parseAsk(id: String): String? = if (id.startsWith(ASK)) id.substring(ASK.length).takeIf { it.isNotBlank() } else null
    /** The car hands over what was said after "play" ("my pop playlist", "Smack That"): said back as a request. */
    // made once, not per ask: a pattern held outside Java's own memory costs 64 KB each time it is built (Track.kt: nonAlnum)
    private val censored = Regex("""\b(\p{L})(\*+)""")
    private val commandWord = Regex("^(play|put on|shuffle|skip|next|pause|resume)\\b",RegexOption.IGNORE_CASE)
    /** Said to the DJ and not the name of something to play (4q8: "play add this to a playlist"). Whole requests only: Undo, Add It Up, Like This and Stop are songs. */
    private val toTheDj = Regex("""^(?:(?:no|please|ok|okay|and|now)[, ]+)*(?:add .+ to .+|take .+ (?:out of|off) .+|undo (?:that|it|this)|take (?:that|it) back|(?:un|dis)?like (?:this|that) (?:song|one|track)|(?:make|create|start) (?:me )?(?:a|an|my) .*(?:playlist|station|radio|mix)\b.*|what(?:'s| is) (?:this song|playing|this called).*|(?:is|are) .+ (?:in the queue|coming up|lined up|queued(?: up)?|up next)\??|what(?:'s| is) (?:in the queue|coming up|lined up|up next)\??|who (?:sings|is singing) this.*)$""", RegexOption.IGNORE_CASE)
    /** Swear words as speech recognition writes them ("b****") put back as said, so a title such as Smack My Bitch Up is found; only when the first letter and length fit. */
    fun uncensor(text: String): String = censored.replace(text) { m ->
        SWEARS.firstOrNull { it.length == 1 + m.groupValues[2].length && it[0] == m.groupValues[1][0].lowercaseChar() }
            ?.let { w -> if (m.groupValues[1][0].isUpperCase()) w.replaceFirstChar { it.uppercaseChar() } else w } ?: m.value
    }
    private val SWEARS = listOf("bitch", "bitches", "fuck", "fucking", "fucked", "shit", "ass", "asshole", "damn", "dick", "bastard", "hell", "motherfucker", "pussy", "cunt", "nigga", "whore", "slut", "crap", "piss")
    /** [answering]: the DJ has just asked something, so these words are the answer to it, as said. */
    fun askWords(query: String, answering: Boolean = false): String { val q = uncensor(query.trim()); return if (q.isEmpty() || answering || commandWord.containsMatchIn(q) || toTheDj.matches(q)) q else "play $q" }
    fun playlistId(id: String) = "pl:$id"
    /** The app's playlist id behind a play request from a playlist (the playlist itself, Play all, Shuffle, or one of its songs); null for anything else. The DJ's per-playlist switch reads it. */
    fun playlistOf(mediaId: String): String? {
        val list = when {
            mediaId.startsWith("s:") -> mediaId.removePrefix("s:").substringBefore(SEP, "")
            mediaId.startsWith("all:") -> mediaId.removePrefix("all:")
            mediaId.startsWith("shuf:") -> mediaId.removePrefix("shuf:")
            else -> mediaId
        }
        return list.takeIf { it.startsWith("pl:") }?.removePrefix("pl:")?.takeIf { it.isNotEmpty() }
    }
    /** The list a play request stands in: "pl:x" for the playlist itself, its Play all, its Shuffle and each of its songs. */
    fun listBehind(mediaId: String): String = when {
        mediaId.startsWith("s:") -> mediaId.removePrefix("s:").substringBefore(SEP, "")
        mediaId.startsWith("all:") -> mediaId.removePrefix("all:")
        mediaId.startsWith("shuf:") -> mediaId.removePrefix("shuf:")
        else -> mediaId
    }
    /** Whether the library must be read before [id] can be answered or played: not for the tabs, the Library tab's own rows, the songs on the phone and live
     *  stations, which a car that had just started FLACie waited seconds for all the same (3r9, 25 Dec). */
    fun needsLibrary(id: String): Boolean = listBehind(id).let { l -> !(l == ROOT || l == LIBRARY || l == DOWNLOADED_SONGS || l == RESUME || (l == DOWNLOADED && l != id) || l.startsWith("st:")) }
    /** The name of the playlist, album or artist a play request came from (what the DJ announces: "Shuffling Pop"), or null for Home's shelves, a search or an unknown id. */
    fun listName(mediaId: String, src: BrowseSource): String? {
        val list = when {
            mediaId.startsWith("s:") -> mediaId.removePrefix("s:").substringBefore(SEP, "")
            mediaId.startsWith("all:") -> mediaId.removePrefix("all:")
            mediaId.startsWith("shuf:") -> mediaId.removePrefix("shuf:")
            else -> mediaId
        }
        return when {
            list.startsWith("st:") -> LiveRadio.ALBUM
            list.startsWith("mix:") -> CarText.mixName(list.removePrefix("mix:"))
            list.startsWith("pl:") -> list.removePrefix("pl:").let { id -> src.playlists().firstOrNull { it.first == id }?.second }
            list.startsWith("al:") -> list.removePrefix("al:").let { key -> src.albums().firstOrNull { g -> g.tracks.firstOrNull()?.albumKey == key || g.name == key }?.name }
            list.startsWith("ar:") -> list.removePrefix("ar:").takeIf { name -> src.artists().any { it.name == name } }
            else -> null
        }?.takeIf { it.isNotBlank() }
    }
    /** Where a pick in the car came from when its list has no name of its own ([listName]), for the listening log (4j9): "home" for Home's shelves, "search" for
     *  a song found by searching, which stands in no list. */
    fun listenFrom(mediaId: String): String? {
        val list = when { mediaId.startsWith("s:") -> mediaId.removePrefix("s:").substringBefore(SEP, ""); mediaId.startsWith("all:") -> mediaId.removePrefix("all:"); mediaId.startsWith("shuf:") -> mediaId.removePrefix("shuf:"); else -> mediaId }
        return when { list == HOME || list == QUICK || list == RECENT || list == POPULAR -> "home"; mediaId.startsWith("s:") && (list.isEmpty() || list.startsWith("voice:")) -> "search"; list == FAVORITES -> "list:Liked songs"; else -> null }
    }
    /** A "Shuffle" row of a list: its songs are played on shuffle. */
    fun shuffles(mediaId: String) = mediaId.startsWith("shuf:")
    /** The shuffle mode a car tile sets: Shuffle on, Play all off (in order, as its name says: owner, 6 Nov, Play all after a shuffle played shuffled),
     *  anything else (a song in a list, Shuffle all, a station) leaves it as it is (null) or is shuffled by its own songs. */
    fun shuffleFor(mediaId: String): Boolean? = when { mediaId.startsWith("shuf:") -> true; mediaId.startsWith("all:") -> false; else -> null }
    fun albumId(key: String) = "al:$key"
    fun artistId(name: String) = "ar:$name"

    private fun folder(id: String, title: String, icon: String, grid: Boolean = false, group: String? = null) =
        BrowseNode(id, title, null, browsable = true, playable = false, artKey = null, grid = grid, group = group, icon = icon)

    fun root(): List<BrowseNode> = listOf(
        folder(HOME, "Home", "ic_car_home"),
        BrowseNode(RADIO, "Radio", null, browsable = true, playable = false, artKey = null, grid = true, icon = "ic_car_radio", playGrid = true),
        folder(PLAYLISTS, "Playlists", "ic_car_playlists", grid = true), folder(LIBRARY, "Library", "ic_car_library"),
    )

    /**
     * Radio, in the phone's Radio page order (queue 1c9): Your stations, Local radio, Popular near you, then Mixes for you, every one a big cover that plays at once.
     * A station shows its logo (the radio mark when it has none) and where it is from; a mix the cover of one of its songs.
     */
    private fun radio(src: BrowseSource): List<BrowseNode> {
        src.radioComing()
        fun stations(list: String, group: String) = src.stations(list).take(RADIO_EACH).map { stationNode(list, it, group) }
        val area = src.localArea()?.takeIf { it.isNotBlank() }
        return stations(SAVED, "Your stations") + stations(LOCAL, if (area != null) "Local radio · $area" else "Local radio") + stations(POPULAR, "Popular near you") +
            src.mixes().map { (q, name, why) -> mixNode(q, name, why.ifBlank { null }, src.mixCover(q), "Mixes for you") }
    }

    private fun stationNode(list: String, st: LiveRadio.Station, group: String?) = BrowseNode(stationId(list, st.id), CarText.station(st.name), CarText.stationLine(st.country, st.tags),
        browsable = false, playable = true, artKey = st.favicon.ifBlank { null }, group = group, icon = "ic_car_radio")

    private fun mixNode(q: String, name: String, line: String?, cover: String?, group: String?) =
        BrowseNode(mixId(q), name, line, browsable = false, playable = true, artKey = cover, group = group, icon = "ic_car_radio")

    /** Library: Shuffle all, then Albums and Artists (covers), Favourites, Recently played, Recently added and Offline music, each with its own icon. */
    private fun library(src: BrowseSource): List<BrowseNode> = listOf(
        BrowseNode(SHUFFLE, "Shuffle all", "Your whole library", browsable = false, playable = true, artKey = null, icon = "ic_car_shuffle"),
        folder(ALBUMS, "Albums", "ic_car_albums", grid = true), folder(ARTISTS, "Artists", "ic_car_artists", grid = true),
        folder(FAVORITES, "Liked songs", "ic_car_favourites"), folder(RECENT, "Recently played", "ic_car_recent"),
        folder(ADDED, "Recently added", "ic_car_queue_add", grid = true),
        downloadsFolder(src, null),
    )

    /**
     * Home, in the order a driver reaches for things (owner, 26 Nov: "…"): Continue (the queue of last time, its song's cover),
     * Quick picks (Shuffle all, then the engine's picks), Your playlists as covers, Recently played, then Your music (Offline music and Favourites).
     */
    private fun home(src: BrowseSource): List<BrowseNode> {
        val mine = "Your music"; val lately = "Recently played"; val lists = "Your playlists"; val picks = "Quick picks"
        val cont = resumeNode(src)
        fun asCover(n: BrowseNode, group: String) = BrowseNode(n.id, n.title, n.subtitle, false, true, n.artKey, n.path, group = group, cover = true, offline = n.offline)
        return listOfNotNull(cont) +
            BrowseNode(SHUFFLE, "Shuffle all", "Your whole library", browsable = false, playable = true, artKey = null, group = picks, icon = "ic_car_shuffle") +
            src.quickPicks().take(HOME_QUICK).map { asCover(songNode(src, QUICK, it), picks) } +
            playlistNodes(src).take(HOME_PLAYLISTS).map { BrowseNode(it.id, it.title, it.subtitle, true, true, it.artKey, group = lists, icon = "ic_car_playlists", cover = true, offline = it.offline) } +
            src.recent().take(HOME_RECENT).map { asCover(songNode(src, RECENT, it), lately) } +
            downloadsFolder(src, mine) + folder(FAVORITES, "Liked songs", "ic_car_favourites", group = mine)
    }

    private fun resumeNode(src: BrowseSource): BrowseNode? =
        src.resume()?.let { t -> BrowseNode(RESUME, t.title, CarLabel.line("Continue", t.artist, null), browsable = false, playable = true, artKey = t.artKey, path = t.path, group = "Continue", icon = "ic_car_play", cover = true) }

    /** The Downloads folder, saying how many songs are on the phone (nothing in the subtitle when none are). */
    private fun downloadsFolder(src: BrowseSource, group: String?): BrowseNode {
        val n = src.downloaded().size
        return BrowseNode(DOWNLOADED, "Offline music", if (n > 0) songs(n) else null, browsable = true, playable = false, artKey = null, group = group, icon = "ic_car_downloaded")
    }

    /** A playlist tile; [offline] ticks it when every song of it is on the phone. */
    private fun playlistNodes(src: BrowseSource): List<BrowseNode> {
        val downloaded = src.downloadedPlaylists().mapTo(HashSet()) { it.first }
        return src.playlists().map { (id, name) -> val (n, art) = src.playlistSummary(id); BrowseNode(playlistId(id), name, songs(n), browsable = true, playable = true, artKey = art, grid = true, icon = "ic_car_playlists", offline = id in downloaded) }
    }

    private fun albumNode(g: Group, offline: Boolean, grid: Boolean = true, cover: Boolean = false, group: String? = null) =
        BrowseNode(albumId(g.tracks.firstOrNull()?.albumKey ?: g.name), CarText.short(g.name), albumLine(g), browsable = true, playable = true, artKey = g.artKey, grid = grid, group = group, icon = "ic_car_albums", offline = offline, cover = cover)

    /** Under an album: its artist and year ("Blur · 1994"). */
    private fun albumLine(g: Group): String? {
        val first = g.tracks.firstOrNull() ?: return null
        val year = g.tracks.firstOrNull { it.year > 0 }?.year
        return listOfNotNull(first.albumArtist.ifEmpty { first.artist }.ifEmpty { null }, year?.toString()).joinToString(" · ").ifEmpty { null }
    }

    /**
     * What is inside Downloads: Play all and Shuffle for everything on the phone, then the downloaded playlists, the downloaded albums (each a cover that opens to its own Play all, Shuffle and songs),
     * and "All downloaded songs", a folder of every song. Empty when nothing is downloaded, so the car says so instead of showing buttons that play nothing.
     */
    private fun downloads(src: BrowseSource): List<BrowseNode> {
        val songsOnPhone = src.downloaded()
        if (songsOnPhone.isEmpty()) return emptyList()
        val playlists = src.downloadedPlaylists().map { (id, name) -> val (n, art) = src.playlistSummary(id)
            BrowseNode(playlistId(id), name, songs(n), browsable = true, playable = true, artKey = art, group = "Playlists", icon = "ic_car_playlists", offline = true, cover = true) }
        val albums = sorted(src.downloadedAlbums()).map { g -> albumNode(g, offline = true, grid = false, cover = true, group = "Albums") }
        val all = BrowseNode(DOWNLOADED_SONGS, "All downloaded songs", songs(songsOnPhone.size), browsable = true, playable = true, artKey = null, group = "Songs", icon = "ic_car_downloaded", offline = true)
        return buttons(DOWNLOADED) + playlists + albums + all
    }

    /** The two buttons at the top of an album, playlist or artist: its songs in order, or shuffled. */
    private fun buttons(parent: String) = listOf(
        BrowseNode("all:$parent", "Play all", null, browsable = false, playable = true, artKey = null, icon = "ic_car_play"),
        BrowseNode("shuf:$parent", "Shuffle", null, browsable = false, playable = true, artKey = null, icon = "ic_car_shuffle"),
    )

    private val credits = Regex("\\s*(;|,|&|/|\\s+(feat\\.?|ft\\.?|featuring)\\s+)\\s*", RegexOption.IGNORE_CASE)

    /** Artists merged by their main credit however it is spelt ("2Pac", "2PAC", "2Pac; Dr. Dre"), named as their biggest spelling's main credit. */
    // the merge is kept while the library's artist list is the same one (owner, 26 Nov: the car's Artists tab took 1.6 s per page with 10,000 songs)
    private var mergedFor: List<Group>? = null
    private var mergedOut: List<Group> = emptyList()
    private fun mergedArtists(src: BrowseSource): List<Group> {
        val raw = src.artists()
        synchronized(this) { if (raw === mergedFor) return mergedOut }
        val out = sorted(merge(raw))
        synchronized(this) { mergedFor = raw; mergedOut = out }
        return out
    }
    private fun merge(artists: List<Group>): List<Group> = artists.filter { it.name.isNotBlank() }
        .groupBy { com.ipodemu.library.primaryArtist(it.name).ifEmpty { it.name.lowercase() } }.values.map { gs ->
            val big = gs.maxBy { it.tracks.size }
            val name = big.name.split(credits).firstOrNull { it.isNotBlank() }?.trim() ?: big.name
            Group(name, gs.flatMap { it.tracks }.distinctBy { it.path }, big.artKey)
        }

    /** A song row; [BrowseNode.offline] ticks it in every list when it is on the phone, not only in Downloads. Its line is the artist, the format and where
     *  it plays from ("Yeah Yeah Yeahs · FLAC · Jellyfin", [CarLabel]; owner, 25 Nov: "…"). */
    private fun songNode(src: BrowseSource, parent: String, t: Track, group: String? = null): BrowseNode {
        val offline = src.isDownloaded(t.path)
        return BrowseNode(songId(parent, t.path), CarText.short(t.title), CarLabel.line(t.artist, src.quality(t), CarLabel.source(t.source, offline)).ifEmpty { null },
            browsable = false, playable = true, artKey = t.artKey, path = t.path, group = group, offline = offline)
    }

    /** The line under [t] wherever the car shows it on its own (an item asked for by id, Now Playing). */
    fun songLine(t: Track, src: BrowseSource): String = CarLabel.line(t.artist, src.quality(t), CarLabel.source(t.source, src.isDownloaded(t.path)))

    // by the words: "\"...And Crazy\"" files under A, not before everything (the car has an A-Z jump that goes by this order)
    private fun sorted(g: List<Group>) = g.filter { it.name.isNotBlank() }.sortedBy { it.name.trimStart { c -> !c.isLetterOrDigit() }.lowercase() }
    private fun songs(n: Int) = if (n == 1) "1 song" else "$n songs"

    /** The children of [parent], page [page] (0-based) of up to [pageSize] (at most [MAX_PAGE]); empty for a song or an id it does not know. */
    fun children(parent: String, page: Int, pageSize: Int, src: BrowseSource): List<BrowseNode> = page(all(parent, src), page, pageSize)

    /** The whole of a list, before it is cut into the pages the car asks for. [whole]: where a letter or the rest of a list takes that list from. */
    fun all(parent: String, src: BrowseSource, whole: (String) -> List<BrowseNode> = { all(it, src) }): List<BrowseNode> = when {
            parent == ROOT -> root()
            parent == HOME -> home(src)
            parent == RADIO -> radio(src)
            parent == LIBRARY -> library(src)
            parent == QUICK -> src.quickPicks().map { songNode(src, parent, it) }
            parent == RECENT -> src.recent().map { songNode(src, parent, it) }
            parent == FAVORITES -> src.favorites().map { songNode(src, parent, it) }
            parent == DOWNLOADED -> downloads(src)
            parent == DOWNLOADED_SONGS -> src.downloaded().let { t -> if (t.isEmpty()) emptyList() else buttons(parent) + t.map { songNode(src, parent, it) } }
            parent == PLAYLISTS -> playlistNodes(src)
            parent == ADDED -> { val dl = src.downloadedAlbums().mapTo(HashSet()) { it.tracks.firstOrNull()?.albumKey ?: it.name }; src.newAlbums().map { g -> albumNode(g, offline = (g.tracks.firstOrNull()?.albumKey ?: g.name) in dl) } }
            parent == ALBUMS -> src.downloadedAlbums().mapTo(HashSet()) { it.tracks.firstOrNull()?.albumKey ?: it.name }.let { dl -> sorted(src.albums()).map { g -> albumNode(g, offline = (g.tracks.firstOrNull()?.albumKey ?: g.name) in dl) } }
            parent == ARTISTS -> sorted(mergedArtists(src)).map { g -> artistNode(g) }
            parent.startsWith("pl:") || parent.startsWith("al:") || parent.startsWith("ar:") ->
                songsOf(parent, src).let { t -> if (t.isEmpty()) emptyList() else buttons(parent) + t.map { songNode(src, parent, it) } }
            parent.startsWith("search:") -> searchAll(parent.removePrefix("search:"), src)
            parent.startsWith(AZ) -> parent.removePrefix(AZ).let { b -> whole(b.substringBefore(':')).filter { letter(it.title) == b.substringAfter(':') } }
            parent.startsWith(MORE) -> moreOf(parent)?.let { (from, list) -> whole(list).drop(from) } ?: emptyList()
            else -> emptyList()
        }

    // Android Auto has no pages (developer.android.com, "Android Auto and AAOS don't support pagination"): it asks once, for everything, and what did not
    // fit in the answer was gone. A library of 2,000 albums stopped after the first hundred, somewhere in B, and a playlist of 356 songs after 98 (3r9).
    private const val AZ = "az:"; private const val MORE = "more:"
    /** What one call of the car is answered with: a page when it asks for pages, else all of it, a long list by letter or with the rest one tap away. */
    fun answer(parent: String, all: List<BrowseNode>, page: Int, pageSize: Int): List<BrowseNode> =
        if (pageSize <= MAX_PAGE) page(all, page, pageSize) else if (page > 0) emptyList() else fit(parent, all)

    private fun fit(parent: String, all: List<BrowseNode>): List<BrowseNode> {
        val room = room(all)
        if (all.size <= MAX_PAGE && room >= all.size) return all
        if (all.size > MAX_PAGE && (parent == ALBUMS || parent == ARTISTS)) return all.groupBy { letter(it.title) }.toSortedMap(compareBy({ it == OTHER }, { it })).map { (l, of) ->
            BrowseNode("$AZ$parent:$l", l, count(of.size, if (parent == ALBUMS) "album" else "artist"), browsable = true, playable = false, artKey = of.firstNotNullOfOrNull { it.artKey },
                grid = true, icon = if (parent == ALBUMS) "ic_car_albums" else "ic_car_artists") }
        val (from, list) = moreOf(parent) ?: (0 to parent)
        val shown = minOf(MAX_PAGE - 1, room).coerceAtLeast(1)
        return all.take(shown) + BrowseNode("$MORE${from + shown}:$list", "Show more", "${all.size - shown} more", browsable = true, playable = false, artKey = null,
            grid = all.first().grid, icon = "ic_car_library")
    }
    // Media3 stops an answer to the car at 256 KB and says nothing of it: songs with long names in deep folders ended early, and "Show more", the last
    // row, was the first to go (3r9, 25 Dec). An answer stays below that by what its rows weigh, and the rest is behind Show more
    const val ANSWER_BYTES = 220_000
    /** A row without its words: the names of its fields, its buttons and marks. */
    private const val ROW_BYTES = 1_200
    /** About what a row takes in the answer, on the high side: two bytes for each letter, and a cover's address is written out in % signs. */
    internal fun weigh(n: BrowseNode): Int = ROW_BYTES + 2 * (n.id.length + minOf(n.title.length, CarText.LONGEST) + minOf(n.subtitle?.length ?: 0, CarText.LONGEST) + (n.group?.length ?: 0) +
        (n.artKey?.let { k -> if (k.startsWith("http", true)) k.length * 3 / 2 + 8 else k.fold(0) { sum, c -> sum + (if (c.code > 127) 9 else if (c.isLetterOrDigit() || c == '-' || c == '_') 1 else 3) } } ?: 0))
    /** How many rows from the front fit in one answer. */
    private fun room(rows: List<BrowseNode>): Int { var left = ANSWER_BYTES - ROW_BYTES * 2; var n = 0; for (r in rows) { left -= weigh(r); if (left < 0) break; n++ }; return n }

    /** A list that can be opened: the car may follow it, to be told when it changes. */
    fun isFolder(id: String) = id in FOLDERS || listOf("pl:", "al:", "ar:", AZ, MORE, "search:").any { id.startsWith(it) }
    private val FOLDERS = setOf(ROOT, HOME, RADIO, LIBRARY, QUICK, RECENT, ADDED, FAVORITES, PLAYLISTS, ALBUMS, ARTISTS, DOWNLOADED, DOWNLOADED_SONGS)

    /** One row by its id, as its list shows it. A song is looked up by itself: its whole list used to be made for it, and a search done again. */
    fun item(id: String, src: BrowseSource): BrowseNode? = when {
        id == ROOT -> BrowseNode(ROOT, "FLACie", null, browsable = true, playable = false, artKey = null)
        id == RESUME -> resumeNode(src)
        id.startsWith("s:") -> songOf(id, src)?.let { songItem(id, it, src) }
        id.startsWith("pl:") -> playlistNodes(src).firstOrNull { it.id == id }
        id.startsWith("al:") -> id.removePrefix("al:").let { key -> src.albums().firstOrNull { g -> g.tracks.firstOrNull()?.albumKey == key || g.name == key } }?.let { albumNode(it, offline = false) }
        id.startsWith("ar:") -> id.removePrefix("ar:").let { name -> mergedArtists(src).firstOrNull { it.name == name } }?.let { artistNode(it) }
        id.startsWith("mix:") -> id.removePrefix("mix:").let { q -> mixNode(q, src.mixes().firstOrNull { it.first == q }?.second ?: CarText.mixName(q), null, src.mixCover(q), null) }
        else -> (root() + library(src)).firstOrNull { it.id == id } ?: resolve(id, src)?.let { r -> r.tracks.getOrNull(r.index) }?.let { songItem(id, it, src) }
    }
    private fun songItem(id: String, t: Track, src: BrowseSource) =
        BrowseNode(id, t.title, songLine(t, src).ifEmpty { null }, false, true, t.artKey, t.path, offline = src.isDownloaded(t.path))
    private fun artistNode(g: Group) = BrowseNode(artistId(g.name), g.name, songs(g.tracks.size), browsable = true, playable = true, artKey = g.artKey, grid = true, icon = "ic_car_artists")

    /** Plays with no signal: downloaded, or the phone's own music. */
    fun onPhone(t: Track, src: BrowseSource) = t.source == com.ipodemu.library.TrackSource.LOCAL || src.isDownloaded(t.path)

    private fun moreOf(id: String): Pair<Int, String>? =
        if (!id.startsWith(MORE)) null else id.removePrefix(MORE).let { b -> b.substringBefore(':').toIntOrNull()?.let { it to b.substringAfter(':') } }
    private const val OTHER = "Other"
    /** The letter a name is filed under, by the same rule the lists are sorted by: "0-9" for a digit, É under E, anything that isn't A to Z under Other. */
    internal fun letter(name: String): String {
        val c = name.firstOrNull { it.isLetterOrDigit() } ?: return OTHER
        if (c.isDigit()) return "0-9"
        val plain = java.text.Normalizer.normalize(c.toString(), java.text.Normalizer.Form.NFD).first().uppercaseChar()
        return if (plain in 'A'..'Z') plain.toString() else OTHER
    }
    private fun count(n: Int, one: String) = if (n == 1) "1 $one" else "$n ${one}s"

    /** The song of a row, for what can be done with it without playing it now (Play next, Add to queue); null for anything but a song. */
    fun songOf(mediaId: String, src: BrowseSource): Track? =
        if (!mediaId.startsWith("s:")) null else mediaId.substringAfter(SEP, "").takeIf { it.isNotEmpty() }?.let { src.song(it) }

    fun page(all: List<BrowseNode>, page: Int, pageSize: Int): List<BrowseNode> {
        val size = pageSize.coerceIn(1, MAX_PAGE)
        val from = (page.coerceAtLeast(0).toLong() * size).coerceAtMost(all.size.toLong()).toInt()
        return all.subList(from, minOf(all.size, from + size))
    }

    private fun albumTracks(id: String, src: BrowseSource): List<Track> {
        val key = id.removePrefix("al:")
        return src.albums().firstOrNull { g -> g.tracks.firstOrNull()?.albumKey == key || g.name == key }?.tracks?.sortedWith(compareBy({ it.disc }, { it.trackNo })) ?: emptyList()
    }

    private fun artistTracks(id: String, src: BrowseSource): List<Track> =
        mergedArtists(src).firstOrNull { it.name == id.removePrefix("ar:") }?.tracks?.sortedWith(compareBy({ it.album.lowercase() }, { it.disc }, { it.trackNo })) ?: emptyList()

    /** The songs behind any id: a song (with its list around it), or a whole playlist, album or artist from its first song. Null for an id that is not playable. */
    fun resolve(mediaId: String, src: BrowseSource): Resolved? {
        if (mediaId.startsWith("st:")) {
            val body = mediaId.removePrefix("st:"); val cut = body.indexOf(SEP)
            if (cut <= 0) return null
            val list = stationsOf(body.substring(0, cut), src); val id = body.substring(cut + 1)
            val i = list.indexOfFirst { it.id == id }
            val server = src.radioServer()
            // (the list is another by now: the station itself)
            if (i < 0) return src.station(id)?.let { Resolved(listOf(LiveRadio.asTrack(it, server)), 0) }
            return Resolved(list.map { LiveRadio.asTrack(it, server) }, i)
        }
        if (mediaId.startsWith("s:")) {
            val body = mediaId.removePrefix("s:"); val cut = body.indexOf(SEP)
            if (cut <= 0) return null
            val parent = body.substring(0, cut); val path = body.substring(cut + 1)
            val list = listOf(parent).flatMap { songsOf(it, src) }
            val i = list.indexOfFirst { it.path == path }
            // the car still shows the list as it was: the song tapped plays, then the list as it is now (it said "Nothing to play there yet")
            if (i < 0) return src.song(path)?.let { window(listOf(it) + list, 0) }
            // one song pressed is not followed by its own other versions (4j7): the rest of its single, or the other mixes a search found
            if (parent.startsWith("al:")) return com.ipodemu.library.AutoplaySpread.pressed(list, i).let { (after, at) -> window(after, at) }
            return if (parent.startsWith("search:")) oneTune(list, i) else window(list, i)
        }
        if (mediaId.startsWith("all:")) return songsOf(mediaId.removePrefix("all:"), src).takeIf { it.isNotEmpty() }?.let { window(it, 0) }
        if (mediaId.startsWith("shuf:")) return songsOf(mediaId.removePrefix("shuf:"), src).takeIf { it.isNotEmpty() }?.let { window(it.shuffled(), 0) }
        val list = songsOf(mediaId, src)
        return if (list.isEmpty()) null else window(list, 0)
    }

    private fun songsOf(id: String, src: BrowseSource): List<Track> = when {
        id == QUICK -> src.quickPicks(); id == RECENT -> src.recent(); id == FAVORITES -> src.favorites(); id == DOWNLOADED || id == DOWNLOADED_SONGS -> src.downloaded()
        // with no signal what is on the phone comes first: of a big library the thousand songs drawn held next to none that could play
        id == SHUFFLE -> src.allSongs().shuffled().let { all -> if (!src.offline()) all else all.partition { onPhone(it, src) }.let { (here, away) -> here + away } }.take(MAX_QUEUE)
        id.startsWith("pl:") -> src.playlistTracks(id.removePrefix("pl:")); id.startsWith("al:") -> albumTracks(id, src); id.startsWith("ar:") -> artistTracks(id, src)
        id.startsWith("search:") -> src.search(id.removePrefix("search:"))
        id.startsWith("mix:") -> src.mixTracks(id.removePrefix("mix:")).take(MAX_QUEUE)
        // a voice command's songs: the playlist, artist or album it named, or the songs it found (searchPlay)
        id.startsWith("voice:") -> searchPlay(id.removePrefix("voice:"), src)?.tracks ?: emptyList()
        else -> emptyList()
    }

    /** The stations of one of Radio's lists, or of a search ("find:" and the words). */
    private fun stationsOf(list: String, src: BrowseSource): List<LiveRadio.Station> =
        if (list.startsWith("find:")) src.findStations(list.removePrefix("find:")) else src.stations(list)

    /** The song at [index] and the others found with it, without that song's own other versions. */
    private fun oneTune(list: List<Track>, index: Int): Resolved = com.ipodemu.library.AutoplaySpread.pressed(list, index, found = true).let { (after, at) -> window(after, at) }

    /** At most [MAX_QUEUE] songs, with the chosen one inside them. */
    private fun window(list: List<Track>, index: Int): Resolved {
        if (list.size <= MAX_QUEUE) return Resolved(list, index)
        val from = (index - 20).coerceAtLeast(0).coerceAtMost(list.size - MAX_QUEUE)
        return Resolved(list.subList(from, from + MAX_QUEUE), index - from)
    }

    /** A voice or text search: songs, capped; a play request for them queues the results. */
    /** The car's search: the playlists, artists and albums whose names hold the words (as covers), then the songs. */
    fun searchNodes(query: String, page: Int, pageSize: Int, src: BrowseSource): List<BrowseNode> = page(searchAll(query, src), page, pageSize)

    /** All that a search found, made once for "how many are there" and the pages after it. */
    fun searchAll(query: String, src: BrowseSource): List<BrowseNode> {
        src.searchComing(query.trim())
        val q = query.trim().lowercase()
        val lists = if (q.isEmpty()) emptyList() else
            playlistNodes(src).filter { it.title.lowercase().contains(q) }.map { BrowseNode(it.id, it.title, it.subtitle, true, true, it.artKey, icon = it.icon, cover = true, offline = it.offline, group = "Playlists") } +
            sorted(mergedArtists(src)).filter { it.name.lowercase().contains(q) }.take(12).map { g -> BrowseNode(artistId(g.name), g.name, songs(g.tracks.size), true, true, g.artKey, icon = "ic_car_artists", cover = true, group = "Artists") } +
            sorted(src.albums()).filter { it.name.lowercase().contains(q) }.take(12).map { g -> BrowseNode(albumId(g.tracks.firstOrNull()?.albumKey ?: g.name), g.name, g.tracks.firstOrNull()?.albumArtist?.ifEmpty { null }, true, true, g.artKey, icon = "ic_car_albums", cover = true, group = "Albums") }
        val songs = src.search(query)
        // live stations called that, then a mix made from it, as the phone's Radio search offers them (owner, 13 Dec, queue 1d0); the mix only for an artist or a
        // genre the library has, so a song's title or a search for nothing doesn't offer a radio
        val radio = if (q.isEmpty()) emptyList() else
            src.findStations(query.trim()).take(8).map { stationNode("find:" + query.trim(), it, "Radio") } +
                (if (lists.any { it.id.startsWith("ar:") } || songs.any { it.genre.lowercase().contains(q) } || src.hasGenre(query.trim())) listOf(mixNode(query.trim(), CarText.mixName(query), "A mix of “${query.trim()}”, every song once", songs.firstOrNull()?.artKey, "Radio")) else emptyList())
        // under headings, as the phone's Search groups them (owner, 26 Nov)
        return lists + radio + songs.map { songNode(src, "search:" + query, it, "Songs") } +
            // songs the library lacks, from the online catalog: picked, they download and then play (as the phone's More music)
            (if (q.isEmpty()) emptyList() else src.catalog(query).filter { !src.owns(it.title, it.artist) }.take(CATALOG_IN_SEARCH).map { c ->
                BrowseNode(downloadId(c), c.title, "${c.artist} · Download and play", browsable = false, playable = true, artKey = null, icon = "ic_car_download", group = "More music")
            })
    }

    /**
     * What a voice command ("play pop on FLACie") plays: a playlist, artist or album with exactly that name (so "pop" is the playlist, not Icona Pop's
     * songs), then the matching songs, then a playlist, artist or album whose name holds the words.
     */
    fun searchPlay(query: String, src: BrowseSource): Resolved? {
        val q = uncensor(query.trim()).lowercase(); if (q.isEmpty()) return null
        fun play(id: String) = songsOf(id, src).takeIf { it.isNotEmpty() }?.let { window(it, 0) }
        src.playlists().firstOrNull { it.second.trim().lowercase() == q }?.let { play(playlistId(it.first))?.let { r -> return r } }
        mergedArtists(src).firstOrNull { it.name.trim().lowercase() == q }?.let { play(artistId(it.name))?.let { r -> return r } }
        src.albums().firstOrNull { it.name.trim().lowercase() == q }?.let { g -> play(albumId(g.tracks.firstOrNull()?.albumKey ?: g.name))?.let { r -> return r } }
        src.search(uncensor(query.trim())).takeIf { it.isNotEmpty() }?.let { return oneTune(it, 0) }
        src.playlists().firstOrNull { it.second.lowercase().contains(q) }?.let { play(playlistId(it.first))?.let { r -> return r } }
        mergedArtists(src).firstOrNull { it.name.lowercase().contains(q) }?.let { play(artistId(it.name))?.let { r -> return r } }
        return src.albums().firstOrNull { it.name.lowercase().contains(q) }?.let { g -> play(albumId(g.tracks.firstOrNull()?.albumKey ?: g.name)) }
    }
}
