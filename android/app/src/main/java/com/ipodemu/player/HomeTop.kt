package com.ipodemu.player

import com.ipodemu.library.Group
import com.ipodemu.library.HomeShelf
import com.ipodemu.library.Track

/**
 * The top of the phone's Home (owner, 12 Dec, 0t: "…"; "…"), the web's Home.razor in Kotlin terms: the dial's tab (Playlists first), a grid of random
 * picks of every kind, each labelled with what it is, and what the middle shows. Pure, unit-tested (HomeTopTest).
 */
object HomeTop {
    enum class Tab(val word: String, val says: String) { PLAYLISTS("Playlists", "Your playlists"), PICKS("Quick picks", "Quick picks"), RADIO("Radio", "Radio stations") }

    /** Playlists first (owner: "playlists default"); Quick picks when there are no playlists. */
    fun defaultTab(hasLists: Boolean, hasPicks: Boolean): Tab = if (hasLists || !hasPicks) Tab.PLAYLISTS else Tab.PICKS
    /** The tab that shows: the one asked for, unless it has nothing in it. Radio only when asked for (4m1). */
    fun shown(asked: Tab, hasLists: Boolean, hasPicks: Boolean, hasRadio: Boolean = false): Tab = when {
        asked == Tab.RADIO && !hasRadio -> defaultTab(hasLists, hasPicks)
        asked == Tab.PICKS && !hasPicks -> Tab.PLAYLISTS
        asked == Tab.PLAYLISTS && !hasLists && hasPicks -> Tab.PICKS
        else -> asked
    }
    /** The tab [by] places on from [tab], past the ones with nothing in them and round to the first again. */
    fun next(tab: Tab, by: Int, full: (Tab) -> Boolean): Tab { val all = Tab.entries.filter { it == tab || full(it) }; return all[Math.floorMod(all.indexOf(tab) + by, all.size)] }
    /** A sideways swipe switches the tab (the web's 60 px, mostly sideways). */
    fun swipeSwitches(dx: Float, dy: Float): Boolean = kotlin.math.abs(dx) > 60f && kotlin.math.abs(dx) > kotlin.math.abs(dy) * 1.5f

    /** The kinds of pick, each tile labelled with one (owner, 12 Dec: "…"). */
    val KINDS = listOf("Quick pick", "Random song", "Album", "Playlist", "Radio station", "Artist mix", "Mix", "Mood")

    /** One thing the middle can show, from the grid or the dial; [start] is the song to start on (a song tile plays its album from it);
     *  [play] and [shuffle] when it plays its own way (a dial item). */
    class Tile(val key: String, val kind: String, val title: String, val sub: String, val artKey: String?, val songs: () -> List<Track>,
               val start: String? = null, val play: (() -> Unit)? = null, val shuffle: (() -> Unit)? = null, val fromDial: Boolean = false, val four: List<String> = emptyList())

    class ListRef(val id: String, val name: String, val count: Int, val songs: () -> List<Track>)
    class RadioRef(val query: String, val name: String, val songs: () -> List<Track>)

    /** What the grid is drawn from (the phone's Home shelves, library, playlists, radio seeds, artists on repeat and moods). */
    data class Sources(
        val quick: List<Track> = emptyList(), val songs: List<Track> = emptyList(), val albums: List<Group> = emptyList(),
        val playlists: List<ListRef> = emptyList(), val radio: List<RadioRef> = emptyList(), val artists: List<Pair<String, String?>> = emptyList(),
        val mixes: List<HomeShelf> = emptyList(), val moods: List<Pair<String, () -> List<Track>>> = emptyList(),
        val albumOf: (Track) -> List<Track> = { listOf(it) },
    )

    private fun <T> some(l: List<T>, n: Int, rnd: kotlin.random.Random): List<T> = if (l.size <= n) l.shuffled(rnd) else l.shuffled(rnd).take(n)
    private fun n(c: Int) = "$c ${if (c == 1) "song" else "songs"}"

    /** Twelve tiles at most, two of each kind to choose from, one of every kind there is first, then the rest at random (the web's BuildGrid). */
    fun grid(s: Sources, rnd: kotlin.random.Random, max: Int = 12): List<Tile> {
        val picks = ArrayList<Tile>()
        fun song(t: Track, kind: String) = Tile("$kind:${t.path}", kind, t.title, t.artist, t.artKey, { s.albumOf(t).ifEmpty { listOf(t) } }, start = t.path)
        fun many(key: String, kind: String, title: String, sub: String, art: String?, songs: () -> List<Track>) = Tile(key, kind, title, sub, art, songs)
        some(s.quick, 2, rnd).forEach { picks += song(it, "Quick pick") }
        if (s.songs.isNotEmpty()) repeat(2) { picks += song(s.songs[rnd.nextInt(s.songs.size)], "Random song") }
        some(s.albums.filter { it.tracks.isNotEmpty() }, 2, rnd).forEach { g ->
            val f = g.tracks[0]
            picks += many("album:${f.albumKey}", "Album", g.name, f.albumArtist.ifEmpty { f.artist }, g.artKey ?: f.artKey, { g.tracks })
        }
        some(s.playlists.filter { it.count > 0 }, 2, rnd).forEach { p -> picks += many("pl:${p.id}", "Playlist", p.name, n(p.count), null, p.songs) }
        some(s.radio, 2, rnd).forEach { r -> picks += many("radio:${r.query}", "Radio station", r.name, "Endless station", null, r.songs) }
        some(s.artists, 2, rnd).forEach { (name, art) ->
            val mine = s.songs.filter { it.artist.contains(name, ignoreCase = true) }
            if (mine.isNotEmpty()) picks += many("artist:$name", "Artist mix", "$name mix", n(mine.size), art ?: mine[0].artKey, { mine.shuffled().take(40) })
        }
        some(s.mixes.filter { it.id != "quick-picks" && it.tracks.size > 1 }, 2, rnd).forEach { sh ->
            picks += many("mix:${sh.id}", "Mix", sh.title, sh.subtitle, sh.tracks.firstNotNullOfOrNull { it.artKey }, { sh.tracks })
        }
        some(s.moods, 2, rnd).forEach { (m, songs) -> picks += many("mood:$m", "Mood", m, "New picks each day", null, songs) }
        val first = picks.groupBy { it.kind }.map { it.value.first() }
        return (first + (picks - first.toSet()).shuffled(rnd)).distinctBy { it.key }.take(max).shuffled(rnd)
    }

