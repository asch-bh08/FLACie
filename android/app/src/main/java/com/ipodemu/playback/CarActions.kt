package com.ipodemu.playback

import androidx.media3.common.Player
import com.ipodemu.library.LyricLine

/**
 * The car side of the media session, pure and unit-tested ([PlaybackService] and [SessionPlayer] apply it). Android Auto draws the screen itself; an app chooses only
 * its custom buttons (which, in what order), the places it reserves for skip, the browse tree and the song's text.
 */
object CarActions {
    enum class Id { TALK, FAVORITE, SHUFFLE, DJ, REPEAT, SPEED, RADIO, NEXT_STATION, SAVE_STATION }

    /** At most this many custom buttons: the car shows the first few on its bar and the rest under its "more" button. */
    const val MAX = 6

    /**
     * The custom buttons in order, the most used first (owner, 26 Nov: "…"). In the car with the DJ: the mic (next to the playback
     * controls), the heart, shuffle, Start radio from this song, DJ on/off and repeat. In the car without the DJ (no FLACie Web): the heart, shuffle, radio, repeat
     * and, for long items, speed. Without a car (the notification): repeat, heart, shuffle and speed for long items.
     * [live]: live radio plays, which can't be shuffled, repeated or sped up (the Now Playing bar's rule, queue 1c9): Next station and Save station instead,
     * and the mic in the car with the DJ (owner, 13 Dec, queue 1d0); the notification player gets Next station and Save station too (1d0: "…").
     */
    fun order(car: Boolean, carDj: Boolean, speedButton: Boolean, live: Boolean = false): List<Id> = when {
        live && car -> listOfNotNull(if (carDj) Id.TALK else null, Id.NEXT_STATION, Id.SAVE_STATION)
        live -> listOf(Id.NEXT_STATION, Id.SAVE_STATION)
        car && carDj -> listOf(Id.TALK, Id.FAVORITE, Id.SHUFFLE, Id.RADIO, Id.DJ, Id.REPEAT)
        car -> listOfNotNull(Id.FAVORITE, Id.SHUFFLE, Id.RADIO, Id.REPEAT, if (speedButton) Id.SPEED else null)
        else -> listOfNotNull(Id.REPEAT, Id.FAVORITE, Id.SHUFFLE, if (speedButton) Id.SPEED else null)
    }.take(MAX)

    // What a song's row in the car's lists can do without playing it now (the car's own "custom browse actions": at the end of the row or under its ⋮; cars that
    // know them only). Handled by PlaybackService, as the phone's own Play next and Add to queue.
    const val PLAY_NEXT = "com.ipodemu.PLAY_NEXT"; const val ADD_TO_QUEUE = "com.ipodemu.ADD_TO_QUEUE"
    /** On songs only: a station, a folder or a button has nothing to put in the queue. */
    fun rowActions(mediaId: String): List<String> = if (mediaId.startsWith("s:")) listOf(PLAY_NEXT, ADD_TO_QUEUE) else emptyList()
    fun rowActionName(action: String) = if (action == PLAY_NEXT) "Play next" else "Add to queue"
    /** What the car says when it is done, or could not be. */
    fun rowActionSaid(action: String, title: String?): String = if (title == null) "That song isn't there any more" else if (action == PLAY_NEXT) "Plays next: $title" else "Added to the queue: $title"

    const val RADIO_NAME = "Start radio from this song"
    const val NEXT_STATION_NAME = "Next station"
    fun saveStationName(saved: Boolean) = if (saved) "Station saved" else "Save station"

    /** What a controller may do: everything, but no seeking inside live radio (a stream has no length, so the car draws no seek bar it can't use). */
    fun commands(live: Boolean): List<Int> = listOf(
        Player.COMMAND_PLAY_PAUSE, Player.COMMAND_PREPARE, Player.COMMAND_STOP, Player.COMMAND_SEEK_TO_DEFAULT_POSITION, Player.COMMAND_SEEK_IN_CURRENT_MEDIA_ITEM,
        Player.COMMAND_SEEK_TO_PREVIOUS, Player.COMMAND_SEEK_TO_PREVIOUS_MEDIA_ITEM, Player.COMMAND_SEEK_TO_NEXT, Player.COMMAND_SEEK_TO_NEXT_MEDIA_ITEM, Player.COMMAND_SEEK_TO_MEDIA_ITEM,
        Player.COMMAND_SET_REPEAT_MODE, Player.COMMAND_SET_SHUFFLE_MODE, Player.COMMAND_SET_SPEED_AND_PITCH, Player.COMMAND_GET_CURRENT_MEDIA_ITEM, Player.COMMAND_GET_TIMELINE,
        Player.COMMAND_GET_METADATA, Player.COMMAND_SET_MEDIA_ITEM, Player.COMMAND_CHANGE_MEDIA_ITEMS,
    ).filter { !live || it != Player.COMMAND_SEEK_IN_CURRENT_MEDIA_ITEM }

