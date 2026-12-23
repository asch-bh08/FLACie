package com.ipodemu.library

/** A generated playlist shown in the modern Player's "For You" shelves. */
@androidx.compose.runtime.Immutable
class Mix(val id: String, val title: String, val subtitle: String, val tracks: List<Track>) {
    val artKey: String? get() = tracks.firstNotNullOfOrNull { it.artKey }
}

/**
 * Local-only recommendations built from what the library knows: play counts, favourites and listening history.
 * Deterministic within a day (seeded by the date), so shelves don't reshuffle every time Home recomposes.
 */
object Recommender {
    private fun artistOf(t: Track) = t.albumArtist.ifEmpty { t.artist }
    private val NOT_AN_ARTIST = setOf("", "various artists", "unknown artist", "unknown", "va")

    fun mixes(lib: Library, ud: UserData, day: Long = System.currentTimeMillis() / 86_400_000L): List<Mix> {
        val music = lib.songs().filter { it.isMusic }
        if (music.size < 8) return emptyList()
        val by = lib.byPath()
        val rnd = java.util.Random(day)
        fun <T> List<T>.pick(n: Int) = shuffled(java.util.Random(rnd.nextLong())).take(n)

        val recentPaths = ud.recents.toList()
        val recentSet = recentPaths.take(60).toHashSet()
        val out = ArrayList<Mix>()

        // taste profile: artists and genres weighted by plays, favourites and recency
        val artistScore = HashMap<String, Double>(); val genreScore = HashMap<String, Double>()
        fun bump(t: Track, w: Double) { artistScore.merge(artistOf(t), w, Double::plus); if (t.genre.isNotEmpty()) genreScore.merge(t.genre.lowercase(), w, Double::plus) }
        ud.plays.forEach { (p, n) -> by[p]?.let { bump(it, n * 2.0) } }
        ud.favorites.forEach { p -> by[p]?.let { bump(it, 3.0) } }
        recentPaths.take(30).forEachIndexed { i, p -> by[p]?.let { bump(it, 2.0 - i * 0.05) } }
        val hasTaste = artistScore.isNotEmpty()

        if (hasTaste) {
            // Daily mixes: one per top artist, padded with the same genre
            val top = artistScore.entries.filter { it.key.lowercase() !in NOT_AN_ARTIST }.sortedByDescending { it.value }.take(3)
            top.forEachIndexed { i, (artist, _) ->
                val own = music.filter { artistOf(it) == artist }
                val genre = own.firstOrNull { it.genre.isNotEmpty() }?.genre?.lowercase()
                val similar = if (genre == null) emptyList() else music.filter { it.genre.lowercase() == genre && artistOf(it) != artist }.pick(24)
                val tracks = (own.pick(16) + similar).distinctBy { it.path }.shuffled(java.util.Random(day + i))
                if (tracks.size >= 5) out += Mix("daily$i", "Daily Mix ${i + 1}", "$artist and similar", tracks)
            }
            // Suggested: same artists/genres as what you play, but not played lately
            val favArtists = artistScore.entries.filter { it.key.lowercase() !in NOT_AN_ARTIST }.sortedByDescending { it.value }.take(8).map { it.key }.toSet()
            val favGenres = genreScore.entries.sortedByDescending { it.value }.take(4).map { it.key }.toSet()
            val suggested = music.filter { it.path !in recentSet && (artistOf(it) in favArtists || it.genre.lowercase() in favGenres) }.pick(Int.MAX_VALUE).let { HomeShelves.spread(it, 2, 30) }
            if (suggested.size >= 5) out += Mix("suggested", "Suggested for You", "Based on what you play", suggested)
            // On Repeat / Rediscover
            val repeat = ud.plays.entries.filter { it.value >= 2 }.sortedByDescending { it.value }.mapNotNull { by[it.key] }.take(25)
            if (repeat.size >= 3) out += Mix("repeat", "On Repeat", "Your most played", repeat)
            val old = (ud.favorites.toList() + ud.plays.filterValues { it >= 2 }.keys).distinct().filter { it !in recentSet }.mapNotNull { by[it] }.pick(25)
            if (old.size >= 3) out += Mix("rediscover", "Rediscover", "Liked songs you haven't heard lately", old)
        }
        // Discover: never played
        val unplayed = music.filter { (ud.plays[it.path] ?: 0) == 0 && it.path !in ud.favorites }.pick(Int.MAX_VALUE).let { HomeShelves.spread(it, 2, 30) }
        if (unplayed.size >= 5) out += Mix("discover", "Discover", "Songs you haven't played yet", unplayed)
        // Genre and decade shelves
        music.filter { it.genre.isNotEmpty() }.groupBy { it.genre.lowercase() }.entries.sortedByDescending { it.value.size }.take(4).forEach { (g, list) ->
            if (list.size >= 6) out += Mix("genre:$g", list.first().genre.replaceFirstChar { it.uppercase() } + " Mix", "${list.size} songs", list.pick(40))
        }
        music.filter { it.year in 1950..2100 }.groupBy { it.year / 10 * 10 }.entries.sortedByDescending { it.value.size }.take(3).forEach { (d, list) ->
            if (list.size >= 8) out += Mix("decade:$d", "${d}s", "${list.size} songs", list.pick(40))
        }
        return out
    }

