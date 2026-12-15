package com.ipodemu.playback

import androidx.media3.common.C
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.audio.TeeAudioProcessor
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.log10
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin
import kotlin.math.sqrt

/**
 * Where the graphs read the tapped sound from, so the picture moves on smoothly. The player hands decoded sound over in bursts (a FLAC block of 4,096
 * frames is 93 ms at 44.1 kHz) and the graphs used to read the newest frames: the picture changed about 11 times a second, in jumps (owner, 25 Nov: "the
 * waveform graph is very laggy"). The read point moves on at the song's own rate between bursts, about a burst behind the newest frame, and is eased
 * towards there; after a seek, a new song or a stall it jumps straight to the new sound. Never past what has arrived. Pure (no clock of its own): tested.
 */
class SmoothHead {
    private var written = 0L
    private var lead = 0L
    private var pos = 0.0
    private var lastNs = 0L
    private var started = false

    /** The tap now holds [total] frames since the last [reset], the newest arrived at [nowNs]. */
    fun wrote(total: Long, nowNs: Long) {
        val chunk = total - written
        // the lead follows the recent bursts, never more than two FLAC blocks: one big burst (a resume, a refilled buffer) used to set it for good,
        // and the window then sat past what the tap keeps and moved only when a burst landed (owner, 15 Dec: the spectrum "at like 1fps")
        if (chunk > 0) lead = minOf(MAX_LEAD, maxOf(chunk, (lead * 0.9).toLong()))
        written = total
    }

    private companion object { const val MAX_LEAD = 8_192L }

    /** A seek, a new song, a new format: the sound starts again. */
    fun reset() { written = 0; lead = 0; pos = 0.0; started = false }

    /** The frame (counted since [reset]) the graphs' window should end at, at [nowNs]. */
    fun readEnd(nowNs: Long, rate: Int): Long {
        if (written <= 0) return 0
        if (!started) { started = true; pos = (written - lead).toDouble(); lastNs = nowNs }
        else { pos += (nowNs - lastNs) * rate / 1e9; lastNs = nowNs }
        val target = (written - lead).toDouble()
        val err = target - pos
        pos = if (kotlin.math.abs(err) > rate * 0.5) target else pos + err * 0.05
        pos = pos.coerceIn(0.0, written.toDouble())
        return pos.toLong()
    }
}

/**
 * The sound as it goes to the speaker, for the Info tab's live graphs. ExoPlayer hands every buffer of decoded audio to this sink (it does not
 * change the sound); the last few thousand frames of left and right are kept so the screen can read them at its own pace.
 */
@UnstableApi
class LiveAudio : TeeAudioProcessor.AudioBufferSink {
    // (room for a burst or two behind the newest frame plus the graphs' window, at 192 kHz: SmoothHead reads a little behind)
    private val size = 32768
    private val left = FloatArray(size)
    private val right = FloatArray(size)
    private var head = 0          // next frame to write
    private var filled = 0
    private var total = 0L        // frames since the last flush (SmoothHead counts the same way)
    private val smooth = SmoothHead()
    private val lock = Any()
    @Volatile var sampleRate = 44100; private set
    @Volatile var channels = 2; private set
    private var encoding = C.ENCODING_PCM_16BIT
    /** Only while a live graph is on screen: otherwise every decoded buffer is left alone (the tap used to convert every sample of every song, on the audio thread, for nobody). */
    @Volatile var watching = false
    /** How many graphs are on screen (the Info card's, the full-screen one over it, car mode's): the tap runs while any is. A graph closing used to
     *  switch it off for all, and the one left behind stopped (owner, 12 Nov: "the graphs weren't loading"). */
    private val watchers = java.util.concurrent.atomic.AtomicInteger()
    fun watch(on: Boolean) { val n = if (on) watchers.incrementAndGet() else watchers.updateAndGet { maxOf(0, it - 1) }; watching = n > 0 }

