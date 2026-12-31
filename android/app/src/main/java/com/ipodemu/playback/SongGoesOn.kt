package com.ipodemu.playback

import android.content.Context
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import androidx.annotation.OptIn
import androidx.media3.common.AudioAttributes
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.source.MediaSource
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.sin

/**
 * Who is heard while a station is come back to after its adverts (4t6, as the web's bridgeCarry): the song alone until the station's sound has really moved on, then the one
 * fades into the other, so there is no silence between them and never two sounds at full level. Pure, unit-tested.
 */
class Handover {
    var song = 1f; private set
    var station = 0f; private set
    private var at = -1L
    private var moved = 0
    private var from = -1L

    /** A look at the station: [heard] when it plays, [pos] its place in ms. True once the song is not needed any more. */
    fun look(now: Long, heard: Boolean, pos: Long): Boolean {
        if (from < 0) {
            if (!heard || at >= 0 && pos < at) { at = -1L; moved = 0; return false }
            if (at in 0 until pos) moved++
            at = pos
            if (moved < 2) return false
            from = now
        }
        val k = ((now - from) / FADE_MS.toFloat()).coerceIn(0f, 1f)
        song = if (k >= 1f) 0f else cos(k * PI / 2).toFloat(); station = if (k >= 1f) 1f else sin(k * PI / 2).toFloat()
        return k >= 1f
    }

    companion object { const val FADE_MS = 400L }
}

/**
 * The song over the adverts, in a second player, for the seconds the station needs to be heard again. Any seek of [main] throws away what it had read of a station, so
 * the station can't be made ready behind the song: it is asked for at the switch, and the switch itself was the silence.
 */
@OptIn(UnstableApi::class)
class SongGoesOn(private val ctx: Context, private val main: ExoPlayer, private val sources: () -> MediaSource.Factory, /** How loud the song is now, 0 to 1. */ private val level: () -> Float, private val changed: () -> Unit) {
    private val handler = Handler(Looper.getMainLooper())
    private var player: ExoPlayer? = null
    private var hand: Handover? = null
    private var stationId = ""
    /** The station's share of the volume. */
    val station: Float get() = hand?.station ?: 1f
    /** Being made ready, or ready and not yet heard. */
    val waiting: Boolean get() = player != null && hand == null

    /** Plays along with [main] on [item], unheard; [then] says whether it is there (within four seconds). */
    fun ready(item: MediaItem, then: (Boolean) -> Unit) {
        drop()
        var told = false; var lined = false
        val p = ExoPlayer.Builder(ctx).setMediaSourceFactory(sources())
            // no audio focus of its own: asking for it would make the music player, which holds it, pause
            .setAudioAttributes(AudioAttributes.Builder().setUsage(C.USAGE_MEDIA).setContentType(C.AUDIO_CONTENT_TYPE_MUSIC).build(), false).build()
        player = p
        fun tell(ok: Boolean) { if (told) return; told = true; if (!ok && player === p) drop(); then(ok) }
        p.addListener(object : Player.Listener {
            override fun onPlaybackStateChanged(state: Int) {
                if (state != Player.STATE_READY || told || player !== p) return
                // (the start took a moment: once more, now that its sound is at hand)
                if (!lined && abs(p.currentPosition - main.currentPosition) > 80) { lined = true; p.seekTo(main.currentPosition + 60) } else tell(true)
            }
            override fun onPlayerError(error: PlaybackException) { if (!told) tell(false) else if (player === p) drop() }
        })
        p.volume = 0f; p.repeatMode = Player.REPEAT_MODE_ONE   // (again from its start: a station that stays away leaves no silence either)
        p.setMediaItem(item, main.currentPosition + 100); p.playWhenReady = true; p.prepare()
        handler.postDelayed({ tell(false) }, READY_MS)
    }

    /** [main] has just been given the station: the song is heard from here on. */
    fun carry(stationId: String) { if (player == null || hand != null) return; this.stationId = stationId; hand = Handover(); handler.removeCallbacks(tick); tick.run() }

    private val tick = object : Runnable {
        override fun run() {
            val p = player ?: return; val h = hand ?: return
            // paused, or something else chosen: that is what is heard
            if (!main.playWhenReady || main.currentMediaItem?.mediaId != stationId) { drop(); return }
            // a call or another app's sound holds both back
            p.playWhenReady = main.playbackSuppressionReason == Player.PLAYBACK_SUPPRESSION_REASON_NONE
            if (h.look(SystemClock.elapsedRealtime(), main.isPlaying, main.currentPosition)) { drop(); return }
            p.volume = level() * h.song; changed()
            handler.postDelayed(this, 40L)
        }
    }

    fun drop() {
        val p = player; val h = hand
        player = null; hand = null; handler.removeCallbacks(tick)
        p?.release()
        if (h != null) changed()
    }

    private companion object { const val READY_MS = 4_000L }
}
