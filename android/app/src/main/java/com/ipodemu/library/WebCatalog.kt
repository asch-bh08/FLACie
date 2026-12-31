package com.ipodemu.library

import org.json.JSONArray
import org.json.JSONObject
import java.net.URLEncoder

/**
 * Search results for music that isn't in the library yet. Deezer's public API (free, no key) ranks by popularity, so
 * "blinding lights" lists The Weeknd first instead of the covers that share the title; iTunes Search is the fallback when
 * Deezer can't be reached. Albums carry their tracklist (with durations), which an album download needs.
 */
object WebCatalog {
    /** [albumId]: Deezer's album, for its year on the song's page; [year] when the catalog said it with the song (iTunes). On an [itunes] song [albumId] is iTunes' collection, never asked of Deezer. */
    data class Song(val artist: String, val title: String, val album: String, val artUrl: String?, val durationMs: Long, val trackNo: Int, val discNo: Int,
                    val albumId: Long = 0, val year: String = "", val itunes: Boolean = false)
    /** [id] is a Deezer album id, or an iTunes collection id when [itunes]. */
    data class Album(val id: Long, val artist: String, val title: String, val artUrl: String?, val trackCount: Int, val year: String,
                     val type: String = "", val itunes: Boolean = false) {
        /** "Single", "EP" or "Album" as shown in results. */
        val kind: String get() = when {
            type == "single" || title.endsWith("- Single") || (type.isEmpty() && trackCount in 1..3) -> "Single"
            type == "ep" || title.endsWith("- EP") || (type.isEmpty() && trackCount in 4..6) -> "EP"
            else -> "Album"
        }
        val cleanTitle: String get() = title.replace(singleEpTail, "")
    }

    /** Songs matching every typed word, most popular first, originals before remixes/covers/sped-up versions the user
     * didn't type, one entry per song. */
    fun songs(query: String, limit: Int = 30): List<Song> {
        val words = words(query)
        val raw = deezerSongs(query) ?: itunesSongs(query) ?: return emptyList()
        return raw.filter { s -> SearchRank.matches(query, s.title, s.artist, s.album) }
            // karaoke/tribute/cover acts sit below real recordings unless asked for ("Karaoke Carpool" names it in the artist)
            .sortedBy { variant(it.title, words) + (if (typedNone(coverActs, words) && coverActs.containsMatchIn("${it.artist} ${it.album} ${it.title}")) 2 else 0) }
            .distinctBy { norm(primaryArtist(it.artist)) + "|" + norm(baseTitle(it.title)) }.take(limit)
    }

    /**
     * The songs as Spotify lists them (owner, 6 Nov): one row for each song by each artist, its versions (mixes, edits, remasters) under it; the row is led
     * by the first of them in the catalog's order (the best known, with mixes put after the original by [songs]' ranking). Titles compared without what is
     * in brackets or after " - ".
     */
    fun groups(found: List<Song>): List<Pair<Song, List<Song>>> {
        // one recording is one row however many places have it; a live take, a remix or an edit is a row of its own, as Spotify lists them
        // (owner, 11 Dec ~23:10: "…")
        val order = LinkedHashMap<String, MutableList<Song>>()
        for (s in found) order.getOrPut(SearchLayout.copyKey(s.title, s.artist)) { ArrayList() }.add(s)
        return order.values.map { it.first() to it.drop(1) }
    }

    /** The song's search with every version kept, grouped ([groups]): the search page's rows. */
    fun songGroups(query: String, limit: Int = 30): List<Pair<Song, List<Song>>> {
        val words = words(query)
        val raw = deezerSongs(query) ?: itunesSongs(query) ?: return emptyList()
        val ranked = raw.filter { s -> SearchRank.matches(query, s.title, s.artist, s.album) }
            .sortedBy { variant(it.title, words) + (if (typedNone(coverActs, words) && coverActs.containsMatchIn("${it.artist} ${it.album} ${it.title}")) 2 else 0) }
        return groups(ranked).take(limit)
    }

