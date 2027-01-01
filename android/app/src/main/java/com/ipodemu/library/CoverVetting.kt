package com.ipodemu.library

/**
 * Which of a Jellyfin song's cover keys can be trusted. A song's own picture ("jf" + its own item id) is always right. A song without one points at its album's
 * picture (the AlbumId item), and on a real Jellyfin AlbumId is not reliable: files of many different albums (or with no album at all) end up under one AlbumId, and
 * all of them then show that one album's picture. A fallback is therefore kept only for songs that really belong to the album the picture is of, which the library
 * itself can tell: among the songs that point at one album picture there must be exactly one album name (not blank, not "Unknown"), and only the songs with that name keep
 * it. Every other song shows no cover rather than another album's.
 */
object CoverVetting {
    private val itemId = Regex("/Audio/([0-9a-fA-F]{32})/")

    private val editionTail = Regex("""\s*[(\[].*?[)\]]""")
    private val notAlphanumeric = Regex("""[^\p{L}\p{N}]+""")
    private fun albumName(t: Track): String = t.album.lowercase().replace(editionTail, "").replace(notAlphanumeric, " ").trim()
    private fun blank(n: String) = n.isEmpty() || n == "unknown" || n == "unknown album" || n == "no title" || n == "untitled"

    /** The same songs with the doubtful album fallbacks removed (the list itself when nothing changes). */
    fun vet(tracks: List<Track>): List<Track> = judged(fromOwn(tracks))

    /** A song with a picture of its own starts from that picture every time. The saved library is judged again at every start, and a cover an earlier round had put
     *  in its place (its album's, or a lookup) was then taken for a doubtful one: Paper Planes went from its album's cover to a remix single's (4y6). The web's too. */
    private fun fromOwn(tracks: List<Track>): List<Track> {
        fun own(t: Track): String? = if (t.source != TrackSource.JELLYFIN || t.pictureHash.isEmpty() || t.artKey == null || isOwn(t, t.artKey) || OTHER_COVER.none { t.artKey.startsWith(it) }) null
            else itemId.find(t.path)?.groupValues?.get(1)?.let { "jf$it" }
        return if (tracks.none { own(it) != null }) tracks else tracks.map { t -> own(t)?.let { t.copy(artKey = it) } ?: t }
    }

    private val OTHER_COVER = listOf("jf", "it", "ex")

    private fun judged(tracks: List<Track>): List<Track> {
        // key -> album names of the songs that point at it as a fallback
        var groups: HashMap<String, HashSet<String>>? = null
        for (t in tracks) {
            val k = t.artKey ?: continue
            if (t.source != TrackSource.JELLYFIN || !k.startsWith("jf") || isOwn(t, k)) continue
            (groups ?: HashMap<String, HashSet<String>>().also { groups = it }).getOrPut(k) { HashSet() }.add(albumName(t))
        }
        val g = groups ?: return ownAlbum(tracks)
        // the album every fallback picture is of: the one non-blank name its songs share, or none when they disagree
        val owner = HashMap<String, String>()
        for ((k, names) in g) { val real = names.filterNot { blank(it) }; if (real.size == 1) owner[k] = real[0] }
        // the folders holding more than one album, counting every song in them (also those with a picture of their own): a playlist folder Jellyfin made one
        // album of. A song there without its own picture was the only one pointing at the "album" picture, so nothing disagreed (owner, 2 Nov: Wham! with Sia's)
        val folderNames = HashMap<String, HashSet<String>>()
        for (t in tracks) if (t.source == TrackSource.JELLYFIN && t.filePath.isNotEmpty()) albumName(t).takeIf { !blank(it) }?.let { folderNames.getOrPut(t.filePath.substringBeforeLast('/')) { HashSet() }.add(it) }
        fun mixed(t: Track) = t.filePath.isNotEmpty() && (folderNames[t.filePath.substringBeforeLast('/')]?.size ?: 0) > 1
        var changed = false
        val out = ArrayList<Track>(tracks.size)
        for (t in tracks) {
            val k = t.artKey
            // a saved album lookup for a song on someone else's album (a compilation): the song's own lookup instead, on every start-up (Careless Whisper kept
            // "Wham! / The Final" from a list saved before, owner 2 Nov)
            if (k != null && t.source == TrackSource.JELLYFIN && k.startsWith("it") && t.albumArtist.isNotBlank() && t.artist.isNotBlank()
                && primaryArtist(t.artist).lowercase() != primaryArtist(t.albumArtist).lowercase() && k == CoverLookup.key(t.albumArtist, t.album, "")) { out += t.copy(artKey = songKey(t)); changed = true; continue }
            if (k != null && t.source == TrackSource.JELLYFIN && k.startsWith("jf") && !isOwn(t, k) && (owner[k] != albumName(t) || mixed(t))) { out += t.copy(artKey = if (mixed(t) || (g[k]?.count { !blank(it) } ?: 0) > 1) songKey(t) else catalogKey(t)); changed = true }
            else out += t
        }
        return ownAlbum(if (changed) out else tracks)
    }

