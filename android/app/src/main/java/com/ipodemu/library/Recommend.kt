package com.ipodemu.library

/** One row on Home: songs or albums. */
class HomeShelf(val id: String, val title: String, val subtitle: String, val tracks: List<Track> = emptyList(), val albums: List<Group> = emptyList())

/**
 * Home the way YouTube Music lays it out, the same shelves as FLACie Web (ipodsync/src/FLACie.Core/Home.cs): Listen again, Quick picks, a Daily
 * Mix that changes every hour and cycles through moods and genres, mood and genre rows, Albums for you. Seeded by the hour / the day, so a shelf is
 * steady while you look at it and new picks turn up in the next slot.
 */
object HomeShelves {
    class Mood(val name: String, val sub: String, val genres: List<String>)
    val moods = listOf(
        Mood("Relax", "Slow it down", listOf("ambient", "chill", "lounge", "jazz", "acoustic", "folk", "classical", "soul", "easy", "lo-fi", "lofi", "downtempo", "new age", "bossa", "piano", "instrumental", "singer", "soft")),
        Mood("Workout", "Keep moving", listOf("hip hop", "hip-hop", "rap", "trap", "dance", "electronic", "edm", "house", "techno", "drum", "metal", "punk", "hardcore", "workout", "rock", "hardstyle")),
        Mood("Party", "Turn it up", listOf("dance", "pop", "disco", "funk", "reggaeton", "latin", "house", "club", "r&b", "party", "hip hop", "electro")),
        Mood("Feel good", "Good vibes", listOf("pop", "funk", "soul", "reggae", "disco", "indie", "happy", "summer", "ska")),
        Mood("Late night", "After dark", listOf("r&b", "rnb", "hip hop", "trap", "soul", "chill", "trip", "downtempo", "alternative", "indie")),
        Mood("Focus", "Head down", listOf("instrumental", "classical", "ambient", "post-rock", "electronic", "lo-fi", "lofi", "piano", "study")),
    )
    private fun inMood(t: Track, m: Mood) = t.genre.isNotEmpty() && m.genres.any { t.genre.contains(it, true) }
    fun slot(nowMs: Long, hours: Int = 1) = nowMs / (3_600_000L * hours)
    private fun <T> Iterable<T>.seeded(seed: Long) = shuffled(java.util.Random(seed))
    /** A shelf spread out (owner, 11 Dec: 7 of Discover's first 10 from one album): one song per album, [per] per artist, in the order given,
     *  and never the same artist twice in a row while another is waiting. One version of a song (4j9): the one [plays] says is played, else the song itself.
     *  The web's HomeBuilder.Spread. */
    internal fun spread(tracks: Iterable<Track>, per: Int, take: Int, plays: ((Track) -> Double)? = null, onePerAlbum: Boolean = true): List<Track> {
        val all = tracks as? List<Track> ?: tracks.toList(); val songs = SongVersions()
        val seen = HashMap<String, Int>(); val albums = HashSet<String>(); val kept = ArrayList<Pair<Track, String>>()
        fun albumOf(t: Track, a: String): String = if (!onePerAlbum || t.album.isBlank()) "" else a + "|" + t.album.trim().lowercase()
        for (first in all) {
            val by = primaryArtist(first.artist); if ((seen[by] ?: 0) >= per || albumOf(first, by) in albums) continue
            val said = SongVersions.read(first.title, first.artist); if (songs.has(said)) continue
            // (looked for only for a song that has a place on the shelf, not for every song of the library)
            val best = versionOf(first, said, all, plays); val t = best.track
            val a = primaryArtist(t.artist); if ((seen[a] ?: 0) >= per) continue
            val al = albumOf(t, a); if (al.isNotEmpty() && !albums.add(al)) continue
            songs.add(best.one)
            seen[a] = (seen[a] ?: 0) + 1; kept.add(t to a); if (kept.size >= take * 2) break
        }
        val out = ArrayList<Track>(); var last = ""
        while (kept.isNotEmpty() && out.size < take) {
            var i = kept.indexOfFirst { it.second != last }; if (i < 0) i = 0
            out.add(kept[i].first); last = kept[i].second; kept.removeAt(i)
        }
        return out
    }

