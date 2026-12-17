package com.ipodemu.player

import android.content.Context
import android.os.SystemClock
import kotlinx.coroutines.Deferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.withContext

/**
 * The listening for "What's this song?", for the screen (RecogniseUi.kt) and the background (RecogniseInBackground.kt) alike (owner, 7 Dec: "it
 * said a random song at 24%, then I said listen again and it got it"). Goes of ten seconds, up to [Recognise.MAX_ROUNDS]: the next go records
 * while the last one is checked, and the moment an answer is sure the listening stops. [Recognise.settle] makes the goes one answer.
 */
object RecogniseListen {
    /** What came of it: the answer ([reply] null with [problem] when nothing could be checked), and when the listening began (for "Carry on from"). */
    class Result(val reply: Recognise.Reply?, val clipStart: Long, val problem: String?, /** the app playing it kept its sound to itself */ val hushed: Boolean = false)

    /** The mic as plain 16-bit samples at this rate (mono): read as it comes, so a check can go out at any moment (an MP4 can't be read until it ends). */
    private const val RATE = 16_000

    /**
     * Listens, and asks FLACie Web what it has heard so far every [Recognise.CHECK_EVERY_MS], the first after [Recognise.FIRST_CHECK_MS]
     * (owner, 7 Dec: "Google takes like half a second sometimes"): a clear song is found in a few seconds and the listening stops at once; a hard
     * one keeps going up to [Recognise.MAX_LISTEN_MS]. Each check sends the last [Recognise.WINDOW_MS] as a WAV; one check at a time.
     * [onTick] each ~100 ms: how many checks have come back unsure (0 at first), the time so far, the mic's level (0-1). [onChecking]: the last
     * check after the listening has stopped.
     */
    suspend fun run(ctx: Context, prefs: com.ipodemu.Prefs, have: (Recognise.Hit) -> Boolean, onTick: (unsure: Int, elapsedMs: Long, level: Float) -> Unit,
        onChecking: () -> Unit = {}, own: android.media.projection.MediaProjection? = null): Result = coroutineScope {
        var fromPhone = own != null
        var rec = own?.let { openOwn(it) } ?: openMic()?.also { fromPhone = false } ?: return@coroutineScope Result(null, 0, "The mic is busy. Close the other app using it and try again.")
        val pcm = java.io.ByteArrayOutputStream(RATE * 2 * 30)
        val replies = mutableListOf<Recognise.Reply>()
        var pending: Deferred<Any>? = null
        var problem: String? = null
        var nextAt = Recognise.FIRST_CHECK_MS
        fun take(v: Any) { when (v) { is Recognise.Reply -> replies += v; is String -> if (replies.isEmpty()) problem = v } }
        // sure: a song of the library's, or one Shazam named that isn't in it (nothing more to hear either way)
        fun sure() = replies.isNotEmpty() && Recognise.settle(replies).let { it.found != null || Recognise.view(it, have) == Recognise.View.FOUND }
        val start = SystemClock.elapsedRealtime()
        val buf = ShortArray(RATE / 10)
        var loudest = 0; var hushed = false
        try {
            rec.startRecording()
            if (rec.recordingState != android.media.AudioRecord.RECORDSTATE_RECORDING) return@coroutineScope Result(null, 0, "The mic is busy. Close the other app using it and try again.")
            while (true) {
                val n = withContext(Dispatchers.IO) { rec.read(buf, 0, buf.size) }
                if (n < 0) break
                var peak = 0
                for (i in 0 until n) { val v = buf[i].toInt(); pcm.write(v and 0xff); pcm.write((v shr 8) and 0xff); val a = kotlin.math.abs(v); if (a > peak) peak = a }
                val elapsed = SystemClock.elapsedRealtime() - start
                loudest = maxOf(loudest, peak)
                // the app keeps its sound to itself: the mic, from here on
                if (fromPhone && Recognise.hushed(loudest, elapsed)) {
                    fromPhone = false; hushed = true
                    val mic = openMic() ?: break
                    try { rec.stop() } catch (_: Exception) { }; rec.release()
                    rec = mic; pcm.reset(); rec.startRecording()
                    nextAt = elapsed + Recognise.FIRST_CHECK_MS
                    continue
                }
                onTick(replies.size, elapsed, Recognise.level(peak))
                // a check came back: sure, then stop now
                pending?.let { p -> if (p.isCompleted) { take(p.await()); pending = null; if (sure()) return@coroutineScope Result(Recognise.settle(replies), start, null) } }
                if (elapsed >= Recognise.MAX_LISTEN_MS) break
                if (pending == null && elapsed >= nextAt && !(fromPhone && loudest < 8)) {
                    val wav = wav(pcm.toByteArray(), Recognise.WINDOW_MS)
                    pending = async(Dispatchers.IO) { try { RecogniseWeb.send(prefs, wav, "audio/wav") } catch (e: RecogniseWeb.Failed) { Recognise.problem(e.code) } }
                    nextAt = elapsed + Recognise.CHECK_EVERY_MS
                }
            }
        } finally { try { rec.stop() } catch (_: Exception) { }; rec.release() }
        pending?.let { onChecking(); take(it.await()) }
        if (replies.isEmpty()) Result(null, start, problem ?: "Couldn't check it. Try again.", hushed) else Result(Recognise.settle(replies), start, null, hushed)
    }.also { r -> r.reply?.found?.let { h -> if (h.outside && !have(h)) fetch(ctx, h) } }

