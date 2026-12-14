package com.ipodemu.ui.widget

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.BroadcastReceiver
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.os.Build
import android.os.Bundle
import android.util.SizeF
import android.widget.RemoteViews
import com.ipodemu.App
import com.ipodemu.playback.PlayerController
import com.ipodemu.player.SleeveColours
import com.ipodemu.ui.MainActivity
import java.util.concurrent.Executors

/**
 * FLACie's home-screen widget (owner, 6 Dec: "widgets", all sizes, customisable; picks W1-W6 as each size's layout, W7 the customise screen).
 * One resizable widget whose layout follows its size: on Android 12+ all six go to the launcher at once and it shows the one that fits as the
 * owner resizes (no round trip to the app); Android 11 gets the one for the size it reports. RemoteViews rather than Glance: Glance would add
 * WorkManager, DataStore and its own update sessions to an app that has none of them, and RemoteViews already does responsive sizes from 12.
 */
class FlacieWidget : AppWidgetProvider() {
    override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) = WidgetUpdater.refresh(context, ids)

    // Android 11 only: 12+ already holds every size's layout
    override fun onAppWidgetOptionsChanged(context: Context, manager: AppWidgetManager, id: Int, options: Bundle) {
        if (Build.VERSION.SDK_INT < 31) WidgetUpdater.refresh(context, intArrayOf(id))
    }

    override fun onDeleted(context: Context, ids: IntArray) { ids.forEach { WidgetStore.remove(context, it) }; WidgetUpdater.forgetIds() }
    override fun onEnabled(context: Context) = WidgetUpdater.forgetIds()
    override fun onDisabled(context: Context) = WidgetUpdater.forgetIds()
    override fun onRestored(context: Context, oldIds: IntArray, newIds: IntArray) {
        // a backup restored onto a new phone gives the widgets new numbers: their settings follow them
        oldIds.zip(newIds).forEach { (o, n) -> WidgetStore.put(context, n, WidgetStore.get(context, o)); WidgetStore.remove(context, o) }
        WidgetUpdater.forgetIds()
    }

    companion object {
        /** MainActivity: the cover or the song's name was tapped, open Now Playing. */
        const val OPEN_NOW_PLAYING = "app.flacie.action.NOW_PLAYING"
    }
}

/**
 * The widget's play/pause, previous and next, straight to the player as the Quick Settings tile does (PlayTile): the same calls as the app's own
 * buttons, so a Jam or a remote device is driven the same way. A tap on a widget lets the app start its playback service from the background
 * (Android's exemption for widget taps); a process that had been closed starts with the last queue restored (App.onCreate), so play carries on.
 */
class WidgetActionReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val p = App.of(context).player
        when (intent.action) {
            PLAY_PAUSE -> p.toggle()
            PREV -> p.prev()
            NEXT -> p.next()
            else -> return
        }
        // the icon flips at once even when the player's own event comes a moment later
        WidgetUpdater.playerChanged(App.of(context))
    }

    companion object {
        const val PLAY_PAUSE = "app.flacie.widget.PLAY_PAUSE"
        const val PREV = "app.flacie.widget.PREV"
        const val NEXT = "app.flacie.widget.NEXT"
    }
}

/** Each widget's W7 choices, by its id. */
object WidgetStore {
    private fun prefs(ctx: Context) = ctx.getSharedPreferences("flacie_widgets", Context.MODE_PRIVATE)
    fun get(ctx: Context, id: Int): WidgetSettings = WidgetSettings.decode(prefs(ctx).getString("w$id", null))
    fun put(ctx: Context, id: Int, s: WidgetSettings) { prefs(ctx).edit().putString("w$id", s.encode()).apply() }
    fun remove(ctx: Context, id: Int) { prefs(ctx).edit().remove("w$id").apply() }
}

/** What the widget shows of the player, read on the main thread (the player lives there) and drawn on [WidgetUpdater]'s own thread. */
class WidgetNow(
    val title: String?, val artist: String, val artKey: String?, val path: String?,
    val playing: Boolean, val hasQueue: Boolean,
    /** How far into the song, 0-1000, when it was read: the line moves on a song or play/pause change, not every second (battery). */
    val progress: Int,
    val upNext: List<Row>,
    /** Live radio plays (owner, 13 Dec, 1d0): the second line says LIVE, as the Now Playing bar does. */
    val live: Boolean = false,
) {
    class Row(val title: String, val artist: String, val artKey: String?, val path: String)

    /** Everything that changes what the widget shows except the progress line (which alone never sends an update). */
    val signature: String get() = listOf(path, title, artist, artKey, playing, hasQueue, upNext.joinToString(",") { it.path }, live).joinToString("|")

    companion object {
        /** The line under the title: the artist, with LIVE in front while live radio plays. */
        fun artistLine(artist: String, live: Boolean): String = if (live) listOf("● LIVE", artist).filter { it.isNotEmpty() }.joinToString(" · ") else artist

        fun of(p: PlayerController): WidgetNow {
            val t = p.current
            val dur = p.durationMs
            val up = try { p.upNext(4).map { (_, u) -> Row(u.title, u.artist, u.artKey, u.path) } } catch (_: Exception) { emptyList() }
            return WidgetNow(
                t?.title, t?.artist ?: "", t?.artKey, t?.path, p.wantsToPlay, p.hasQueue,
                if (dur > 0) (p.positionMs * 1000 / dur).toInt().coerceIn(0, 1000) else 0, up, live = p.liveNow,
            )
        }
    }
}

