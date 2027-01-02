package com.ipodemu.library

/** Where a track in the merged library actually lives -- Local (this device's own Scanner),
 * Ipod (a Sync-mode device's library), Jellyfin/Plex (direct to those servers' own REST APIs),
 * Nas (an SMB/CIFS network share, home network only), or Cloud (a track this app downloaded
 * itself and injected straight into the library the instant it landed, served back over HTTP by
 * the file-mover service -- WAN-capable like Jellyfin/Plex, but visible in seconds rather than
 * waiting on a library scan). */
enum class TrackSource { LOCAL, IPOD, JELLYFIN, PLEX, NAS, CLOUD }

data class Track(
    val path: String,
    val title: String,
    val artist: String,
    val album: String,
    val albumArtist: String,
    val genre: String,
    val trackNo: Int,
    val discNo: Int,
    val durationMs: Long,
    val year: Int,
    val isMusic: Boolean,
    val artKey: String?,
    val mtime: Long,
    val size: Long,
    val source: TrackSource = TrackSource.LOCAL,
    /** For Jellyfin tracks: the file's path on the server (e.g. "/media/Movies/music/A/B.flac"), used to recognise the
     * very same file when the NAS share it lives on is browsed directly too. Empty otherwise. */
    val filePath: String = "",
    /** For a Jellyfin song whose file had no tags: the file-name-style title Jellyfin gave it before [TrackTitles] cleaned it
     * (older playlist and favourite entries were saved under that title). Empty otherwise. */
    val origTitle: String = "",
    /** For a Jellyfin song with a picture of its own: the blur hash Jellyfin works out from it, the same for the same picture in two files (CoverVetting,
     * queue item 7). Empty otherwise. */
    val pictureHash: String = "",
) {
    /** The disc it is on; a file that does not say is on the first, as the web (4x8). */
    val disc: Int get() = discNo.coerceAtLeast(1)
    /** The album it is on, however its name and its artist are spelled (4w3), as the web's. */
    val albumKey: String by lazy(LazyThreadSafetyMode.PUBLICATION) { primaryArtist(albumArtist.ifEmpty { artist }) + "|" + albumGroup(album) }
    // computed once per track: the library merge asks for these several times per track, and each is a handful of regex passes
    internal val matchKeyC: String by lazy(LazyThreadSafetyMode.PUBLICATION) { matchKey(title, artist) }
    internal val fileKeyC: String? by lazy(LazyThreadSafetyMode.PUBLICATION) { computeFileKey(this) }
    internal val mergeKeyC: String by lazy(LazyThreadSafetyMode.PUBLICATION) { matchKeyC + "|" + album.lowercase().replace(editionRe, "").filter { it.isLetterOrDigit() } }
    /** Title, artist and album folded the way Explore's filter box folds a query (SearchRank.words), glued: computed once instead of per keystroke per song. */
    internal val searchGlueC: String by lazy(LazyThreadSafetyMode.PUBLICATION) { SearchRank.words("$title $artist $album").joinToString("") }
    internal val albumNormC: String by lazy(LazyThreadSafetyMode.PUBLICATION) { album.lowercase().replace(editionRe, "").filter { it.isLetterOrDigit() } }
}

/** iPod-style sort key: case-insensitive, ignores leading "The ", "A ", "An ". */
fun sortKey(s: String): String {
    val l = s.trim().lowercase()
    for (p in arrayOf("the ", "an ", "a ")) if (l.startsWith(p) && l.length > p.length) return l.substring(p.length)
    return l
}

/** [sortKey] worked out once per name: a sort asks for the same one again and again (sorting 10,000 songs asked over a million times). For one job on one thread. */
class SortKeys {
    private val made = HashMap<String, String>()
    fun of(s: String): String = made.getOrPut(s) { sortKey(s) }
    val trackOrder: Comparator<Track> = compareBy({ it.disc }, { it.trackNo }, { of(it.title) })
    val albumOrder: Comparator<Track> = compareBy({ of(it.album) }, { it.disc }, { it.trackNo }, { of(it.title) })
}

