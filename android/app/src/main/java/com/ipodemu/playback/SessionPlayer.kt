package com.ipodemu.playback

import android.os.Looper
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.PlaybackParameters
import androidx.media3.common.Player
import androidx.media3.common.SimpleBasePlayer
import androidx.media3.common.util.UnstableApi
import com.google.common.collect.ImmutableList
import com.google.common.util.concurrent.Futures
import com.google.common.util.concurrent.ListenableFuture
import com.ipodemu.Prefs
import com.ipodemu.library.Track

/**
 * What the system media session (Bluetooth head units, Android Auto, the lock screen and the quick-settings card) sees of the player: a mirror of [PlayerController] that
 * shows a WINDOW of the queue ([QueueWindow]: the song that plays, 20 before and 80 after, in play order) instead of all of it, and sends every command (play, pause, seek,
 * next, previous, a pick from "Up next", repeat, shuffle, speed, "play this" from a browse list) to the controller, so skip bursts, history and the rest behave as in the app.
 * With 10,000 songs in the queue, handing all of them to a Bluetooth head unit is what once ran the phone out of memory; 101 is plenty and the cover addresses point at the
 * app's content provider so other apps can read them.
 */
@UnstableApi
class SessionPlayer(
    private val c: PlayerController, private val prefs: Prefs, private val lyricsOf: (Track) -> com.ipodemu.library.Lyrics?,
    /** The car's line for the playing song when nothing else is shown: artist, format and source ([BrowseTree.songLine]). */
    private val labelOf: (Track) -> String? = { null },
) : RowPlayer(Looper.getMainLooper()) {
    /** Queue indices of the items last shown, in order (what a controller's item index means). */
    private var shown: List<Int> = emptyList()

    /** The queue's items as last built, by queue index: one is made again only when its song or its line changed (3r9: 101 were built anew on every step of the player). */
    private class Built(val from: MediaItem, val line: String?, val item: MediaItemData)
    private var built: Map<Int, Built> = emptyMap()

    private val handler = android.os.Handler(Looper.getMainLooper())
    /** The DJ's caption in the car's artist line changes at most every two seconds. */
    private val captionGate = CarActions.Gate()
    private val askAgain = Runnable { invalidateState() }

    init { c.observe { invalidateState() } }

    /**
     * The artist line the car shows for the playing song: the DJ's caption while it talks, else (with "Lyrics in the car") the current lyric line, else the artist.
     * Only while a car is connected. Asks to be drawn again when a held-back caption is due or the next lyric line is.
     */
    private fun artistFor(t: Track?): String? {
        handler.removeCallbacks(askAgain)
        if (c.carControllers <= 0) { captionGate.reset(); return null }
        // a spoken request's stage (Listening…, Heard: "…" · Working…, the answer) comes first and at once, not held back by the caption gate
        c.micLine?.let { return it }
        val now = android.os.SystemClock.elapsedRealtime()
        val caption = captionGate.show(c.djCaption, now)
        val wait = captionGate.waitMs(c.djCaption, now)
        var again = if (wait > 0) wait else null
        val lyrics = if (prefs.lyricsInCar && t != null) lyricsOf(t) else null
        val lyric = lyrics?.let { CarActions.lyricAt(it.lines, it.synced, c.positionMs) }
        if (lyrics != null && exoPlaying()) CarActions.untilNextLine(lyrics.lines, lyrics.synced, c.positionMs, c.heardSpeed)?.let { again = minOf(again ?: it, it) }
        again?.let { handler.postDelayed(askAgain, it) }
        // else the artist with what the file is and where it plays from (owner, 25 Nov: "…")
        // and, when the line is weak or gone, says so (owner, 9 Dec: "…")
        return CarActions.artistLine(caption, lyric, prefs.lyricsInCar) ?: t?.let { try { CarLabel.line(labelOf(it) ?: "", SignalText.short(c.signal()), null).ifEmpty { null } } catch (_: Exception) { null } }
    }
    private fun exoPlaying() = c.exo.isPlaying

    /** The cover of the song on air (the server's picture of it, else the catalog's), else the station's logo. */
    private fun liveArt(t: Track): android.net.Uri? {
        val on = c.onAir?.takeIf { c.onAirPath == t.path }
        on?.artUrl?.takeIf { it.isNotEmpty() }?.let { return CarArt.uri(it) }
        // a station with no logo: the radio mark, not the car's blank note
        return CarArt.uri(com.ipodemu.library.LiveRadio.display(t, on) { ti, ar -> c.ownCopy(ti, ar) }.artKey)
            ?: android.net.Uri.parse("android.resource://" + com.ipodemu.BuildConfig.APPLICATION_ID + "/drawable/ic_car_radio")
    }

    override fun getState(): State {
        val exo = c.exo
        val count = exo.mediaItemCount
        val cur = c.queueIndex
        val tl = exo.currentTimeline
        val shuffle = exo.shuffleModeEnabled
        shown = if (count == 0 || cur !in 0 until count) emptyList() else QueueWindow.indices(cur, count,
            next = { i -> tl.getNextWindowIndex(i, Player.REPEAT_MODE_OFF, shuffle).let { if (it == C.INDEX_UNSET) QueueWindow.NONE else it } },
            previous = { i -> tl.getPreviousWindowIndex(i, Player.REPEAT_MODE_OFF, shuffle).let { if (it == C.INDEX_UNSET) QueueWindow.NONE else it } })
        val before = built
        val now = HashMap<Int, Built>(shown.size * 2)
        val items = shown.map { real ->
            val mi = exo.getMediaItemAt(real)
            val t = mi.localConfiguration?.tag as? Track
            // covers as addresses other apps can read; the song's own length (the stream's is not known until it is open)
            // in the car, every song of the queue says what it is and where it plays from, not only the playing one (owner, 26 Nov: the queue in the car)
            // live radio (owner, 13 Dec, queue 1d0): the song on air with its cover and "Artist · Station" under it (the player has put them in the item's details),
            // a station not playing says its name; no length and no seeking. The car showed the FLACie logo and "…" before
            val live = t != null && com.ipodemu.library.LiveRadio.isLive(t)
            // the playing song's changing line (a lyric, the DJ, a note) goes over its row, not into it: see [says]
            val line = when {
                live && real == cur -> if (c.carControllers > 0) c.micLine else null
                live -> CarText.liveLine(null, com.ipodemu.library.LiveRadio.stationName(t!!))
                c.carControllers > 0 && t != null -> try { labelOf(t) } catch (_: Exception) { null }
                else -> null
            }
            // the song on air changes its cover without changing its item: that one is always made again
            val same = !(live && real == cur)
            if (same) before[real]?.takeIf { it.from === mi && it.line == line }?.let { now[real] = it; return@map if (real == cur) says(it.item, artistFor(t)) else it.item }
            val art = if (live && real == cur) liveArt(t!!) else CarArt.uri(t?.artKey)
            val md = mi.mediaMetadata.buildUpon().also { b -> art?.let { b.setArtworkUri(it) }; line?.let { b.setArtist(it) } }.build()
            MediaItemData.Builder(real.toString() + "|" + (t?.path ?: mi.mediaId)).setMediaItem(mi.buildUpon().setMediaMetadata(md).build()).setMediaMetadata(md)
                .setDurationUs(if (live) C.TIME_UNSET else ((t?.durationMs ?: 0L).takeIf { it > 0 } ?: 0L) * 1000L).setIsSeekable(!live).setIsDynamic(live)
                .also { if (live) it.setLiveConfiguration(MediaItem.LiveConfiguration.UNSET) }.build()
                .also { if (same) now[real] = Built(mi, line, it) }
                .let { if (same && real == cur) says(it, artistFor(t)) else it }
        }
        built = now
        val liveNow = c.current?.let(com.ipodemu.library.LiveRadio::isLive) == true
        val playing = exo.isPlaying
        val pos = c.positionMs
        val b = State.Builder()
            .setAvailableCommands(if (liveNow) LIVE_COMMANDS else COMMANDS)
            .setPlayWhenReady(exo.playWhenReady, Player.PLAY_WHEN_READY_CHANGE_REASON_USER_REQUEST)
            .setPlaybackState(if (items.isEmpty()) Player.STATE_IDLE else exo.playbackState)
            .setPlayerError(exo.playerError)
            .setRepeatMode(RepeatCycle.toPlayer(prefs.repeat))
            .setShuffleModeEnabled(prefs.shuffle)
            .setPlaybackParameters(PlaybackParameters(c.heardSpeed, 1f))
            .setPlaylist(ImmutableList.copyOf(items))
            // the queue's heading in the car
            .setPlaylistMetadata(QUEUE_TITLE)
        if (items.isNotEmpty()) {
            b.setCurrentMediaItemIndex(QueueWindow.positionOf(shown, cur).coerceAtLeast(0))
            b.setContentPositionMs(if (playing) PositionSupplier.getExtrapolating(pos, c.heardSpeed) else PositionSupplier.getConstant(pos))
            b.setTotalBufferedDurationMs(PositionSupplier.getConstant((exo.totalBufferedDuration).coerceAtLeast(0L)))
        }
        return b.build()
    }

    private val done: ListenableFuture<*> get() = Futures.immediateVoidFuture()

    override fun handleSetPlayWhenReady(playWhenReady: Boolean): ListenableFuture<*> {
        if (playWhenReady && c.pickTakesPlay()) return done   // the pick just made starts by itself; this would start the old queue before it
        when (RemotePress.of(playWhenReady, c.wantsToPlay, c.exo.playWhenReady)) {
            RemotePress.Do.TOGGLE -> c.toggle()
            RemotePress.Do.PAUSE -> c.pause()
            RemotePress.Do.NOTHING -> Unit
        }
        return done
    }

    override fun handlePrepare(): ListenableFuture<*> = done
    override fun handleStop(): ListenableFuture<*> { c.exo.pause(); return done }

    override fun handleSeek(mediaItemIndex: Int, positionMs: Long, seekCommand: Int): ListenableFuture<*> {
        when (seekCommand) {
            Player.COMMAND_SEEK_TO_NEXT, Player.COMMAND_SEEK_TO_NEXT_MEDIA_ITEM -> c.next()
            Player.COMMAND_SEEK_TO_PREVIOUS, Player.COMMAND_SEEK_TO_PREVIOUS_MEDIA_ITEM -> c.prev()
            else -> {
                val real = shown.getOrNull(mediaItemIndex)
                val at = if (positionMs == C.TIME_UNSET) 0L else positionMs.coerceAtLeast(0L)
                if (real == null) return done
                if (real == c.queueIndex) c.seekTo(at) else { c.skipTo(real); if (at > 0L) c.seekTo(at) }
            }
        }
        return done
    }

    override fun handleSetRepeatMode(repeatMode: Int): ListenableFuture<*> {
        prefs.repeat = RepeatCycle.fromPlayer(repeatMode)
        c.applyModes(); return done
    }

    override fun handleSetShuffleModeEnabled(shuffleModeEnabled: Boolean): ListenableFuture<*> { prefs.shuffle = shuffleModeEnabled; c.applyModes(); return done }
    override fun handleSetPlaybackParameters(playbackParameters: PlaybackParameters): ListenableFuture<*> { c.setSpeed(playbackParameters.speed); return done }

    /** "Play this" from a browse list or by voice: the controller queues the list it came from. */
    // finished only once the queue is in the player: until then Media3 keeps showing the controller what it asked for, and the state it is sent next is the new
    // queue (said "done" at once, the car was sent the old queue and then the new one, and a Media3 controller crashed merging them; 25 s at most)
    override fun handleSetMediaItems(mediaItems: List<MediaItem>, startIndex: Int, startPositionMs: Long): ListenableFuture<*> {
        val f = com.google.common.util.concurrent.SettableFuture.create<Any?>()
        val over = turns.take { f.set(null) }
        val give = Runnable { over() }
        handler.postDelayed(give, 25_000L)
        c.playBrowse(mediaItems) { handler.removeCallbacks(give); over() }
        return f
    }
    private val turns = CarTurns { finish -> handler.post { finish() } }

    companion object {
        private val QUEUE_TITLE: androidx.media3.common.MediaMetadata = androidx.media3.common.MediaMetadata.Builder().setTitle("Up next").build()
        private val COMMANDS: Player.Commands = Player.Commands.Builder().addAll(*CarActions.commands(live = false).toIntArray()).build()
        /** Live radio: the same, without seeking inside the stream. */
        private val LIVE_COMMANDS: Player.Commands = Player.Commands.Builder().addAll(*CarActions.commands(live = true).toIntArray()).build()
    }
}

/** The rows of the car's queue, apart from the line the player shows for the one playing. */
@UnstableApi
abstract class RowPlayer(looper: Looper) : SimpleBasePlayer(looper) {
    /**
     * [row] with [line] in place of the artist on the player's screen, its item in the queue left as it is. A line written into the item made the whole queue a
     * new one: up to 101 songs were sent to the car again at every line of the lyrics and every word from the DJ (3r9).
     */
    protected fun says(row: MediaItemData, line: String?): MediaItemData =
        if (line == null) row else row.buildUpon().setMediaMetadata((row.mediaMetadata ?: row.mediaItem.mediaMetadata).buildUpon().setArtist(line).build()).build()
}