    /** The year of a song's album, from Deezer when the song did not carry it ("" when not known). */
    fun yearOf(s: Song): String {
        if (s.year.isNotBlank() || s.itunes || s.albumId <= 0) return s.year
        return json("https://api.deezer.com/album/${s.albumId}")?.optString("release_date").orEmpty().take(4)
    }

    fun albums(query: String, limit: Int = 12): List<Album> {
        val raw = deezerAlbums(query) ?: itunesAlbums(query) ?: return emptyList()
        return raw.filter { a -> SearchRank.matches(query, a.title, a.artist) }
            .distinctBy { norm(it.artist) + "|" + norm(it.cleanTitle.replace(editionWords, "")) + "|" + it.kind }
            .take(limit)
    }

    /** [albums] plus, first, the album the top song comes from ("blinding lights" offers After Hours, not just same-named singles). */
    fun albumsWithTop(query: String, top: Song?): List<Album> {
        val base = albums(query)
        val own = top?.takeIf { it.album.isNotBlank() }?.let { s ->
            (deezerAlbums("${s.artist} ${s.album}") ?: itunesAlbums("${s.artist} ${s.album}"))
                ?.firstOrNull { norm(primaryArtist(it.artist)) == norm(primaryArtist(s.artist)) && norm(it.cleanTitle) == norm(s.album) }
        }
        return if (own == null) base else (listOf(own) + base).distinctBy { it.id }
    }

    /** The songs of an album of the library, and whether it is the artist's own (not a compilation): the web's WebCatalog.SongsOfAsync, step for step (4w3). */
    fun songsOf(artist: String, album: String, titles: List<String>, find: (String) -> List<Album> = { albums(it, 10) }, read: (Album) -> List<Song> = ::tracks,
                itunesFind: (String) -> List<Album> = { itunesAlbums(it).orEmpty() }, deezerFound: (String) -> List<Song> = { deezerSongs(it).orEmpty() },
                itunesFound: (String) -> List<Song> = { itunesSongs(it).orEmpty() }, brainz: (String) -> JSONObject? = ::musicBrainz, pause: () -> Unit = { Thread.sleep(1000) }): Pair<List<Song>, Boolean> {
        val bare = baseTitle(album.replace(Regex("\\s*-\\s*(Single|EP)$", RegexOption.IGNORE_CASE), "")); val name = normTitle(bare); val lead = primaryArtist(artist)
        if (name.isEmpty()) return emptyList<Song>() to true
        val mixed = isMixed(lead); val here = titles.map { normTitle(baseTitle(it)) }.filter { it.isNotEmpty() }.toHashSet()
        fun named(a: Album) = normTitle(baseTitle(a.cleanTitle)) == name
        // (the edition with exactly this name first, else the one with the most songs: an album of 13 was shown with the 22 of its anniversary edition, 30 Dec)
        val whole = norm(album.replace(Regex("\\s*-\\s*(Single|EP)$", RegexOption.IGNORE_CASE), ""))
        for (q in listOf("$artist $album", "$lead $name").distinctBy { it.lowercase() })
            for (hit in find(q).filter { named(it) && primaryArtist(it.artist) == lead }.sortedWith(compareByDescending<Album> { norm(it.cleanTitle) == whole }.thenByDescending { it.trackCount }).take(3)) {
                // (a list that came back empty is no answer: the next one is asked. "Various Artists" is no artist: such an album counts only with the songs here on it, 31 Dec)
                val list = read(hit)
                if (list.isNotEmpty() && (!mixed || here.isNotEmpty() && list.map { normTitle(baseTitle(it.title)) }.containsAll(here))) return list to !mixed
            }
        for (a in find(name).filter { named(it) && it.trackCount > titles.size }.take(3)) {
            val songs = read(a); val on = songs.filter { primaryArtist(it.artist) == lead }.map { normTitle(baseTitle(it.title)) }.toHashSet()
            if (titles.isNotEmpty() && titles.all { normTitle(baseTitle(it)) in on }) return songs to false
        }
        return byItsSongs(lead, bare, name, titles, read, itunesFind, deezerFound, itunesFound, brainz, pause)
    }