    override fun flush(sampleRateHz: Int, channelCount: Int, encoding: Int) {
        this.sampleRate = sampleRateHz; channels = channelCount; this.encoding = encoding
        synchronized(lock) { head = 0; filled = 0; total = 0; smooth.reset() }
    }

    /** While true, the energy of every decoded buffer is added up for the seek bar's exact shape (WaveAnalyzer.hear): one pass over the first channel, read only. */
    @Volatile var metering = false
    private var meterSq = 0.0
    private var meterN = 0L

    /** The sum of squares and the number of frames decoded since the last call, then starts again. */
    fun drainMeter(): Pair<Double, Long> = synchronized(lock) { val r = meterSq to meterN; meterSq = 0.0; meterN = 0; r }

    override fun handleBuffer(buffer: ByteBuffer) {
        if (!watching && !metering) return
        val b = buffer.asReadOnlyBuffer().order(ByteOrder.LITTLE_ENDIAN)
        val ch = max(1, channels)
        val bytes = when (encoding) { C.ENCODING_PCM_16BIT -> 2; C.ENCODING_PCM_24BIT -> 3; C.ENCODING_PCM_32BIT, C.ENCODING_PCM_FLOAT -> 4; C.ENCODING_PCM_8BIT -> 1; else -> return }
        val frames = b.remaining() / (bytes * ch)
        if (frames <= 0) return
        val start = b.position()
        if (metering) {
            var sq = 0.0
            for (f in 0 until frames) { val v = sample(b, start + f * bytes * ch, bytes); sq += v * v }
            synchronized(lock) { meterSq += sq; meterN += frames }
        }
        if (!watching) return
        synchronized(lock) {
            // only the newest frames can matter
            val skip = max(0, frames - size)
            for (f in skip until frames) {
                val base = start + f * bytes * ch
                val l = sample(b, base, bytes)
                val r = if (ch > 1) sample(b, base + bytes, bytes) else l
                left[head] = l; right[head] = r
                head = (head + 1) % size
            }
            filled = min(size, filled + frames - skip)
            total += frames
            smooth.wrote(total, System.nanoTime())
        }
    }

    private fun sample(b: ByteBuffer, at: Int, bytes: Int): Float = when (encoding) {
        C.ENCODING_PCM_16BIT -> b.getShort(at) / 32768f
        C.ENCODING_PCM_24BIT -> (((b.get(at + 2).toInt() shl 16) or ((b.get(at + 1).toInt() and 0xFF) shl 8) or (b.get(at).toInt() and 0xFF)) / 8388608f)
        C.ENCODING_PCM_32BIT -> b.getInt(at) / 2147483648f
        C.ENCODING_PCM_FLOAT -> b.getFloat(at)
        else -> ((b.get(at).toInt() and 0xFF) - 128) / 128f
    }

    /** Copies [n] frames (oldest first) into [outL] and [outR], ending where [SmoothHead] says the graphs are now (moving on smoothly between the
     *  player's bursts, not jumping to each new one); false when nothing has played yet. */
    fun latest(outL: FloatArray, outR: FloatArray, n: Int): Boolean = synchronized(lock) {
        if (filled < n) return false
        val behind = (total - smooth.readEnd(System.nanoTime(), sampleRate)).coerceIn(0L, (filled - n).toLong()).toInt()
        var i = (head - behind - n + 2 * size) % size
        for (k in 0 until n) { outL[k] = left[i]; outR[k] = right[i]; i = (i + 1) % size }
        true
    }
}

/**
 * The measurements the graphs draw, read from [LiveAudio] once per screen frame: pitch levels (like a browser's analyser: Blackman window, smoothed,
 * -100 to -30 dB spread over 0..255), the raw left and right waves, and levels in dB.
 */
@UnstableApi
class LiveAnalysis(private val live: LiveAudio, private val gain: () -> Float = { 1f }) {
    val fftSize = 2048
    val bins = fftSize / 2
    val freq = IntArray(bins)                  // 0..255 per pitch slice
    val left = FloatArray(fftSize)
    val right = FloatArray(fftSize)
    var active = false; private set            // true while real audio is arriving
    val sampleRate get() = live.sampleRate

