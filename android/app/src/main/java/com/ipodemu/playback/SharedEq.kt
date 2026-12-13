package com.ipodemu.playback

/**
 * The equaliser both apps share (plan D5, 13 Dec: "the web's sliders + presets on the phone, with one set of preset names"): the web's seven
 * presets (SceneEq.cs) by the words its menu uses, five bands at 100 Hz, 400 Hz, 1 kHz, 3 kHz and 8 kHz (flacie.js eq()), -12 to +12 dB.
 * Any other setting is Custom.
 */
object SharedEq {
    const val CUSTOM = "Custom"
    val PRESETS: List<Pair<String, IntArray>> = listOf(
        "Flat" to intArrayOf(0, 0, 0, 0, 0),
        "Rock" to intArrayOf(5, 2, -2, 2, 5),
        "Pop" to intArrayOf(-1, 2, 4, 2, -1),
        "Jazz" to intArrayOf(3, 1, -1, 2, 3),
        "Classical" to intArrayOf(2, 0, -1, 1, 3),
        "Vocal" to intArrayOf(-2, 0, 3, 3, 0),
        "Bass boost" to intArrayOf(8, 3, 0, 0, 0),
    )
    val HZ = floatArrayOf(100f, 400f, 1000f, 3000f, 8000f)
    val BAND_NAMES = listOf("Bass", "Low mids", "Mids", "Presence", "Treble")
    val HZ_LABELS = listOf("100 Hz", "400 Hz", "1 kHz", "3 kHz", "8 kHz")

    fun bandsOf(name: String): IntArray? = PRESETS.firstOrNull { it.first == name }?.second?.copyOf()
    fun nameOf(bands: IntArray): String = PRESETS.firstOrNull { it.second.contentEquals(bands) }?.first ?: CUSTOM
    fun write(bands: IntArray): String = bands.joinToString(",")
    fun read(text: String): IntArray? {
        val parts = text.split(',').mapNotNull { it.trim().toIntOrNull() }
        return if (parts.size == 5) IntArray(5) { parts[it].coerceIn(-12, 12) } else null
    }
}