    /** An album the catalog doesn't know by that name (4w6, 28 Dec): the web's ByItsSongsAsync, step for step. */
    private fun byItsSongs(lead: String, bare: String, name: String, titles: List<String>, read: (Album) -> List<Song>, itunesFind: (String) -> List<Album>,
                           deezerFound: (String) -> List<Song>, itunesFound: (String) -> List<Song>, brainz: (String) -> JSONObject?, pause: () -> Unit): Pair<List<Song>, Boolean> {
        fun t(s: String) = normTitle(baseTitle(s))
        val mixed = isMixed(lead); val here = titles.map(::t).filter { it.isNotEmpty() }.distinct()
        if (here.isEmpty()) return emptyList<Song>() to true
        fun by(artist: String) = mixed || holds(primaryArtist(artist), lead)
        fun right(songs: List<Song>, title: String): Pair<List<Song>, Boolean>? {
            val on = songs.filter { by(it.artist) }.map { t(it.title) }.toHashSet(); val hits = here.count { it in on }
            // one song alone proves little: it must be by this very artist, or for a compilation the album must have this very name
            val sure = hits > 1 || (if (mixed) t(title) == name else songs.any { primaryArtist(it.artist) == lead && t(it.title) in here })
            return if (sure && hits * 2 >= here.size) songs to (!mixed && songs.count { by(it.artist) } * 2 > songs.size) else null
        }
        for (itunes in listOf(false, true)) {
            if (itunes)
                for (a in itunesFind("${if (mixed) "" else lead} $bare").filter { holds(t(it.cleanTitle), name) && (mixed || by(it.artist)) }
                        .sortedWith(compareByDescending<Album> { t(it.cleanTitle) == name }.thenByDescending { it.trackCount }).take(2))
                    right(read(a), a.cleanTitle)?.let { return it }
            for (title in titles.distinctBy(::t).take(3)) {
                val q = "${if (mixed) bare else lead} ${baseTitle(title)}"
                val on = (if (itunes) itunesFound(q) else deezerFound(q)).filter { it.albumId > 0 && t(it.title) == t(title) && by(it.artist) && holds(t(it.album), name) }
                for (s in on.sortedByDescending { t(it.album) == name }.distinctBy { it.albumId }.take(2))
                    right(read(Album(s.albumId, s.artist, s.album, s.artUrl, 0, "", itunes = itunes)), s.album)?.let { return it }
            }
        }
        fun q(s: String) = enc("\"" + s.replace("\"", "").replace("\\", "") + "\"")
        val found = brainz("https://musicbrainz.org/ws/2/release?query=release:${q(bare)}${if (mixed) "" else "%20AND%20artist:${q(lead)}"}&fmt=json&limit=5")?.optJSONArray("releases") ?: JSONArray()
        for (r in objects(found).filter { holds(t(it.optString("title")), name) }.take(2)) {
            pause()   // (MusicBrainz asks for one question a second)
            val media = brainz("https://musicbrainz.org/ws/2/release/${r.optString("id")}?inc=recordings+artist-credits&fmt=json")?.optJSONArray("media") ?: JSONArray()
            val songs = objects(media).flatMap { m ->
                objects(m.optJSONArray("tracks") ?: JSONArray()).map { o ->
                    Song(o.optJSONArray("artist-credit")?.optJSONObject(0)?.optString("name").orEmpty().ifEmpty { lead }, o.optString("title"), r.optString("title"), null,
                        o.optLong("length"), o.optInt("position"), m.optInt("position").coerceAtLeast(1))
                }
            }.filter { it.title.isNotEmpty() }
            right(songs, r.optString("title"))?.let { return it }
        }
        return emptyList<Song>() to true
    }

    private fun isMixed(lead: String) = lead in listOf("", "various artists", "various")

    /** The same name, or one that has the other whole in it, word for word ("mira vale x the band" and "mira vale"; never "now 10" in "now 102"). */
    fun holds(a: String, b: String) = a.isNotEmpty() && b.isNotEmpty() && (a == b || minOf(a.length, b.length) >= 4 && (" $a ".contains(" $b ") || " $b ".contains(" $a ")))

