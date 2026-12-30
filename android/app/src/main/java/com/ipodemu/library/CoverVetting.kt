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
        fun own(t: Track): String? = if (t.source != TrackSource.JELLYFIN || t.pictureHash.isEmpty() || t.artKey == null || isOwn(t, t.artKey) || !(t.artKey.startsWith("jf") || t.artKey.startsWith("it"))) null
            else itemId.find(t.path)?.groupValues?.get(1)?.let { "jf$it" }
        return if (tracks.none { own(it) != null }) tracks else tracks.map { t -> own(t)?.let { t.copy(artKey = it) } ?: t }
    }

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
     * Queue item 7 (owner, 10 Dec: "…" showed a compilation's art, "…"), as the web's CoverVetting.OwnAlbum. A song's own
     * picture is kept unless (1) the rest of its album (3 or more songs with pictures) mostly share one picture and this one differs: it takes the album's; or
     * (2) the same picture belongs to another album (more of the songs carrying it are on that album): the catalog cover of its own album instead.
     */
    fun ownAlbum(tracks: List<Track>): List<Track> {
        fun own(t: Track) = t.source == TrackSource.JELLYFIN && t.pictureHash.isNotEmpty() && t.artKey?.startsWith("jf") == true && isOwn(t, t.artKey)
        val mine = tracks.filter(::own)
        if (mine.isEmpty()) return tracks
        val albumPick = HashMap<String, Track>()
        for ((key, songs) in mine.filter { !blank(albumName(it)) }.groupBy { primaryArtist(it.albumArtist.ifBlank { it.artist }).lowercase() + "|" + albumName(it) }) {
            if (songs.size < 3) continue
            val top = songs.groupBy { it.pictureHash }.maxByOrNull { it.value.size }!!.value
            if (top.size * 2 > songs.size) albumPick[key] = top.first()
        }
        val hashAlbums = mine.groupBy { it.pictureHash }.mapValues { (_, l) -> l.groupingBy { albumName(it) }.eachCount() }
        var changed = false
        val out = ArrayList<Track>(tracks.size)
        for (t in tracks) {
            if (!own(t)) { out += t; continue }
            val pick = albumPick[primaryArtist(t.albumArtist.ifBlank { t.artist }).lowercase() + "|" + albumName(t)]
            if (pick != null && pick.pictureHash != t.pictureHash) { out += t.copy(artKey = pick.artKey); changed = true; continue }
            val counts = hashAlbums.getValue(t.pictureHash)
            val n = counts[albumName(t)] ?: 0
            val lookup = CoverLookup.key(t.artist.ifBlank { t.albumArtist }, t.album, t.title)
            if (lookup != null && counts.any { (a, c) -> a != albumName(t) && !blank(a) && c > n }) { out += t.copy(artKey = lookup); changed = true; continue }
            out += t
        }
        return if (changed) out else tracks
    }

    /** [saved] (a song kept in a queue, a list or a download) with the cover key the library has for the same song now, which is vetted; [saved] itself when the
     *  library doesn't know it or agrees. A queue saved before the library corrected a key showed another album's cover (owner, 2 Nov: Wham! with Sia's). */
    fun fresh(saved: Track, library: Track?): Track =
        if (library == null || (library.artKey == saved.artKey && library.artist == saved.artist && library.albumArtist == saved.albumArtist)) saved
        // the names too: a queue saved before showed the album artist as the song's (Careless Whisper as Wham!, owner 2 Nov)
        else saved.copy(artKey = library.artKey, artist = library.artist, albumArtist = library.albumArtist)

    /** The catalog cover of the song itself (its own artist and title), for a song in a playlist folder: its album tag is often a compilation's, and the
     *  album lookup showed a Wham! hits cover for George Michael's Careless Whisper (owner, 2 Nov). */
    // (also when the songs sharing the picture name several albums: on the phone the file path may be missing, and the album lookup showed Wham! again)
    fun songKey(t: Track): String? = CoverLookup.key(t.artist.ifBlank { t.albumArtist }, "", t.title)

    /** A catalog lookup for a song the server has no usable picture for: one per album (its songs share the key and the one download), by title when there is no album name. */
    fun catalogKey(t: Track): String? = CoverLookup.key(t.albumArtist.ifBlank { t.artist }, if (blank(albumName(t))) "" else t.album, if (blank(albumName(t))) t.title else "")

    /** True when the key is this song's own item (its own picture). */
    fun isOwn(t: Track, key: String): Boolean = itemId.find(t.path)?.groupValues?.get(1)?.equals(key.substring(2), true) == true
}