    /**
     * The cover a song has is the one of the release it belongs to, as a streaming app shows it (5a3; the web's CoverVetting.OwnAlbum, the same rule). The picture in the
     * file is kept only where it is that cover, or nothing better is known:
     * (1) a song on a compilation or on a playlist saved as an album: that is not its album, so its own release is looked up;
     * (2) the songs of one album have one cover: the picture most of them carry, or one lookup for all of them when no picture is the album's;
     * (3) the same picture belongs to another album (more of the songs carrying it are on that album): it is looked up for the song's own album.
     * The song's own picture is the last resort each time. Pictures are told apart by the blur hash Jellyfin works out from the pixels.
     */
    fun ownAlbum(tracks: List<Track>): List<Track> {
        fun own(t: Track) = t.source == TrackSource.JELLYFIN && t.pictureHash.isNotEmpty() && t.artKey?.startsWith("jf") == true && isOwn(t, t.artKey)
        val mine = tracks.filter(::own)
        if (mine.isEmpty()) return tracks
        val names = HashMap<String, String>()   // (the name of an album is worked out once, not once per song and question)
        fun name(t: Track) = names.getOrPut(t.album) { albumName(t) }
        // a playlist saved as an album: one name and one picture on songs of three or more album artists
        val listLike = mine.filter { !blank(name(it)) }.groupBy { name(it) to it.pictureHash }
            .filterValues { l -> l.asSequence().map { primaryArtist(it.albumArtist.ifBlank { it.artist }) }.distinct().take(3).count() == 3 }.keys
        fun collection(t: Track) = onCompilation(t.artist, t.albumArtist, t.album) || (name(t) to t.pictureHash) in listLike
        // each picture's album: the album most of the songs carrying it are on
        val hashAlbums = mine.groupBy { it.pictureHash }.mapValues { (_, l) -> l.groupingBy { name(it) }.eachCount() }
        fun foreign(t: Track): Boolean {
            val counts = hashAlbums.getValue(t.pictureHash); val n = counts[name(t)] ?: 0
            return counts.any { (a, c) -> a != name(t) && !blank(a) && c > n }
        }
        // each album's one cover, where its songs carry different pictures. Three or more that each carry one of their own are left alone: singles under one name
        val albumPick = HashMap<String, Pair<String, String?>>()
        for ((release, songs) in mine.filter { !blank(name(it)) && !collection(it) }.groupBy(::release)) {
            val pictures = songs.groupBy { it.pictureHash }
            if (pictures.size < 2) continue
            val top = pictures.values.maxByOrNull { it.size }!!
            if (songs.size > 2 && top.size == 1) continue
            if (songs.size > 2 && top.size * 2 > songs.size && !foreign(top.first())) { albumPick[release] = top.first().artKey!! to top.first().pictureHash; continue }
            // (the same song every time, whatever order the library comes in, so the cover never changes by itself)
            val first = songs.minByOrNull { it.artKey!! }!!
            CoverLookup.key(first.albumArtist.ifBlank { first.artist }, first.album, "", first.artKey)?.let { albumPick[release] = it to null }
        }
        var changed = false
        val out = ArrayList<Track>(tracks.size)
        for (t in tracks) {
            if (!own(t)) { out += t; continue }
            val pick = albumPick[release(t)]
            val key = when {
                collection(t) -> CoverLookup.key(t.artist, "", t.title, t.artKey)
                pick != null -> pick.first.takeIf { pick.second != t.pictureHash }   // (a song that carries the album's picture itself keeps its own key: nothing is fetched again)
                foreign(t) -> CoverLookup.key(t.artist, t.album, t.title, t.artKey)
                else -> null
            }
            if (key == null || key == t.artKey) out += t else { out += t.copy(artKey = key); changed = true }
        }
        return if (changed) out else tracks
    }