    /** A mix to play through, not a row to look at (4j9): spread as a row is, and where that gives fewer than [enough], with more songs an album, then an artist.
     *  The web's HomeBuilder.FullMix. */
    internal fun fullMix(tracks: List<Track>, take: Int, enough: Int = 20, plays: ((Track) -> Double)? = null): List<Track> {
        var mix = spread(tracks, 2, take, plays)
        if (mix.size < enough) mix = spread(tracks, 2, take, plays, onePerAlbum = false)
        return if (mix.size < enough) spread(tracks, 4, take, plays, onePerAlbum = false) else mix
    }

    /** Frequently played, from the songs played most first: one version of a song, the one played most (4j9). */
    internal fun frequent(ranked: List<Track>): List<Track> { val once = SongVersions(); return ranked.filter { once.add(it) }.take(20) }

    /** What stands in a row above comes in the rows below only when they would be short without it (4j9). Any version of a song counts. */
    internal class Shown {
        private val songs = SongVersions(); private val titles = HashSet<String>()
        fun add(t: Track) { val x = SongVersions.read(t.title, t.artist); songs.add(x); titles.add(x.title) }
        // (the title is taken apart only for a song that begins like one shown, not for the whole library)
        fun has(t: Track) = titles.any { it.isNotEmpty() && t.matchKey.startsWith(it) } && songs.has(t)
    }

    /** Of the versions of [first] among [all], by its artists, the one to show ([SongVersions.best]). */
    private fun versionOf(first: Track, said: SongVersions.One, all: List<Track>, plays: ((Track) -> Double)?): SongVersions.Read {
        val own = SongVersions.Read(first, said); if (said.title.isEmpty()) return own
        val versions = all.filter { it !== first && it.matchKey.startsWith(said.title) }.map { SongVersions.Read(it, SongVersions.read(it.title, it.artist)) }
            .filter { r -> r.one.title == said.title && (r.one.lead == said.lead || r.one.artists.any { it in said.artists }) }
        return if (versions.isEmpty()) own else SongVersions.best(versions + own, plays ?: { _: Track -> 0.0 })
    }

    /**
     * The songs that go with an artist, by others, best first (4j9: it took only songs with the very genre tag of the artist's first tagged song, so an artist
     * without a tag, or with a rare one, had no row): any tag of the artist or one of the same scene, and artists played near it ([together]). A little luck,
     * new each day. The web's HomeBuilder.SimilarTo, which also knows what a song's listeners play and how songs sound.
     */
    internal fun similarTo(songs: List<Track>, lead: String, day: Long, together: ((String, String) -> Double)? = null): List<Track> {
        val leads = HashMap<String, String>(); fun leadOf(t: Track) = leads.getOrPut(t.artist) { primaryArtist(t.artist) }
        val tags = songs.filter { leadOf(it) == lead }.map { it.genre.trim().lowercase() }.filter { it.isNotEmpty() }.groupingBy { it }.eachCount().entries
            .sortedWith(compareByDescending<Map.Entry<String, Int>> { it.value }.thenBy { it.key }).take(3).map { it.key }
        val near = HashMap<String, Double>(); val ties = HashMap<String, Double>()
        class Found(val t: Track, val fits: Double)
        val found = ArrayList<Found>()
        for (t in songs) {
            val a = leadOf(t); if (a == lead || a.isEmpty()) continue
            val fits = maxOf(ties.getOrPut(a) { minOf(1.0, together?.invoke(lead, a) ?: 0.0) }, near.getOrPut(t.genre) { tags.maxOfOrNull { GenreFamily.near(it, t.genre) } ?: 0.0 })
            if (fits > 0) found.add(Found(t, fits + 0.5 * ForYouMixes.noise(t.matchKey, day, "similar")))
        }
        return found.sortedWith(compareByDescending<Found> { it.fits }.thenBy { it.t.matchKey }.thenBy { it.t.path }).map { it.t }
    }

    /** The moods with enough songs in this library to be worth a chip on Home. */
    fun moodsAvailable(lib: Library): List<String> = lib.songs().let { s -> moods.filter { m -> s.count { it.isMusic && inMood(it, m) } >= 6 }.map { it.name } }

    /** One mood's songs for today, spread across artists. */
    fun moodTracks(lib: Library, name: String, nowMs: Long = System.currentTimeMillis()): List<Track> {
        val m = moods.firstOrNull { it.name == name } ?: return emptyList()
        return spread(lib.songs().filter { it.isMusic && inMood(it, m) }.seeded(slot(nowMs, 24) * 17 + name.length), 2, 40)
    }

