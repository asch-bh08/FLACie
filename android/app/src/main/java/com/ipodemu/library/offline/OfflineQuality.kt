package com.ipodemu.library.offline

/**
 * How small a downloaded song is kept (owner, 16 Dec: "…"): Opus from the server at [kbps], or the file as it is (0).
 * A song already saved stays as it was saved, whatever is picked later and whatever becomes of the server's file. Pure, unit-tested.
 */
enum class OfflineQuality(val kbps: Int, val label: String, val says: String) {
    ULTRA(32, "Ultra space saver", "Speech and background listening"),
    SAVER(64, "Space saver", "Fine on a small speaker"),
    LOW(96, "Good", "Fine in the car"),
    MEDIUM(128, "Very good", "Hard to tell from the original on most headphones"),
    HIGH(192, "High", "For good headphones"),
    TOP(320, "Very high", "The most a compressed copy can hold"),
    ORIGINAL(0, "Original file", "Exactly the file on your server");

    /** "about 1 MB a song", for a song of four minutes; the original's depends on the file. */
    val size: String get() = if (kbps == 0) "often 25 to 40 MB a song" else "about ${Math.round(bytes(kbps, 240_000L) / 1e6)} MB a song"

    /** 2e2 (owner, 18 Dec: "…"): what the copy is, the line under each step of the quality menu. Opus from Jellyfin is always 48 kHz. */
    val specs: String get() = if (kbps == 0) "The server's own file, as it is (FLAC, MP3) · $size" else "Opus $kbps kbps · 48 kHz stereo · $size"

    companion object {
        fun of(kbps: Int): OfflineQuality = entries.firstOrNull { it.kbps == kbps } ?: ORIGINAL

        /** 2e1: what a download starts at: the pick made when it was saved, else ([want] -1: none asked) the last pick. */
        fun startAt(want: Int, last: Int): Int = if (want >= 0) want else last

        /** 2e1, "…": every step, in order, the last pick chosen. */
        fun ask(last: Int): List<Pair<OfflineQuality, Boolean>> { val l = of(last); return entries.map { it to (it == l) } }

        fun bytes(kbps: Int, durationMs: Long): Long = durationMs * kbps / 8

        /** What a song of [size] bytes and [durationMs] is really fetched at when [want] is picked: one already as small as that comes as it is (0), as making
         *  an Opus copy of a small MP3 only loses sound. */
        fun fetch(want: Int, size: Long, durationMs: Long): Int = when {
            want <= 0 -> 0
            size > 0 && durationMs > 0 && size * 8 / durationMs <= want -> 0
            else -> want
        }

        /** [fetch], but a file of a kind the phone cannot read is never kept as it is (3s4): saved as such it played only with the server there. It comes at the
         *  pick, or at the biggest step when the original was picked. */
        fun forPhone(want: Int, size: Long, durationMs: Long, unreadable: Boolean): Int {
            val k = fetch(want, size, durationMs)
            return if (k > 0 || !unreadable) k else if (want > 0) want else TOP.kbps
        }

        /** The space a song will take at [want]. */
        fun expect(want: Int, size: Long, durationMs: Long): Long = fetch(want, size, durationMs).let { k -> if (k > 0 && durationMs > 0) bytes(k, durationMs) else size }

        /** "Opus 64", for a saved copy that is not the server's own file. */
        fun mark(kbps: Int): String? = if (kbps > 0) "Opus $kbps" else null

        /** How long an Ogg Opus file plays, from the last page of it ([tail]: the file's end): its clock runs at 48,000 a second. Null when there is no page in it. */
        fun oggMs(tail: ByteArray): Long? {
            for (i in tail.size - 14 downTo 0) if (tail[i] == 'O'.code.toByte() && tail[i + 1] == 'g'.code.toByte() && tail[i + 2] == 'g'.code.toByte() && tail[i + 3] == 'S'.code.toByte()) {
                var g = 0L; for (k in 7 downTo 0) g = (g shl 8) or (tail[i + 6 + k].toLong() and 0xff)
                if (g > 0) return g / 48
            }
            return null
        }

        /** Whether a converted copy came whole: the server sends no size for one, so a connection that broke off would pass for the whole song. */
        fun whole(tail: ByteArray, durationMs: Long): Boolean { if (tail.isEmpty()) return false; val ms = oggMs(tail) ?: return true; return durationMs <= 0 || ms >= durationMs - 5_000 }
    }
}