private val featParen = Regex("""\s*[(\[](feat\.?|ft\.?|featuring|with)\s[^)\]]*[)\]]""", RegexOption.IGNORE_CASE)
private val featTail = Regex("""\s+(feat\.?|ft\.?|featuring)\s.*$""", RegexOption.IGNORE_CASE)
private val artistSplit = Regex("""\s*(;|,|&|/|\s+x\s+|\s+(feat\.?|ft\.?|featuring|with|and)\s+)\s*""", RegexOption.IGNORE_CASE)
/** What stands between words. One for the whole app: a pattern like this holds over 64 KB outside Java, and one made anew for every song (four a song, a radio
 *  tile, seven tiles) used up the phone's memory maps, which ended the app while Songs was scrolled (27 Dec). RegexOnceTest keeps it so. */
internal val nonAlnum = Regex("""[^\p{L}\p{N}]+""")

/** Title with "(feat. X)" / "ft. X" dropped and punctuation folded, for matching one song across sources. */
/** The song's own name for matching: "Song - Single Version", "Song (From X)" and "Song" are one; "Song (Remix)" is not (WebCatalog.baseTitle). */
fun baseTitleKey(s: String): String = normTitle(WebCatalog.baseTitle(s))

/** The artist whose folder the file is in (".../The Free/The Free - Lover On The Line.flac" -> "free"), as [primaryArtist] spells it, or "": a download filed
 * under its artist whose tag names a compilation ("90's Eurodance") is still that artist's song (owner, 7 Nov). Same rule as FLACie Web's Matching.FolderArtist. */
fun folderArtist(t: Track): String {
    val p = t.filePath.ifEmpty {
        t.path.substringAfter("/file?path=", "").let { try { java.net.URLDecoder.decode(it, "UTF-8") } catch (_: Exception) { it } }
    }
    val parts = p.replace('\\', '/').split('/').filter { it.isNotEmpty() }
    return if (parts.size < 2) "" else primaryArtist(parts[parts.size - 2])
}

fun normTitle(s: String): String = s.replace(featParen, "").replace(featTail, "").lowercase().replace(nonAlnum, " ").trim()
/** Just the lead artist: "Lady Gaga; Colby O'Donis", "Lady Gaga Feat. Colby O'Donis" and "Lady Gaga" all -> "lady gaga". */
// "The Black Eyed Peas" and "Black Eyed Peas" are one artist (taggers disagree on the article)
// (kept per name: Home and the mixes ask for it for every song of the library, several times over, and each is a handful of regex passes: 5d2)
fun primaryArtist(s: String): String = leadNames[s] ?: leadOf(s).also { if (leadNames.size >= 20_000) leadNames.clear(); leadNames[s] = it }
private val leadNames = java.util.concurrent.ConcurrentHashMap<String, String>()
private fun leadOf(s: String): String = s.split(artistSplit).firstOrNull { it.isNotBlank() }.orEmpty().lowercase().replace(nonAlnum, " ").trim()
    .replace(spaces, " ").let { if (it.startsWith("the ") && it.length > 4) it.substring(4) else it }
private val spaces = Regex(" +")
/** What makes two albums of one artist the same one in the lists (4w3), the web's Matching.AlbumGroup: without brackets, an edition behind a colon or a dash, "- Single" and
 *  "- EP", and a ripper's "CD" at the end. A name of signs only ("+", "( love, )") is those signs. */
