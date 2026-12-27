package com.ipodemu.library

import kotlin.math.abs
import kotlin.math.roundToLong

/**
 * Checks a song's synced lyrics against the song (owner, 6 Dec: Gold Dust "…"). LRCLIB often has
 * the same song timed more than one way (Gold Dust's first line at 0.66 s on the single, 2.16 s on the compilations, both 192 s long): the other
 * timings are offered beside the lyrics as "…", and every song can be nudged earlier or later by hand.
 * The web has the same rules (FLACie.Core LyricsTiming).
 */
object LyricsTiming {
    /** Timed (a moving highlight) only when the song follows them: FLACie Web heard it and found hardly a line in time = plain words (3k3 / 3k6). */
    fun showTimed(synced: Boolean, serverSaysWrong: Boolean): Boolean = synced && !serverSaysWrong

    /** Whether these words have times that can be moved by hand: not plain ones, and not lines the song was heard not to follow (they show as plain words, and
     *  the web's menu has no "Lyrics timing" for them either; 23 Dec, 3z5). */
    fun movable(l: Lyrics?, x: LyricsProvider.ServerTiming?): Boolean = l?.synced == true && (x?.lines != null || showTimed(true, x?.wrong == true))

    /** One press of "Lyrics early" / "Lyrics late". */
    const val NUDGE_STEP_MS = 100L
    /** The furthest a nudge goes either way. */
    const val NUDGE_MAX_MS = 10_000L
    /** Another version timed closer than this is the same timing. */
    const val SAME_MS = 300L

    /** A live station's song: its lines on the phone's own clock, [shiftMs] later. Joined part way through, the lines already sung fall before 0 and keep their
     *  order there, so the one being sung now is still the right one. */
    fun onAir(l: Lyrics, shiftMs: Long) = Lyrics(l.lines.map { LyricLine(if (it.timeMs >= 0) it.timeMs + shiftMs else Long.MIN_VALUE, it.text) }, l.synced, l.source)

    /**
     * How much later [other] has the same words than [chosen] (negative: earlier): the middle value over the lines both have, matched by their words
     * (the n-th "It's like gold dust" with the n-th). Null with fewer than three lines in common (a different song or translation).
     */
    fun shift(chosen: List<LyricLine>, other: List<LyricLine>): Long? {
        val at = HashMap<String, MutableList<Long>>()
        for (l in other) { val k = key(l.text); if (k.isNotEmpty() && l.timeMs >= 0) at.getOrPut(k) { ArrayList() }.add(l.timeMs) }
        val seen = HashMap<String, Int>()
        val diffs = ArrayList<Long>()
        for (l in chosen) {
            val k = key(l.text)
            if (k.isEmpty() || l.timeMs < 0) continue
            val n = seen[k] ?: 0
            seen[k] = n + 1
            at[k]?.getOrNull(n)?.let { diffs += it - l.timeMs }
        }
        if (diffs.size < 3) return null
        diffs.sort()
        return diffs[diffs.size / 2]
    }

    /** The other timings worth offering, as shifts from [chosen] (rounded to 0.1 s): at least [SAME_MS] away and from each other, nearest first, at most three. */
    fun alternatives(chosen: List<LyricLine>, others: List<List<LyricLine>>): List<Long> {
        val shifts = ArrayList<Long>()
        for (o in others) {
            val s = shift(chosen, o) ?: continue
            if (abs(s) < SAME_MS) continue
            val r = (s / 100.0).roundToLong() * 100
            if (shifts.all { abs(it - r) >= SAME_MS }) shifts += r
        }
        return shifts.sortedBy { abs(it) }.take(3)
    }

    /** The last sung line starts after the song has ended: timed for a longer edition, so it runs late. */
    fun runsPastEnd(lines: List<LyricLine>, durationMs: Long): Boolean {
        if (durationMs <= 0) return false
        val last = lines.lastOrNull { it.timeMs >= 0 && key(it.text).isNotEmpty() } ?: return false
        return last.timeMs > durationMs + 1000
    }

    /** A nudge one step further: "Lyrics early" moves them later (+), "Lyrics late" earlier (-), kept within [NUDGE_MAX_MS]. */
    fun step(nudgeMs: Long, lyricsEarly: Boolean): Long = (nudgeMs + if (lyricsEarly) NUDGE_STEP_MS else -NUDGE_STEP_MS).coerceIn(-NUDGE_MAX_MS, NUDGE_MAX_MS)

    /** "1.5 s later", "0.5 s earlier", or "" for none. */
    fun describe(ms: Long): String = if (ms == 0L) "" else "%.1f s %s".format(java.util.Locale.ROOT, abs(ms) / 1000.0, if (ms > 0) "later" else "earlier")

    /** The cache file's list of other timings ("1500,-200"), and back. */
    fun write(alts: List<Long>): String = alts.joinToString(",")
    fun read(s: String): List<Long> = s.split(',').mapNotNull { it.trim().toLongOrNull() }

    /** Words only: lower case letters and digits. */
    private fun key(s: String) = buildString { for (c in s) if (c.isLetterOrDigit()) append(c.lowercaseChar()) }

    /** The server's answer as it is kept beside the lyrics: a line of numbers (the first line's time says which copy of the lyrics it belongs to), then its lines. */
    fun writeTiming(x: LyricsProvider.ServerTiming, own: List<LyricLine>): String =
        "1\t${own.firstOrNull()?.timeMs ?: 0}\t${x.offsetMs}\t${x.wrong}\t${x.movedAt}\t${x.linedUp}\t${x.lines != null}" + x.lines.orEmpty().joinToString("") { "\n${it.timeMs}\t${it.text}" }

    fun readTiming(s: String?, own: List<LyricLine>): LyricsProvider.ServerTiming? {
        val rows = s?.split('\n') ?: return null
        val h = rows[0].split('\t')
        if (h.size != 7 || h[0] != "1" || h[1].toLongOrNull() != (own.firstOrNull()?.timeMs ?: 0L)) return null
        val lines = if (h[6] == "true") rows.drop(1).mapNotNull { r -> r.substringBefore('\t').toLongOrNull()?.let { LyricLine(it, r.substringAfter('\t', "")) } } else null
        return LyricsProvider.ServerTiming(h[2].toLongOrNull() ?: return null, h[3] == "true", lines, false, h[4].toLongOrNull() ?: 0L, h[5] == "true")
    }

    /** [words]: the lines with every word's time, heard to be right in this recording: those are what Now Playing shows while nothing is moved by hand. */
    fun shown(l: Lyrics, x: LyricsProvider.ServerTiming?, nudge: Long, words: List<SungLine>? = null): Lyrics = when {
        l.synced && nudge == 0L && !words.isNullOrEmpty() -> Lyrics(words.map { LyricLine(it.timeMs, it.text) }, true, l.source)
        x?.lines != null -> Lyrics(x.lines, true, l.source).shifted(nudge)
        !showTimed(l.synced, x?.wrong == true) -> Lyrics(l.lines, false, l.source)
        else -> l.shifted((x?.offsetMs ?: 0L) + nudge)
    }
}
