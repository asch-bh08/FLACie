package com.ipodemu.ui

import android.Manifest
import android.app.Activity
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.Bundle
import android.os.IBinder
import android.os.SystemClock
import androidx.core.app.NotificationCompat
import com.ipodemu.App
import com.ipodemu.R
import com.ipodemu.player.Recognise
import com.ipodemu.player.RecogniseWeb
import com.ipodemu.player.startRecorder
import com.ipodemu.player.stopRecorder
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File

/**
 * "What's this song?" without leaving what's playing (owner, 6 Dec: "when it's listening to a song it opens FLACie, so TikTok or the song playing
 * just stops because the app switches to FLACie"). The Quick Settings tile and the icon's shortcut start [RecogniseTrampoline], which shows nothing
 * and closes at once, having started [RecogniseListenService]: it listens for ten seconds in the background (a microphone foreground service, its
 * notification saying so), asks FLACie Web, and the answer comes as a notification: the song with "Carry on from 1:42" and "Play", the best guess,
 * or "Not in your library". Without the mic permission or FLACie Web the trampoline opens the full listen screen instead (RecogniseUi.kt).
 */
class RecogniseTrampoline : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val app = App.of(this)
        val mic = checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED
        if (mic && RecogniseWeb.available(app.prefs)) {
            try {
                startForegroundService(Intent(this, RecogniseListenService::class.java))
            } catch (e: Exception) {
                android.util.Log.w("FLACie", "recognise in background: ${e.message}")
                openScreen()
            }
        } else openScreen()
        finish()
        @Suppress("DEPRECATION") overridePendingTransition(0, 0)
    }

    private fun openScreen() = startActivity(Intent(this, MainActivity::class.java).setAction(AppShortcuts.RECOGNISE).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP))
}