    /**
     * Home from the server's engine. Song shelves: each song found on this phone; a song the library does not have yet stays as a "New" row
     * ([isNew]) that asks for it when tapped. Album shelves: the server's albums found in this phone's library; the phone's own album shelves
     * are used only when the server sent none. Null when the server gave nothing usable, so the phone's own shelves stay.
     */
    fun fromServer(server: List<RecPick.Shelf>, resolve: (RecPick) -> Track?, local: List<HomeShelf>, resolveAlbum: (RecPick.Album) -> Group? = { null }): List<HomeShelf>? {
        val out = server.mapNotNull { s ->
            val tracks = s.tracks.mapNotNull { p -> if (p.isNew) placeholder(p) else resolve(p) }.distinctBy { it.matchKey }
            val albums = s.albums.mapNotNull(resolveAlbum).distinctBy { it.tracks.first().albumKey }
            if (tracks.isEmpty() && albums.isEmpty()) null else HomeShelf(s.id, s.title, s.subtitle, tracks, albums)
        }
        if (out.isEmpty()) return null
        val serverAlbums = out.any { it.albums.isNotEmpty() }
        return out + if (serverAlbums) emptyList() else local.filter { it.albums.isNotEmpty() && out.none { s -> s.id == it.id } }
    }

    /** What a tap on a Home card plays: [queue] (the shelf's songs that can play now) and the place in it where playback starts. */
    class Start(val queue: List<Track>, val index: Int)

    /**
     * The queue and start place for a tap on [tapped] in the shelf [shelf]. The song is found by what it IS (its path), never by the place the card had
     * when it was drawn: Home rebuilds its shelves in the background (the library finishing loading, a song played, the server answering), and a card
     * pressed just as that happens used to start whatever had moved into its place (Price Tag tapped, I Gotta Feeling played). A song no longer on the
     * shelf still plays first, ahead of the shelf. Null for a "New" song, which is asked for instead of played.
     */
    fun startOf(shelf: List<Track>, tapped: Track): Start? {
        if (isNew(tapped)) return null
        val playable = shelf.filterNot { isNew(it) }
        val at = playable.indexOfFirst { it.path == tapped.path }
        return if (at >= 0) Start(playable, at) else Start(listOf(tapped) + playable, 0)
    }

    private const val NEW = "rec-new:"
    /** A song the engine suggests that this library does not have yet: shown on Home, not playable until it is fetched. */
    fun isNew(t: Track) = t.path.startsWith(NEW)
    private fun placeholder(p: RecPick) = Track(NEW + p.matchKey, p.title, p.artist, p.album, p.artist, "", 0, 0, p.durationMs, 0, true, null, 0, 0, TrackSource.CLOUD)

    /**
     * Listen again (the web's HomeBuilder.ListenAgain): every song played, from the recent starts ([recent], each with when it started) and the play
     * log (every finished play, skips too), the last played first, each song once. [byKey] finds a log entry's song by its match key.
     */
    internal fun listenAgain(recent: List<Pair<Track, Long>>, log: List<PlayRecord>, byKey: (String) -> Track?): List<Track> {
        val plays = recent.map { it.second to it.first } + log.mapNotNull { r -> byKey(r.key)?.let { r.at to it } }
        val seen = HashSet<String>()
        return plays.sortedByDescending { it.first }.map { it.second }.filter { seen.add(it.matchKey) }
    }

