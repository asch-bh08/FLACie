package com.ipodemu.playback

import android.media.MediaCodec
import android.media.MediaExtractor
import android.media.MediaFormat
import kotlin.math.sqrt

/**
 * Tap-to-ear's mid-song swap (docs/HANDOFF-2026-12-08.md, step 5): when the lossless file lands while its stream plays, the two are lined up by
 * cross-correlating a few seconds of decoded audio, and the file takes over at the same spot. A weak match (another version, a radio edit) means no swap:
 * the stream plays on and the file plays next time.
 */
object LosslessSwap {
    /** Analysis rate: plenty for lining up music, small enough to correlate fast. */
    const val RATE = 4_000
    /** Below this (Pearson, 0-1) the two are treated as different recordings. Measured 9 Dec on frank: the same song 0.95-1.00 (YouTube AAC against the FLAC), its instrumental 0.74. */
    const val MIN_SCORE = 0.85

    class Match(val lagSamples: Int, val score: Double)

    /**
     * Where [needle] sits inside [hay] (its first sample's index), over every lag from 0 to hay.size - needle.size: first on the 10 ms loudness envelope
     * (a broad peak, cheap), then sample by sample around it on the audio itself; the score is the audio's own correlation there.
     */
    fun bestLag(needle: FloatArray, hay: FloatArray): Match? {
        if (needle.isEmpty() || hay.size < needle.size) return null
        val maxLag = hay.size - needle.size
        val block = (RATE / 100).coerceAtLeast(1)
        val en = envelope(needle, block); val eh = envelope(hay, block)
        var coarse = 0; var coarseScore = -2.0
        if (en.size >= 4 && eh.size >= en.size) for (l in 0..(eh.size - en.size)) { val sc = pearson(en, eh, l); if (sc > coarseScore) { coarseScore = sc; coarse = l } }
        val from = ((coarse - 2) * block).coerceIn(0, maxLag); val to = ((coarse + 2) * block).coerceIn(0, maxLag)
        var best = from; var bestScore = -2.0
        for (l in from..to) { val sc = pearson(needle, hay, l); if (sc > bestScore) { bestScore = sc; best = l } }
        return Match(best, bestScore)
    }

    fun envelope(a: FloatArray, block: Int): FloatArray = FloatArray(a.size / block) { b -> var sum = 0f; for (i in b * block until (b + 1) * block) sum += kotlin.math.abs(a[i]); sum / block }

    fun pearson(a: FloatArray, b: FloatArray, off: Int): Double {
        val n = a.size
        var sa = 0.0; var sb = 0.0
        for (i in 0 until n) { sa += a[i]; sb += b[off + i] }
        val ma = sa / n; val mb = sb / n
        var num = 0.0; var da = 0.0; var db = 0.0
        for (i in 0 until n) { val x = a[i] - ma; val y = b[off + i] - mb; num += x * y; da += x * x; db += y * y }
        return if (da <= 0 || db <= 0) 0.0 else num / sqrt(da * db)
    }

    fun rms(a: FloatArray, from: Int = 0, n: Int = a.size): Double {
        var s = 0.0
        for (i in from until (from + n).coerceAtMost(a.size)) s += a[i] * a[i]
        return sqrt(s / n.coerceAtLeast(1))
    }

    /** The gain that makes the file as loud as the stream it replaces, kept within ±3 dB (a bigger gap means something else is wrong). */
    fun matchGain(stream: Double, file: Double): Float = if (stream <= 0 || file <= 0) 1f else (stream / file).toFloat().coerceIn(0.71f, 1.41f)

    /**
     * How far the file is ahead of the stream (ms to add to the stream's position for the same moment), or null for no swap.
     * [streamAt] and [fileAt] are the ms each decoded window really starts at.
     */
    fun offsetMs(stream: FloatArray, streamAt: Long, file: FloatArray, fileAt: Long): Pair<Long, Float>? {
        val m = bestLag(stream, file) ?: return null
        if (m.score < MIN_SCORE) return null
        val off = fileAt + m.lagSamples * 1000L / RATE - streamAt
        return off to matchGain(rms(stream), rms(file, m.lagSamples, stream.size))
    }

