package com.ipodemu.library

/**
 * How the phone's Search lays out what it found, the same as FLACie Web's (SearchLayout.cs, ResultSections.razor). Owner, 25 Nov: the search page
 * was dated and hard to use; on the web "…" showed playlists and downloads before the song the library has.
 *
 * The song asked for comes first and big (Top result), then the library's Songs, Artists, Albums and Playlists (yours, then the ready-made ones),
 * and the catalog ("…") last. When the library already has the song asked for, the catalog's copies of it are folded under one
 * small "Other copies to download" line. A search with no Top result (a genre, "2010s") puts the ready-made playlists first: they are the answer.
 */
object SearchLayout {
    enum class Section { TOP, VERSIONS, ALBUMS, WEB_ALBUMS, ARTISTS, PLAYLISTS, MADE, SONGS, DOWNLOAD }

    /** The filter chips, in the order the page shows them: "" is All. */
    val KINDS = listOf("" to "All", "songs" to "Songs", "artists" to "Artists", "albums" to "Albums", "playlists" to "Playlists", "downloadable" to "More to play")

    /** The kinds between the Top result and the one Songs list, the most relevant first (owner, 11 Dec: "hierarchy", adapted to the query; the web's
     *  SearchLayout.KindOrder): an artist's albums, a song's versions, an album's sister albums and its artist, a mood's or a playlist's playlists. */
    fun kindOrder(top: TopKind, mood: Boolean): List<String> = if (mood) listOf("playlists", "artists", "albums", "versions") else when (top) {
        TopKind.ARTIST -> listOf("albums", "playlists", "artists", "versions")
        TopKind.SONG -> listOf("versions", "albums", "artists", "playlists")
        TopKind.ALBUM -> listOf("albums", "artists", "playlists", "versions")
        else -> listOf("playlists", "artists", "albums", "versions")
    }

    /** The sections shown, in order, for what was found and the chip picked ([only]: "", "songs", "artists", "albums", "playlists" or "downloadable"):
     *  the Top result, then the other kinds by [kindOrder], then ONE Songs list (the catalog's songs mixed in), then the catalog's leftovers. */
    fun order(top: Boolean, songs: Boolean, artists: Boolean, albums: Boolean, playlists: Boolean, made: Boolean, download: Boolean, only: String = "",
              topKind: TopKind = TopKind.NONE, mood: Boolean = false, versions: Boolean = false, webAlbums: Boolean = false): List<Section> {
        val out = ArrayList<Section>()
        when (only) {
            "songs" -> { if (songs || top) out += Section.SONGS; if (versions) out += Section.VERSIONS; if (download) out += Section.DOWNLOAD }
            "artists" -> if (artists) out += Section.ARTISTS
            "albums" -> { if (albums) out += Section.ALBUMS; if (webAlbums) out += Section.WEB_ALBUMS }
            "playlists" -> { if (playlists) out += Section.PLAYLISTS; if (made) out += Section.MADE }
            "downloadable" -> { if (webAlbums) out += Section.WEB_ALBUMS; if (download) out += Section.DOWNLOAD }
            else -> {
                if (top) out += Section.TOP
                // owner, 12 Dec ("…"): the first [SIDE_ROWS] songs straight under the Top result (the web
                // puts them beside it, 50/50), every song one tap away under See all songs
                if (top && songs) out += Section.SONGS
                for (k in kindOrder(topKind, mood || !top)) when (k) {
                    "albums" -> { if (albums) out += Section.ALBUMS; if (webAlbums) out += Section.WEB_ALBUMS }
                    "playlists" -> { if (playlists) out += Section.PLAYLISTS; if (made) out += Section.MADE }
                    "artists" -> if (artists) out += Section.ARTISTS
                    "versions" -> if (versions) out += Section.VERSIONS
                }
                if (songs && !top) out += Section.SONGS
                if (download) out += Section.DOWNLOAD
            }
        }
        return out
    }

    /** The searches to finish what is typed (owner, 12 Dec: "…", Spotify's): past searches starting with it, the best
     *  song's "title artist", the best artist, the catalog's best songs; never what is typed, each once, at most [max]. The web's SearchLayout.Completions. */
    fun completions(query: String, recent: List<String>, songs: List<String>, artists: List<String>, catalog: List<String>, max: Int = 5): List<String> {
        val t = query.trim()
        if (t.isEmpty()) return emptyList()
        val key = SearchRank.words(t).joinToString(" ")
        return (recent.filter { it.startsWith(t, ignoreCase = true) } + songs.take(1) + artists.take(1) + catalog.take(3))
            .map { it.trim().lowercase() }.filter { it.isNotEmpty() && SearchRank.words(it).joinToString(" ") != key }
            .distinct().take(max)
    }

