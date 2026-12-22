package com.ipodemu.playback

import androidx.media3.common.C
import androidx.media3.common.audio.AudioProcessor
import androidx.media3.common.audio.BaseAudioProcessor
import androidx.media3.common.util.UnstableApi
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.exp
import kotlin.math.pow
import kotlin.math.sin
import kotlin.math.sqrt

/**
 * "Make a version" heard at once on the song playing (3r1, 22 Dec), with the web's figures (VERSIONS in flacie.js): the speed on top of the song's
 * own, the pitch kept or let go, and a bass lift or a room. Only what is heard here: the file that is kept is made by the server's remix studio.
 */
class SongVersionSound(val id: String, val name: String, val about: String, val speed: Float, val keepPitch: Boolean, val bassDb: Double, val wet: Double) {
    /** What the player is given besides the speed: the pitch goes down with the speed when it isn't kept. */
    val pitch: Float get() = if (keepPitch) 1f else speed

    companion object {
        /** In the order of the sheet's four buttons; the names and lines are the web's (RemixStyles.cs). */
        val ALL = listOf(
            SongVersionSound("slowed", "Slowed + reverb", "0.85x with the voice as it was, a plate on the vocals", .85f, true, 2.0, .4),
            SongVersionSound("deeper", "Slowed (deeper)", "0.85x and lower in pitch, the classic slowed sound", .85f, false, 0.0, 0.0),
            SongVersionSound("sped", "Sped up", "1.25x in the same key, the drums sharpened", 1.25f, true, 0.0, 0.0),
            SongVersionSound("bass", "Bass boosted", "A clean sub under every bass note and the kick lifted, as loud as the original", 1f, true, 9.0, 0.0),
        )
        fun of(id: String?): SongVersionSound? = ALL.firstOrNull { it.id == id }
    }
}

/**
 * The bass lift and the room, in the player's own sound path. With no version on, every sample goes through untouched. A change is glided over about
 * a tenth of a second, so nothing clicks; a limiter behind it keeps the lifted bass from clipping.
 */
@UnstableApi
class VersionSound : BaseAudioProcessor() {
    @Volatile private var want: SongVersionSound? = null
    fun set(v: SongVersionSound?) { want = v }

    // where the sound is now, on its way to what is wanted
    private var bass = 0.0; private var dry = 1.0; private var wet = 0.0
    private var idle = true
    private var rate = 44100; private var channels = 2
    private var glide = 0.0; private var release = 0.0; private var peak = 0.0
    private val f = DoubleArray(5); private var shelfAt = 0.0
    private var z1 = DoubleArray(2); private var z2 = DoubleArray(2); private var frame = DoubleArray(2)
    private var lines = emptyArray<FloatArray>(); private var at = IntArray(0); private var feed = DoubleArray(0); private val out = DoubleArray(LINES_MS.size)

    override fun onConfigure(inputAudioFormat: AudioProcessor.AudioFormat): AudioProcessor.AudioFormat =
        if (inputAudioFormat.encoding == C.ENCODING_PCM_16BIT) inputAudioFormat else AudioProcessor.AudioFormat.NOT_SET

    override fun onFlush() {
        rate = inputAudioFormat.sampleRate.coerceAtLeast(8000); channels = inputAudioFormat.channelCount.coerceAtLeast(1)
        glide = 1 - exp(-STEP / (.07 * rate)); release = 1 - exp(-1.0 / (.15 * rate)); peak = 0.0
        z1 = DoubleArray(channels); z2 = DoubleArray(channels); frame = DoubleArray(channels)
        lines = Array(LINES_MS.size) { FloatArray((LINES_MS[it] * rate / 1000).toInt()) }; at = IntArray(LINES_MS.size)
        feed = DoubleArray(LINES_MS.size) { 10.0.pow(-3 * LINES_MS[it] / 1000 / ROOM_S) }
        // a song that starts (or a seek) starts as it should sound, without a glide
        val v = want; bass = v?.bassDb ?: 0.0; dry = dryOf(v); wet = wetOf(v); idle = v == null || (v.bassDb == 0.0 && v.wet == 0.0); shelf()
    }