    private val releaseWord = Regex("""\b(single|ep|remix(es)?)\b""", RegexOption.IGNORE_CASE)

    /** The release a song is on: its album, but a single, an EP or a remix release named after an album is one of its own. */
    private fun release(t: Track): String = if (releaseWord.containsMatchIn(t.album)) t.albumKey + "|" + t.album.lowercase().filter { it.isLetterOrDigit() } else t.albumKey

    /** The cover of an album's own card and page: a compilation shows its own picture there, not the one of its first song's release. */
    fun albumArt(songs: List<Track>): String? {
        val t = songs.firstOrNull { it.artKey != null } ?: return null
        val own = CoverLookup.ownPicture(t.artKey!!)
        return if (own != null && CoverLookup.bySong(t.artKey) && isOwn(t, own)) own else t.artKey
    }

    /** [saved] (a song kept in a queue, a list or a download) with the cover key the library has for the same song now, which is vetted; [saved] itself when the
     *  library doesn't know it or agrees. A queue saved before the library corrected a key showed another album's cover (owner, 2 Nov: Wham! with Sia's). */
    fun fresh(saved: Track, library: Track?): Track =
        if (library == null || (library.artKey == saved.artKey && library.artist == saved.artist && library.albumArtist == saved.albumArtist)) saved
        // the names too: a queue saved before showed the album artist as the song's (Careless Whisper as Wham!, owner 2 Nov)
        else saved.copy(artKey = library.artKey, artist = library.artist, albumArtist = library.albumArtist)

    /** A list on screen, each song [fresh]; the list itself when nothing changed. */
    fun fresh(shown: List<Track>, library: (Track) -> Track?): List<Track> {
        var changed = false
        val now = shown.map { t -> if (t.source != TrackSource.JELLYFIN) t else fresh(t, library(t)).also { if (it !== t) changed = true } }
        return if (changed) now else shown
    }

    /** The catalog cover of the song itself (its own artist and title), for a song in a playlist folder: its album tag is often a compilation's, and the
     *  album lookup showed a Wham! hits cover for George Michael's Careless Whisper (owner, 2 Nov). */
    // (also when the songs sharing the picture name several albums: on the phone the file path may be missing, and the album lookup showed Wham! again)
    fun songKey(t: Track): String? = CoverLookup.key(t.artist.ifBlank { t.albumArtist }, "", t.title)

    /** A catalog lookup for a song the server has no usable picture for: one per album (its songs share the key and the one download), by title when there is no album name. */
    fun catalogKey(t: Track): String? = CoverLookup.key(t.albumArtist.ifBlank { t.artist }, if (blank(albumName(t))) "" else t.album, if (blank(albumName(t))) t.title else "")

    /** True when the key is this song's own item (its own picture). */
    fun isOwn(t: Track, key: String): Boolean = itemId.find(t.path)?.groupValues?.get(1)?.equals(key.substring(2), true) == true
}
