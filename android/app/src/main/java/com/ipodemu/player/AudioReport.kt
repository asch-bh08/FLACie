package com.ipodemu.player

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import com.ipodemu.playback.ToneEngine.Chan
import com.ipodemu.playback.ToneEngine.Mode
import com.ipodemu.playback.ToneEngine.Wave
import kotlin.math.roundToInt

/** The four checks at the top of Audio test (3u0, pick D), word for word the web's (headphones.js "checks"): each asks one thing and its line keeps the answer. */
object AudioReport {
    /** What a check found: fine or not, and in what words. */
    data class Found(val fine: Boolean, val words: String)

    enum class Check(val title: String, val about: String, val ask: String, val answers: List<String>) {
        SIDES("Left and right", "Is each side in the right ear?", "Which ear is it in?", listOf("Left", "Both", "Right")),
        MID("The middle", "Does a voice sit in the centre?", "Where does it sit?", listOf("Left", "Middle", "Right")),
        BASS("Deep sounds", "How low can you still hear?", "Tap when you hear a deep hum", listOf("I hear it")),
        TREBLE("High sounds", "How high can you still hear?", "Tap when it is gone", listOf("It is gone")),
    }

    val LOW = listOf(20.0, 25.0, 31.0, 40.0, 50.0, 63.0, 80.0, 100.0, 125.0)
    val HIGH = listOf(8000.0, 10000.0, 12000.0, 13000.0, 14000.0, 15000.0, 16000.0, 17000.0, 18000.0, 20000.0)
    private const val STEP = 1.3

    /** The sound of a check; [said]: the answers given so far (Left and right asks twice). */
    fun sound(c: Check, said: List<String>): Mode = when (c) {
        Check.SIDES -> Mode.Tone(440.0, Wave.SINE, if (said.isEmpty()) Chan.L else Chan.R)
        Check.MID -> Mode.Tone(330.0, Wave.SINE, Chan.LR)
        Check.BASS -> Mode.Climb(LOW, STEP)
        Check.TREBLE -> Mode.Climb(HIGH, STEP)
    }

    /** What the answers mean, with [hz] playing at the last one; null: one more question. */
    fun hear(c: Check, said: List<String>, hz: Double): Found? = heard(c, said, if (hz > 0) hz else if (c == Check.TREBLE) HIGH.first() else LOW.first())   // (0: tapped before the first note was told)
    private fun heard(c: Check, said: List<String>, hz: Double): Found? = when (c) {
        Check.SIDES -> when {
            said.size < 2 -> null
            said == listOf("Left", "Right") -> Found(true, "Left and right are correct")
            said == listOf("Right", "Left") -> Found(false, "Swapped: turn the headphones round, or swap the cables")
            else -> Found(false, "One side leaks into the other: check the plug and mono sound")
        }
        Check.MID -> if (said.last() == "Middle") Found(true, "Voices sit in the middle") else Found(false, "Louder on the ${said.last().lowercase()}: check the balance and the fit")
        Check.BASS -> when {
            hz <= 40 -> Found(true, "You hear from ${fmt(hz)}: deep enough for all music")
            hz <= 80 -> Found(true, "You hear from ${fmt(hz)}: fine, the deepest notes are soft")
            else -> Found(false, "You hear from ${fmt(hz)}: the bass is thin, check the fit")
        }
        Check.TREBLE -> if (hz >= 13000) Found(true, "You hear up to ${fmt(hz)}: normal for a grown-up") else Found(false, "You hear up to ${fmt(hz)}: high sounds are soft on these")
    }

    /** The climb ran to its end with no tap: an answer too. */
    fun end(c: Check): Found? = when (c) {
        Check.BASS -> Found(false, "No deep sounds heard: turn it up a little and try again")
        Check.TREBLE -> Found(true, "You hear past 20 kHz: better than most people")
        else -> null
    }

    fun say(r: Map<Check, Found>): String {
        val all = Check.entries.size; val bad = r.values.count { !it.fine }
        return when {
            r.isEmpty() -> "Nothing tested yet"
            r.size < all -> "${r.size} of $all done"
            bad > 0 -> "$bad ${if (bad > 1) "things" else "thing"} to look at"
            else -> "Everything sounds right"
        }
    }

    fun fmt(hz: Double): String = if (hz >= 1000) "%.2f kHz".format(java.util.Locale.ROOT, hz / 1000).replace(Regex("\\.?0+ kHz"), " kHz")
        else if (hz < 100) "%.1f Hz".format(java.util.Locale.ROOT, hz).replace(".0 Hz", " Hz") else "${hz.roundToInt()} Hz"

    /** The answers so far: kept while the app stays open. */
    var kept by mutableStateOf<Map<Check, Found>>(emptyMap())
}