    /** Songs under the Top result before See all songs: the web's ResultSections.SideRows. */
    const val SIDE_ROWS = 5

    /** What the Top result is: the best match of any kind (owner, 26 Nov: "…"). The web's SearchLayout.PickTop. */
    enum class TopKind { NONE, ARTIST, ALBUM, PLAYLIST, SONG }

    /** [songExact]: the best song is named exactly what was typed, so it wins over everything. Otherwise an artist named like the search, an album, a
     *  playlist named so, then the best song. The phone is always narrow: the Top result comes first and full width, then the rest (the web puts the
     *  Playlists beside it from 900 px up, 50/50). */
    fun pickTop(artist: Boolean, album: Boolean, playlist: Boolean, song: Boolean, songExact: Boolean): TopKind = when {
        songExact && song -> TopKind.SONG
        artist -> TopKind.ARTIST
        album -> TopKind.ALBUM
        playlist -> TopKind.PLAYLIST
        song -> TopKind.SONG
        else -> TopKind.NONE
    }

    /**
     * The Top result from the catalog (owner, 1 Dec: "…"): the first catalog song named
     * exactly what was typed, when the library's best song is not. The order: the library's exact name, then the catalog's exact name, then the
     * library's best partial match ("luxury" finds "HeadBand" on the album Underground Luxury; the song "Luxury" beats it).
     */
    /** One key for one recording (owner, 11 Dec ~23:10: "…"): the lead artist and the title with the
     *  labels that don't change the sound dropped (a remaster, "Album Version", "Explicit", a featured credit). A live take, a remix, an edit or a
     *  session keeps its label, so it is a song of its own in the results, as Spotify lists them. The web's SearchLayout.CopyKey. */
    fun copyKey(title: String, artist: String): String {
        val t = titleLabel.replace(title) { m ->
            if (sameSound.matches(m.value.trim().trim('(', ')', '[', ']', '-', ' '))) "" else m.value }
        return primaryArtist(artist) + "|" + t.lowercase().replace(nonAlnum, " ").trim()
    }
    private val titleLabel = Regex("""\s*(\([^)]*\)|\[[^\]]*\]|\s-\s[^()\[\]]*$)""")
    private val sameSound = Regex("""^((\d{4}\s*)?(digital(ly)?\s*)?remaster(ed)?(\s*(version|\d{4}))?(\s*\d{4})?|(album|single|lp|original)\s*version|explicit|clean|mono|stereo|deluxe(\s*edition)?|bonus\s*track|(feat\.?|ft\.?|featuring|with)\s.*|from\s.*)$""", RegexOption.IGNORE_CASE)

    fun catalogTop(query: String, libraryBest: String?, catalogTitles: List<String>, libraryBestIsOwn: Boolean = false, catalogArtists: List<String>? = null,
                   libraryArtist: String? = null): Int? {
        val typed = SearchRank.words(query)
        if (typed.isEmpty()) return null
        if (libraryBest != null && SearchRank.words(titleCore(libraryBest)) == typed) {
            // owner, 12 Dec ("…"): being in the library never decides. The library's song named exactly so stays on top when
            // it is yours or by the artist of the best-known song of that name (the catalog's first); an unknown cover gives way (as the web's CatalogTop)
            if (libraryBestIsOwn || libraryArtist == null || catalogArtists == null) return null
            val first = catalogTitles.take(catalogArtists.size).indexOfFirst { SearchRank.words(titleCore(it)) == typed }
            if (first < 0 || sameArtist(libraryArtist, catalogArtists[first])) return null
            return first
        }
        // owner, 4 Dec ("bubble gum" put Clairo's "Bubble Gum" to download above their own offline "Bubblegum Bitch"): your own song (a favourite,
        // one kept offline, rated or played) whose name starts with what was typed, its words joined or not, stays the Top result
        if (libraryBest != null && libraryBestIsOwn && namedLike(query, libraryBest)) return null
        // owner, 13 Dec ("…"): the library's song asked for, by the artist the search names, is the Top result (as the web)
        if (libraryBest != null && libraryArtist != null && askedSong(query, libraryBest) != null && namesArtist(typed, libraryArtist)) return null
        // a remix, live take, edit or sped-up copy is the Top result only when the search asks for one
        val askVersion = typed.any { it in VERSION_WORDS }
        val ok = { i: Int -> askVersion || !isVersion(catalogTitles[i]) }
        return catalogTitles.indices.firstOrNull { ok(it) && SearchRank.words(titleCore(catalogTitles[it])) == typed }
            // nothing in the library: the catalog's best song is the Top result (owner, 11 Dec 22:10: "…")
            // first the song whose artist the search names ("…": Florence's, not a string quartet's cover)
            ?: catalogArtists?.takeIf { libraryBest == null }?.let { arts -> (0 until minOf(arts.size, catalogTitles.size)).firstOrNull { i -> ok(i) && SearchRank.words(arts[i]).any { it.length > 2 && it in typed } } }
            ?: (if (libraryBest == null && catalogTitles.isNotEmpty()) (catalogTitles.indices.firstOrNull(ok) ?: 0) else null)
    }

