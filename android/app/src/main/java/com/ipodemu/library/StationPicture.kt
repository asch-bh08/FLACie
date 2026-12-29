package com.ipodemu.library

/** A station's drawn cover (4v7): the web's StationPicture.cs, the same tables and rules: change both together. */
object StationPicture {
    val colours: List<Pair<Long, Long>> = listOf(
        0xFFFF3D7A to 0xFF3D0730, 0xFF3B86FF to 0xFF0A1F55, 0xFFF5B52E to 0xFF4A2205, 0xFF25A18E to 0xFF062A2A, 0xFF9AA6BD to 0xFF1C2333, 0xFFE2502E to 0xFF330B05, 0xFF6A5CFF to 0xFF141040, 0xFF25C05A to 0xFF06311A, 0xFF6FA6CF to 0xFF10273A, 0xFF4FB3A5 to 0xFF0B2B2B, 0xFFD8568C to 0xFF3A0C22, 0xFFE39A4C to 0xFF43200A
    )
    const val OWN_SIDE = 96
    fun ownFits(w: Int, h: Int) = w >= OWN_SIDE && h >= OWN_SIDE && kotlin.math.abs(w.toDouble() / h - 1) <= .1

    data class Shape(val name: String, val path: String, val words: List<String>)
    val shapes: List<Shape> = listOf(
        Shape("disco", "M29 44a21 21 0 1 0 42 0a21 21 0 1 0 -42 0M29 44h42M50 23v42M34 31q16 9 32 0M34 57q16 -9 32 0M50 8v15M39 25q-6 19 0 38M61 25q6 19 0 38", listOf("dance", "disco", "club", "house", "trance", "edm", "electro")),
        Shape("city", "M14 70V42h15v28M29 70V26h18v44M47 70V36h14v34M61 70V50h24v20M8 70h84M34 34h3M40 34h3M34 42h3M40 42h3M52 44h4M52 52h4M68 58h3M76 58h3", listOf("city", "capital", "london", "pop", "hits", "metro", "urban")),
        Shape("mic", "M40 24a10 10 0 0 1 20 0v14a10 10 0 0 1 -20 0zM31 38a19 19 0 0 0 38 0M50 57v13M38 70h24M40 25h20M40 33h20", listOf("rap", "hip", "hop", "rnb", "grime", "vocal")),
        Shape("sax", "M34 16h10l6 32c2 11 13 11 14 1l1 -8h14l-2 14c-2 20 -34 24 -40 -1L34 24M42 30l6 -1M44 38l6 -1M46 46l6 -1", listOf("jazz", "blues", "swing", "classic", "classical")),
        Shape("talk", "M14 18h44v26H34l-10 10V44H14zM66 32h20v24h-8v9l-10 -9H48v-6", listOf("talk", "news", "speech", "sport", "lbc", "chat")),
        Shape("bolt", "M56 10L28 46h18l-6 28l32 -40H54z", listOf("rock", "metal", "punk", "indie", "kerrang", "workout", "power")),
        Shape("wave", "M10 44v4M20 34v24M30 22v48M40 36v20M50 14v64M60 32v28M70 22v48M80 36v20M90 44v4", listOf("wave", "beat", "beats")),
        Shape("hands", "M30 72V42l-8 -14M30 44v-24M30 42l10 -18M70 72V42l8 -14M70 44V20M70 42L60 24M12 14l4 4M88 14l-4 4M50 8v7", listOf("party", "anthems", "hands", "gta", "up")),
        Shape("rain", "M30 42a13 13 0 0 1 0 -24a18 18 0 0 1 34 2a11 11 0 0 1 2 22zM34 52l-5 12M50 52l-5 12M66 52l-5 12", listOf("rain", "rainy", "sleep", "ambient", "sad")),
        Shape("moon", "M62 14a30 30 0 1 0 0 54a34 34 0 0 1 0 -54zM76 24v8M72 28h8M82 48v6M79 51h6", listOf("calm", "chill", "night", "late", "quiet", "relax", "slow", "film", "soundtracks")),
        Shape("tape", "M14 24a6 6 0 0 1 6 -6h60a6 6 0 0 1 6 6v36a6 6 0 0 1 -6 6h-60a6 6 0 0 1 -6 -6zM28 40a8 8 0 1 0 16 0a8 8 0 1 0 -16 0M56 40a8 8 0 1 0 16 0a8 8 0 1 0 -16 0M36 48h28M30 66l6 -9h28l6 9", listOf("90s", "80s", "70s", "00s", "nineties", "eighties", "seventies", "retro", "gold", "oldies", "old")),
        Shape("sun", "M35 42a15 15 0 1 0 30 0a15 15 0 1 0 -30 0M50 12v8M50 64v8M20 42h8M72 42h8M29 21l6 6M65 57l6 6M71 21l-6 6M35 57l-6 6", listOf("soul", "sun", "sunday", "summer", "reggae", "country", "latin", "heart", "smooth")),
    )

    fun seed(name: String): Int { var h = 7; for (c in name.lowercase()) h = (h * 31 + c.code) % 9973; return h }

    /** By the name alone, so a station has one picture everywhere. */
    fun shape(name: String): Int {
        for (w in name.lowercase().split(' ', '-', '_', '.', '/', '(', ')', '&', ',', '!', '\'').filter { it.isNotEmpty() && it !in common }) {
            val i = shapes.indexOfFirst { w in it.words }
            if (i >= 0) return i
        }
        return seed(name) % shapes.size
    }
    private val common = setOf("radio", "fm", "mix", "one")

    fun lines(name: String): List<String> {
        val s = com.ipodemu.playback.CarText.station(name).trim()
        if (s.length <= 13 || ' ' !in s) return listOf(s)
        var best = -1
        for (i in s.indices) if (s[i] == ' ' && (best < 0 || kotlin.math.abs(i - s.length / 2.0) < kotlin.math.abs(best - s.length / 2.0))) best = i
        return listOf(s.substring(0, best), s.substring(best + 1))
    }

    fun size(lines: List<String>): Float = minOf(12.0, 88 / (lines.maxOf { maxOf(1, it.length) } * 0.6)).toFloat()
}