    fun build(lib: Library, ud: UserData, nowMs: Long = System.currentTimeMillis(), jf: List<JfPlay> = emptyList(), hits: Set<String> = emptySet()): List<HomeShelf> {
        val songs = lib.songs().filter { it.isMusic }
        if (songs.isEmpty()) return emptyList()
        val by = lib.byPath()
        val out = ArrayList<HomeShelf>()
        val s = slot(nowMs); val day = slot(nowMs, 24)
        val byKey = HashMap<String, Track>(); songs.forEach { byKey.putIfAbsent(it.matchKey, it) }
        // Listen again: every song played, not the last 16 (owner, 20 Dec, 3e3: "…"), as the web's
        val started = ud.recents.mapNotNull { p -> (by[p] ?: lib.resolve(p, ud.meta[p]))?.let { it to (ud.recentAt[p] ?: 0L) } }
        val log = synchronized(ud.playLog) { ud.playLog.toList() }
        val listen = listenAgain(started, log) { byKey[it] }
        val plays = HashMap<String, Int>()
        ud.plays.forEach { (p, n) -> by[p]?.let { plays.merge(it.matchKey, n, Int::plus) } }
        val favKeys = ud.favouritesIn(songs).mapNotNull { by[it]?.matchKey }.toHashSet()
        val listKeys = ud.playlists.flatMap { it.paths }.mapNotNull { by[it]?.matchKey }.toHashSet()
        // Jellyfin's own count counts too: everything played in any app, not only here
        val jfWeight = HashMap<String, Double>()
        if (jf.isNotEmpty()) { val byJf = HashMap<String, Track>(); songs.forEach { t -> TasteData.jfIdRe.find(t.path)?.groupValues?.get(1)?.lowercase()?.let { byJf[it] = t } }
            for (p in jf) byJf[p.id]?.let { jfWeight.merge(it.matchKey, Math.log(1.0 + p.plays.coerceAtLeast(0)) * 1.5 + (if (p.favourite) 3.0 else 0.0), Double::plus) } }
        fun taste(t: Track): Int { val k = t.matchKey; return (plays[k] ?: 0) * 2 + (jfWeight[k] ?: 0.0).toInt() + (if (k in favKeys) 3 else 0) + (if (k in listKeys) 1 else 0) }

        // Frequently played leads Home; Listen again (every song played, as before) sits lower, after Quick picks and the Daily Mix
        val frequent = frequent(PlayCounts.rank(log, nowMs).mapNotNull { byKey[it] })
        if (frequent.isNotEmpty()) out.add(HomeShelf("frequently-played", "Frequently played", "Songs you keep coming back to", frequent))
        val again = listen.take(8).map { it.matchKey }.toHashSet()
        val picks = QuickPicks.pick(songs, ud, jf, hits, s, nowMs, again)
        if (picks.isNotEmpty()) out.add(HomeShelf("quick-picks", "Quick picks", "Songs to start with, based on what you play", picks))

        val shown = Shown(); out.forEach { it.tracks.forEach(shown::add) }

        val genres = songs.filter { it.genre.isNotEmpty() }.groupBy { it.genre.lowercase() }.entries.sortedByDescending { it.value.size }.take(8)
        val mixes = ArrayList<Triple<String, String, List<Track>>>()
        for (m in moods) { val l = songs.filter { inMood(it, m) }; if (l.size >= 8) mixes.add(Triple(m.name, m.sub, l)) }
        for (g in genres) { if (g.value.size >= 8 && mixes.none { it.first.equals(g.key, true) }) mixes.add(Triple(g.value.first().genre, "More ${g.value.first().genre}", g.value)) }
        if (mixes.isNotEmpty()) {
            val now = mixes[(s % mixes.size).toInt()]
            out.add(HomeShelf("daily-mix", "Daily Mix: ${now.first}", now.second + " · new every hour", fullMix(now.third.seeded(s).sortedBy { if (shown.has(it)) 2 else if (taste(it) > 0) 0 else 1 }, 30) { taste(it).toDouble() }.onEach(shown::add)))
        }

        if (listen.isNotEmpty()) out.add(HomeShelf("listen-again", "Listen again", "Your recent plays", listen))

        // "Similar to": the artist you favour most, then other artists' songs that go with theirs
        val topArtist = songs.filter { taste(it) > 0 }.groupBy { primaryArtist(it.artist) }.filterKeys { !noNameArtist(it) }.maxByOrNull { e -> e.value.sumOf { taste(it) } }
        if (topArtist != null) {
            val sim = spread(similarTo(songs, topArtist.key, day, PlayedTogether(log, nowMs)::artists).sortedBy(shown::has), 2, 14, plays = { taste(it).toDouble() })
            if (sim.size >= 6) out.add(HomeShelf("similar", "Similar to ${topArtist.value.first().artist}", "Same sound, other artists", sim))
        }
        val albums = lib.albums().filter { it.tracks.size >= 3 }.map { it to it.tracks.sumOf { t -> taste(t) } / it.tracks.size }
        val forYou = (albums.filter { it.second > 0 }.sortedByDescending { it.second }.take(6).map { it.first } + albums.filter { it.second == 0 }.map { it.first }.seeded(day * 5 + 1).take(10)).distinctBy { it.tracks.first().albumKey }.take(12)
        if (forYou.isNotEmpty()) out.add(HomeShelf("albums-for-you", "Albums for you", "From your library", albums = forYou))
        val recent = lib.recentAlbums(14)
        if (recent.isNotEmpty()) out.add(HomeShelf("recently-added", "Recently added", "New in your library", albums = recent))
        return out
    }
}