    private val VERSION_WORDS = setOf("remix", "mix", "edit", "bootleg", "rework", "flip", "vip", "live", "cover", "acoustic", "instrumental", "karaoke", "nightcore", "sped", "slowed", "reverb", "remastered", "version", "rmx")
    private val VERSION_LABEL = Regex("""[(\[\-]\s*[^()\[\]]*\b(remix|rmx|mix|edit|bootleg|rework|flip|vip|live|cover|acoustic|instrumental|karaoke|nightcore|sped\s*up|slowed)\b""", RegexOption.IGNORE_CASE)

    /** A remix, live take, edit, cover or sped-up copy, by the label in its title. */
    /** The covers a playlist's picture is made of: four different ones as one square, else just its first (or none). */
    fun listArt(songs: List<String?>): List<String?> = songs.filterNotNull().distinct().take(4).let { if (it.size == 4) it else listOf(it.firstOrNull()) }

    /** The covers across a playlist's own page: one from each album, four of them. Songs with a picture of their own made one album's cover show four times
     * (4a5, the web's PageBand.Covers). */
    fun listCovers(tracks: List<Track>): List<String> =
        tracks.filter { it.artKey != null }.distinctBy { if (it.album.isNotEmpty()) it.albumKey else it.artKey }.mapNotNull { it.artKey }.distinct().take(4).let { four(it) }

    /** Always four (23 Dec): songs of two or three albums go round again, the same cover never beside itself; one album stays its one cover. */
    fun four(arts: List<String>): List<String> = when (arts.size) { 2 -> listOf(arts[0], arts[1], arts[1], arts[0]); 3 -> arts + arts[0]; else -> arts }

    /** A search's outside songs with those already on their way to the library ([coming]) that it names put first, each song once: a song being fetched is
     *  never "nothing found" (owner, 15 Dec). */
    fun onTheirWay(query: String, coming: List<WebCatalog.Song>, found: List<WebCatalog.Song>): List<WebCatalog.Song> {
        val notWord = nonAlnum
        fun words(s: String) = s.lowercase().replace("'", "").replace("’", "").split(notWord).filter { it.isNotEmpty() }
        val asked = words(query)
        if (asked.isEmpty()) return found
        val mine = coming.filter { c -> words(c.title + " " + c.artist).let { have -> asked.all { a -> have.any { it.startsWith(a) } } } }.distinctBy { copyKey(it.title, it.artist) }
        if (mine.isEmpty()) return found
        val keys = mine.mapTo(HashSet()) { copyKey(it.title, it.artist) }
        return mine + found.filter { copyKey(it.title, it.artist) !in keys }
    }

    /** A pasted link's song leads the catalogue's songs (1d2, 25 Dec; Twin of Search.razor's LinkFirst): the catalogue's own copy of it when there is one (it knows the
     *  album), with the link's cover if that copy has none and its length (so its row stays the same row), else the link's own; an exact upload is always its own. Without this a song the catalogue doesn't know was nowhere in its own search. */
    fun linkFirst(link: LinkAnswers.Song?, found: List<WebCatalog.Song>): List<WebCatalog.Song> {
        if (link == null) return found
        val key = copyKey(link.title, link.artist)
        val same = found.firstOrNull { !link.exact && copyKey(it.title, it.artist) == key }?.let { it.copy(artUrl = it.artUrl ?: link.artUrl, durationMs = if (link.durationMs > 0) link.durationMs else it.durationMs) }
            ?: WebCatalog.Song(link.artist, link.title, "", link.artUrl, link.durationMs, 0, 0)
        return listOf(same) + found.filter { copyKey(it.title, it.artist) != key }
    }

