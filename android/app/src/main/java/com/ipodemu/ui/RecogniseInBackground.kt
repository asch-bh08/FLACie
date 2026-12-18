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
import kotlinx.coroutines.async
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
            // once ever: "Display over other apps", so the listening and the answer show over TikTok (RecogniseOverlay); it listens meanwhile
            if (!android.provider.Settings.canDrawOverlays(this) && !app.prefs.overlayAsked) {
                app.prefs.overlayAsked = true
                android.widget.Toast.makeText(this, "Allow FLACie to display over other apps, so the song shows over the app you're in the moment it's heard", android.widget.Toast.LENGTH_LONG).show()
                try { startActivity(Intent(android.provider.Settings.ACTION_MANAGE_OVERLAY_PERMISSION, android.net.Uri.parse("package:$packageName")).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) } catch (_: Exception) { }
            }
            try {
                // a song in another app with headphones in: the mic can't hear it, so Android is asked for the phone's own sound (RecogniseOwnSound)
                val am = getSystemService(android.media.AudioManager::class.java)
                if (Recognise.ownSound(app.prefs.recogniseOwn, am.isMusicActive && !app.player.isPlaying, RecogniseOwnSound.headphones(am)))
                    startActivity(Intent(this, RecogniseOwnSound::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                else startForegroundService(Intent(this, RecogniseListenService::class.java))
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

/**
 * Asks Android for the phone's own sound (its "Start recording or casting?" question, which it puts every time), then starts the listening with it: a song
 * playing in another app is heard even through headphones (owner, 13 Dec, queue 1b5). Shows nothing of its own, so the other app stays in view and plays
 * on. A no is the mic instead. Only the sound is taken, never the picture, and only while it listens.
 */
class RecogniseOwnSound : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (savedInstanceState != null) return
        try {
            @Suppress("DEPRECATION") startActivityForResult(getSystemService(android.media.projection.MediaProjectionManager::class.java).createScreenCaptureIntent(), 1)
        } catch (e: Exception) { android.util.Log.w("FLACie", "recognise: no own sound here: ${e.message}"); listen(null) }
    }

    @Deprecated("Deprecated in Java")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) = listen(data.takeIf { resultCode == RESULT_OK })

    private fun listen(allowed: Intent?) {
        try { startForegroundService(Intent(this, RecogniseListenService::class.java).putExtra(RecogniseListenService.OWN, allowed)) }
        catch (e: Exception) { android.util.Log.w("FLACie", "recognise: ${e.message}") }
        finish()
        @Suppress("DEPRECATION") overridePendingTransition(0, 0)
    }

    companion object {
        /** The sound goes to headphones (or a Bluetooth speaker, which looks the same from here). */
        fun headphones(am: android.media.AudioManager): Boolean = am.getDevices(android.media.AudioManager.GET_DEVICES_OUTPUTS).any {
            it.type in setOf(android.media.AudioDeviceInfo.TYPE_WIRED_HEADSET, android.media.AudioDeviceInfo.TYPE_WIRED_HEADPHONES, android.media.AudioDeviceInfo.TYPE_BLUETOOTH_A2DP,
                android.media.AudioDeviceInfo.TYPE_USB_HEADSET, android.media.AudioDeviceInfo.TYPE_HEARING_AID, 26 /* TYPE_BLE_HEADSET, Android 12 */)
        }
    }
}

