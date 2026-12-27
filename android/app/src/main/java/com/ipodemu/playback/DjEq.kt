package com.ipodemu.playback

/** The equaliser and the devices as the DJ is asked for them, with the web's rules (FLACie.Core's DjControls.Bands and .Device). */
object DjEq {
    /** The five bands for [ask]: a preset's name ("ROCK"), or one end of the sound moved by 4 dB ("bass+", "treble-"). */
    fun bands(ask: String, now: IntArray?): IntArray {
        val b = now?.takeIf { it.size == 5 }?.copyOf() ?: IntArray(5)
        if (ask.isEmpty()) return b
        if (ask.last() !in "+-") return SharedEq.PRESETS.firstOrNull { it.first.startsWith(ask, ignoreCase = true) }?.second?.copyOf() ?: b
        val d = if (ask.last() == '+') 4 else -4
        fun add(i: Int, by: Int) { b[i] = (b[i] + by).coerceIn(-12, 12) }
        when (ask.dropLast(1)) { "bass" -> { add(0, d); add(1, d / 2) }; "treble" -> { add(4, d); add(3, d / 2) }; else -> { add(2, d); add(3, d / 2) } }
        return b
    }

    private val PC = setOf("pc", "computer", "desktop", "laptop", "edge", "chrome", "firefox", "browser", "web", "windows")
    private val PHONE = setOf("galaxy", "fold", "fold7", "pixel", "iphone", "mobile", "android")
    private fun words(x: String) = x.lowercase().split(com.ipodemu.library.nonAlnum).filter { it.isNotEmpty() && it !in setOf("the", "my", "a", "s") }
        .map { when (it) { in PC -> "pc"; in PHONE -> "phone"; "telly" -> "tv"; "speakers" -> "speaker"; else -> it } }

    /** A device by the words said for it: its own name, or part of it ("my phone", "the living room speaker"). */
    fun <T> device(all: List<T>, said: String, name: (T) -> String): T? {
        val want = words(said)
        if (want.isEmpty()) return null
        return all.map { d -> val n = words(name(d)); d to want.count { it in n } / want.size.toDouble() }.filter { it.second >= .5 }.maxByOrNull { it.second }?.first
    }
}
