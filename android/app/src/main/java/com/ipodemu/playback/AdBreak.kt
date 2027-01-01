package com.ipodemu.playback

import com.ipodemu.library.LiveRadio
import com.ipodemu.library.Track
import com.ipodemu.library.matchKey
import com.ipodemu.library.primaryArtist

/**
 * A station's ad breaks (owner, 14 Dec: "…"), by the web's rules (PlayerBar.AdBreak, BreakSong): an advert the station marks is a break at once, else twenty
 * five seconds with no song named (less than that is a presenter: owner, 17 Dec, 2a0). A song of yours by the artists heard, never one heard or played lately, covers it. FLACie Web records the station meanwhile
 * ([tick] asks it), so the station is gone back to only when its music is, at the start of its next song (owner, 17 Dec, 1x7: "…"). What to do only; [PlayerController] does it. Pure, unit-tested.
 * [lately]: the [matchKey]s of songs played in the last hours. [played]: the paths of songs this person plays.
 */
class AdBreak(private val find: (title: String, artist: String) -> Track?, private val all: () -> List<Track>, private val lately: () -> Set<String> = { emptySet() }, private val played: () -> Set<String> = { emptySet() },
              private val pick: (Int) -> Int = { kotlin.random.Random.nextInt(it) }) {
    class Plan(/** Yours, until the one everyone on the station has is known ([PlayerController.breakWords]). */ var song: Track, val station: Track)
    enum class Act { NONE, /** [plan] is chosen: its words can be made ready. */ READY, /** Now: the DJ's line, then [plan]'s song. */ COVER }
    enum class Then { NONE, GO_BACK, IS_BACK }
    /** What to do with the song over the adverts: nothing, let the station in, go on from [Cut.toSecs] (bars left out), or have [More.song] after it. */
    sealed interface Tick { object None : Tick; /** The station goes next, in its own time. */ object StationNext : Tick; /** Now. */ object Station : Tick
        /** The song is nearly over and the station comes after it by itself. */ object Ending : Tick
        class Cut(val toSecs: Double) : Tick; class More(val song: Track) : Tick }

    private val songs = ArrayList<Pair<String, String>>()
    private val used = HashSet<String>()
    private var done = false
    private var radioFrom: Double? = null
    private var settled = false
    private var more: Track? = null
    /** The second song, chosen early when this one can't fill the break, so Up next can say it (4l9); [gone]: the seconds covered by the songs before this one. */
    private var ahead: Track? = null
    private var gone = 0.0
    /** Your songs over the adverts, as Up next lists them: the one on and the one after it when there is time, else the one ready for the break. */
    val over: List<Track> get() = cover?.let { listOfNotNull(it, if (settled) null else more ?: ahead) } ?: listOfNotNull(plan?.song)
    /** How long this station's breaks usually are, in seconds (the server's word, once it has one). */
    var usualSecs = 210.0
    var plan: Plan? = null; private set
    /** The break being covered: its song, until it ends, and the station to go back to. */
    var cover: Track? = null; private set
    var back: Track? = null; private set
    /** The station's music is back, and it is gone back to in a moment. */
    var ending = false; private set

    /** The station heard now is still on adverts, gone back to early by choice: your song can be had again (owner, 17 Dec, 2a3). */
    var advertsOn: Track? = null; private set
    private var lastCover: Track? = null
    /** "Play a song instead": the one that was on goes on again. */
    fun again(station: Track): Plan? { advertsOn = null; done = true; return (lastCover?.let { Plan(it, station) } ?: song(usualSecs, station)?.let { Plan(it, station) }).also { plan = it } }
    /** The second song over the adverts is the one everyone has. */
    fun moreIs(t: Track) { if (more != null) { used += matchKey(t.title, t.artist); more = t } }

    /** What is heard on [station] now, [pos] seconds into its stream. */
    fun heard(station: Track, on: LiveRadio.OnAir, pos: Double): Act {
        if (on.title.isNotBlank() || on.on == "talk" || advertsOn?.path != station.path) advertsOn = null
        // the radio again without a song named, for a few seconds: the adverts after it are a new break. Only a song's name ended one, and stations go ten minutes without (4m4, as the web)
        if (on.title.isBlank() && on.on == "talk") { val from = radioFrom?.takeIf { it <= pos } ?: pos.also { radioFrom = it }; if (pos - from >= RADIO_AGAIN) done = false } else radioFrom = null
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
        if (on.on != "ad" && pos < quiet + on.wait) return Act.READY
        done = true
        return Act.COVER
    }

    private fun choose(station: Track): Boolean {
        if (plan?.station?.path == station.path) return true
        plan = song(usualSecs, station)?.let { Plan(it, station) }
        return plan != null
    }

    /** By the artists heard, else the same kind of music as your copies of what was heard; the nearest in length to [secs], one of the few that fit best. */
    private fun song(secs: Double, where: Track?): Track? = song(secs, where, lately())
        ?: song(secs, where, emptySet())   // (few songs, and every one played in the last hours: one of them, rather than the adverts; 26 Dec)
    private fun song(secs: Double, where: Track?, recent: Set<String>): Track? {
        val not = HashSet(recent).apply { addAll(used); songs.forEach { (t, a) -> add(matchKey(t, a)) } }
        fun free(t: Track) = t.durationMs in 90_001..479_999 && !LiveRadio.isLive(t) && matchKey(t.title, t.artist) !in not
        val artists = songs.map { primaryArtist(it.second) }.filter { it.length > 1 }.toSet()
        val lib = all()
        var pool = lib.filter { primaryArtist(it.artist) in artists && free(it) }
        if (pool.size < 3) {
            val genres = songs.mapNotNull { (t, a) -> find(t, a)?.genre?.lowercase()?.ifEmpty { null } }.toSet()
            if (genres.isNotEmpty()) pool = pool + lib.asSequence().filter { it.genre.lowercase() in genres && free(it) }.take(2000)
        }
        // nothing heard yet (tuned in a minute ago), or nothing of yours like it: the station's kind of music, then songs you play, then any song (owner, 17 Dec,
        // 1z7: "…")
        if (pool.isEmpty()) {
            val kinds = kinds(listOfNotNull(where?.title, where?.genre).joinToString(", "))
            pool = lib.filter { t -> kinds.any { t.genre.contains(it, true) } && free(t) }
            if (pool.isEmpty()) { val p = played(); if (p.isNotEmpty()) pool = lib.filter { it.path in p && free(it) } }
            if (pool.isEmpty()) pool = lib.filter(::free)
        }
        val near = pool.distinctBy { matchKey(it.title, it.artist) }.sortedBy { Math.abs(it.durationMs / 1000.0 - secs) }.take(8)
        return if (near.isEmpty()) null else near[pick(near.size)]
    }

    /** The planned song goes on now. */
    fun covering() { plan?.let { used += matchKey(it.song.title, it.song.artist); cover = it.song; lastCover = it.song; back = it.station }; advertsOn = null; plan = null; settled = false; more = null; ahead = null; gone = 0.0; ending = false }

    /** The song over the adverts, [at] seconds into its [length]; [over]: the station's next song has begun (null: the server doesn't know). [bpm]: its beat, so what is left out is whole bars (0: no steady one). */
    fun tick(at: Double, length: Double, over: Boolean?, bpm: Double = 0.0): Tick {
        if (back == null || length <= 0) return Tick.None
        val left = length - at
        if (over == true && !settled) {
            settled = true; ending = true
            if (left <= PLAYS_OUT) return Tick.StationNext
            if (at < BARELY) return Tick.Station
            var by = length - PLAYS_OUT + 4 - at
            if (bpm > 50 && bpm < 220) { val bar = 240 / bpm; by = Math.rint(by / bar) * bar }
            return if (by < 8) Tick.StationNext else Tick.Cut(at + by)
        }
        if (settled && left < ENDING) return Tick.Ending
        if (!settled && over == false && left >= 12 && more == null && ahead == null && gone + length + AHEAD < usualSecs) ahead = song(90.0, back)
        if (!settled && over == false && left < 12 && more == null) (ahead ?: song(90.0, back))?.let { ahead = null; used += matchKey(it.title, it.artist); more = it; return Tick.More(it) }
        return Tick.None
    }
    /** The song was paused before the station could be let in: looked at again once it plays. */
    fun notYet() { settled = false; ending = false }
    /** Cut or not, the station is next once this is true. */
    val stationNext: Boolean get() = settled

    /** Something started: whether the break is over, or the station has to be put back on (the queue or Autoplay came after the song). */
    fun started(t: Track): Then {
        val b = back ?: return Then.NONE
        val m = more
        return when {
            t.path == cover?.path -> Then.NONE
            t.path == b.path -> { val early = !settled; cancel(); done = true; if (early) advertsOn = t; Then.IS_BACK }
            m != null && t.path == m.path -> { gone += (cover?.durationMs ?: 0L) / 1000.0; cover = m; lastCover = m; more = null; Then.NONE }
            else -> Then.GO_BACK
        }
    }

    /** The person chose something else to play: nothing to go back to. */
    fun cancel() { cover = null; back = null; plan = null; more = null; ahead = null; settled = false; ending = false }

    companion object {
        private const val KEEP = 60
        private val kindWords = listOf("dance" to listOf("dance", "house", "edm", "electro"), "house" to listOf("house"), "trance" to listOf("trance"), "techno" to listOf("techno"), "electronic" to listOf("electro", "dance"),
            "hip hop" to listOf("hip hop", "hip-hop", "rap"), "hiphop" to listOf("hip hop", "hip-hop", "rap"), "rap" to listOf("rap", "hip hop", "hip-hop"), "r&b" to listOf("r&b", "soul"), "rnb" to listOf("r&b", "soul"), "soul" to listOf("soul"),
            "jazz" to listOf("jazz"), "classical" to listOf("classical"), "rock" to listOf("rock"), "metal" to listOf("metal"), "indie" to listOf("indie", "alternative"), "country" to listOf("country"), "reggae" to listOf("reggae"),
            "folk" to listOf("folk"), "chill" to listOf("chill", "ambient"), "pop" to listOf("pop"), "hits" to listOf("pop"), "top 40" to listOf("pop"), "charts" to listOf("pop"))
        /** The genres a station's name and tags point to ("KISS DANCE UK", "top 40"), as the web's BreakSong.Kinds. */
        internal fun kinds(words: String): List<String> = kindWords.filter { Regex("(?<!\\w)" + Regex.escape(it.first) + "(?!\\w)", RegexOption.IGNORE_CASE).containsMatchIn(words) }.flatMap { it.second }.distinct()
        /** Your song may play out when this little is left of it as the break ends (the web's BreakSong). */
        const val PLAYS_OUT = 22.0
        /** Less than this in, it just gives way to the station. */
        const val BARELY = 35.0
        /** This near its end the station has to be at hand, or the song goes on over the wait ([SongGoesOn]). */
        const val ENDING = 5.0
        /** Seconds of adverts that must be left, by the station's habit, for a second song to be named early. */
        private const val AHEAD = 45.0
        private const val LOOK_MS = 4_000L
        private const val FRESH_MS = 8_000L
        private const val RADIO_AGAIN = 6.0

        /** When to ask again what is heard: every few seconds, or just as it changes when the station has said that already. */
        fun lookAgainMs(on: LiveRadio.OnAir?, pos: Double, /** ms since the station was pressed */ since: Long = Long.MAX_VALUE): Long {
            // just pressed: until its song and cover are there, as a station names it within half a second of answering (4v5: the next look was four seconds on)
            if (since < FRESH_MS && (on == null || if (on.title.isBlank()) on.on.isEmpty() else on.artUrl.isEmpty())) return 400L
            val at = listOfNotNull(on?.nextAt, on?.quietAt?.takeIf { on.title.isBlank() && on.on.isEmpty() }?.plus(on.wait)?.takeIf { it > pos }).minOrNull() ?: return LOOK_MS
            return (((at - pos) * 1000).toLong() + 150L).coerceIn(400L, LOOK_MS)
        }
    }
}