    /** What two searches found, the first's before the second's, each thing once by [key] (a pasted link: "title artist", then the title alone, 4l2). */
    fun <T> once(first: List<T>, then: List<T>, key: (T) -> Any?): List<T> = if (then.isEmpty()) first else (first + then).distinctBy(key)

    fun isVersion(title: String) = VERSION_LABEL.containsMatchIn(title)

    /** The album a song first came out on, when the library's copy sits on a compilation (owner, 13 Dec, 1d1b; as the web's OriginalAlbum):
     *  the catalog's copy of the same song by the same artist on an album that is not a compilation. Null when the album is its own. Shown only. */
    fun originalAlbum(t: Track, catalog: List<Triple<String, String, String>>): String? {
        if (!isCompilation(t) && t.album.isNotEmpty()) return null
        val key = copyKey(t.title, t.artist)
        // each catalog copy as (title, artist, album)
        return catalog.firstOrNull { (ti, ar, al) -> al.isNotEmpty() && copyKey(ti, ar) == key && !isCompilation(t.copy(album = al, albumArtist = ar)) }?.third
    }


    /** Every word of the artist's name was typed ("dj bobo" names DJ BoBo). */
    private fun namesArtist(typed: List<String>, artist: String): Boolean {
        val a = SearchRank.words(primaryArtist(artist))
        return a.isNotEmpty() && a.all { it in typed }
    }

    /** The same artist as a search reads it: "The Source" is "The Source feat. Candi Staton". */
    private fun sameArtist(a: String, b: String): Boolean {
        val x = SearchRank.words(primaryArtist(a)).joinToString(""); val y = SearchRank.words(primaryArtist(b)).joinToString("")
        return x.isNotEmpty() && y.isNotEmpty() && (x.startsWith(y) || y.startsWith(x))
    }

    /** The name starts with what was typed, spaces ignored: "bubble gum" names "Bubblegum Bitch", "golddust" names "Gold Dust". */
    fun namedLike(query: String, title: String): Boolean {
        val typed = SearchRank.words(query).joinToString("")
        return typed.isNotEmpty() && SearchRank.words(titleCore(title)).joinToString("").startsWith(typed)
    }

    /** The song whatever the version and whoever sings it: "Heads Will Roll", "Heads Will Roll (A-Trak Remix)" and "Heads Will Roll - Live" are one. */
    fun titleCore(title: String): String = songKey(title, "").substringBefore('|')

    /** The library's best song when it is the song asked for: every word of its name was typed (the artist may be typed too).
     *  "heads will roll" asks for Heads Will Roll; "heads" might mean another song, so nothing is folded for it. */
    fun askedSong(query: String, bestTitle: String?): String? {
        if (bestTitle.isNullOrBlank()) return null
        val typed = SearchRank.words(query).toHashSet()
        val name = SearchRank.words(titleCore(bestTitle))
        return if (name.isNotEmpty() && name.all { it in typed }) bestTitle else null
    }

    /** The catalog's songs split in two: the rows shown, and the copies of the song the library has (folded away). Without one, all are shown. */
    fun <T> foldCopies(catalog: List<T>, titleOf: (T) -> String, ownedTitle: String?): Pair<List<T>, List<T>> {
        if (ownedTitle.isNullOrBlank()) return catalog to emptyList()
        val core = titleCore(ownedTitle)
        return catalog.partition { titleCore(titleOf(it)) != core }
    }

    /**
     * The "Versions" section (owner, 3 Dec: versions shown in the list under their own heading, not folded away): the other mixes and versions of
     * the songs shown, in their order, each once, none that is already a row of its own. [versionsOf] gives a song's group (itself included).
     */
    fun <T> versions(shown: List<T>, id: (T) -> String, versionsOf: (T) -> List<T>, max: Int = 12): List<T> {
        val seen = HashSet<String>(); shown.forEach { seen += id(it) }
        val out = ArrayList<T>()
        for (t in shown) for (v in versionsOf(t)) { if (out.size >= max) return out; if (seen.add(id(v))) out += v }
        return out
    }
}