class RecogniseListenService : Service() {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main)
    /** Listening now (a second start then does nothing); the card of the last answer may still be up when it isn't. */
    private var listeningNow = false
    private var overlay: RecogniseOverlay? = null

    override fun onBind(intent: Intent?): IBinder? = null

    private var job: kotlinx.coroutines.Job? = null
    private var resumeAfter = false
    /** FLACie's song was paused for a listen and is owed a resume: kept across a second listen started while the card is up (review, 8 Dec: the
     *  second listen saw nothing playing and the song never came back). */
    private var pausedByUs = false
    private var picked = false

    /**
     * Stop, from the pill or the notification: the pill, glow and notification go at once (owner, 18 Dec, 2g0: "I can't click stop or get out the
     * listen mode"). Before, Stop only cancelled the listening and everything waited for it to wind down, which a check still on its way to the
     * server held up; the listening ends behind it as before.
     */
    internal fun stopNow() {
        android.util.Log.i("FLACie", "recognise: stop now (job ${job?.isActive}, overlay ${overlay != null})")
        job?.cancel()
        overlay?.close()
        listeningNow = false
        try { getSystemService(NotificationManager::class.java).cancel(LISTEN_ID) } catch (_: Exception) { }
        try { stopForeground(STOP_FOREGROUND_REMOVE) } catch (_: Exception) { }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        channel(this)
        // the listening notification's Stop
        if (intent?.action == STOP) { stopNow(); return START_NOT_STICKY }
        resumeAfter = resumeAfter || intent?.getBooleanExtra("resume", false) == true
        @Suppress("DEPRECATION") val allowed = intent?.getParcelableExtra<Intent>(OWN)
        try {
            val n = listening(0, 0)
            if (Build.VERSION.SDK_INT >= 30) startForeground(LISTEN_ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE or (if (allowed != null) ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION else 0)) else startForeground(LISTEN_ID, n)
        } catch (e: Exception) {
            // the mic can't be used from here (Android refused the start): the listen screen instead
            android.util.Log.w("FLACie", "recognise service: ${e.message}")
            startActivity(Intent(this, MainActivity::class.java).setAction(AppShortcuts.RECOGNISE).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            stopSelf(); return START_NOT_STICKY
        }
        // a new listen while the last answer's card is up: the card goes, the new listen starts
        if (!listeningNow) { listeningNow = true; overlay?.close()
            // asked for only once the service is in the foreground, as Android wants it
            val own = allowed?.let { try { getSystemService(android.media.projection.MediaProjectionManager::class.java).getMediaProjection(Activity.RESULT_OK, it) } catch (e: Exception) { android.util.Log.w("FLACie", "recognise: ${e.message}"); null } }
            job = scope.launch { try { listen(own) } finally { own?.stop() } } }
        return START_NOT_STICKY
    }

    /** "Listening… 4 s", its bar filling over the go, and Stop (owner, 7 Dec: "not very clear that it's listening or what options you have"). */
    private fun listening(round: Int, ms: Long) = NotificationCompat.Builder(this, CHANNEL).setSmallIcon(R.drawable.ic_stat_flacie)
        .setContentTitle("What's this song? " + Recognise.listenTitle(round))
        .setContentText(Recognise.listenSub(round, ms))
        .setOngoing(true).setSilent(true).setOnlyAlertOnce(true)
        .setProgress(Recognise.MAX_LISTEN_MS.toInt(), ms.toInt().coerceIn(0, Recognise.MAX_LISTEN_MS.toInt()), false)
        .addAction(0, "Stop", PendingIntent.getService(this, 6, Intent(this, RecogniseListenService::class.java).setAction(STOP), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT))
        .build()

    private suspend fun listen(own: android.media.projection.MediaProjection?) {
        val app = App.of(this)
        // FLACie's own song would only be heard back: paused while it listens, carried on after unless a song was picked
        if (resumeAfter) { pausedByUs = true; resumeAfter = false }
        if (app.player.isPlaying) { app.player.pause(); pausedByUs = true }
        picked = false
        // FLACie may have been closed (the tile over TikTok): the saved library loads while it listens, and the answer waits for it
        val libraryReady = scope.async { app.library.ready() }
        fun have(h: Recognise.Hit) = app.library.byPath()[h.path] != null || (h.title.isNotBlank() && app.library.findSong(h.title, h.artist) != null)
        var lastShown = -1L
        val nm = getSystemService(NotificationManager::class.java)
        var text: Answer? = null
        // over the app you're in: the glow and the pill, then the song's card (owner, 7 Dec); the notification says it all the same
        val overlay = RecogniseOverlay(this) { stopNow() }.also { this.overlay = it }
        overlay.listening()
        try {
            val res = com.ipodemu.player.RecogniseListen.run(this, app.prefs, ::have,
                onTick = { round, ms, level ->
                    overlay.tick(Recognise.listenSub(round, ms), level)
                    val sec = ms / 1000 + round * 100; if (sec != lastShown) { lastShown = sec; nm.notify(LISTEN_ID, listening(round, ms)) }
                },
                onChecking = { update("Checking your library…"); overlay.tick("Checking your library…", 0f) }, own = own)
            own?.stop()   // Android's "recording" sign goes the moment the listening does, not with the answer's card
            libraryReady.await()
            text = if (res.hushed && (res.reply == null || Recognise.view(res.reply, ::have) == Recognise.View.NOT_FOUND && res.reply.found == null))
                Answer("That app keeps its sound private", "Play it out loud instead of through headphones, then ask again.")
            else if (res.reply == null) Answer("Couldn't check it", res.problem ?: "Try again.")
            else {
                com.ipodemu.player.RecogniseListen.Last.keep(res.reply, res.clipStart)
                answer(app, res.reply, res.clipStart)
            }
        } catch (_: kotlinx.coroutines.CancellationException) { text = null }
        listeningNow = false
        // still a foreground service while the card is up: FLACie in the background may not start its player's service, so Carry on from the card
        // did nothing once FLACie had been out of sight a minute (8 Dec, the emulator walk); the listening notification says the answer meanwhile
        val a = text
        if (a == null || !overlay.showing) stopForeground(STOP_FOREGROUND_REMOVE) else update(a.title)
        when {
            a == null -> overlay.close()
            a.path != null -> {
                val t = app.library.byPath()[a.path]
                val cover = t?.let { try { app.art.load(it.artKey, thumb = true) } catch (_: Exception) { null } }
                fun play(at: Long) {
                    android.util.Log.i("FLACie", "recognise overlay: play ${t?.title} from $at ms")
                    picked = true
                    com.ipodemu.player.RecogniseListen.Last.seen = true
                    nm.cancel(RESULT_ID)
                    t?.let {
                        try { app.player.playFrom(listOf(it), 0, at) }
                        catch (e: Exception) {
                            // Android wouldn't let the player start from here: FLACie opens and plays it, as the notification's Carry on does
                            android.util.Log.w("FLACie", "recognise overlay: couldn't play here: ${e.message}")
                            startActivity(Intent(this, MainActivity::class.java).setAction(PLAY).putExtra("path", it.path).putExtra("atMs", at).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP))
                        }
                    }
                }
                overlay.found(a.title.substringBefore(" · "), t?.artist ?: "", Recognise.clock(a.heardSec), "Carry on from ${Recognise.clock(a.atMs / 1000.0)}", cover,
                    onCarry = { play(a.atMs) }, onStart = { play(0L) },
                    onOpen = { picked = true; startActivity(Intent(this, MainActivity::class.java).setAction(SHOW).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)) })
            }
            else -> overlay.missing(a.title, a.text, a.search?.let { q -> { startActivity(Intent(this, MainActivity::class.java).setAction(Intent.ACTION_SEARCH).putExtra("query", q).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)) } })
        }
        // the card says it: the notification goes in quietly, not popping up over the card
        text?.let { show(it, quiet = overlay.showing) }
        // the card stays its 10 s (or until it's swiped or used); the service with it
        while (overlay.showing) delay(250)
        if (!listeningNow) stopForeground(STOP_FOREGROUND_REMOVE)
        if (!listeningNow) { if (pausedByUs && !picked && !app.player.isPlaying) app.player.resume(); pausedByUs = false }
        if (!listeningNow) stopSelf()
    }

    private class Answer(val title: String, val text: String, val path: String? = null, val atMs: Long = 0, val search: String? = null, val heardSec: Double = 0.0)

    private fun answer(app: App, r: Recognise.Reply, clipStart: Long): Answer {
        val byPath = app.library.byPath()
        fun track(h: Recognise.Hit) = byPath[h.path] ?: h.title.takeIf { it.isNotBlank() }?.let { app.library.findSong(it, h.artist) }
        val since = SystemClock.elapsedRealtime() - clipStart
        return when (Recognise.view(r) { track(it) != null }) {
            Recognise.View.LEARNING -> Answer("Still learning your library", Recognise.learning(r.done, r.total))
            Recognise.View.FOUND -> {
                val h = r.found!!; val t = track(h)!!
                val at = Recognise.carryOnMs(h.atSec, since, t.durationMs)
                Answer("${t.title} · ${t.artist}", "In your library · heard at ${Recognise.clock(h.atSec)}", t.path, at, heardSec = h.atSec)
            }
            Recognise.View.GUESSES -> {
                val (h, t) = r.guesses.firstNotNullOf { g -> track(g)?.let { g to it } }
                Answer("Maybe ${t.title}?", "${t.artist} · ${h.sure}% sure", t.path, Recognise.carryOnMs(h.atSec, since, t.durationMs), heardSec = h.atSec)
            }
            Recognise.View.NOT_FOUND -> r.found?.let { Answer("${it.title} · ${it.artist}", if (it.outside) "Not in your library yet · downloading it now" else "Not in your library",
                search = "${it.title} ${it.artist}") }
                ?: Answer("Not in your library", "It isn't one of your songs, or it was too quiet to hear.")
        }
    }

    private fun update(text: String) {
        val n = NotificationCompat.Builder(this, CHANNEL).setSmallIcon(R.drawable.ic_stat_flacie).setContentTitle(text)
            .setOngoing(true).setSilent(true).setProgress(0, 0, true).build()
        getSystemService(NotificationManager::class.java).notify(LISTEN_ID, n)
    }

    private fun show(a: Answer, quiet: Boolean = false) {
        fun pending(code: Int, i: Intent) = PendingIntent.getActivity(this, code, i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        // a tap on the answer opens it in FLACie, never a new listen (owner, 7 Dec)
        val open = pending(1, Intent(this, MainActivity::class.java).setAction(SHOW))
        val b = NotificationCompat.Builder(this, if (quiet) CHANNEL else CHANNEL_RESULT).setSmallIcon(R.drawable.ic_stat_flacie).setContentTitle(a.title).setContentText(a.text)
            .setAutoCancel(true).setPriority(if (quiet) NotificationCompat.PRIORITY_LOW else NotificationCompat.PRIORITY_HIGH).setSilent(quiet).setContentIntent(open)
        if (a.path != null) {
            b.addAction(0, "Carry on from ${Recognise.clock(a.atMs / 1000.0)}", pending(2, Intent(this, MainActivity::class.java).setAction(PLAY).putExtra("path", a.path).putExtra("atMs", a.atMs)))
            b.addAction(0, "Play from the start", pending(3, Intent(this, MainActivity::class.java).setAction(PLAY).putExtra("path", a.path).putExtra("atMs", 0L)))
        } else if (a.search != null) b.addAction(0, "Search for it", pending(4, Intent(this, MainActivity::class.java).setAction(Intent.ACTION_SEARCH).putExtra("query", a.search)))
        b.addAction(0, "Listen again", PendingIntent.getActivity(this, 5, Intent(this, RecogniseTrampoline::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT))
        getSystemService(NotificationManager::class.java).notify(RESULT_ID, b.build())
    }

    override fun onDestroy() { overlay?.close(); scope.cancel(); super.onDestroy() }

    companion object {
        const val CHANNEL = "recognise"
        const val CHANNEL_RESULT = "recognise-result"
        const val LISTEN_ID = 4711
        const val RESULT_ID = 4712
        /** The answer's "Carry on" and "Play": MainActivity plays [path] from [atMs]. */
        const val PLAY = "app.flacie.action.RECOGNISED_PLAY"
        /** The answer notification's tap: MainActivity opens "What's this song?" on that answer. */
        const val SHOW = "app.flacie.action.RECOGNISED_SHOW"
        /** Android's yes to the phone's own sound ([RecogniseOwnSound]). */
        const val OWN = "own"
        /** The listening notification's Stop. */
        const val STOP = "app.flacie.action.RECOGNISE_STOP"

        fun channel(ctx: Context) {
            val nm = ctx.getSystemService(NotificationManager::class.java)
            if (nm.getNotificationChannel(CHANNEL) == null) nm.createNotificationChannel(NotificationChannel(CHANNEL, "Listening for a song", NotificationManager.IMPORTANCE_LOW))
            if (nm.getNotificationChannel(CHANNEL_RESULT) == null) nm.createNotificationChannel(NotificationChannel(CHANNEL_RESULT, "What's this song? answers", NotificationManager.IMPORTANCE_HIGH))
        }
    }
}