/** The pictures a widget update needs, read once for all the widgets: the cover (rounded, at the biggest size it is drawn), its colours, Up next's. */
class WidgetArt(val cover: Bitmap?, val colours: SleeveColours?, val thumbs: Map<String, Bitmap>)

/**
 * Keeps the widgets showing the player. Hooked once to the player's observer in App.onCreate; the player tells its observers of every event
 * (volume, the DJ's captions, buffering), so an update goes out only when what the widget shows changed: the song, play/pause or Up next.
 * Covers are read and the RemoteViews built off the main thread, one update at a time.
 */
object WidgetUpdater {
    private val worker = Executors.newSingleThreadExecutor { r -> Thread(r, "flacie-widget").apply { isDaemon = true } }
    private val main = android.os.Handler(android.os.Looper.getMainLooper())
    @Volatile private var ids: IntArray? = null
    @Volatile private var lastSignature: String? = null
    // the last cover read, so play/pause or a change in Up next doesn't decode it again (only touched on [worker])
    private var artFor: String? = null
    private var art: WidgetArt? = null

    private fun component(ctx: Context) = ComponentName(ctx, FlacieWidget::class.java)

    /** A widget was added or removed: read the list again on the next change. */
    fun forgetIds() { ids = null; lastSignature = null }

    /** The player changed (main thread). Nothing to do when there are no widgets or nothing they show changed. */
    fun playerChanged(app: App) {
        // the player is read on its own (main) thread; the odd change told from elsewhere comes round to it
        if (android.os.Looper.myLooper() != android.os.Looper.getMainLooper()) { main.post { playerChanged(app) }; return }
        val list = ids ?: try { AppWidgetManager.getInstance(app).getAppWidgetIds(component(app)) } catch (_: Exception) { IntArray(0) }.also { ids = it }
        if (list.isEmpty()) return
        val now = WidgetNow.of(app.player)
        val sig = now.signature
        if (sig == lastSignature) return
        lastSignature = sig
        worker.execute { push(app, list, now) }
    }

    /** Draws [only] (else every widget) again whatever changed: the system asked, or the owner changed a widget's settings. Main thread. */
    fun refresh(ctx: Context, only: IntArray? = null) {
        val app = App.of(ctx)
        ids = null
        val list = only ?: try { AppWidgetManager.getInstance(app).getAppWidgetIds(component(app)) } catch (_: Exception) { IntArray(0) }
        if (list.isEmpty()) return
        val now = WidgetNow.of(app.player)
        if (only == null) lastSignature = now.signature
        worker.execute { push(app, list, now) }
    }

    /** The current song and its pictures, for the customise screen's preview (blocking: call off the main thread). */
    fun artFor(app: App, now: WidgetNow): WidgetArt = synchronized(this) {
        val key = now.artKey + "|" + now.upNext.joinToString(",") { it.artKey ?: "" }
        val had = art
        // read again for other songs, and while the cover hadn't arrived yet (a Jellyfin cover still on its way the first time)
        if (had != null && key == artFor && (had.cover != null || now.artKey == null)) return had
        WidgetRender.loadArt(app, now).also { art = it; artFor = key }
    }

    private fun push(app: App, list: IntArray, now: WidgetNow) {
        try {
            val manager = AppWidgetManager.getInstance(app)
            val a = artFor(app, now)
            for (id in list) {
                val s = WidgetStore.get(app, id)
                manager.updateAppWidget(id, views(app, manager, id, s, now, a))
            }
        } catch (e: Exception) { android.util.Log.w("FLACie", "widget: ${e.message}") }
    }

    private fun views(app: App, manager: AppWidgetManager, id: Int, s: WidgetSettings, now: WidgetNow, a: WidgetArt): RemoteViews {
        val look = WidgetLook.of(s.colour, a.colours, s.opacity)
        val bg = WidgetRender.background(look)
        if (Build.VERSION.SDK_INT >= 31) {
            // every layout at the smallest size it is drawn at; the launcher shows the biggest that fits, also while the owner resizes
            val map = WidgetLayout.values().associate { l ->
                SizeF(l.minWidthDp.toFloat(), l.minHeightDp.toFloat()) to WidgetRender.build(app, l, s, now, a, look, bg, clicks = true)
            }
            return RemoteViews(map)
        }
        val o = manager.getAppWidgetOptions(id)
        // portrait: the narrowest width and the tallest height the launcher gives it
        val layout = WidgetSizing.layoutFor(o.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 250), o.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 110))
        return WidgetRender.build(app, layout, s, now, a, look, bg, clicks = true)
    }

    /** The layout a widget has now (for the customise screen's preview), from the size the launcher reports. */
    fun layoutOf(ctx: Context, id: Int): WidgetLayout {
        val o = try { AppWidgetManager.getInstance(ctx).getAppWidgetOptions(id) } catch (_: Exception) { null } ?: return WidgetLayout.DEFAULT
        val w = o.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 0); val h = o.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 0)
        return if (w <= 0 || h <= 0) WidgetLayout.DEFAULT else WidgetSizing.layoutFor(w, h)
    }

    // ---- what the buttons open -------------------------------------------------------------------------------------------

    internal fun openApp(ctx: Context, action: String?, code: Int): PendingIntent {
        val i = Intent(ctx, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP).also { if (action != null) it.action = action }
        return PendingIntent.getActivity(ctx, code, i, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    }

    internal fun player(ctx: Context, action: String, code: Int): PendingIntent =
        PendingIntent.getBroadcast(ctx, code, Intent(ctx, WidgetActionReceiver::class.java).setAction(action), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
}
