package com.ipodemu.ui

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Intent
import androidx.core.app.NotificationCompat
import com.ipodemu.App
import com.ipodemu.R
import com.ipodemu.library.FlacieWebClient
import com.ipodemu.library.Invite
import com.ipodemu.library.InvitePace
import com.ipodemu.library.InviteSeen
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import androidx.compose.runtime.getValue
import androidx.compose.runtime.setValue

/**
 * Invites coming in (owner, 17 Dec, 2c6: "…"): one request held open by FLACie Web, answered the moment someone
 * invites this account. Each new one is a notification with Join and Not now, and a notice at the top of the app. It runs while FLACie runs (in
 * the background too, as long as Android keeps the app alive, which it does while music plays).
 */
class InviteLine(private val app: App) {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val seen = InviteSeen()
    private var job: Job? = null
    private val startedAt = System.currentTimeMillis()
    @Volatile private var last: List<Invite> = emptyList()
    fun byId(id: String?): Invite? = last.firstOrNull { it.id == id }
    /** The invite a tapped notification is about. FLACie may have been closed since it was shown, so the notification carries it whole (3s4). */
    fun of(intent: Intent?): Invite? {
        val i = intent ?: return null
        val id = i.getStringExtra("id") ?: return null
        fun word(k: String) = i.getStringExtra(k).orEmpty()
        return byId(id) ?: Invite(id, word("from"), word("kind"), word("what"), word("name"), 0).takeIf { it.what.isNotBlank() } ?: app.ui.invite
    }

    private val opened = kotlinx.coroutines.channels.Channel<Unit>(kotlinx.coroutines.channels.Channel.CONFLATED)
    /** The request the server is holding, when it was made in the pocket (held long). */
    @Volatile private var held: java.net.HttpURLConnection? = null
    /** The app came on the screen, or the phone is on another network: a wait after a failure is over at once, and a line held for the pocket (or lost on the way) is made anew. */
    fun front() { opened.trySend(Unit); val c = held ?: return; held = null; scope.launch { try { c.disconnect() } catch (_: Exception) {} } }

    // from Wi-Fi to mobile the held request dies without a word: it was noticed only when its time was up
    private var net: com.ipodemu.playback.NetworkWatch? = null

    fun start() {
        if (job?.isActive == true) return
        if (net == null) net = com.ipodemu.playback.NetworkWatch(app, onUp = { front() })
        job = scope.launch {
            var failed = 0
            while (isActive) {
                try {
                    // not signed in yet, or FLACie Web's address not known yet (it comes with the account): looked at again soon
                    if (!app.prefs.signedIn) { delay(5_000); continue }
                    val web = FlacieWebClient(app.prefs)
                    if (!web.available) { delay(5_000); continue }
                    val who = app.prefs.accountUserId
                    val list = onScreen().let { on -> web.waitInvites(seen.seen, InvitePace.hold(on)) { c -> held = if (on) null else c } }; held = null; failed = 0
                    // signed out, or someone else signed in, while the line was held: the answer is not theirs
                    if (who != app.prefs.accountUserId) continue
                    last = list
                    withContext(Dispatchers.Main) { waiting = list.size }
                    seen.news(list, startedAt)?.let { inv -> withContext(Dispatchers.Main) { app.ui.invite = inv; notify(inv) } }
                    if (list.isEmpty()) withContext(Dispatchers.Main) { app.ui.invite = null }
                } catch (e: kotlinx.coroutines.CancellationException) { throw e }
                catch (_: FlacieWebClient.NoWait) { delay(60_000) }
                catch (_: Exception) { kotlinx.coroutines.withTimeoutOrNull(InvitePace.retryMs(++failed, onScreen())) { opened.receive() } }
            }
        }
    }

    /** Signed out: that account's invites leave the screen, the notifications and Library's dot, and its open line is dropped (3s4, 24 Dec). */
    fun signedOut() {
        app.ui.invite = null; waiting = 0; last = emptyList()
        app.getSystemService(NotificationManager::class.java).cancel(ID)
        front()
    }

    private fun onScreen() = com.ipodemu.library.appOnScreen()

    internal fun notify(inv: Invite) {
        val nm = app.getSystemService(NotificationManager::class.java)
        if (nm.getNotificationChannel(CHANNEL) == null) nm.createNotificationChannel(NotificationChannel(CHANNEL, "Invites to a Jam or a live station", NotificationManager.IMPORTANCE_HIGH))
        fun pending(code: Int, action: String) = PendingIntent.getActivity(app, code, Intent(app, MainActivity::class.java).setAction(action).putExtra("id", inv.id)
            .putExtra("from", inv.from).putExtra("kind", inv.kind).putExtra("what", inv.what).putExtra("name", inv.name)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        val n = NotificationCompat.Builder(app, CHANNEL).setSmallIcon(R.drawable.ic_stat_flacie).setContentTitle(inv.line).setContentText(inv.sub)
            .setAutoCancel(true).setPriority(NotificationCompat.PRIORITY_HIGH).setCategory(NotificationCompat.CATEGORY_SOCIAL)
            // FLACie open on screen: the notice drops in inside the app, so the notification goes quietly into the shade (else it pops over the notice)
            .setSilent(onScreen())
            .setContentIntent(pending(20, SHOW)).addAction(0, "Join", pending(21, JOIN)).addAction(0, "Not now", pending(22, DISMISS)).build()
        try { nm.notify(ID, n) } catch (_: SecurityException) { }   // notifications turned off: the notice in the app still shows
    }

    /** Join from the notice or the notification: on the station, or in the Jam, and Now Playing opens. */
    fun join(inv: Invite) {
        putAway(inv)
        // Now Playing opens once the station's song is in (asked for before that, there is nothing to open)
        if (inv.kind == "station") { app.stations.join(inv.what); scope.launch(kotlinx.coroutines.Dispatchers.Main) {
            for (i in 0 until 40) { if (app.player.hasQueue && app.stations.view?.id == inv.what) { app.ui.requestNowPlaying(); break }; kotlinx.coroutines.delay(250) } } }
        else { app.jam.join(com.ipodemu.library.Jam.Group(inv.what, inv.name, emptyList())); app.ui.say("Joining ${inv.name}") }
    }

    /** Not now: the notice and the notification go, the invite waits on Together (owner, 18 Dec, 2h0); nobody is told. */
    fun clear(inv: Invite) {
        if (app.ui.invite?.id == inv.id) app.ui.invite = null
        app.getSystemService(NotificationManager::class.java).cancel(ID)
        scope.launch { FlacieWebClient(app.prefs).seenInvite(inv.id) }
    }

    /** Joined, or put away on Together: gone here and on the server. */
    fun putAway(inv: Invite) {
        if (app.ui.invite?.id == inv.id) app.ui.invite = null
        app.getSystemService(NotificationManager::class.java).cancel(ID)
        waiting = (waiting - 1).coerceAtLeast(0)
        scope.launch { FlacieWebClient(app.prefs).dismissInvite(inv.id) }
    }

    /** How many invites wait on Together: the red dot on Library's tile. */
    var waiting by androidx.compose.runtime.mutableIntStateOf(0)

    companion object {
        const val CHANNEL = "invites"
        const val ID = 4720
        const val JOIN = "app.flacie.action.INVITE_JOIN"
        const val DISMISS = "app.flacie.action.INVITE_DISMISS"
        const val SHOW = "app.flacie.action.INVITE_SHOW"
    }
}