fun albumGroup(album: String): String {
    var s = album.lowercase().replace(editionRe, "").trim()
    repeat(3) { val m = albumTail.find(s)?.takeIf { it.range.first > 0 } ?: return@repeat; s = s.substring(0, m.range.first).trimEnd() }
    return s.filter { it.isLetterOrDigit() }.ifEmpty { album.lowercase().filterNot { it.isWhitespace() } }
}
private val albumTail = Regex("""\s*[-–—:,]\s*(?:the\s+)?(?:\d+(?:st|nd|rd|th)\s+anniversary\s*(?:(?:special|limited|super|deluxe|expanded|collector['’]?s|remastered|anniversary|bonus track)\s*)*|(?:(?:special|limited|super|deluxe|expanded|collector['’]?s|remastered|anniversary|bonus track)\s*)+)(?:edition|version)?$|\s*[-–—]\s*(?:single|ep)$|\s+(?:cds|cdm|cd)$""")
/** One of each recording of an album whose editions are one (4w3): another version, or a length of its own, stays. The web's AlbumRows.Once. */
fun onceEach(have: List<Track>): List<Track> {
    val res = ArrayList<Track>(have.size)
    for (t in have) if (res.none { it.matchKey == t.matchKey && it.album != t.album && kotlin.math.abs(it.durationMs - t.durationMs) < 3000 }) res += t
    return res
}
/** Same song regardless of which source spelled the credits how. */
fun matchKey(title: String, artist: String): String = "${normTitle(title)}|${primaryArtist(artist)}"
val Track.matchKey: String get() = matchKeyC
/** The song whatever the version: the title without what is in brackets or after " - ", and the lead artist ("Dreamer", its 7-inch Mix and its Janice
 *  Robinson Vocal are one song). Autoplay plays one version of a song (owner, 12 Nov: it played all three in a row). */
fun songKey(title: String, artist: String): String {
    val core = normTitle(title.split(" - ")[0].replace(editionRe, " "))
    return "${core.ifEmpty { normTitle(title) }}|${primaryArtist(artist)}"
}
val Track.songKey: String get() = songKey(title, artist)

/** What a queue calls one song (4j7, 25 Dec; the server's Matching.TuneKey is the same): the title without brackets, without what follows " - ", and without a
 *  version written plainly behind it ("Dreamer Extended Mix"), whoever it is credited to: a remix often stands under the remixer's name, so [songKey] took
 *  it for another song and it was played right after the song itself. Only for what plays next: search and "other versions" go by [songKey]. */
fun tuneKey(title: String): String {
    val core = songKey(title, "").substringBeforeLast('|')
    return core.replace(versionTail, "").ifEmpty { core }
}
val Track.tuneKey: String get() = tuneKey(title)
/** One piece on an album, whatever its version (4j7): as [tuneKey], but only what names a version is left out. "Symphony No. 5 - I. Allegro" and "- II. Andante",
 *  "Part 1" and "Part 2" and a book's chapters are pieces of their own, and each has to follow the one before it. The server's Matching.PieceKey. */
fun pieceKey(title: String): String {
    val left = bracketedPart.replace(title.replace(" – ", " - ").replace(" — ", " - ").replace(featHere, "")) { if (versionNote(it.groupValues[1])) " " else it.value }.split(" - ")
    val core = normTitle(left.filterIndexed { i, p -> i == 0 || !versionNote(p) }.joinToString(" "))
    return core.replace(versionTail, "").ifEmpty { core }.ifEmpty { normTitle(title) }.ifEmpty { title }
}
private fun versionNote(part: String) = plainNote.matches(part) || pieceNote.containsMatchIn(part)
// ("Live and Let Die" in a medley, "Club Tropicana" and a "Reprise" are pieces, not notes of a version)
private val pieceNote = Regex("""\b(?:re?mix(?:ed)?|dub|acoustic|instrumental|extended|rework|bootleg|vip|unplugged|demo|karaoke|a ?cappella|acapella|re-?original|re-?recorded|version|edit|sped[ -]up|slowed|nightcore)\b|\bvocal\s*$|^\s*(?:original|club)\s*$|^\s*live(?:\s+(?:version|session|\d.*))?\s*$|\blive\s+(?:at|in|from|on)\b|\blive\s*$""", RegexOption.IGNORE_CASE)
private val featHere = Regex("""\s+(?:feat\.?|ft\.?|featuring)\s[^(\[]*?(?=\s*[(\[]|\s-\s|$)""", RegexOption.IGNORE_CASE)
/** Titles an album gives to several pieces: two interludes are not one song. */
fun noNameOfItsOwn(pieceKey: String): Boolean = plainPiece.matches(pieceKey)
private val plainPiece = Regex("""^(?:intro|outro|interlude|skit|prelude|untitled|hidden track|track \d+)$""")
private val versionTail = Regex("""(?:\s+(?:extended|radio|club|original|single|album|short|video|vocal|dance|house|main|full|long|\d+|inch|dub|mix|remix|instrumental|acoustic))*\s+(?:mix|remix|edit|dub|version|instrumental|acoustic|rework|bootleg|vip)$""")

