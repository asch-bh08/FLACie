package com.ipodemu.player

/** The Audio test's report: four checks, what each asks and what an answer means. The words and limits are the web's (headphones.js "checks"). */
object AudioChecks {
    enum class Check(val title: String, val about: String, val question: String, val answers: List<String>) {
        SIDES("Left and right", "Is each side in the right ear?", "Which ear is it in?", listOf("Left", "Both", "Right")),
        MIDDLE("The middle", "Does a voice sit in the centre?", "Where does it sit?", listOf("Left", "Middle", "Right")),
        BASS("Deep sounds", "How low can you still hear?", "Tap when you hear a deep hum", listOf("I hear it")),
        TREBLE("High sounds", "How high can you still hear?", "Tap when it is gone", listOf("It is gone")),
    }

    /** What a check found: fine or worth a look, and in plain words. */
    data class Found(val fine: Boolean, val words: String)

    const val STEP_MS = 1300L

    /** The tones a check climbs through; null: one steady tone. */
    fun climb(c: Check): List<Double>? = when (c) {
        Check.BASS -> listOf(20.0, 25.0, 31.0, 40.0, 50.0, 63.0, 80.0, 100.0, 125.0)
        Check.TREBLE -> listOf(8000.0, 10000.0, 12000.0, 13000.0, 14000.0, 15000.0, 16000.0, 17000.0, 18000.0, 20000.0)
        else -> null
    }

    /** [said]: the answers so far; [hz]: the tone playing at the last one. Null: ask again (the other ear). */
    fun hear(c: Check, said: List<String>, hz: Double): Found? = when (c) {
        Check.SIDES -> when {
            said.size < 2 -> null
            said == listOf("Left", "Right") -> Found(true, "Left and right are correct")
            said == listOf("Right", "Left") -> Found(false, "Swapped: turn the headphones round, or swap the cables")
            else -> Found(false, "One side leaks into the other: check the plug and mono sound")
        }
        Check.MIDDLE -> if (said.last() == "Middle") Found(true, "Voices sit in the middle") else Found(false, "Louder on the ${said.last().lowercase()}: check the balance and the fit")
        Check.BASS -> when {
            hz <= 40 -> Found(true, "You hear from ${hzWords(hz)}: deep enough for all music")
            hz <= 80 -> Found(true, "You hear from ${hzWords(hz)}: fine, the deepest notes are soft")
            else -> Found(false, "You hear from ${hzWords(hz)}: the bass is thin, check the fit")
        }
        Check.TREBLE -> if (hz >= 13000) Found(true, "You hear up to ${hzWords(hz)}: normal for a grown-up") else Found(false, "You hear up to ${hzWords(hz)}: high sounds are soft on these")
    }

    /** The climb ran out without an answer: that is one too. */
    fun ranOut(c: Check): Found =
        if (c == Check.TREBLE) Found(true, "You hear past 20 kHz: better than most people") else Found(false, "No deep sounds heard: turn it up a little and try again")

    /** The line under the report. */
    fun say(report: Map<Check, Found>): String {
        val all = Check.entries.size; val bad = report.values.count { !it.fine }
        return when {
            report.isEmpty() -> "Nothing tested yet"
            report.size < all -> "${report.size} of $all done"
            bad > 0 -> "$bad ${if (bad > 1) "things" else "thing"} to look at"
            else -> "Everything sounds right"
        }
    }

    fun hzWords(hz: Double): String = if (hz >= 1000) "%.2f".format(java.util.Locale.ROOT, hz / 1000).trimEnd('0').trimEnd('.') + " kHz" else "${Math.round(hz)} Hz"
}
