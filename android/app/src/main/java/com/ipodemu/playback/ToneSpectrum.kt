package com.ipodemu.playback

import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.ln
import kotlin.math.log10
import kotlin.math.pow
import kotlin.math.sin
import kotlin.math.sqrt

/** The live spectrum of a test sound, as the web's: [BANDS] heights 0..1 from 20 Hz to 48 kHz, evenly spread by pitch. Fed by the tone engine's own samples. */
class ToneSpectrum(private val rate: Int) {
    private val ring = FloatArray(N); private var at = 0
    private val window = FloatArray(N) { (0.5 - 0.5 * cos(2 * PI * it / N)).toFloat() }
    private val re = FloatArray(N); private val im = FloatArray(N)
    private val cosT = FloatArray(N / 2) { cos(2 * PI * it / N).toFloat() }
    private val sinT = FloatArray(N / 2) { -sin(2 * PI * it / N).toFloat() }

    fun add(v: Float) { ring[at] = v; at = (at + 1) and (N - 1) }

    fun bands(): FloatArray {
        for (i in 0 until N) {
            re[Integer.reverse(i) ushr (32 - BITS)] = ring[(at + i) and (N - 1)] * window[i]; im[i] = 0f
        }
        var len = 2
        while (len <= N) {
            val half = len / 2; val step = N / len
            for (s in 0 until N step len) for (k in 0 until half) {
                val c = cosT[k * step]; val d = sinT[k * step]; val a = s + k; val b = a + half
                val tr = re[b] * c - im[b] * d; val ti = re[b] * d + im[b] * c
                re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti
            }
            len *= 2
        }
        return FloatArray(BANDS) { i ->
            val lo = (hzAt(i / BANDS.toFloat()) * N / rate).toInt().coerceIn(1, N / 2 - 1); val hi = (hzAt((i + 1f) / BANDS) * N / rate).toInt().coerceIn(lo, N / 2 - 1)
            var top = 0f
            for (b in lo..hi) top = maxOf(top, re[b] * re[b] + im[b] * im[b])
            // a full tone is N/4 after the window; 70 dB under it is the floor
            (1f + 20f * log10(sqrt(top) / (N / 4f) + 1e-9f) / 70f).coerceIn(0f, 1f)
        }
    }

    companion object {
        private const val BITS = 13; private const val N = 1 shl BITS
        const val BANDS = 96
        private const val LOW = 20.0; private const val TOP = 48000.0
        fun hzAt(x: Float): Double = LOW * (TOP / LOW).pow(x.toDouble())
        /** Where a frequency stands, 0..1 across. */
        fun xOf(hz: Double): Float = (ln(hz.coerceIn(LOW, TOP) / LOW) / ln(TOP / LOW)).toFloat()
    }
}
