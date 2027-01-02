package com.ipodemu.playback

/**
 * The car's words, pure and unit-tested (owner, 13 Dec, queue 1d0: "…"). A car screen cuts a long title with "…", so the
 * parts a driver doesn't need go first: a remaster or explicit tag on a song, a slogan after a station's name. Also the lines under a station and under live radio.
 */
object CarText {
    // "(2012 Remaster)", "[Explicit]", "(Deluxe Edition)", "(25th Anniversary Edition)", "(Bonus Track)", "(Album Version)"
    private val tag = Regex(
        """\s*[(\[]\s*(\d{4}\s+)?(digital(ly)?\s+)?(remaster(ed)?|explicit|clean|deluxe|expanded|super deluxe|bonus track|album version|\d+(st|nd|rd|th)\s+anniversary)[^)\]]*[)\]]""",
        RegexOption.IGNORE_CASE)
    // "- 2014 Remaster", "- Remastered 2014", "- Remastered Version"
    private val dashRemaster = Regex("""\s+[-–]\s+(\d{4}\s+)?(digital(ly)?\s+)?remaster(ed)?(\s+\d{4})?(\s+version)?\s*$""", RegexOption.IGNORE_CASE)

    /** A song's or album's title without the tags that only make the car cut it short; the title as it is when nothing would be left. */
    fun short(title: String): String {
        val s = dashRemaster.replace(tag.replace(title, ""), "").trim()
        return s.ifEmpty { title.trim() }
    }

    /** No row of the car shows more letters than this; a longer name only made the whole list heavier ([BrowseTree.ANSWER_BYTES]). */
    const val LONGEST = 200
    fun cut(s: String): String = if (s.length <= LONGEST) s else s.take(LONGEST - 1).trimEnd() + "…"

    /** A station's name without its slogan ("Capital FM - London's No.1 Hit Music Station" is "Capital FM"); a short front is part of the name ("XS - Manchester"). */
    private val brackets = Regex("""\s*[(\[][^)\]]*[)\]]""")
    private val streamWords = Regex("""(\s+(\d+\s?k(bps)?|aac\+?|he-aac|mp3|ogg|opus|flac|hls))+\s*$""", RegexOption.IGNORE_CASE)
    // made once, not per name: a pattern held outside Java's own memory costs 64 KB each time it is built (Track.kt: nonAlnum)
    private val dashAround = Regex("""\s[-–]\s""")
    private val spaces = Regex("\\s+")

    // (kept per name: Home's half circle asks for every station near you at each redraw, and each was three regexes on the main thread: 5d2)
    private val shorts = java.util.concurrent.ConcurrentHashMap<String, String>()
    private val sames = java.util.concurrent.ConcurrentHashMap<String, String>()
    private inline fun java.util.concurrent.ConcurrentHashMap<String, String>.kept(name: String, make: () -> String): String =
        this[name] ?: make().also { if (size >= 5000) clear(); this[name] = it }

    fun station(name: String): String = shorts.kept(name) { shorten(name) }
    private fun shorten(name: String): String {
        // "(EU)", "[128kbps MP3]" and a closing "320k AAC" are for the stream, not the listener
        val n = streamWords.replace(brackets.replace(name, ""), "").trim().ifEmpty { name.trim() }
        val bar = n.indexOf(" | ")
        if (bar >= 2) return n.substring(0, bar).trim()
        // "KISS DANCE UK: The biggest dance anthems 24/7 - London": what stands behind the colon is the slogan, as on the web (4z2)
        val colon = n.indexOf(": ")
        if (colon >= 2) return n.substring(0, colon).trim()
        val dash = dashAround.find(n)?.range?.first ?: -1
        if (dash >= 5) return n.substring(0, dash).trim()
        return n
    }

    private fun cap(s: String) = s.trim().split(spaces).filter { it.isNotEmpty() }.joinToString(" ") { it.replaceFirstChar(Char::uppercaseChar) }

    // the directory's tags hold places and years too ("california", "1930"): only a word that is a kind of music is shown as one
    private val genres = setOf("pop", "rock", "dance", "hip hop", "jazz", "classical", "indie", "electronic", "chill", "country", "news", "talk", "ambient", "oldies",
        "soul", "r&b", "rnb", "reggae", "metal", "blues", "folk", "latin", "house", "techno", "trance", "alternative", "christian", "gospel", "hits", "top 40", "edm",
        "lounge", "funk", "disco", "punk", "choral", "world", "easy listening", "80s", "90s", "70s", "60s", "00s", "rap", "grime", "drum and bass", "dnb", "sport",
        "comedy", "kids", "christmas", "smooth jazz", "classic rock", "hard rock", "soundtrack", "anime", "k-pop", "kpop", "bollywood", "afrobeats", "dubstep")

