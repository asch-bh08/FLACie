package com.ipodemu.playback

import androidx.annotation.OptIn
import androidx.media3.common.C
import androidx.media3.common.audio.AudioProcessor
import androidx.media3.common.audio.BaseAudioProcessor
import androidx.media3.common.util.UnstableApi
import java.nio.ByteBuffer
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.exp
import kotlin.math.max
import kotlin.math.pow
import kotlin.math.sin
import kotlin.math.sqrt

/**
 * "Make a version" heard at once on the song playing (3r1, 22 Dec), the web's figures (flacie.js VERSIONS): the speed on top of the song's own, the pitch
 * kept or let go, and for the two that need it a bass lift ([bass] dB) or a room ([wet]) with a limiter behind it. Only what is heard here: the file kept
 * is made by the server's remix studio. [id]s are the studio's.
 */
enum class VersionSound(val id: String, val rate: Float, val pitch: Float, val bass: Float = 0f, val wet: Float = 0f) {
    SLOWED("slowed", .85f, 1f, bass = 2f, wet = .4f), DEEPER("deeper", .85f, .85f), SPED("sped", 1.25f, 1f), BASS("bass", 1f, 1f, bass = 9f);

    /** It needs more than the player's own speed and pitch. */
    val shaped: Boolean get() = bass > 0 || wet > 0
    companion object { fun of(id: String?) = entries.firstOrNull { it.id == id } }
}

/** The bass and the room themselves, on interleaved samples from -1 to 1, in place. Nothing of Android in it: unit-tested. */
class VersionDsp(rate: Int, private val channels: Int, v: VersionSound) {
    // a low shelf at 110 Hz (the audio EQ cookbook's, slope 1, as a browser's)
    private val b0: Double; private val b1: Double; private val b2: Double; private val a1: Double; private val a2: Double
    private val x1 = DoubleArray(channels); private val x2 = DoubleArray(channels); private val y1 = DoubleArray(channels); private val y2 = DoubleArray(channels)
    // turned down by about what the lift adds, so a bigger bass is not only a louder song
    private val dry = (1 - v.wet * .45) * 10.0.pow(-v.bass / 34.0)
    private val wet = v.wet * .5
    private val rooms = if (v.wet > 0) Array(channels) { Room(rate, it) } else null
    private var level = 0.0
    private val up = 1 - exp(-1 / (rate * .003)); private val down = 1 - exp(-1 / (rate * .25))

    init {
        val a = 10.0.pow(v.bass / 40.0); val w = 2 * PI * 110 / rate; val c = cos(w); val al = sin(w) / 2 * sqrt(2.0); val k = 2 * sqrt(a) * al
        val a0 = (a + 1) + (a - 1) * c + k
        b0 = a * ((a + 1) - (a - 1) * c + k) / a0; b1 = 2 * a * ((a - 1) - (a + 1) * c) / a0; b2 = a * ((a + 1) - (a - 1) * c - k) / a0
        a1 = -2 * ((a - 1) + (a + 1) * c) / a0; a2 = ((a + 1) + (a - 1) * c - k) / a0
    }

    fun run(s: FloatArray, count: Int) {
        var i = 0
        while (i + channels <= count) {
            var peak = 0.0
            for (ch in 0 until channels) {
                val x = s[i + ch].toDouble()
                val y = b0 * x + b1 * x1[ch] + b2 * x2[ch] - a1 * y1[ch] - a2 * y2[ch]
                x2[ch] = x1[ch]; x1[ch] = x; y2[ch] = y1[ch]; y1[ch] = y
                val out = y * dry + (rooms?.get(ch)?.next(y) ?: 0.0) * wet
                s[i + ch] = out.toFloat(); peak = max(peak, abs(out))
            }
            // both sides turned down together, so the picture between the speakers stays where it is: from half of full scale, 12 to 1
            level += (peak - level) * (if (peak > level) up else down)
            val g = if (level > .5) (level / .5).pow(1 / 12.0 - 1) else 1.0
            for (ch in 0 until channels) s[i + ch] = (s[i + ch] * g).coerceIn(-1.0, 1.0).toFloat()
            i += channels
        }
    }

    /** One side's room: eight echoes that feed themselves and die away in about 2.7 s, blurred by four more; the sides differ a little, so it is wide. */
    private class Room(rate: Int, side: Int) {
        private val scale = rate / 44100.0
        private val combs = intArrayOf(1116, 1188, 1277, 1356, 1422, 1491, 1557, 1617).map { DoubleArray(((it + side * 23) * scale).toInt().coerceAtLeast(8)) }
        private val blurs = intArrayOf(556, 441, 341, 225).map { DoubleArray(((it + side * 23) * scale).toInt().coerceAtLeast(8)) }
        private val atC = IntArray(8); private val atB = IntArray(4); private val soft = DoubleArray(8)
        private val back = DoubleArray(8) { 10.0.pow(-3 * combs[it].size / rate.toDouble() / 2.66) }
        // as loud as what goes in
        private val gain = 1 / sqrt(back.sumOf { 1 / (1 - it * it) })

        fun next(x: Double): Double {
            var sum = 0.0
            for (k in 0 until 8) {
                val b = combs[k]; val o = b[atC[k]]
                soft[k] = o * .8 + soft[k] * .2   // the high end dies a little sooner, as in a real room
                b[atC[k]] = x + soft[k] * back[k]; if (++atC[k] == b.size) atC[k] = 0
                sum += o
            }
            var y = sum * gain
            for (k in 0 until 4) { val b = blurs[k]; val o = b[atB[k]]; val inn = y + o * .5; b[atB[k]] = inn; if (++atB[k] == b.size) atB[k] = 0; y = o - inn * .5 }
            return y
        }
    }
}

/**
 * [VersionDsp] inside the player. It takes no part at all until a version that needs it is on (the song's samples pass untouched), and the player asks
 * whether it does at each flush: [PlayerController.setVersion] seeks to where the song is, which is also why the change is heard at once.
 */
@OptIn(UnstableApi::class)
class VersionProcessor : BaseAudioProcessor() {
    @Volatile var version: VersionSound? = null
    private var dsp: VersionDsp? = null
    private var buf = FloatArray(0)

    override fun onConfigure(f: AudioProcessor.AudioFormat): AudioProcessor.AudioFormat =
        if (f.encoding == C.ENCODING_PCM_16BIT || f.encoding == C.ENCODING_PCM_FLOAT) f else AudioProcessor.AudioFormat.NOT_SET
    override fun isActive(): Boolean = super.isActive() && version?.shaped == true
    override fun onFlush() { dsp = version?.takeIf { it.shaped && inputAudioFormat.sampleRate > 0 }?.let { VersionDsp(inputAudioFormat.sampleRate, inputAudioFormat.channelCount, it) } }
    override fun onReset() { dsp = null }

    override fun queueInput(input: ByteBuffer) {
        val size = input.remaining(); if (size == 0) return
        val out = replaceOutputBuffer(size)
        val d = dsp
        if (d == null) out.put(input)
        else if (inputAudioFormat.encoding == C.ENCODING_PCM_FLOAT) {
            val n = size / 4; if (buf.size < n) buf = FloatArray(n)
            for (i in 0 until n) buf[i] = input.getFloat()
            d.run(buf, n)
            for (i in 0 until n) out.putFloat(buf[i])
        } else {
            val n = size / 2; if (buf.size < n) buf = FloatArray(n)
            for (i in 0 until n) buf[i] = input.getShort() / 32768f
            d.run(buf, n)
            for (i in 0 until n) out.putShort((buf[i] * 32767f).toInt().toShort())
        }
        out.flip()
    }
}
