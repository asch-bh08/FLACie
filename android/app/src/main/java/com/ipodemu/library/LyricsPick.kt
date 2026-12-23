package com.ipodemu.library

import kotlin.math.abs

/**
 * Which of LRCLIB's lyrics for a song are timed for this version of it (3l3, 23 Dec), the web's rules (FLACie.Core LyricsPick.cs). The nearest in length is not
 * enough: a copy of the single's own length, filed under the remix's album, is timed for the club mix. So the version named in the title counts, and a copy that
 * starts somewhere else than most copies of the same length is left alone.
 */
object LyricsPick {
    /** One copy: its title, its length in seconds, and its lines when they are timed (null: only words). */
    class Copy(val title: String, val secs: Double, val lines: List<LyricLine>?)

    /** Lines this much further on than most copies have them are timed for another version. (A second or two is another edition: offered beside the lyrics.) */
    const val OTHER_VERSION_MS = 5000L

    private val note = Regex("""[(\[]([^()\[\]]+)[)\]]|\s-\s+(.+)$""")
    private val names = Regex("""\b(remix|mix|edit|live|acoustic|unplugged|demo|instrumental|karaoke|extended|club|dub|flip|bootleg|rework|vip|mashup|nightcore|slowed|sped|reverb|orchestral|piano|session|sessions|concert|tour|hoodtrap|phonk|jersey|drill|amapiano|refix)\b""", RegexOption.IGNORE_CASE)
    private val itself = Regex("""^(original (mix|version)|(radio|single|album) (edit|mix|version))$""", RegexOption.IGNORE_CASE)
    private val joiner = Regex("""['’\-\u2010-\u2015](?=\p{L})""")
    private val gap = Regex("""[^\p{L}\p{N}]+""")
    private val plain = setOf("remix", "mix", "edit", "version", "original", "radio", "single", "album", "the", "a", "at", "in", "from", "of", "and", "remaster", "remastered", "stereo", "mono", "explicit", "clean", "feat", "ft", "with", "official")

    /** The words that tell this version of the song from the others: none for the song itself (a remaster, a radio edit and a featured artist are the song itself). */
    fun version(title: String): Set<String> {
        val r = HashSet<String>()
        for (m in note.findAll(title)) {
            val n = m.groupValues[1].ifEmpty { m.groupValues[2] }
            if (!names.containsMatchIn(n) || itself.matches(n.trim())) continue
            r += n.lowercase().replace(joiner, "").split(gap).filter { it.isNotEmpty() }
        }
        return r
    }

    /** The song's own title without the note that names the version, or null when it has none. */
    fun songTitle(title: String): String? = note.findAll(title).firstOrNull { names.containsMatchIn(it.value) }?.let { title.substring(0, it.range.first).trim().ifEmpty { null } }

    /** How little [copy]'s title says it is this version, in seconds of length: 0 the same version, 2 when it does not say, 3 when this song names none and the
     *  copy does, 8 when both name another one. */
    fun strange(song: String, copy: String): Double {
        val a = version(song); val b = version(copy)
        return when {
            a == b -> 0.0
            b.isEmpty() -> 2.0
            a.isEmpty() -> 3.0
            a.any { it !in plain && it in b } || b.containsAll(a) || a.containsAll(b) -> 0.5
            else -> 8.0
        }
    }

    /** Whether [lines] begin somewhere else than most timed copies of about the same length do: timed for another version. False when no two agree. */
    fun oddOneOut(lines: List<LyricLine>, others: List<List<LyricLine>>): Boolean {
        fun same(x: List<LyricLine>, y: List<LyricLine>) = LyricsTiming.shift(x, y)?.let { abs(it) < OTHER_VERSION_MS } == true
        val counts = others.map { o -> others.count { same(o, it) } }
        val most = counts.maxOrNull() ?: return false
        if (most < 2 || most <= others.count { same(lines, it) }) return false
        val far = LyricsTiming.shift(lines, others[counts.indexOf(most)]) ?: return false
        return abs(far) >= OTHER_VERSION_MS
    }

    /** The copies to hold a timing against: timed ones within 3 s of the song's length. */
    fun peers(copies: List<Copy>, durationMs: Long): List<List<LyricLine>> =
        if (durationMs <= 0) emptyList() else copies.filter { abs(it.secs - durationMs / 1000.0) <= 3 }.mapNotNull { it.lines }

    /** The number of the best copy for a song of this title and length, or -1 when none is within [withinS] seconds of it. */
    fun best(copies: List<Copy>, title: String, durationMs: Long, withinS: Double): Int {
        fun off(c: Copy) = if (durationMs > 0) abs(c.secs - durationMs / 1000.0) else 0.0
        val peers = peers(copies, durationMs)
        return copies.indices.filter { off(copies[it]) <= withinS }.minByOrNull { i ->
            val c = copies[i]; val l = c.lines
            // (timed for another version is worse than only the words)
            off(c) + strange(title, c.title) + (if (l == null) 5 else 0) + (if (l != null && LyricsTiming.runsPastEnd(l, durationMs)) 4 else 0) + (if (l != null && oddOneOut(l, peers)) 12 else 0)
        } ?: -1
    }
}
