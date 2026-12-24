package com.ipodemu.library

/**
 * The songs already queued, playing or heard, for what Autoplay may add after them (4j7, 24 Dec: a dance single was followed by two of its own remixes). The
 * web's FLACie.Core/SongVersions.cs, rule for rule. Wider than [songKey], which search uses: a version named without brackets ("Dreamer Extended Mix"), one
 * filed under its remixer, or one of two artists the other way round is that same song too. Two artists' own songs of one name stay two songs.
 */
class SongVersions(songs: Iterable<Track> = emptyList()) {
    private class One(val lead: String, val artists: Set<String>, val version: Boolean)
    private val known = HashMap<String, MutableList<One>>()
    init { songs.forEach { add(it) } }

    private fun same(a: One, b: One) = a.lead == b.lead || a.version || b.version || a.artists.any { it in b.artists }
    private fun one(artist: String, version: Boolean) = One(primaryArtist(artist), everyone(artist), version)

    fun has(title: String, artist: String): Boolean {
        val (t, version) = base(title); val there = known[t] ?: return false
        val x = one(artist, version); return there.any { same(it, x) }
    }
    fun has(t: Track) = has(t.title, t.artist)

    /** Puts the song in; false when it, or a version of it, was there already. */
    fun add(title: String, artist: String): Boolean {
        if (has(title, artist)) return false
        val (t, version) = base(title); if (t.isNotEmpty()) known.getOrPut(t) { ArrayList() }.add(one(artist, version))
        return true
    }
    fun add(t: Track) = add(t.title, t.artist)

    companion object {
        // a version named at the end of a title without brackets: a word that says which, then what it is ("extended mix", "radio edit", "7 inch version")
        private val tail = Regex("""\s+(?:(?:the\s+)?(?:original|extended|radio|club|single|album|full(?:\s+length)?|short|long|vocal|instrumental|dub|acoustic|live|video|remastered|main|clean|dirty|7|12|7\s*inch|12\s*inch|\d{4})\s+)+(?:mix|edit|version|remix|dub|cut|remaster)$|\s+(?:remix|remastered|instrumental|acapella|a\s+cappella|rework|bootleg|vip)$""")
        private val splits = Regex("""\s*(?:,|;|/|&|\+|\bfeat\b\.?|\bft\b\.?|\bfeaturing\b|\bwith\b|\bvs\b\.?|\bx\b|\band\b)\s*""", RegexOption.IGNORE_CASE)
        private fun everyone(artist: String) = artist.split(splits).map { primaryArtist(it) }.filter { it.isNotEmpty() }.toSet()

        /** The title of the song itself, whatever the version, and whether a version was named. */
        fun base(title: String): Pair<String, Boolean> {
            val core = songKey(title, "").substringBeforeLast('|'); val cut = core.replace(tail, "")
            return if (cut.isNotEmpty() && cut != core) cut to true else core to recording(title).isNotEmpty()
        }

        /** One release that holds one song in its versions (a single with its remixes): two songs or more, no other among them. */
        fun oneSingle(songs: List<Track>): Boolean {
            if (songs.size !in 2..60) return false
            val first = base(songs[0].title).first
            return first.isNotEmpty() && songs.all { it.album == songs[0].album && base(it.title).first == first }
        }
    }
}
