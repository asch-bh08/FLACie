package com.ipodemu.ui

import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Rect
import androidx.core.content.pm.ShortcutInfoCompat
import androidx.core.content.pm.ShortcutManagerCompat
import androidx.core.graphics.drawable.IconCompat
import com.ipodemu.App
import com.ipodemu.R
import com.ipodemu.UiState

/**
 * The long-press menu on FLACie's icon (owner, 6 Dec: "shortcuts"; mockup S2): Carry on first, with the cover and name of the song you were
 * playing (it changes and is the one used most), then What's this song?, Ask the DJ, Search and Favourites. Dynamic shortcuts, set again when
 * the app leaves the screen (while it is in front Android never rate-limits the call; in the background it would, after a few songs). Each one
 * opens MainActivity with its action ([handle]).
 */
object AppShortcuts {
    const val CARRY_ON = "app.flacie.action.CARRY_ON"
    const val RECOGNISE = "app.flacie.action.RECOGNISE"
    const val DJ = "app.flacie.action.DJ"
    const val SEARCH = "app.flacie.action.SEARCH"
    const val FAVOURITES = "app.flacie.action.FAVOURITES"

    /** The song the menu shows now, so leaving the app again with the same song changes nothing. */
    @Volatile private var shown: String? = null

    private fun open(ctx: Context, action: String) = Intent(ctx, MainActivity::class.java).setAction(action).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)

    private fun plain(ctx: Context, id: String, short: String, long: String, icon: Int, action: String, rank: Int) =
        ShortcutInfoCompat.Builder(ctx, id).setShortLabel(short).setLongLabel(long).setIcon(IconCompat.createWithResource(ctx, icon))
            // What's this song? listens in the background, so the song in another app keeps playing (RecogniseInBackground.kt)
            .setIntent(if (action == RECOGNISE) Intent(ctx, RecogniseTrampoline::class.java).setAction(Intent.ACTION_VIEW).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK) else open(ctx, action)).setRank(rank).build()

    /** Sets the menu (off the main thread: the cover is read from the disk). Quiet on any failure: it's a convenience. */
    fun publish(app: App) {
        val t = app.player.current
        val key = (t?.path ?: "") + "|" + (t?.artKey ?: "")
        if (key == shown) return
        Thread {
            try {
                val ctx = app.applicationContext
                val list = ArrayList<ShortcutInfoCompat>()
                // Carry on: the song's name as the long label (the launcher shows it when there is room), its cover as the icon
                val cover = t?.artKey?.let { k -> try { app.art.decodeDisk(k, thumb = false) } catch (_: Exception) { null } }
                list += ShortcutInfoCompat.Builder(ctx, "carry-on").setShortLabel("Carry on")
                    .setLongLabel(if (t != null) "Carry on: ${t.title}".take(60) else "Carry on")
                    .setIcon(cover?.let { IconCompat.createWithAdaptiveBitmap(adaptive(it)) } ?: IconCompat.createWithResource(ctx, R.drawable.ic_sc_carry))
                    .setIntent(open(ctx, CARRY_ON)).setRank(0).build()
                list += plain(ctx, "recognise", "What's this?", "What's this song?", R.drawable.ic_sc_recognise, RECOGNISE, 1)
                list += plain(ctx, "dj", "Ask the DJ", "Ask the DJ", R.drawable.ic_sc_dj, DJ, 2)
                list += plain(ctx, "search", "Search", "Search", R.drawable.ic_sc_search, SEARCH, 3)
                list += plain(ctx, "favourites", "Liked songs", "Liked songs", R.drawable.ic_sc_favourites, FAVOURITES, 4)
                // some launchers take only four: Favourites is the one that drops (S2's order)
                val max = ShortcutManagerCompat.getMaxShortcutCountPerActivity(ctx).takeIf { it > 0 } ?: 4
                if (ShortcutManagerCompat.setDynamicShortcuts(ctx, list.take(max))) shown = key
            } catch (e: Exception) { android.util.Log.w("FLACie", "shortcuts: ${e.message}") }
        }.start()
    }

    /** A cover as an adaptive icon: the launcher masks the outer sixth away, so the cover sits in the middle on a stretched, dimmed copy of itself. */
    private fun adaptive(src: Bitmap): Bitmap {
        val size = 216
        val out = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
        val c = Canvas(out)
        val p = Paint(Paint.FILTER_BITMAP_FLAG)
        c.drawBitmap(src, null, Rect(0, 0, size, size), p)
        c.drawColor(0x66000000)
        val inner = 150; val o = (size - inner) / 2
        c.drawBitmap(src, null, Rect(o, o, o + inner, o + inner), p)
        return out
    }

    /** MainActivity got [action] (a shortcut, or the Quick Settings tile): true when it was one of these. */
    fun handle(app: App, action: String?): Boolean {
        val id = when (action) {
            CARRY_ON -> { if (app.player.hasQueue) { app.player.resume(); app.ui.requestNowPlaying() }; "carry-on" }
            RECOGNISE -> { app.ui.recogniseOpen = true; "recognise" }
            DJ -> { app.ui.openRequest = UiState.OPEN_DJ; "dj" }
            SEARCH -> { app.ui.openRequest = UiState.OPEN_SEARCH; "search" }
            FAVOURITES -> { app.ui.openRequest = UiState.OPEN_FAVOURITES; "favourites" }
            else -> return false
        }
        // the launcher learns which ones are used (its suggestions)
        try { ShortcutManagerCompat.reportShortcutUsed(app, id) } catch (_: Exception) { }
        return true
    }
}
