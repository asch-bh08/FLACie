package com.ipodemu.ui

import android.annotation.SuppressLint
import android.app.PendingIntent
import android.content.Intent
import android.graphics.drawable.Icon
import android.os.Build
import android.service.quicksettings.Tile
import android.service.quicksettings.TileService
import com.ipodemu.App
import com.ipodemu.R
import com.ipodemu.player.RecogniseWeb

/** Opens FLACie with [action] from a tile, closing the shade: a PendingIntent from Android 14 (the Intent form is refused there), an Intent before. */
@SuppressLint("StartActivityAndCollapseDeprecated")
@Suppress("DEPRECATION")
private fun TileService.openApp(action: String?) {
    val i = Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP).also { if (action != null) it.action = action }
    fun go() {
        if (Build.VERSION.SDK_INT >= 34) startActivityAndCollapse(PendingIntent.getActivity(this, 0, i, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT))
        else startActivityAndCollapse(i)
    }
    // on the lock screen: unlock first (the listen screen needs the phone's own screen, and the mic shouldn't start for someone who picked it up)
    if (isLocked) unlockAndRun { go() } else go()
}

/** Starts [RecogniseTrampoline] from a tile, closing the shade (a PendingIntent from Android 14); it starts the background listen and closes. */
@SuppressLint("StartActivityAndCollapseDeprecated")
@Suppress("DEPRECATION")
private fun TileService.listenInBackground() {
    val i = Intent(this, RecogniseTrampoline::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    fun go() {
        if (Build.VERSION.SDK_INT >= 34) startActivityAndCollapse(PendingIntent.getActivity(this, 7, i, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT))
        else startActivityAndCollapse(i)
    }
    if (isLocked) unlockAndRun { go() } else go()
}

/**
 * Quick Settings: "What's this song?" (owner, 6 Dec: "the top right swipe-down menu"; mockup Q1/Q2). One tap closes the shade and opens the listen
 * screen, which starts listening at once. Greyed with the reason when there is no FLACie Web to match against (the mockup's offline state).
 */
class RecogniseTile : TileService() {
    override fun onStartListening() {
        val t = qsTile ?: return
        val ok = RecogniseWeb.available(App.of(this).prefs)
        t.state = if (ok) Tile.STATE_INACTIVE else Tile.STATE_UNAVAILABLE
        t.label = "What's this song?"
        t.subtitle = if (ok) "Tap to listen" else "Needs FLACie Web"
        t.icon = Icon.createWithResource(this, R.drawable.ic_tile_recognise)
        t.updateTile()
    }

    override fun onClick() {
        if (!RecogniseWeb.available(App.of(this).prefs)) { openApp(null); return }
        qsTile?.let { it.state = Tile.STATE_ACTIVE; it.subtitle = "Listening…"; it.updateTile() }
        // listens in the background (RecogniseInBackground.kt): what's playing in another app keeps playing (owner, 6 Dec)
        listenInBackground()
    }
}

/**
 * Quick Settings: FLACie play/pause (mockup Q1/Q2): lit while playing, the song's name as its subtitle so it reads without opening anything. It
 * follows the player while the shade is open; with nothing queued a tap opens FLACie instead (nothing to play).
 */
class PlayTile : TileService() {
    private var unwatch: (() -> Unit)? = null

    private fun show() {
        val t = qsTile ?: return
        val p = App.of(this).player
        val song = p.current
        val playing = p.wantsToPlay
        t.label = "FLACie"
        t.state = if (playing) Tile.STATE_ACTIVE else Tile.STATE_INACTIVE
        t.subtitle = when {
            song == null -> "Nothing queued · tap to open"
            playing -> song.title
            else -> "Paused · ${song.title}"
        }
        t.icon = Icon.createWithResource(this, if (playing) R.drawable.ic_tile_pause else R.drawable.ic_tile_play)
        t.stateDescription = if (playing) "Playing" else "Paused"
        t.updateTile()
    }

    override fun onStartListening() {
        show()
        // the player's changes (a new song, play, pause) reach the tile while the shade is showing it
        unwatch?.invoke()
        unwatch = App.of(this).player.observe { show() }
    }

    override fun onStopListening() { unwatch?.invoke(); unwatch = null }

    override fun onClick() {
        val p = App.of(this).player
        if (!p.hasQueue) { openApp(null); return }
        p.toggle()
        show()
    }
}