class RecogniseListenService : Service() {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main)
    private var busy = false

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        channel(this)
        val n = NotificationCompat.Builder(this, CHANNEL).setSmallIcon(R.drawable.ic_stat_flacie).setContentTitle("Listening…")
            .setContentText("What's this song? Ten seconds").setOngoing(true).setSilent(true).setProgress(0, 0, true).build()
        try {
            if (Build.VERSION.SDK_INT >= 30) startForeground(LISTEN_ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE) else startForeground(LISTEN_ID, n)
        } catch (e: Exception) {
            // the mic can't be used from here (Android refused the start): the listen screen instead
            android.util.Log.w("FLACie", "recognise service: ${e.message}")
            startActivity(Intent(this, MainActivity::class.java).setAction(AppShortcuts.RECOGNISE).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            stopSelf(); return START_NOT_STICKY
        }
        if (!busy) { busy = true; scope.launch { listen() } }
        return START_NOT_STICKY
    }

    private suspend fun listen() {
        val app = App.of(this)
        // FLACie's own song would only be heard back: paused while it listens, carried on after unless a song was picked
        val wasPlaying = app.player.isPlaying
        if (wasPlaying) app.player.pause()
        val file = File(cacheDir, "recognise-bg.m4a")
        val rec = startRecorder(this, file)
        var text: Answer
        if (rec == null) text = Answer("The mic is busy", "Another app is using it. Try again in a moment.")
        else {
            val start = SystemClock.elapsedRealtime()
            var ok = false
            try { while (SystemClock.elapsedRealtime() - start < Recognise.CLIP_MS) delay(200); ok = true } finally { ok = stopRecorder(rec) && ok }
            text = if (!ok) Answer("The recording didn't come through", "Try again.")
            else {
                update("Checking your library…")
                val bytes = withContext(Dispatchers.IO) { try { file.readBytes() } catch (_: Exception) { ByteArray(0) }.also { file.delete() } }
                try { answer(app, withContext(Dispatchers.IO) { RecogniseWeb.send(app.prefs, bytes) }, start) }
                catch (e: RecogniseWeb.Failed) { Answer("Couldn't check it", Recognise.problem(e.code)) }
            }
        }
        if (wasPlaying && !app.player.isPlaying) app.player.resume()
        show(text)
        stopForeground(STOP_FOREGROUND_REMOVE)
        stopSelf()
    }

    private class Answer(val title: String, val text: String, val path: String? = null, val atMs: Long = 0, val search: String? = null)

    private fun answer(app: App, r: Recognise.Reply, clipStart: Long): Answer {
        val byPath = app.library.byPath()
        fun track(h: Recognise.Hit) = byPath[h.path] ?: h.title.takeIf { it.isNotBlank() }?.let { app.library.findSong(it, h.artist) }
        val since = SystemClock.elapsedRealtime() - clipStart
        return when (Recognise.view(r) { track(it) != null }) {
            Recognise.View.LEARNING -> Answer("Still learning your library", Recognise.learning(r.done, r.total))
            Recognise.View.FOUND -> {
                val h = r.found!!; val t = track(h)!!
                val at = Recognise.carryOnMs(h.atSec, since, t.durationMs)
                Answer("${t.title} · ${t.artist}", "In your library · heard at ${Recognise.clock(h.atSec)}", t.path, at)
            }
            Recognise.View.GUESSES -> {
                val (h, t) = r.guesses.firstNotNullOf { g -> track(g)?.let { g to it } }
                Answer("Maybe ${t.title}?", "${t.artist} · ${h.sure}% sure", t.path, Recognise.carryOnMs(h.atSec, since, t.durationMs))
            }
            Recognise.View.NOT_FOUND -> Answer("Not in your library", r.found?.let { "Sounds like ${it.title} · ${it.artist}" } ?: "It isn't one of your songs, or it was too quiet to hear.",
                search = r.found?.let { "${it.title} ${it.artist}" })
        }
    }

    private fun update(text: String) {
        val n = NotificationCompat.Builder(this, CHANNEL).setSmallIcon(R.drawable.ic_stat_flacie).setContentTitle(text)
            .setOngoing(true).setSilent(true).setProgress(0, 0, true).build()
        getSystemService(NotificationManager::class.java).notify(LISTEN_ID, n)
    }

    private fun show(a: Answer) {
        fun pending(code: Int, i: Intent) = PendingIntent.getActivity(this, code, i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        val open = pending(1, Intent(this, MainActivity::class.java).setAction(AppShortcuts.RECOGNISE))
        val b = NotificationCompat.Builder(this, CHANNEL_RESULT).setSmallIcon(R.drawable.ic_stat_flacie).setContentTitle(a.title).setContentText(a.text)
            .setAutoCancel(true).setPriority(NotificationCompat.PRIORITY_HIGH).setContentIntent(open)
        if (a.path != null) {
            b.addAction(0, "Carry on from ${Recognise.clock(a.atMs / 1000.0)}", pending(2, Intent(this, MainActivity::class.java).setAction(PLAY).putExtra("path", a.path).putExtra("atMs", a.atMs)))
            b.addAction(0, "Play from the start", pending(3, Intent(this, MainActivity::class.java).setAction(PLAY).putExtra("path", a.path).putExtra("atMs", 0L)))
        } else if (a.search != null) b.addAction(0, "Search for it", pending(4, Intent(this, MainActivity::class.java).setAction(Intent.ACTION_SEARCH).putExtra("query", a.search)))
        b.addAction(0, "Listen again", PendingIntent.getActivity(this, 5, Intent(this, RecogniseTrampoline::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT))
        getSystemService(NotificationManager::class.java).notify(RESULT_ID, b.build())
    }

    override fun onDestroy() { scope.cancel(); super.onDestroy() }

    companion object {
        const val CHANNEL = "recognise"
        const val CHANNEL_RESULT = "recognise-result"
        const val LISTEN_ID = 4711
        const val RESULT_ID = 4712
        /** The answer's "Carry on" and "Play": MainActivity plays [path] from [atMs]. */
        const val PLAY = "app.flacie.action.RECOGNISED_PLAY"

        fun channel(ctx: Context) {
            val nm = ctx.getSystemService(NotificationManager::class.java)
            if (nm.getNotificationChannel(CHANNEL) == null) nm.createNotificationChannel(NotificationChannel(CHANNEL, "Listening for a song", NotificationManager.IMPORTANCE_LOW))
            if (nm.getNotificationChannel(CHANNEL_RESULT) == null) nm.createNotificationChannel(NotificationChannel(CHANNEL_RESULT, "What's this song? answers", NotificationManager.IMPORTANCE_HIGH))
        }
    }
}