    /**
     * A song Shazam named that the library hasn't got: it is downloaded straight away, the moment the answer comes (owner, 8 Dec: "don't make me
     * search, auto download it in the background the millisecond the result comes through"), the quickest copy first; once it is here a
     * notification says so, with Play. The search tags show it on its way meanwhile.
     */
    private fun fetch(ctx: Context, h: Recognise.Hit) {
        val app = com.ipodemu.App.of(ctx)
        android.util.Log.i("FLACie", "recognise: fetching ${h.title} by ${h.artist} (not in the library)")
        app.library.requestDownload(h.artist, h.title, h.album, artUrl = h.cover, then = { t -> ready(ctx.applicationContext, t) })
    }

    private fun ready(ctx: Context, t: com.ipodemu.library.Track) {
        val ui = com.ipodemu.ui.RecogniseListenService
        ui.channel(ctx)
        val play = android.app.PendingIntent.getActivity(ctx, 7, android.content.Intent(ctx, com.ipodemu.ui.MainActivity::class.java).setAction(ui.PLAY)
            .putExtra("path", t.path).putExtra("atMs", 0L).addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK or android.content.Intent.FLAG_ACTIVITY_CLEAR_TOP),
            android.app.PendingIntent.FLAG_IMMUTABLE or android.app.PendingIntent.FLAG_UPDATE_CURRENT)
        val n = androidx.core.app.NotificationCompat.Builder(ctx, ui.CHANNEL_RESULT).setSmallIcon(com.ipodemu.R.drawable.ic_stat_flacie)
            .setContentTitle("${t.title} is in your library").setContentText("${t.artist} · the song you asked about").setAutoCancel(true)
            .setContentIntent(play).addAction(0, "Play", play).build()
        try { ctx.getSystemService(android.app.NotificationManager::class.java).notify(ui.RESULT_ID + 1, n) } catch (_: SecurityException) { }
    }

    /** Hum to search: [Hum.HUM_MS] of humming or singing (onTick: time so far, level), then FLACie Web's songs whose tune is closest; or a problem. */
    suspend fun hum(prefs: com.ipodemu.Prefs, onTick: (elapsedMs: Long, level: Float) -> Unit, onChecking: () -> Unit): Pair<List<Hum.Hit>, String?> {
        val rec = openMic() ?: return emptyList<Hum.Hit>() to "The mic is busy. Close the other app using it and try again."
        val pcm = java.io.ByteArrayOutputStream(RATE * 2 * 13)
        val buf = ShortArray(RATE / 10)
        val start = SystemClock.elapsedRealtime()
        try {
            rec.startRecording()
            if (rec.recordingState != android.media.AudioRecord.RECORDSTATE_RECORDING) return emptyList<Hum.Hit>() to "The mic is busy. Close the other app using it and try again."
            while (true) {
                val n = withContext(Dispatchers.IO) { rec.read(buf, 0, buf.size) }
                if (n < 0) break
                var peak = 0
                for (i in 0 until n) { val v = buf[i].toInt(); pcm.write(v and 0xff); pcm.write((v shr 8) and 0xff); val a = kotlin.math.abs(v); if (a > peak) peak = a }
                val elapsed = SystemClock.elapsedRealtime() - start
                onTick(elapsed, Recognise.level(peak))
                if (elapsed >= Hum.HUM_MS) break
            }
        } finally { try { rec.stop() } catch (_: Exception) { }; rec.release() }
        onChecking()
        val wav = wav(pcm.toByteArray(), Hum.HUM_MS)
        return try {
            val text = withContext(Dispatchers.IO) { HumWeb.send(prefs, wav) }
            Hum.parse(text) to Hum.error(text)
        } catch (e: RecogniseWeb.Failed) { emptyList<Hum.Hit>() to Recognise.problem(e.code) }
    }

    /** The mic as VOICE_RECOGNITION (phones may run noise suppression on MIC, which takes the music away with the noise); null when it can't start. */
    @android.annotation.SuppressLint("MissingPermission")
    private fun openMic(): android.media.AudioRecord? {
        val min = android.media.AudioRecord.getMinBufferSize(RATE, android.media.AudioFormat.CHANNEL_IN_MONO, android.media.AudioFormat.ENCODING_PCM_16BIT)
        if (min <= 0) return null
        return try {
            android.media.AudioRecord(android.media.MediaRecorder.AudioSource.VOICE_RECOGNITION, RATE, android.media.AudioFormat.CHANNEL_IN_MONO,
                android.media.AudioFormat.ENCODING_PCM_16BIT, maxOf(min, RATE)).takeIf { it.state == android.media.AudioRecord.STATE_INITIALIZED }
        } catch (e: Exception) { android.util.Log.w("FLACie", "recognise: mic didn't start: ${e.message}"); null }
    }

    /** What other apps on this phone are playing (FLACie's own song is paused first); null when Android won't give it. */
    @android.annotation.SuppressLint("MissingPermission")
    private fun openOwn(p: android.media.projection.MediaProjection): android.media.AudioRecord? = try {
        val what = android.media.AudioPlaybackCaptureConfiguration.Builder(p).addMatchingUsage(android.media.AudioAttributes.USAGE_MEDIA)
            .addMatchingUsage(android.media.AudioAttributes.USAGE_GAME).addMatchingUsage(android.media.AudioAttributes.USAGE_UNKNOWN).build()
        android.media.AudioRecord.Builder().setAudioPlaybackCaptureConfig(what).setBufferSizeInBytes(RATE * 2).setAudioFormat(android.media.AudioFormat.Builder()
            .setSampleRate(RATE).setChannelMask(android.media.AudioFormat.CHANNEL_IN_MONO).setEncoding(android.media.AudioFormat.ENCODING_PCM_16BIT).build())
            .build().takeIf { it.state == android.media.AudioRecord.STATE_INITIALIZED }
    } catch (e: Exception) { android.util.Log.w("FLACie", "recognise: the phone's own sound didn't start: ${e.message}"); null }

    /** The last [windowMs] of 16-bit mono [pcm] as a WAV file. */
    internal fun wav(pcm: ByteArray, windowMs: Long): ByteArray {
        val keep = minOf(pcm.size, (RATE * 2 * windowMs / 1000).toInt()) and 1.inv()
        val out = java.nio.ByteBuffer.allocate(44 + keep).order(java.nio.ByteOrder.LITTLE_ENDIAN)
        out.put("RIFF".toByteArray()); out.putInt(36 + keep); out.put("WAVE".toByteArray())
        out.put("fmt ".toByteArray()); out.putInt(16); out.putShort(1); out.putShort(1); out.putInt(RATE); out.putInt(RATE * 2); out.putShort(2); out.putShort(16)
        out.put("data".toByteArray()); out.putInt(keep); out.put(pcm, pcm.size - keep, keep)
        return out.array()
    }

    /** The last answer heard in the background: the notification and opening FLACie show it instead of listening again (owner, 7 Dec). */
    object Last {
        @Volatile var reply: Recognise.Reply? = null
        @Volatile var clipStart = 0L
        @Volatile var at = 0L
        @Volatile var seen = true
        fun keep(r: Recognise.Reply, start: Long) { reply = r; clipStart = start; at = SystemClock.elapsedRealtime(); seen = false }
        /** An answer not looked at yet, from the last few minutes: what opening FLACie shows first. */
        fun fresh(): Boolean = !seen && reply != null && SystemClock.elapsedRealtime() - at < 5 * 60_000L
    }
}