    // the names say the state (the car reads them out and shows them on a long press), the icons change with it
    fun shuffleName(on: Boolean) = if (on) "Shuffle: on" else "Shuffle: off"
    fun repeatName(setting: Int) = "Repeat: " + when (setting) { RepeatCycle.ALL -> "all"; RepeatCycle.ONE -> "one"; else -> "off" }
    fun favouriteName(on: Boolean) = if (on) "Liked: on" else "Liked: off"
    /** What the car says when the heart is pressed with nothing playing (Liked songs, owner 17 Dec, 2b7). */
    const val nothingToLike = "Nothing playing to like"
    fun djName(on: Boolean) = if (on) "DJ: on" else "DJ: off"
    fun shuffleIcon(on: Boolean) = if (on) "ic_car_shuffle_on" else "ic_car_shuffle_off"
    fun repeatIcon(setting: Int) = when (setting) { RepeatCycle.ALL -> "ic_car_repeat"; RepeatCycle.ONE -> "ic_car_repeat_one"; else -> "ic_car_repeat_off" }
    fun favouriteIcon(on: Boolean) = if (on) "ic_car_heart_on" else "ic_car_heart"
    fun djIcon(on: Boolean) = if (on) "ic_car_dj_on" else "ic_car_dj_off"

    /** Android Auto's "always reserve space" extras: with them the skip previous and next slots stay where they are even when a song can't skip. */
    val SLOT_RESERVATION_KEYS = listOf(
        "android.media.playback.ALWAYS_RESERVE_SPACE_FOR.ACTION_SKIP_TO_PREVIOUS",
        "android.media.playback.ALWAYS_RESERVE_SPACE_FOR.ACTION_SKIP_TO_NEXT",
    )

    /** The DJ's caption changes the artist line at most this often. */
    const val CAPTION_GAP_MS = 2_000L

    /**
     * Lets a changing line (the DJ's caption) through at most once per gap. [show] says what to display now; when it holds back a change, [waitMs] says how
     * long until it is allowed, so the caller asks again then.
     */
    class Gate(private val gapMs: Long = CAPTION_GAP_MS) {
        private var shown: String? = null
        private var changedAt = Long.MIN_VALUE / 2

        fun show(want: String?, now: Long): String? {
            if (want != shown && now - changedAt >= gapMs) { shown = want; changedAt = now }
            return shown
        }

        /** 0 when [want] is on show; else how long until the gate lets it through. */
        fun waitMs(want: String?, now: Long): Long = if (want == shown) 0L else (changedAt + gapMs - now).coerceAtLeast(1L)

        fun reset() { shown = null; changedAt = Long.MIN_VALUE / 2 }
    }

    /** The line that replaces the artist: the DJ's caption while it talks, else (when "Lyrics in the car" is on) the song's current lyric line, else null (the artist stays). */
    fun artistLine(caption: String?, lyric: String?, lyricsInCar: Boolean): String? =
        caption?.takeIf { it.isNotBlank() } ?: lyric?.takeIf { lyricsInCar && it.isNotBlank() }

    /** The synced lyric line at [posMs] (the same quarter-second lead the lyrics page uses), or null before the first line or for plain lyrics. */
    fun lyricAt(lines: List<LyricLine>, synced: Boolean, posMs: Long): String? {
        if (!synced) return null
        val i = lines.indexOfLast { it.timeMs <= posMs + 250 }
        return if (i < 0) null else lines[i].text.trim()
    }

    /** How long until the next lyric line is due ([speed]-adjusted), or null when there is none. */
    fun untilNextLine(lines: List<LyricLine>, synced: Boolean, posMs: Long, speed: Float = 1f): Long? {
        if (!synced) return null
        val next = lines.firstOrNull { it.timeMs > posMs + 250 } ?: return null
        return (((next.timeMs - 250 - posMs) / speed.coerceAtLeast(0.1f)).toLong()).coerceAtLeast(50L)
    }
}