    private val smooth = FloatArray(bins)
    private val window = FloatArray(fftSize) { i -> val a = 0.16f; (0.5f * (1 - a) - 0.5f * cos(2 * PI * i / fftSize).toFloat() + 0.5f * a * cos(4 * PI * i / fftSize).toFloat()) }
    private val re = FloatArray(fftSize)
    private val im = FloatArray(fftSize)
    private val rev = IntArray(fftSize).also { r -> val levels = Integer.numberOfTrailingZeros(fftSize); for (i in 0 until fftSize) { var x = 0; for (b in 0 until levels) x = x or (((i shr b) and 1) shl (levels - 1 - b)); r[i] = x } }
    private val cosT = FloatArray(fftSize / 2) { cos(2 * PI * it / fftSize).toFloat() }
    private val sinT = FloatArray(fftSize / 2) { sin(2 * PI * it / fftSize).toFloat() }

    /** Switches the tap on while a graph is shown. */
    fun watch(on: Boolean) = live.watch(on)

    private var gainAt = 0L; private var gainNow = 1f

    /** Runs off the main thread (about 40 times a second); the screen only reads the finished numbers. One at a time: two graphs on screen (the
     *  full-screen one over the Info card) each ran it, over the same buffers, and the spectrum came out pinned at the top (owner's recording, 12 Nov). */
    @Synchronized
    fun update() {
        active = live.latest(left, right, fftSize)
        // the graphs show what comes out of the speaker: the player's volume and the phone's volume are applied to the tapped sound
        // (the phone's volume is a call to the system: asked four times a second, not on every pass)
        val nowMs = android.os.SystemClock.elapsedRealtime()
        if (nowMs - gainAt > 250) { gainNow = gain(); gainAt = nowMs }
        val g = gainNow.coerceIn(0f, 1f)
        if (g < 0.999f) for (i in 0 until fftSize) { left[i] *= g; right[i] *= g }
        if (!active) { for (i in 0 until bins) { smooth[i] *= 0.7f; freq[i] = toByte(smooth[i]) }; return }
        for (i in 0 until fftSize) { re[i] = (left[i] + right[i]) * 0.5f * window[i]; im[i] = 0f }
        fft()
        for (k in 0 until bins) {
            val mag = sqrt(re[k] * re[k] + im[k] * im[k]) / fftSize
            smooth[k] = 0.7f * smooth[k] + 0.3f * mag
            freq[k] = toByte(smooth[k])
        }
    }

    private fun toByte(mag: Float): Int {
        val db = 20f * log10(max(mag, 1e-9f))
        return ((db + 100f) / 70f * 255f).toInt().coerceIn(0, 255)
    }

    private fun fft() {
        val n = fftSize
        for (i in 0 until n) { val j = rev[i]; if (j > i) { var t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t } }
        var size = 2
        while (size <= n) {
            val half = size shr 1; val step = n / size
            var i = 0
            while (i < n) {
                var j = i; var k = 0
                while (j < i + half) {
                    val l = j + half
                    val tr = re[l] * cosT[k] + im[l] * sinT[k]; val ti = im[l] * cosT[k] - re[l] * sinT[k]
                    re[l] = re[j] - tr; im[l] = im[j] - ti; re[j] += tr; im[j] += ti
                    j++; k += step
                }
                i += size
            }
            size = size shl 1
        }
    }

    /** Average level (dB, 0 = full scale) and loudest peak of the mixed-down wave, from the latest frames. */
    fun levels(): Pair<Float, Float> {
        var sq = 0f; var pk = 0f
        for (i in 0 until fftSize) { val m = (left[i] + right[i]) * 0.5f; sq += m * m; val a = kotlin.math.abs(m); if (a > pk) pk = a }
        return db(sqrt(sq / fftSize)) to db(pk)
    }

    fun db(x: Float) = 20f * log10(max(x, 1e-6f))
}