    private fun musicBrainz(url: String): JSONObject? = CoverLookup.bytes(url, mapOf("User-Agent" to "FLACie/1.0"))?.let { try { JSONObject(String(it)) } catch (_: Exception) { null } }

    /** An album's songs in disc/track order. */
    fun tracks(album: Album): List<Song> = if (album.itunes) itunesTracks(album.id) else {
        val arr = json("https://api.deezer.com/album/${album.id}/tracks?limit=200")?.optJSONArray("data") ?: JSONArray()
        objects(arr).map { o ->
            Song(o.optJSONObject("artist")?.optString("name").orEmpty().ifBlank { album.artist }, o.optString("title"), album.cleanTitle, album.artUrl,
                o.optLong("duration") * 1000, o.optInt("track_position"), o.optInt("disk_number").coerceAtLeast(1))
        }.sortedWith(compareBy({ it.discNo }, { it.trackNo }))
    }

    /** Songs that go with the given one: the artist's other well-known songs, then those of artists listeners of this artist also play
     * (MusicBrainz finds the artist, ListenBrainz's listening data names the similar ones, Deezer has their popular songs), interleaved so one
     * artist doesn't take over. Never the song itself or another release of it. */
    fun related(artist: String, title: String, limit: Int = 24): List<Song> {
        val lead = primaryArtist(artist)
        val similar = ArrayList<String>()
        try {
            val mb = json("https://musicbrainz.org/ws/2/artist?query=artist:${enc("\"$lead\"")}&fmt=json&limit=1")?.optJSONArray("artists")
            val mbid = mb?.optJSONObject(0)?.optString("id").orEmpty()
            if (mbid.isNotBlank()) {
                val raw = CoverLookup.bytes("https://labs.api.listenbrainz.org/similar-artists/json?artist_mbids=$mbid&algorithm=session_based_days_9000_session_300_contribution_5_threshold_15_limit_50_skip_30")
                val arr = raw?.let { try { JSONArray(String(it)) } catch (_: Exception) { null } }
                if (arr != null) objects(arr).map { it.optString("name") }.filter { it.isNotBlank() && norm(it) != norm(lead) }.take(8).forEach { similar.add(it) }
            }
        } catch (_: Exception) { }
        val self = norm(baseTitle(title))
        fun of(name: String, take: Int): List<Song> {
            val arr = json("https://api.deezer.com/search?q=${enc(name)}&limit=40")?.optJSONArray("data") ?: return emptyList()
            return objects(arr).map { t ->
                val al = t.optJSONObject("album")
                Song(t.optJSONObject("artist")?.optString("name").orEmpty(), t.optString("title"), al?.optString("title").orEmpty(), al?.optString("cover_xl")?.ifBlank { null }, t.optLong("duration") * 1000, 0, 0)
            }.filter { norm(primaryArtist(it.artist)) == norm(primaryArtist(name)) && norm(baseTitle(it.title)) != self && !(variantWords.any { w -> it.title.contains(w, true) } && bracketOpen.containsMatchIn(it.title)) && !coverActs.containsMatchIn(it.album + " " + it.title) }
                .distinctBy { norm(baseTitle(it.title)) }.take(take)
        }
        android.util.Log.d("FLACie", "related: ${similar.size} similar artists for $lead")
        val lists = ArrayList<List<Song>>()
        lists.add(of(lead, 5)); similar.forEach { lists.add(of(it, 3)) }
        val out = ArrayList<Song>()
        var i = 0
        while (out.size < limit && lists.any { i < it.size }) { lists.forEach { l -> if (i < l.size) out.add(l[i]) }; i++ }
        return out.distinctBy { norm(primaryArtist(it.artist)) + "|" + norm(baseTitle(it.title)) }.take(limit)
    }

    /** The best-known songs of one artist (Deezer's top list for that artist), most popular first; empty when the artist is not found. */
    fun topSongs(artist: String, limit: Int = 25): List<String> {
        val lead = primaryArtist(artist); if (lead.isEmpty()) return emptyList()
        val found = json("https://api.deezer.com/search/artist?q=${enc(lead)}&limit=5")?.optJSONArray("data") ?: return emptyList()
        val hit = objects(found).firstOrNull { norm(primaryArtist(it.optString("name"))) == norm(lead) } ?: return emptyList()
        val top = json("https://api.deezer.com/artist/${hit.optLong("id")}/top?limit=$limit")?.optJSONArray("data") ?: return emptyList()
        return objects(top).map { it.optString("title") }.filter { t -> t.isNotBlank() && !(variantWords.any { w -> t.contains(w, true) } && bracketOpen.containsMatchIn(t)) }
    }

    private val guests = Regex("""\s*[(\[](feat|ft|with|featuring)[^)\]]*[)\]]""", RegexOption.IGNORE_CASE)   // (once: it was made again for every title)
    private val trailingGroup = Regex("""\s*[(\[]([^)\]]*)[)\]]\s*$""")
    // a different recording of the song: these stay in the title (a "(Live)" or "(Remix)" is not the song itself)
    private val versionWord = Regex("""\b(live|remix|mix|vocal|dub|club|acoustic|instrumental|demo|cover|karaoke|session|unplugged|vip|rework|bootleg|extended|sped|slowed|reverb|a cappella|acapella|nightcore)\b""", RegexOption.IGNORE_CASE)
    private val partMarker = Regex("""^\s*(pt|part)\b""", RegexOption.IGNORE_CASE)
    private val dashNote = Regex("""\s+-\s+(?:\d{4}\s+)?(?:remaster(?:ed)?|from\b|single version|album version|original (?:motion picture )?soundtrack|mono\b|stereo\b|bonus|deluxe|explicit|clean|(?:radio|video|single|short) (?:edit|version))[^-]*$""", RegexOption.IGNORE_CASE)
    // once, not per title: a pattern held outside Java's own memory costs 64 KB each time it is built (Track.kt: nonAlnum)
    private val singleEpTail = Regex("""\s*-\s*(Single|EP)$""")
    private val bracketOpen = Regex("""[(\[]""")
    private val variantExtra = Regex("""[(\[]([^)\]]*)[)\]]|\s-\s(.*)$""")

    /**
     * The song's own name, for searching and matching file names: "Song (feat. X)", "Song (From "Some Movie")", "Song (Remastered 2011)",
     * "Song - Remastered" and "Song [Deluxe]" all become "Song". A trailing "(Live)", "(Remix)", "(Acoustic)", "(Part 2)" ... is a different
     * recording or a different song, so it stays. Leading brackets ("(Don't Fear) The Reaper") are part of the title and stay. Same rules as FLACie Web.
     */
    fun baseTitle(t: String): String {
        var s = t.replace(guests, "").trim()
        // the dash note first as well: "My Heart Beats Like A Drum (Dam Dam Dam) - Radio Edit" then loses its bracket like the file's own title does
        s = dashNote.replace(s, "").trim()
        repeat(4) {
            val m = trailingGroup.find(s) ?: return@repeat
            if (m.range.first == 0 || versionWord.containsMatchIn(m.groupValues[1]) || partMarker.containsMatchIn(m.groupValues[1])) return@repeat
            s = s.substring(0, m.range.first).trimEnd()
        }
        s = dashNote.replace(s, "").trim()
        return s.ifEmpty { t.trim() }
    }

    // ---- Deezer ----

    private fun deezerSongs(q: String): List<Song>? {
        val arr = json("https://api.deezer.com/search?q=${enc(q)}&limit=50")?.optJSONArray("data") ?: return null
        return objects(arr).map { o ->
            val al = o.optJSONObject("album")
            Song(o.optJSONObject("artist")?.optString("name").orEmpty(), o.optString("title"), al?.optString("title").orEmpty(),
                al?.optString("cover_xl")?.ifBlank { null }, o.optLong("duration") * 1000, 0, 0, albumId = al?.optLong("id") ?: 0)
        }
    }

    private fun deezerAlbums(q: String): List<Album>? {
        val arr = json("https://api.deezer.com/search/album?q=${enc(q)}&limit=30")?.optJSONArray("data") ?: return null
        return objects(arr).map { o ->
            Album(o.optLong("id"), o.optJSONObject("artist")?.optString("name").orEmpty(), o.optString("title"), o.optString("cover_xl").ifBlank { null },
                o.optInt("nb_tracks"), "", o.optString("record_type"))
        }
    }

    // ---- iTunes (fallback) ----

    private fun itunesSongs(q: String): List<Song>? {
        val arr = json("https://itunes.apple.com/search?term=${enc(q)}&media=music&entity=song&limit=50")?.optJSONArray("results") ?: return null
        return objects(arr).map(::itunesSong)
    }

    private fun itunesAlbums(q: String): List<Album>? {
        val arr = json("https://itunes.apple.com/search?term=${enc(q)}&media=music&entity=album&limit=30")?.optJSONArray("results") ?: return null
        return objects(arr).map { o ->
            Album(o.optLong("collectionId"), o.optString("artistName"), o.optString("collectionName"), big(o.optString("artworkUrl100")),
                o.optInt("trackCount"), o.optString("releaseDate").take(4), itunes = true)
        }
    }

    private fun itunesTracks(id: Long): List<Song> {
        val arr = json("https://itunes.apple.com/lookup?id=$id&entity=song&limit=200")?.optJSONArray("results") ?: return emptyList()
        return objects(arr).filter { it.optString("wrapperType") == "track" }.map(::itunesSong).sortedWith(compareBy({ it.discNo }, { it.trackNo }))
    }

    private fun itunesSong(o: JSONObject) = Song(
        o.optString("artistName"), o.optString("trackName"), o.optString("collectionName").replace(singleEpTail, ""),
        big(o.optString("artworkUrl100")), o.optLong("trackTimeMillis"), o.optInt("trackNumber"), o.optInt("discNumber"), year = o.optString("releaseDate").take(4),
        albumId = o.optLong("collectionId"), itunes = true,
    )

    // ---- ranking ----

    private val variantWords = listOf("remix", "mix", "live", "acoustic", "instrumental", "karaoke", "sped", "slowed", "reverb", "nightcore",
        "version", "cover", "tribute", "style", "edit", "demo", "8d", "lullaby", "piano", "jazz")
    private val editionWords = Regex("""\s*[(\[](deluxe|expanded|anniversary|remaster)[^)\]]*[)\]]""", RegexOption.IGNORE_CASE)

    /** 1 when the title has extra words in brackets or after " - " (a remix, live take, cover...) that weren't typed. */
    private fun variant(title: String, typed: List<String>): Int {
        val extra = variantExtra.findAll(title).map { (it.groupValues[1] + it.groupValues[2]).lowercase() }
            .filterNot { it.startsWith("feat") || it.startsWith("ft.") || it.startsWith("with ") }.joinToString(" ")
        return if (variantWords.any { it in extra } && typed.none { it in extra }) 1 else 0
    }

    private val coverActs = Regex("""karaoke|tribute|lullaby|kidz bop|in the style of|made famous|cover|8.bit|piano version|instrumental""", RegexOption.IGNORE_CASE)
    private fun typedNone(r: Regex, typed: List<String>) = !r.containsMatchIn(typed.joinToString(" "))
    private fun words(q: String) = q.lowercase().split(' ', '-').filter { it.isNotBlank() }
    private fun norm(s: String) = s.lowercase().filter { it.isLetterOrDigit() }
    private fun big(u: String) = u.takeIf { it.isNotEmpty() }?.replace("100x100bb", "600x600bb")
    private fun enc(s: String) = URLEncoder.encode(s.trim(), "UTF-8")
    private fun objects(a: JSONArray) = (0 until a.length()).mapNotNull { a.optJSONObject(it) }
    private fun json(url: String): JSONObject? = CoverLookup.bytes(url)?.let { try { JSONObject(String(it)) } catch (_: Exception) { null } }
}
