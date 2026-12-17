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
    }
}