    /** About [durMs] of mono audio at [RATE] from [startMs], and the ms it really starts at (the decoder starts at a sync point). Blocking: call off the main thread. */
    fun decode(url: String, headers: Map<String, String>, startMs: Long, durMs: Long): Pair<FloatArray, Long>? {
        val ex = MediaExtractor()
        var codec: MediaCodec? = null
        try {
            ex.setDataSource(url, headers)
            val track = (0 until ex.trackCount).firstOrNull { ex.getTrackFormat(it).getString(MediaFormat.KEY_MIME)?.startsWith("audio/") == true } ?: return null
            ex.selectTrack(track)
            val fmt = ex.getTrackFormat(track)
            ex.seekTo(startMs.coerceAtLeast(0) * 1000, MediaExtractor.SEEK_TO_PREVIOUS_SYNC)
            codec = MediaCodec.createDecoderByType(fmt.getString(MediaFormat.KEY_MIME)!!).apply { configure(fmt, null, null, 0); start() }
            var rate = fmt.getInteger(MediaFormat.KEY_SAMPLE_RATE); var ch = fmt.getInteger(MediaFormat.KEY_CHANNEL_COUNT)
            val out = ArrayList<Float>((durMs * RATE / 1000).toInt() + RATE)
            var firstUs = -1L; var acc = 0f; var accN = 0; var inDone = false
            val info = MediaCodec.BufferInfo()
            val deadline = System.currentTimeMillis() + 8_000
            while (System.currentTimeMillis() < deadline) {
                if (!inDone) {
                    val i = codec.dequeueInputBuffer(5_000)
                    if (i >= 0) {
                        val n = ex.readSampleData(codec.getInputBuffer(i)!!, 0)
                        if (n < 0) { codec.queueInputBuffer(i, 0, 0, 0, MediaCodec.BUFFER_FLAG_END_OF_STREAM); inDone = true }
                        else { codec.queueInputBuffer(i, 0, n, ex.sampleTime, 0); ex.advance() }
                    }
                }
                val o = codec.dequeueOutputBuffer(info, 5_000)
                if (o == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) { codec.outputFormat.let { rate = it.getInteger(MediaFormat.KEY_SAMPLE_RATE); ch = it.getInteger(MediaFormat.KEY_CHANNEL_COUNT) }; continue }
                if (o < 0) continue
                if (info.size > 0) {
                    if (firstUs < 0) firstUs = info.presentationTimeUs
                    val buf = codec.getOutputBuffer(o)!!.order(java.nio.ByteOrder.nativeOrder()).asShortBuffer()
                    val per = (rate / RATE).coerceAtLeast(1)   // frames averaged into one analysis sample
                    while (buf.remaining() >= ch) {
                        var v = 0f; repeat(ch) { v += buf.get() / 32768f }
                        acc += v / ch; accN++
                        if (accN == per) { out.add(acc / per); acc = 0f; accN = 0 }
                    }
                }
                codec.releaseOutputBuffer(o, false)
                if (info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM != 0 || out.size >= durMs * RATE / 1000) break
            }
            if (firstUs < 0 || out.size < RATE) return null
            return out.toFloatArray() to firstUs / 1000
        } catch (_: Exception) {
            return null
        } finally {
            try { codec?.stop(); codec?.release() } catch (_: Exception) { }
            ex.release()
        }
    }

    /** Equal-power fade steps (gain per step, 0..1) for a short dip around the swap. */
    fun fadeSteps(n: Int, out: Boolean): List<Float> = (1..n).map { i ->
        val x = i.toFloat() / n
        val g = kotlin.math.cos(x * Math.PI / 2).toFloat()
        if (out) g else kotlin.math.sin(x * Math.PI / 2).toFloat()
    }
}
