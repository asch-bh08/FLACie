package com.ipodemu.player

import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.sign

/** How thick the Dust visualiser is, by the web's rules (flacie.js drawDust), so the cloud fills its space whatever the volume (owner, 17 Dec, 1x0). */
class Dust {
    private var loudest = 0f
    /** 0 (empty) to 1: this moment's loudness [rms] against the loudest of the last while. [ms] since the last look. */
    fun level(rms: Float, ms: Float): Float {
        loudest = max(rms, (if (loudest > 0f) loudest else rms) * .9985f.pow(ms / (1000f / 60)))
        return if (rms < SILENT) 0f else .42f + .58f * min(1f, rms / max(loudest, SILENT)).pow(1.3f)
    }

    companion object {
        private const val SILENT = .0008f
        /** A speck's place, -1 to 1: thickest in the middle but reaching the edges (three dice added together hardly ever land out there). */
        fun spread(u: Float): Float = sign(u) * abs(u).pow(.62f)

        /**
         * The specks' four colours from the cover's accent (owner, 18 Dec, 2e6: "match the dust specs to the colour based on album art like the other
         * visualisers, make sure its not the background colour"): the accent, a light and two soft tints of it. An accent nearly as dark as the
         * background is lifted toward white until the specks show. The web's flacie.js dustPalette is the same.
         */
        fun palette(accent: Int): IntArray {
            var core = accent or (0xFF shl 24)
            for (i in 0 until 10) { if (lum(core) >= .36f) break; core = mix(core, -1, .15f) }
            return intArrayOf(core, mix(core, -1, .5f), mix(core, -1, .25f), mix(core, -1, .7f))
        }
        /** The bright middle of each glow: half way to white. */
        fun cores(p: IntArray): IntArray = IntArray(p.size) { mix(p[it], -1, .5f) }
        private fun lum(c: Int) = (.2126f * (c shr 16 and 255) + .7152f * (c shr 8 and 255) + .0722f * (c and 255)) / 255f
        private fun mix(a: Int, b: Int, t: Float): Int {
            fun ch(s: Int) = (((a shr s and 255) * (1 - t) + (b shr s and 255) * t) + .5f).toInt().coerceIn(0, 255) shl s
            return (0xFF shl 24) or ch(16) or ch(8) or ch(0)
        }
    }
}