private val bracketedPart = Regex("""[(\[]([^)\]]*)[)\]]""")
private val otherRecording = Regex("""\b(?:mix|remix|vocal|dub|live|acoustic|instrumental|club|extended|rework|bootleg|vip|unplugged|demo|karaoke|a ?cappella|acapella|reprise|re-?original|re-?recorded|version)\b""", RegexOption.IGNORE_CASE)
private val plainNote = Regex("""^\s*(?:\d{4}\s+)?(?:(?:digital(?:ly)?\s+)?remaster(?:ed)?(?:\s+version)?|(?:radio|single|album|original|short|video)\s+(?:edit|mix|version)|7\s*(?:''|"|”|-?\s*inch)\s*(?:single\s+)?(?:mix|edit|version)?|mono|stereo|explicit|clean|edit)(?:\s+\d{4})?\s*$""", RegexOption.IGNORE_CASE)
/** Which recording a title names, from its bracketed and " - " parts: "" for the song itself (a radio edit, a 7" mix, a remaster count as that), else
 *  those parts ("janice robinson vocal"). The web's Matching.Recording, line for line. */
fun recording(title: String): String {
    val parts = ArrayList<String>()
    for (m in bracketedPart.findAll(title)) parts += m.groupValues[1]
    val dash = title.indexOf(" - ")
    if (dash > 0) parts += title.substring(dash + 3).replace(bracketedPart, " ").split(" - ")
    return parts.filter { otherRecording.containsMatchIn(it) && !plainNote.matches(it) }.map(::normTitle).filter { it.isNotEmpty() }.distinct().sorted().joinToString("/")
}

private val compilationName = Regex("""\b(?:greatest\s+hits|best\s+of|the\s+singles|singles\s+\d|collection|anthology|essential|ultimate|hits\s+hits|anthems|now\s+that'?s\s+what|the\s+very\s+best|gold(?:\s+collection)?$|\d+\s+(?:golden\s+)?(?:greats|hits)|classics|story|produced\s+by|presents\s+the\s+best)\b|[(\[]\s*(?:cd|disc)\s*\d+\s*[)\]]""", RegexOption.IGNORE_CASE)
/** A best-of or various-artists compilation: where one copy of a song is meant, the copy on its own album wins over it (owner, 13 Nov: Voodoo People
 *  showed the singles collection's cover). The web's Matching.IsCompilation. */
private val noArtist = Regex("""^(various( artists)?|va|unknown( artist)?|<unknown>)$""", RegexOption.IGNORE_CASE)
/** Blank, "Various Artists", "VA", "Unknown Artist": never listed as an artist (owner, 11 Dec). The web's DjText.NoName. */
fun noNameArtist(s: String): Boolean = s.trim().let { it.isEmpty() || noArtist.matches(it) }
fun isCompilation(t: Track): Boolean = primaryArtist(t.albumArtist) in setOf("various artists", "various", "va") || compilationName.containsMatchIn(t.album)
/** The copy to keep of two files of one song: the album copy over a compilation's, else the one kept already. */
fun preferCopy(candidate: Track, current: Track): Boolean = isCompilation(current) && !isCompilation(candidate)
/** One copy per song key, the album copy over a compilation's. */
fun <K> List<Track>.oneCopyBy(key: (Track) -> K): Map<K, Track> { val m = HashMap<K, Track>(); for (t in this) { val k = key(t); val had = m[k]; if (had == null || preferCopy(t, had)) m[k] = t }; return m }
val Track.searchGlue: String get() = searchGlueC
internal val editionRe = Regex("""[(\[][^)\]]*[)\]]""")