    /** What two entries of one station have in common ("KISS DANCE UK: The biggest..." and "KISS DANCE (UK)"), so it stands in a list once (4z2; the web's LiveRadio.SameName). */
    fun sameName(name: String): String = sames.kept(name) { same(name) }
    private fun same(name: String): String = station(name).lowercase().split(notWord).filter { it.isNotEmpty() && it != "uk" && it != "the" }.joinToString("").ifEmpty { name.trim().lowercase() }
    private val notWord = Regex("[^\\p{L}\\p{N}]+")

    /** The first of a station's tags that is a kind of music, in English; the directory's others ("bailable", "1930") say nothing (4z2). */
    fun genre(tags: List<String>): String = tags.firstOrNull { it.trim().lowercase() in genres }?.trim()?.lowercase().orEmpty()

    /** The line under a station: where it is from and its first genre ("United Kingdom · Pop"). */
    fun stationLine(country: String, tags: List<String>): String =
        listOf(country.trim(), tags.firstOrNull { it.trim().lowercase() in genres }?.let(::cap).orEmpty()).filter { it.isNotEmpty() }.joinToString(" · ").ifEmpty { "DAB radio" }

    /** A mix's name, as the phone's Radio page names it ("blur" is "Blur Radio"). */
    fun mixName(query: String): String = cap(query) + " Radio"

    /** The line under live radio: the artist on air and the station ("Blur · Capital"), or "DAB radio · Capital" while the station hasn't said. */
    fun liveLine(artist: String?, station: String): String =
        if (artist.isNullOrBlank()) "DAB radio · $station" else "${artist.trim()} · $station"
}

/**
 * Covers from the web for the car (a station's logo, the song on air): the car reads covers only through FLACie's own content address ([ArtProvider]), so a web
 * address travels inside the key, with no slashes. Only addresses FLACie itself handed out are fetched, so no other app can make the phone fetch something.
 */
object CarArt {
    const val WEB = "web-"
    private val given = java.util.concurrent.ConcurrentHashMap.newKeySet<String>()

    private fun isWeb(url: String) = url.startsWith("https://", true) || url.startsWith("http://", true)

    fun webKey(url: String): String = WEB + java.util.Base64.getUrlEncoder().withoutPadding().encodeToString(url.toByteArray(Charsets.UTF_8))

    /** The web address inside a key from [webKey]; null for any other key or one that isn't a web address. */
    fun urlOf(key: String): String? {
        if (!key.startsWith(WEB)) return null
        val url = try { String(java.util.Base64.getUrlDecoder().decode(key.removePrefix(WEB)), Charsets.UTF_8) } catch (_: IllegalArgumentException) { return null }
        return url.takeIf(::isWeb)
    }

    fun allowed(url: String) = url in given

    /** The key the car is given for a cover: a web address is wrapped (and noted as one FLACie gave out), a library cover key stays as it is. */
    fun keyFor(key: String?): String? {
        if (key.isNullOrEmpty()) return null
        if (!isWeb(key)) return key
        if (given.size > 5_000) given.clear()
        given += key
        return webKey(key)
    }

    // the car keeps the picture it got for an address: a cover asked for with no signal stayed the FLACie logo for the whole drive, also when it was on the phone
    // a moment later (3r9, 25 Dec). Once it is there, the next list gives it a new address, once
    private val missing = java.util.concurrent.ConcurrentHashMap.newKeySet<String>()
    private val again = java.util.concurrent.ConcurrentHashMap<String, Int>()
    /** The car got the logo in place of this cover. */
    fun missed(key: String) { if (missing.size > 5_000) missing.clear(); missing += key }

    /** The cover's address for the car; [here]: whether a cover it missed before is on the phone now. */
    fun uri(key: String?, here: (String) -> Boolean = { false }): android.net.Uri? {
        val k = keyFor(key) ?: return null
        if (k in missing && here(k) && missing.remove(k)) again.merge(k, 1, Int::plus)
        val n = again[k] ?: return ArtProvider.uri(k)
        return ArtProvider.uri(k)?.buildUpon()?.appendQueryParameter("r", "$n")?.build()
    }
}
