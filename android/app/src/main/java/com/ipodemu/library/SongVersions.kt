package com.ipodemu.library

/**
 * Which songs are one song in its versions (4j7, 24 Dec: a dance single was followed by two of its own remixes; 4j9: a mix held six of one song). The
 * web's FLACie.Core/SongVersions.cs, rule for rule. Wider than [songKey], which search uses: a version named without brackets ("Dreamer Extended Mix"), one
 * filed under its remixer, or one of two artists the other way round is that same song too. Two artists' own songs of one name stay two songs.
 */
class SongVersions(songs: Iterable<Track> = emptyList()) {
    /** What a title and its credits say: the song's own title, the lead artist, everyone credited, and whether a version is named. */
    class One(val title: String, val lead: String, val artists: Set<String>, val version: Boolean)
    /** A track with what its title says, read once. */
    class Read(val track: Track, val one: One)

    private val known = HashMap<String, MutableList<One>>()
    init { songs.forEach { add(it) } }

    private fun same(a: One, b: One) = a.lead == b.lead || a.version || b.version || a.artists.any { it in b.artists }

    fun has(x: One): Boolean = x.title.isNotEmpty() && known[x.title]?.any { same(it, x) } == true
    fun has(title: String, artist: String): Boolean = has(read(title, artist))
    fun has(t: Track): Boolean = has(t.title, t.artist)

    /** Puts the song in; false when it, or a version of it, was there already. */
    fun add(x: One): Boolean {
        if (has(x)) return false
        if (x.title.isNotEmpty()) known.getOrPut(x.title) { ArrayList(1) }.add(x)
        return true
    }
    fun add(title: String, artist: String): Boolean = add(read(title, artist))
    fun add(t: Track): Boolean = add(t.title, t.artist)

    companion object {
        // a version named at the end of a title without brackets: a word that says which, then what it is ("extended mix", "radio edit", "7 inch version")
        private val tail = Regex("""\s+(?:(?:the\s+)?(?:original|extended|radio|club|single|album|full(?:\s+length)?|short|long|vocal|instrumental|dub|acoustic|live|video|remastered|main|clean|dirty|7|12|7\s*inch|12\s*inch|\d{4})\s+)+(?:mix|edit|version|remix|dub|cut|remaster)$|\s+(?:remix|remastered|instrumental|acapella|a\s+cappella|rework|bootleg|vip)$""")
        private val splits = Regex("""\s*(?:,|;|/|&|\+|\bfeat\b\.?|\bft\b\.?|\bfeaturing\b|\bwith\b|\bvs\b\.?|\bx\b|\band\b)\s*""", RegexOption.IGNORE_CASE)
        private fun everyone(artist: String): Set<String> = artist.split(splits).map { primaryArtist(it) }.filter { it.isNotEmpty() }.toSet()

        /** The title of the song itself, whatever the version, and whether a version was named. */
        fun base(title: String): Pair<String, Boolean> {
            val core = songKey(title, "").substringBeforeLast('|').ifEmpty { title.trim().lowercase() }; val cut = core.replace(tail, "")
            return if (cut.isNotEmpty() && cut != core) cut to true else core to recording(title).isNotEmpty()
        }
        fun read(title: String, artist: String): One { val (t, version) = base(title); return One(t, primaryArtist(artist), everyone(artist), version) }

        private class Group(val title: String, val artists: HashSet<String>, val songs: ArrayList<Read>)
        /**
         * The songs put together by song: each group is one song in its versions, by artists who share a name in the credits (how often a song was played, in any
         * version, counts for its own artist, not for another's song of that name). The key is the title and the first of its artists by the alphabet.
         */
        fun group(songs: Iterable<Track>): List<Pair<String, List<Read>>> {
            val byTitle = HashMap<String, MutableList<Group>>(); val order = ArrayList<Group>()
            // (a library has far fewer artists than songs: each credit is taken apart once)
            val credits = HashMap<String, Pair<String, Set<String>>>()
            for (t in songs) {
                val (title, version) = base(t.title); val (lead, artists) = credits.getOrPut(t.artist) { Pair(primaryArtist(t.artist), everyone(t.artist)) }
                val r = Read(t, One(title, lead, artists, version)); val there = byTitle.getOrPut(title) { ArrayList(1) }
                val at = there.indexOfFirst { g -> lead in g.artists || artists.any { it in g.artists } }
                if (at < 0) { val g = Group(title, HashSet(artists).apply { add(lead) }, arrayListOf(r)); there.add(g); order.add(g); continue }
                val to = there[at]; to.songs.add(r); to.artists.add(lead); to.artists.addAll(artists)
                // (a song by two artists can be what ties two groups together)
                for (i in there.size - 1 downTo at + 1) {
                    val g = there[i]; if (g.artists.none { it in to.artists }) continue
                    to.songs.addAll(g.songs); to.artists.addAll(g.artists); g.songs.clear(); there.removeAt(i)
                }
            }
            return order.filter { it.songs.isNotEmpty() }.map { Pair(it.title + "|" + it.artists.min(), it.songs) }
        }

        /** The version of a song to take: the one played most, else the song itself over a remix or live take, its own album over a compilation. */
        fun best(versions: List<Read>, plays: (Track) -> Double): Read = if (versions.size == 1) versions[0] else
            versions.map { it to plays(it.track) }.sortedWith(compareByDescending<Pair<Read, Double>> { it.second }.thenBy { it.first.one.version }
                .thenBy { isCompilation(it.first.track) }.thenBy { it.first.track.path }).first().first
    }
}