    fun find(id: String, lib: Library, ud: UserData): Mix? = mixes(lib, ud).firstOrNull { it.id == id }
}

/** One row on Home: songs or albums. */
@androidx.compose.runtime.Immutable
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
     *  and never the same artist twice in a row while another is waiting. The web's HomeBuilder.Spread. */
    internal fun spread(tracks: Iterable<Track>, per: Int, take: Int): List<Track> {
        val seen = HashMap<String, Int>(); val albums = HashSet<String>(); val kept = ArrayList<Pair<Track, String>>()
        for (t in tracks) {
            val a = primaryArtist(t.artist); if ((seen[a] ?: 0) >= per) continue
            if (t.album.isNotBlank() && !albums.add(a + "|" + t.album.trim().lowercase())) continue
            seen[a] = (seen[a] ?: 0) + 1; kept.add(t to a); if (kept.size >= take * 2) break
        }
        val out = ArrayList<Track>(); var last = ""
        while (kept.isNotEmpty() && out.size < take) {
            var i = kept.indexOfFirst { it.second != last }; if (i < 0) i = 0
            out.add(kept[i].first); last = kept[i].second; kept.removeAt(i)
        }
        return out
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
        val listen = listenAgain(started, synchronized(ud.playLog) { ud.playLog.toList() }) { byKey[it] }
        val plays = HashMap<String, Int>()
        ud.plays.forEach { (p, n) -> by[p]?.let { plays.merge(it.matchKey, n, Int::plus) } }
        val favKeys = ud.favorites.mapNotNull { by[it]?.matchKey }.toHashSet()
        val listKeys = ud.playlists.flatMap { it.paths }.mapNotNull { by[it]?.matchKey }.toHashSet()
        // Jellyfin's own count counts too: everything played in any app, not only here
        val jfWeight = HashMap<String, Double>()
        if (jf.isNotEmpty()) { val byJf = HashMap<String, Track>(); songs.forEach { t -> TasteData.jfIdRe.find(t.path)?.groupValues?.get(1)?.lowercase()?.let { byJf[it] = t } }
            for (p in jf) byJf[p.id]?.let { jfWeight.merge(it.matchKey, Math.log(1.0 + p.plays.coerceAtLeast(0)) * 1.5 + (if (p.favourite) 3.0 else 0.0), Double::plus) } }
        fun taste(t: Track): Int { val k = t.matchKey; return (plays[k] ?: 0) * 2 + (jfWeight[k] ?: 0.0).toInt() + (if (k in favKeys) 3 else 0) + (if (k in listKeys) 1 else 0) }

        // Frequently played leads Home; Listen again (every song played, as before) sits lower, after Quick picks and the Daily Mix
        val frequent = PlayCounts.rank(synchronized(ud.playLog) { ud.playLog.toList() }, nowMs).mapNotNull { byKey[it] }.take(20)
        if (frequent.isNotEmpty()) out.add(HomeShelf("frequently-played", "Frequently played", "Songs you keep coming back to", frequent))
        val again = listen.take(8).map { it.matchKey }.toHashSet()
        val picks = QuickPicks.pick(songs, ud, jf, hits, s, nowMs, again)
        if (picks.isNotEmpty()) out.add(HomeShelf("quick-picks", "Quick picks", "Songs to start with, based on what you play", picks))

        val genres = songs.filter { it.genre.isNotEmpty() }.groupBy { it.genre.lowercase() }.entries.sortedByDescending { it.value.size }.take(8)
        val mixes = ArrayList<Triple<String, String, List<Track>>>()
        for (m in moods) { val l = songs.filter { inMood(it, m) }; if (l.size >= 8) mixes.add(Triple(m.name, m.sub, l)) }
        for (g in genres) { if (g.value.size >= 8 && mixes.none { it.first.equals(g.key, true) }) mixes.add(Triple(g.value.first().genre, "More ${g.value.first().genre}", g.value)) }
        if (mixes.isNotEmpty()) {
            val now = mixes[(s % mixes.size).toInt()]
            out.add(HomeShelf("daily-mix", "Daily Mix: ${now.first}", now.second + " · new every hour", spread(now.third.seeded(s).sortedByDescending { if (taste(it) > 0) 1 else 0 }, 3, 30)))
        }

        if (listen.isNotEmpty()) out.add(HomeShelf("listen-again", "Listen again", "Your recent plays", listen))

        // "Similar to": the artist you favour most, then songs of the same genre by other artists
        val topArtist = songs.filter { taste(it) > 0 }.groupBy { primaryArtist(it.artist) }.filterKeys { it.isNotEmpty() }.maxByOrNull { e -> e.value.sumOf { taste(it) } }
        topArtist?.value?.firstOrNull { it.genre.isNotEmpty() }?.let { seed ->
            val sim = spread(songs.filter { it.genre.equals(seed.genre, true) && primaryArtist(it.artist) != topArtist.key }.seeded(day * 7 + 3), 2, 14)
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
