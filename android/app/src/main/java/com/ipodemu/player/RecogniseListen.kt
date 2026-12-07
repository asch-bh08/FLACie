package com.ipodemu.player

import android.content.Context
import android.os.SystemClock
import kotlinx.coroutines.Deferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.withContext
import java.io.File

/**
 * The listening for "What's this song?", for the screen (RecogniseUi.kt) and the background (RecogniseInBackground.kt) alike (owner, 7 Dec: "it
 * said a random song at 24%, then I said listen again and it got it"). Goes of ten seconds, up to [Recognise.MAX_ROUNDS]: the next go records
 * while the last one is checked, and the moment an answer is sure the listening stops. [Recognise.settle] makes the goes one answer.
 */
object RecogniseListen {
    /** What came of it: the answer ([reply] null with [problem] when the first go failed), and when the first go began (for "Carry on from"). */
    class Result(val reply: Recognise.Reply?, val clipStart: Long, val problem: String?)

    /**
     * Listens and asks FLACie Web. [onTick] each ~70 ms: which go, its time so far, the mic's level (0-1). [onChecking] when only the asking is left.
     * [have]: whether this phone's library has a song (a song it lacks is no answer here).
     */
    suspend fun run(ctx: Context, prefs: com.ipodemu.Prefs, have: (Recognise.Hit) -> Boolean, onTick: (round: Int, elapsedMs: Long, level: Float) -> Unit,
        onChecking: () -> Unit = {}): Result = coroutineScope {
        val replies = mutableListOf<Recognise.Reply>()
        var pending: Deferred<Any>? = null
        var firstStart = 0L
        var problem: String? = null
        // a finished check: its answer joins the others; a failed one is the problem only when there's nothing else
        suspend fun take(d: Deferred<Any>) {
            when (val v = d.await()) { is Recognise.Reply -> replies += v; is String -> if (replies.isEmpty()) problem = v }
        }
        fun sure() = replies.isNotEmpty() && Recognise.view(Recognise.settle(replies), have) == Recognise.View.FOUND
        for (round in 1..Recognise.MAX_ROUNDS) {
            val file = File(ctx.cacheDir, "recognise-$round.m4a")
            val rec = startRecorder(ctx, file) ?: run {
                if (round == 1) return@coroutineScope Result(null, 0, "The mic is busy. Close the other app using it and try again.")
                null
            } ?: break
            val start = SystemClock.elapsedRealtime()
            if (round == 1) firstStart = start
            var ok = false
            var stoppedEarly = false
            try {
                while (SystemClock.elapsedRealtime() - start < Recognise.CLIP_MS) {
                    delay(70)
                    onTick(round, SystemClock.elapsedRealtime() - start, Recognise.level(try { rec.maxAmplitude } catch (_: Exception) { 0 }))
                    // the last go's check came back while this one records: sure, then stop now
                    val p = pending
                    if (p != null && p.isCompleted) { take(p); pending = null; if (sure()) { stoppedEarly = true; break } }
                }
                ok = true
            } finally { ok = stopRecorder(rec) && ok }
            if (stoppedEarly) { file.delete(); break }
            pending?.let { take(it); pending = null }
            if (sure()) { file.delete(); break }
            if (!ok) { file.delete(); if (round == 1) return@coroutineScope Result(null, 0, "The recording didn't come through. Try again."); break }
            val bytes = withContext(Dispatchers.IO) { try { file.readBytes() } catch (_: Exception) { ByteArray(0) }.also { file.delete() } }
            pending = async(Dispatchers.IO) { try { RecogniseWeb.send(prefs, bytes) } catch (e: RecogniseWeb.Failed) { Recognise.problem(e.code) } }
            // the last go, or nothing more to learn from another: wait for this check
            if (round == Recognise.MAX_ROUNDS) { onChecking(); take(pending!!); pending = null }
        }
        pending?.let { onChecking(); take(it) }
        if (replies.isEmpty()) Result(null, firstStart, problem ?: "Couldn't check it. Try again.") else Result(Recognise.settle(replies), firstStart, null)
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