/** Identity of the underlying file for sources that can share one (Jellyfin serves the same NAS share the app also
 * browses over SMB): the last three path segments, decoded and lower-cased. Null when not applicable. */
val Track.fileKey: String? get() = fileKeyC

private fun computeFileKey(t: Track): String? {
    val source = t.source; val filePath = t.filePath; val path = t.path
    val p = when (source) {
        TrackSource.JELLYFIN -> filePath
        TrackSource.NAS -> path
        // a download played through the file mover: its "?path=" is the same file the NAS and Jellyfin list
        TrackSource.CLOUD -> path.substringAfter("/file?path=", "")
        else -> return null
    }
    if (p.isBlank()) return null
    // the file mover URL was form-encoded ("+" is a space); the other paths keep a literal "+"
    val decoded = try { java.net.URLDecoder.decode(if (source == TrackSource.CLOUD) p else p.replace("+", "%2B"), "UTF-8") } catch (_: Exception) { p }
    val segs = decoded.replace('\\', '/').split('/').filter { it.isNotEmpty() }
    return if (segs.size < 2) null else segs.takeLast(3).joinToString("/").lowercase()
}

/**
 * Repairs tag text that was decoded with the wrong charset: UTF-8 read as Latin-1 ("BeyoncÃ©") or Chinese GBK read as
 * Latin-1 ("±£ÂÞ Âó¿¨ÌØÄá" = 保罗 麦卡特尼). Only when the bytes decode cleanly (strict) into the other charset, and
 * for GBK only when the result is Chinese, so ordinary accented names are left alone.
 */
fun fixMojibake(s: String): String {
    if (s.isEmpty() || s.any { it.code > 0xFF }) return s
    val high = s.count { it.code >= 0x80 }
    if (high == 0) return s
    val bytes = ByteArray(s.length) { s[it].code.toByte() }
    fun strict(cs: String): String? = try {
        java.nio.charset.Charset.forName(cs).newDecoder()
            .onMalformedInput(java.nio.charset.CodingErrorAction.REPORT).onUnmappableCharacter(java.nio.charset.CodingErrorAction.REPORT)
            .decode(java.nio.ByteBuffer.wrap(bytes)).toString()
    } catch (_: Exception) { null }
    strict("UTF-8")?.let { if (it != s) return it }
    val letters = s.count { !it.isWhitespace() }
    if (high * 10 >= letters * 4) strict("GBK")?.let { g -> if (g.any { it in '一'..'鿿' }) return g }
    return s
}

/**
 * Search matching that ignores how a name is written: "&"/"+" = "and", punctuation, spacing and accents don't count, so
 * "scream and shout will i am" finds "Scream & Shout" by will.i.am and "beyonce" finds "Beyoncé".
 * [searchWords] once per query, then [searchHit] per item.
 */
fun searchWords(query: String): List<String> = searchFold(query).split(' ').map { w -> w.filter { it.isLetterOrDigit() } }.filter { it.isNotEmpty() }
fun searchHit(words: List<String>, vararg fields: String): Boolean {
    if (words.isEmpty()) return false
    val hay = searchHay(fields.joinToString(" "))
    return words.all { it in hay }
}
/** The text [searchHit] looks for its words in. */
fun searchHay(text: String): String = searchFold(text).filter { it.isLetterOrDigit() }
private fun searchFold(s: String): String =
    java.text.Normalizer.normalize(s.lowercase().replace("&", " and ").replace("+", " and "), java.text.Normalizer.Form.NFD).replace(diacritics, "")
private val diacritics = Regex("""\p{Mn}+""")

/** Hi-Res: the file's real format says lossless above CD quality (see [AudioFacts] and [QualityRule]). A file whose format is not known yet is NOT Hi-Res: no guess from its name, extension or bit rate. */
val Track.hiRes: Boolean
    get() = AudioFacts.of(this)?.hiRes ?: false
