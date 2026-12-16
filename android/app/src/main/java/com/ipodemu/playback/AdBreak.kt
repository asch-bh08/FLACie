package com.ipodemu.playback

import com.ipodemu.library.LiveRadio
import com.ipodemu.library.Track

/**
 * A station's ad breaks (owner, 14 Dec: "in the ads can we just cut the stream and play a song based on the others played that radio listen session, announce
 * the change with the DJ and then come back"), as the web's (PlayerBar.AdBreak): an advert the station marks is a break at once, else eight seconds with no
 * song named. One of the songs it played this listen (your copy), else another of yours by those artists, plays, and the station always comes back after it.
 * What to do only; [PlayerController] does it. Pure, unit-tested.
 */
class AdBreak(private val find: (title: String, artist: String) -> Track?, private val all: () -> List<Track>, private val pick: (Int) -> Int = { kotlin.random.Random.nextInt(it) }) {
    class Plan(val song: Track, val station: Track)
    enum class Act { NONE, /** [plan] is chosen: its words can be made ready. */ READY, /** Now: the DJ's line, then [plan]'s song. */ COVER }
    enum class Then { NONE, GO_BACK, IS_BACK }

    private val songs = ArrayList<Pair<String, String>>()
    private val used = HashSet<String>()
    private var done = false
    var plan: Plan? = null; private set
    /** The break being covered: its song, until it ends, and the station to go back to. */
    var cover: Track? = null; private set
    var back: Track? = null; private set

    /** What is heard on [station] now, [pos] seconds into its stream. */
    fun heard(station: Track, on: LiveRadio.OnAir, pos: Double): Act {
        if (on.title.isNotBlank()) {
            done = false
            val s = on.title to on.artist
            if (s !in songs) { songs += s; if (songs.size > KEEP) songs.removeAt(0) }
            if (!on.adNext) { plan = null; return Act.NONE }
            return if (choose(station)) Act.READY else Act.NONE
        }
        // a presenter talking or a jingle is the station, not a break
        val quiet = on.quietAt
        if (done || quiet == null || on.on == "talk" || on.on == "jingle" || !choose(station)) return Act.NONE
        if (on.on != "ad" && pos < quiet + QUIET_SECS) return Act.READY
        done = true
        return Act.COVER
    }

    private fun choose(station: Track): Boolean {
        if (plan?.station?.path == station.path) return true
        val own = songs.mapNotNull { (t, a) -> find(t, a) }.filter { it.path !in used }
        val pool = own.ifEmpty { all().filter { t -> t.path !in used && t.artist.length > 1 && songs.any { (_, a) -> a.isNotEmpty() && (t.artist.startsWith(a, true) || a.startsWith(t.artist, true)) } } }
        plan = if (pool.isEmpty()) null else Plan(pool[pick(pool.size)], station)
        return plan != null
    }

    /** The planned song goes on now. */
    fun covering() { plan?.let { used += it.song.path; cover = it.song; back = it.station }; plan = null }

    /** Something started: whether the break is over, or the station has to be put back on (the queue or Autoplay came after the song). */
    fun started(t: Track): Then {
        val b = back ?: return Then.NONE
        return when (t.path) { cover?.path -> Then.NONE; b.path -> { cancel(); Then.IS_BACK }; else -> Then.GO_BACK }
    }

    /** The person chose something else to play: nothing to go back to. */
    fun cancel() { cover = null; back = null; plan = null }

    companion object {
        const val QUIET_SECS = 8.0
        private const val KEEP = 60
        private const val LOOK_MS = 4_000L

        /** When to ask again what is heard: every few seconds, or just as it changes when the station has said that already. */
        fun lookAgainMs(on: LiveRadio.OnAir?, pos: Double): Long {
            val at = listOfNotNull(on?.nextAt, on?.quietAt?.takeIf { on.title.isBlank() && on.on.isEmpty() }?.plus(QUIET_SECS)?.takeIf { it > pos }).minOrNull() ?: return LOOK_MS
            return (((at - pos) * 1000).toLong() + 150L).coerceIn(400L, LOOK_MS)
        }
    }
}