    override fun queueInput(inputBuffer: ByteBuffer) {
        val bytes = inputBuffer.remaining(); if (bytes == 0) return
        val o = replaceOutputBuffer(bytes); val v = want
        if (idle && (v == null || (v.bassDb == 0.0 && v.wet == 0.0))) { o.put(inputBuffer); o.flip(); return }
        idle = false
        inputBuffer.order(ByteOrder.nativeOrder())
        val toBass = v?.bassDb ?: 0.0; val toDry = dryOf(v); val toWet = wetOf(v); var step = 0
        for (i in 0 until bytes / (2 * channels)) {
            if (step == 0) { bass += (toBass - bass) * glide; dry += (toDry - dry) * glide; wet += (toWet - wet) * glide; if (abs(bass - shelfAt) > .01) shelf() }
            step = (step + 1) % STEP
            var mid = 0.0
            for (c in 0 until channels) {
                val x = inputBuffer.short / 32768.0; val y = f[0] * x + z1[c]
                z1[c] = f[1] * x - f[3] * y + z2[c]; z2[c] = f[2] * x - f[4] * y
                frame[c] = y; mid += y
            }
            mid /= channels
            var l = 0.0; var r = 0.0
            if (wet > .0005 || toWet > 0) {
                var sum = 0.0
                for (k in out.indices) { out[k] = lines[k][at[k]] * feed[k]; sum += out[k]; if (k % 2 == 0) l += out[k] else r += out[k] }
                val back = sum * 2 / out.size
                for (k in out.indices) { lines[k][at[k]] = (mid * INTO + out[k] - back).toFloat(); if (++at[k] == lines[k].size) at[k] = 0 }
            }
            var top = 0.0
            for (c in 0 until channels) {
                frame[c] = frame[c] * dry + wet * (if (channels == 1) (l + r) / 2 else if (c == 0) l else if (c == 1) r else 0.0)
                if (abs(frame[c]) > top) top = abs(frame[c])
            }
            // down at once on a peak, back up slowly
            peak = if (top > peak) top else peak + (top - peak) * release
            val g = if (peak > CEILING) CEILING / peak else 1.0
            for (c in 0 until channels) o.putShort((frame[c] * g * 32767).toInt().coerceIn(-32768, 32767).toShort())
        }
        // (a frame cut in half never comes; were it to, it is passed on)
        while (inputBuffer.hasRemaining()) o.put(inputBuffer.get())
        o.flip()
        if (toBass == 0.0 && toWet == 0.0 && abs(bass) < .02 && wet < .0005 && dry > .999) rest()
    }

    private fun rest() {
        idle = true; bass = 0.0; dry = 1.0; wet = 0.0; peak = 0.0
        z1.fill(0.0); z2.fill(0.0); lines.forEach { it.fill(0f) }; shelf()
    }

    /** A low shelf at 110 Hz, as the web's (a BiquadFilter "lowshelf"). */
    private fun shelf() {
        shelfAt = bass
        val a = 10.0.pow(bass / 40); val w = 2 * PI * 110 / rate; val k = cos(w); val s = 2 * sqrt(a) * sin(w) / sqrt(2.0)
        val a0 = (a + 1) + (a - 1) * k + s
        f[0] = a * ((a + 1) - (a - 1) * k + s) / a0; f[1] = 2 * a * ((a - 1) - (a + 1) * k) / a0; f[2] = a * ((a + 1) - (a - 1) * k - s) / a0
        f[3] = -2 * ((a - 1) + (a + 1) * k) / a0; f[4] = ((a + 1) + (a - 1) * k - s) / a0
    }

    companion object {
        private const val STEP = 32
        private const val CEILING = .98
        /** The room dies away in this many seconds, as the web's does. */
        private const val ROOM_S = 2.66
        /** How much goes into each of the room's lines: the room comes out as loud as the web's (its energy is about 0.18 of what went in). */
        private const val INTO = .1
        private val LINES_MS = doubleArrayOf(29.7, 37.1, 41.1, 43.7, 53.9, 61.7, 67.3, 71.9)
        // turned down by about what the lift adds, so a bigger bass is not only a louder song (the web's figures)
        private fun dryOf(v: SongVersionSound?) = if (v == null) 1.0 else (1 - v.wet * .45) * 10.0.pow(-v.bassDb / 34)
        private fun wetOf(v: SongVersionSound?) = (v?.wet ?: 0.0) * .5
    }
}
