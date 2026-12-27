package com.ipodemu.playback

/**
 * From a press to the sound, taken apart (4q1): the finger, the app, the line, the server, the player, the speaker. One line a song in logcat
 * (`adb logcat -s FLACieTap`), read by tools/loadtest/tap-steps-android.mjs. All times are [android.os.SystemClock.uptimeMillis]; only the first of each
 * step after a press counts, and only for the song that press asked for.
 */
class TapClock(private val say: (String) -> Unit) {
    enum class Step(val word: String) { ASKED("app asks"), OPEN("line opens"), ANSWER("server answers"), BYTES("first bytes"), DECODER("decoder"), READY("player ready"), SOUND("speaker") }

    private val at = LongArray(Step.entries.size)
    private var from = 0L
    private var what = ""
    private var net = false
    private var on = false
    private var touch = 0L

    /** The finger came down (any touch: the last one before a song is asked for is the press). */
    @Synchronized fun touched(now: Long) { touch = now }

    /** The app was told to play another song: [kind] is "tap" or "next". A press more than [PRESS_MS] ago is not this one's (the car, a headset, the queue). */
    @Synchronized fun asked(kind: String, now: Long) {
        at.fill(0L); net = false; on = true
        val pressed = touch > 0L && now - touch in 0..PRESS_MS
        from = if (pressed) touch else now; what = if (pressed) kind else "$kind without a touch"; touch = 0L
        at[Step.ASKED.ordinal] = now
    }

    /** [now] can be a little ahead: the player says when the first sound will leave the speaker. */
    @Synchronized fun step(s: Step, now: Long, fromNet: Boolean = false) {
        if (!on || at[s.ordinal] != 0L) return
        at[s.ordinal] = now; if (fromNet) net = true
        if (s == Step.SOUND) { on = false; say(line()) }
    }

    private fun line() = "$what: " + Step.entries.filter { at[it.ordinal] > 0L }.joinToString(", ") { "${it.word} ${at[it.ordinal] - from}" } + " ms, " + (if (net) "from the line" else "from the phone")

    companion object {
        /** A long press opens a menu, so a press that plays is shorter; a slow phone hands it over later. */
        const val PRESS_MS = 1_500L
    }
}