    /** What the middle shows: the picked one; else the song playing (or played last) with its queue; else the dial's one; else the grid's first. */
    sealed interface Middle {
        class Picked(val tile: Tile) : Middle
        class Now(val track: Track) : Middle
    }
    fun middle(picked: Tile?, now: Track?, dial: Tile?, firstTile: Tile?): Middle? = when {
        picked != null -> Middle.Picked(picked)
        now != null -> Middle.Now(now)
        dial != null -> Middle.Picked(dial)
        firstTile != null -> Middle.Picked(firstTile)
        else -> null
    }

    /** How wide one of the random picks is, in dp: more fit on the screen this small; bigger letters get a little more room for the name. */
    fun pickWidth(fontScale: Float): Float = 84f * fontScale.coerceIn(1f, 1.4f)

    /** The two songs under the big cover: the one a tap starts ([from]) and the one after it. */
    fun firstTwo(count: Int, from: Int): List<Int> = firstOf(count, from, 2)
    /** On a wide screen more of them stand beside the half circle (4e8): [most] from the one a tap starts; where fewer come after it, the ones before it too. */
    fun firstOf(count: Int, from: Int, most: Int): List<Int> { val a = if (most > 2) minOf(from, maxOf(0, count - most)) else from; return (a until minOf(count, a + most)).toList() }

    /** Songs that go with a pick of only a few (4f0, 23 Dec), and the words over them. */
    class Rest(val head: String, val songs: List<Track>)
    /** How many of them there are to choose from: more than any column shows, and what plays on after the one tapped. */
    const val REST = 14
    /**
     * What a short pick's column runs on with, as the web's RestOf: songs by [like]'s artist first (five at most), then its genre, then the rest of [library];
     * none of [has], none twice, in the same order each time for one pick ([key]) and another for the next.
     */
    fun rest(key: String, like: Track?, has: List<Track>, library: List<Track>, most: Int = REST): Rest {
        val seen = has.mapTo(HashSet()) { it.path }; val out = ArrayList<Track>(most); val salt = key.hashCode()
        fun mix(t: Track): Int { var h = t.path.hashCode() xor salt; h *= -0x61c88647; h = h xor (h ushr 15); h *= -0x3d4d51cb; return h xor (h ushr 13) }
        fun add(n: Int, fits: (Track) -> Boolean) {
            if (n <= 0) return
            for (t in library.filter { it.path !in seen && fits(it) }.map { mix(it) to it }.sortedBy { it.first }) { if (out.size >= n) break; if (seen.add(t.second.path)) out += t.second }
        }
        if (!like?.artist.isNullOrBlank()) add(minOf(5, most)) { it.artist.equals(like!!.artist, ignoreCase = true) }
        if (!like?.genre.isNullOrBlank()) add(most) { it.genre.equals(like!!.genre, ignoreCase = true) }
        val kin = out.size >= most - 2
        if (!kin) add(most) { true }
        return Rest(if (kin) "More like this" else "More from your library", out)
    }

    /** Which rows stand beside the half circle: the pick's own from [first], [own] of them, then [more] that go with it, [gap] between them all. */
    data class Fit(val first: Int, val own: Int, val more: Int, val gap: Int)
    /**
     * Whole rows that end level with the half circle's buttons (4f0): [own] and [more] are the rows' heights, [head] the line's between them, [high] the room,
     * [from] the pick's row a tap starts, which is always one of them. What is left over is shared between the rows, [widest] at most.
     */
    fun fit(own: List<Int>, from: Int, head: Int, more: List<Int>, high: Int, widest: Int): Fit {
        var n = own.size
        fun first() = minOf(from, own.size - n).coerceAtLeast(0)
        fun tall() = (first() until first() + n).sumOf { own[it] }
        while (n > 2 && tall() > high) n--
        var used = tall(); var m = 0
        if (n == own.size && more.isNotEmpty() && used + head + more[0] <= high) { used += head; while (m < more.size && used + more[m] <= high) used += more[m++] }
        val gaps = n + (if (m > 0) m + 1 else 0) - 1
        return Fit(first(), n, m, if (gaps > 0) ((high - used) / gaps).coerceIn(0, widest) else 0)
    }

    /** What Play next adds (4e8): a song's card or the half circle's song, that one song; a playlist, an album or a mix, all of it. */
    fun playsNext(tile: Tile, songs: List<Track>): List<Track> =
        (if (tile.start != null) songs.getOrNull(startIndex(tile, songs)) else songs.firstOrNull { tile.key == it.path || tile.key.endsWith(":" + it.path) })?.let { listOf(it) } ?: songs

    /** Where a song tile's songs start: its own song in its album. */
    fun startIndex(tile: Tile, songs: List<Track>): Int = tile.start?.let { p -> songs.indexOfFirst { it.path == p } }?.coerceAtLeast(0) ?: 0
}
