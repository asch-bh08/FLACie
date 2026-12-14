package com.ipodemu.library

/**
 * A song Listen heard, found in the library however either side spelled it (owner, 14 Dec: "it doesn't find it because of naming conventions ...
 * use smart search that accounts for remixes and variations"): any one of the heard credits ("ciaffa, CS()MA! & prodbycso") is enough, and an
 * edit, remix or mix of the same title counts, the version named first when the heard title names one, else the plain one.
 */
object HeardMatch {
    private val credits = Regex("\\s*(?:,|;|&|/|\\bx\\b|\\band\\b|\\bfeat\\.?|\\bft\\.?|\\bfeaturing\\b|\\bwith\\b|\\bvs\\.?)\\s*", RegexOption.IGNORE_CASE)
    private val version = Regex("\\s*(?:\\(([^)]*)\\)|\\[([^]]*)]|\\s-\\s(.*))\\s*$")
    private fun norm(s: String) = s.lowercase().replace(Regex("[^\\p{L}\\p{N}]+"), " ").trim().removePrefix("the ").trim()
    private fun artists(s: String) = s.split(credits).map(::norm).filter { it.isNotEmpty() }.toSet()
    /** The title without its version ("Family Affair (Radio Edit)" -> "family affair") and the version words ("radio edit"). */
    private fun split(title: String): Pair<String, String> {
        var base = title; var ver = ""
        while (true) { val m = version.find(base) ?: break; ver = norm(m.value) + " " + ver; base = base.substring(0, m.range.first) }
        return norm(base) to ver.trim()
    }

    fun best(title: String, artist: String, songs: List<Track>): Track? {
        val (base, ver) = split(title)
        if (base.isEmpty()) return null
        val who = artists(artist)
        val hits = songs.filter { t -> split(t.title).first == base && (who.isEmpty() || artists(t.artist + "," + t.albumArtist).any { it in who }) }
        if (hits.isEmpty()) return null
        return hits.maxByOrNull { t -> val v = split(t.title).second; if (ver.isNotEmpty() && v == ver) 3 else if (v.isEmpty()) 2 else 1 }
    }
}
