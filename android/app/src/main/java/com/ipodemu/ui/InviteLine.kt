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
import com.ipodemu.library.InviteSeen
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/**
 * Invites coming in (owner, 17 Dec, 2c6: "it sneds a noti and like in app noti"): one request held open by FLACie Web, answered the moment someone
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

    fun start() {
        if (!app.prefs.signedIn || job?.isActive == true) return
        job = scope.launch {
            while (isActive) {
                try {
                    val web = FlacieWebClient(app.prefs)
                    if (!web.available) { delay(30_000); continue }
                    val list = web.waitInvites(seen.seen); last = list
                    seen.news(list, startedAt)?.let { inv -> withContext(Dispatchers.Main) { app.ui.invite = inv; notify(inv) } }
                    if (list.isEmpty()) withContext(Dispatchers.Main) { app.ui.invite = null }
                } catch (e: kotlinx.coroutines.CancellationException) { throw e }
                catch (_: FlacieWebClient.NoWait) { delay(60_000) }
                catch (_: Exception) { delay(5_000) }
            }
        }
    }

    private fun notify(inv: Invite) {
        val nm = app.getSystemService(NotificationManager::class.java)
        if (nm.getNotificationChannel(CHANNEL) == null) nm.createNotificationChannel(NotificationChannel(CHANNEL, "Invites to a Jam or a live station", NotificationManager.IMPORTANCE_HIGH))
        fun pending(code: Int, action: String) = PendingIntent.getActivity(app, code, Intent(app, MainActivity::class.java).setAction(action).putExtra("id", inv.id)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        val n = NotificationCompat.Builder(app, CHANNEL).setSmallIcon(R.drawable.ic_stat_flacie).setContentTitle(inv.line).setContentText(inv.sub)
            .setAutoCancel(true).setPriority(NotificationCompat.PRIORITY_HIGH).setCategory(NotificationCompat.CATEGORY_SOCIAL)
            .setContentIntent(pending(20, SHOW)).addAction(0, "Join", pending(21, JOIN)).addAction(0, "Not now", pending(22, DISMISS)).build()
        try { nm.notify(ID, n) } catch (_: SecurityException) { }   // notifications turned off: the notice in the app still shows
    }

    /** Join from the notice or the notification: on the station, or in the Jam, and Now Playing opens. */
    fun join(inv: Invite) {
        clear(inv)
        if (inv.kind == "station") { app.stations.join(inv.what); app.ui.requestNowPlaying() }
        else { app.jam.join(com.ipodemu.library.Jam.Group(inv.what, inv.name, emptyList())); app.ui.say("Joining ${inv.name}") }
    }

    /** Not now: gone here and on the server; nobody is told. */
    fun clear(inv: Invite) {
        if (app.ui.invite?.id == inv.id) app.ui.invite = null
        app.getSystemService(NotificationManager::class.java).cancel(ID)
        scope.launch { FlacieWebClient(app.prefs).dismissInvite(inv.id) }
    }

    companion object {
        const val CHANNEL = "invites"
        const val ID = 4720
        const val JOIN = "app.flacie.action.INVITE_JOIN"
        const val DISMISS = "app.flacie.action.INVITE_DISMISS"
        const val SHOW = "app.flacie.action.INVITE_SHOW"
    }
}
