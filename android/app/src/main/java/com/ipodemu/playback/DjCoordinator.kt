package com.ipodemu.playback

import com.ipodemu.library.Track
import org.json.JSONObject
import kotlin.math.abs
import kotlin.math.roundToLong

/** A song as the DJ needs it (`DjSong` in DjContracts.cs). The phone sends what it has; blank fields are never spoken. */
data class DjSong(
    val title: String, val artist: String, val album: String = "", val albumArtist: String = "", val year: Int = 0, val genre: String = "",
    val durationMs: Long = 0, val path: String = "", val jellyfinId: String? = null, val trackNo: Int = 0, val discNo: Int = 0,
) {
    fun toJson(): JSONObject = JSONObject().put("title", title).put("artist", artist).put("album", album).put("albumArtist", albumArtist).put("year", year)
        .put("genre", genre).put("durationMs", durationMs).put("path", path).put("jellyfinId", jellyfinId ?: JSONObject.NULL).put("trackNo", trackNo).put("discNo", discNo)

    companion object {
        private val jfId = Regex("/Audio/([0-9a-fA-F]{32})/")
        /** A Jellyfin song goes as its file's path on the server (what FLACie Web knows it by) and its Jellyfin id; anything else by the app's own path. */
        fun of(t: Track) = DjSong(t.title, t.artist, t.album, t.albumArtist, t.year, t.genre, t.durationMs, t.filePath.ifEmpty { t.path },
            jfId.find(t.path)?.groupValues?.get(1), t.trackNo, t.discNo)
    }
}

/**
 * The phone's side of the AI DJ, with no player in it (so it can be tested; PlayerController applies it). When a song starts, the player asks the server
 * about the song after it ([request], `POST /api/dj/next`); the answer is held as the cue for that song ([accept]), keyed by its path, and said only when
 * the player moves to that very song by itself ([changed] with [Change.AUTO]): a skip, a new queue or another song says nothing. (A queue started on shuffle from a
 * named playlist or album gets one line of its own for its first song: [queueStartRequest].) It also keeps the Now
 * Playing "DJ for this queue" switch ([queueDj], reset by every new queue) and remembers recent quick skips (the server stays quiet after one).
 */
class DjCoordinator {
    /** How the player got to a new song. */
    enum class Change { AUTO, SKIP, NEW_QUEUE, REPEAT }

    /** The Now Playing switch, for this queue only: null = untouched (the settings and the playlist decide). */
    var queueDj: Boolean? = null; private set

    /** The last two changes of song: true = a song was skipped within [QUICK_SKIP_MS] of hearing it. */
    private val recent = ArrayDeque<Boolean>()
    val skippedRecently: Boolean get() = recent.any { it }

    /** The cue waiting for the song with path [pendingPath]. */
    var pending: DjCue? = null; private set
    var pendingPath: String? = null; private set
    private var askedKey: String? = null
    private var ticket = 0

    /** Now Playing's DJ button: the opposite of what is in force now, for this queue. Any cue already fetched is dropped (it is asked again if on). */
    fun flip(effectiveNow: Boolean): Boolean { val on = !effectiveNow; queueDj = on; forget(); return on }

    /** Something new started (play, a hand-over, the queue of last time, Clear): the switch goes back to untouched and no cue is kept. */
    fun newQueue() { queueDj = null; forget() }

    /** Drops the cue and lets the next [ask] go out again (the DJ was switched, the settings changed). */
    fun forget() { pending = null; pendingPath = null; askedKey = null; ticket++ }

    /** Clear: everything goes, the skip memory too. */
    fun reset() { newQueue(); recent.clear() }

    /**
     * The player moved to the song with path [newPath]; for a skip, [leftAtMs] is how far into the song it left the skip came (-1 when not known).
     * Returns the cue to say now: only when the cue was fetched for this very song, and the player got there by itself, or by Next or a tap in Up next
     * while [talkAfterSkips] is on (as on the web). The cue is used up either way.
     */
    fun changed(change: Change, newPath: String?, leftAtMs: Long = -1L, talkAfterSkips: Boolean = false): DjCue? {
        when (change) {
            Change.AUTO -> remember(false)
            Change.SKIP -> remember(leftAtMs in 0 until QUICK_SKIP_MS)
            Change.NEW_QUEUE, Change.REPEAT -> {}
        }
        val cue = if ((change == Change.AUTO || (change == Change.SKIP && talkAfterSkips)) && newPath != null && newPath == pendingPath) pending else null
        pending = null; pendingPath = null; askedKey = null
        return cue
    }

    private fun remember(quickSkip: Boolean) { recent.addLast(quickSkip); while (recent.size > 2) recent.removeFirst() }

    /**
     * Whether to ask the server now. [key] says what would be asked (the next song, the one before it, where): asking again about the same thing is
     * pointless (the server gives the same answer). Returns the ticket to hand to [accept], or -1 when it was already asked. A different question drops
     * the cue of the old one (it was for a song that no longer comes next).
     */
    fun ask(key: String): Int {
        if (key == askedKey) return -1
        askedKey = key; pending = null; pendingPath = null
        return ++ticket
    }

    /** The server's answer to ask [ticket] about the song with path [nextPath]; null = nothing to say. Returns false for an answer that came too late. */
    fun accept(ticket: Int, nextPath: String, cue: DjCue?): Boolean {
        if (ticket != this.ticket) return false
        pending = cue; pendingPath = if (cue != null) nextPath else null
        return true
    }

    /** The body of `POST /api/dj/next` (camelCase of `DjRequest`): asked as [prev] starts, about [next]; so [prev] is expected to play out.
     *  [loved]: [next] is a favourite on this phone, sent as `"bond": "loved"` (a song never played is the server's to say, from the whole account). */
    fun request(surface: DjSurface, next: DjSong, prev: DjSong?, playlistId: String?, localHour: Int, weekday: Int, loved: Boolean = false): JSONObject =
        JSONObject().put("surface", surface.wire).put("next", next.toJson()).put("prev", prev?.toJson() ?: JSONObject.NULL)
            .put("prevPlayedOut", true).put("skippedRecently", skippedRecently).put("playlistId", playlistId?.takeIf { it.isNotEmpty() } ?: JSONObject.NULL)
            .put("queueDj", queueDj ?: JSONObject.NULL).put("localHour", localHour).put("weekday", weekday).put("why", JSONObject.NULL)
            .put("bond", if (loved) "loved" else "unknown")

    /** The body of `POST /api/dj/next` for a song reached by Next that nobody asked about ([next] is playing now): the song before did not play out.
     *  A song pressed in Up next is no skip (5a0): asked with [request], and no song before it. */
    fun skipRequest(surface: DjSurface, next: DjSong, prev: DjSong?, playlistId: String?, localHour: Int, weekday: Int, loved: Boolean = false): JSONObject =
        request(surface, next, prev, playlistId, localHour, weekday, loved).put("prevPlayedOut", false).put("skippedRecently", true)

    /**
     * The body of `POST /api/dj/next` for the first song of a queue that has just started from a playlist or album ([name]): "Shuffling Pop... starting with
     * Firework, Katy Perry" (owner, 30 Oct: nothing was said when shuffle was first pressed). There is no song before it, and starting a queue is no skip.
     * [shuffled]: it started on shuffle. The server follows the DJ switches, the playlist's switch ([playlistId]) and this queue's ([queueDj]) as for any line.
     */
    fun queueStartRequest(surface: DjSurface, first: DjSong, playlistId: String?, name: String, shuffled: Boolean, localHour: Int, weekday: Int, loved: Boolean = false): JSONObject =
        request(surface, first, null, playlistId, localHour, weekday, loved).put("skippedRecently", false)
            .put("queueStart", true).put("queueName", name.trim()).put("shuffled", shuffled)

    companion object {
        /** A new queue is announced when the listener started it from a named playlist or album ([name], [from] null: not a home shelf or a search), on shuffle
         *  ("Shuffling Pop") or in order ("Playing Pop"). Pressing shuffle later, in the middle of a queue, is not a new queue and says nothing. */
        fun announcesQueue(name: String?, from: String?): Boolean = from == null && !name.isNullOrBlank()
        /** What a new queue's first line names: the list ([announcesQueue]), "" for the song alone (a search or a home shelf, with First song on: owner,
         *  6 Nov, "… null for no line. */
        fun queueLine(name: String?, from: String?, firstSong: Boolean): String? = when {
            announcesQueue(name, from) -> name!!.trim()
            firstSong -> ""
            else -> null
        }
        /** The playing song's length for timing the ask: the player's, once it knows it (a file can be shorter than its tags say), else the tags'. */
        fun lengthMs(tagMs: Long, playerMs: Long): Long = playerMs.takeIf { it > 0L } ?: tagMs.coerceAtLeast(0L)
        /** How long a queue start's line may take to come (the model, then the clip); later the song is too far on and the DJ stays quiet. Longer than after a
         *  skip: the listener has just pressed play and is waiting for something. */
        const val QUEUE_WAIT_MS = 10_000L
        /** How long before a song's end the server is asked about the next one (writing the line and making its clip take a few seconds). */
        const val ASK_LEAD_MS = 30_000L
        /** How long from now to ask about the next song: in the playing song's last [ASK_LEAD_MS], so a song skipped before then costs nothing
         *  (the owner's DJ used its daily share on lines for songs that were skipped). 0 = now (near the end, a short song, or the length not known). */
        fun askInMs(durationMs: Long, positionMs: Long, speed: Float = 1f, leadMs: Long = ASK_LEAD_MS): Long {
            if (durationMs <= 0L) return 0L
            val left = durationMs - positionMs - leadMs
            return if (left <= 0L) 0L else (left / speed.coerceAtLeast(0.25f)).toLong()
        }
        /** How long a line asked for after a skip may take to come; later, the song has gone on too far and the DJ stays quiet (the web's DjSkipWait). */
        const val SKIP_WAIT_MS = 8_000L   // 3 s, then 5 s, were too short: Kokoro on the NAS takes up to 6.5 s for a clip and the DJ went quiet after skips (owner, 1 and 6 Nov)
        /** A song left within this long of starting counts as skipped. */
        const val QUICK_SKIP_MS = 10_000L
        /** .NET's DayOfWeek, which the server reads: 0 = Sunday ... 6 = Saturday. */
        fun weekday(d: java.time.DayOfWeek): Int = d.value % 7
    }
}

/**
 * The music's volume while the DJ speaks: down to [low] over [downMs], back to full over [upMs], straight lines. A change of direction halfway starts
 * from where the level is (no jump), and takes the share of the time that the distance left needs. Pure, unit-tested; the player ticks it.
 */
class DuckRamp(low: Float = LOW, private val downMs: Long = DOWN_MS, private val upMs: Long = UP_MS) {
    /** How loud the music stays under the DJ (the person's "Music under the DJ"); a change takes effect from the next duck. */
    var low: Float = low.coerceIn(0f, 1f)
        set(v) { field = v.coerceIn(0f, 1f) }
    private var from = 1f
    private var to = 1f
    private var startedAt = 0L
    private var span = 0L

    fun duck(now: Long) = go(low, now)
    fun release(now: Long) = go(1f, now)
    /** Full volume at once (the player stopped, nothing to ramp back from). */
    fun reset() { from = 1f; to = 1f; span = 0L }

    private fun go(target: Float, now: Long) {
        val cur = level(now)
        from = cur; to = target; startedAt = now
        // (the full ramp is from 1 down to [low]; with nothing to duck through, a step takes the full time)
        span = ((abs(target - cur) / (1f - low).coerceAtLeast(0.05f)).coerceAtMost(1f) * (if (target < cur) downMs else upMs)).roundToLong()
    }

    /** The multiplier for the music at time [now]: 1 = untouched. */
    fun level(now: Long): Float {
        if (span <= 0L || now >= startedAt + span) return to
        if (now <= startedAt) return from
        return from + (to - from) * ((now - startedAt).toFloat() / span)
    }

    /** The ramp has arrived (no more ticks needed). */
    fun settled(now: Long): Boolean = span <= 0L || now >= startedAt + span
    /** Heading down or held down. */
    val ducking: Boolean get() = to < 1f

    companion object {
        const val LOW = 0.3f
        const val DOWN_MS = 400L
        const val UP_MS = 600L
    }
}

/**
 * One line of the DJ's, from the song starting to the line ending, with the times that keep it from talking over the middle of a song or leaving the
 * music ducked (pure, unit-tested; [DjPlayer] has the players and the clock). A line must be sounding within [START_WITHIN_MS] of the song starting, or
 * it is dropped. A clip that fails before it is heard (the server could not make it after all: a 404) is said with the phone's own voice instead, when
 * the cue allows it ([DjCue.backup]) and the song is still in its first [BACKUP_WITHIN_MS]; the phone's voice must be sounding by then. Once heard, a
 * line that never reports its end is stopped anyway: a clip that stalls after [CLIP_MAX_MS], the phone's voice after its words take plus [SPEECH_SLACK_MS].
 */
class DjLine private constructor(val cue: DjCue, private val songAt: Long, phone: Boolean, stopAt: Long) {
    /** Said with the phone's voice (TextToSpeech), not the server's clip. */
    var phoneVoice = phone; private set
    /** It is sounding (the music is ducked from then). */
    var heard = false; private set
    /** When it is stopped if it has not started by then, or once heard, not ended (uptime ms). */
    var stopAt = stopAt; private set

    /** The clip failed at [now] before it was heard: true = the phone's voice says the line instead; false = the DJ stays quiet. */
    fun clipFailed(now: Long): Boolean {
        if (heard || phoneVoice || !canFallBack(cue, now - songAt)) return false
        phoneVoice = true; stopAt = songAt + BACKUP_WITHIN_MS
        return true
    }

    /** When its clip was set going (the cue sound first), or -1. */
    private var beginsAt = -1L

    enum class Late { PHONE, WAIT, GIVE_UP }
    /** Its time ran out at [now]. Not heard yet: a clip the server is still making (1.5-4.5 s after a skip) is waited for until [CLIP_WAIT_MS] into the
     *  song; then the phone's voice reads it when the cue allows that and the voice is awake ([phoneReady]: [PHONE]), else the clip is waited for until
     *  [SLOW_CLIP_MS] ([WAIT]). A clip set going (its swoosh has played) is given [START_WITHIN_MS] to sound. A line already heard, or past all that,
     *  stops ([GIVE_UP]). A line for the phone's voice alone is waited for until [CLIP_WAIT_MS] too: the first of a session wakes the engine, which
     *  takes longer than [START_WITHIN_MS]. */
    fun late(now: Long, phoneReady: Boolean = true): Late {
        if (!heard && phoneVoice && now - songAt < CLIP_WAIT_MS) { stopAt = songAt + CLIP_WAIT_MS; return Late.WAIT }
        if (heard || phoneVoice) return Late.GIVE_UP
        if (beginsAt >= 0 && now < beginsAt + START_WITHIN_MS) { stopAt = beginsAt + START_WITHIN_MS; return Late.WAIT }
        val into = now - songAt
        if (into < CLIP_WAIT_MS) { stopAt = songAt + CLIP_WAIT_MS; return Late.WAIT }
        if (phoneReady && clipFailed(now)) return Late.PHONE
        if (into < SLOW_CLIP_MS) { stopAt = songAt + SLOW_CLIP_MS; return Late.WAIT }
        return Late.GIVE_UP
    }

    /** The phone's voice may have to read this line (the cue allows it and nothing is heard yet): it is woken while the clip is still waited for. */
    val mayNeedPhone: Boolean get() = !heard && !phoneVoice && canFallBack(cue, 0L)

    /** The phone's voice woke up at [now], after the clip's own time was over: true = it reads the line now, once. Never when the clip was set going. */
    fun phoneAwake(now: Long): Boolean = beginsAt < 0 && now - songAt >= CLIP_WAIT_MS && clipFailed(now)

    /** Its clip is set going at [at] (the cue sound, then the voice). */
    fun begins(at: Long) { beginsAt = at; if (stopAt < at + START_WITHIN_MS) stopAt = at + START_WITHIN_MS }

    /** It is sounding from [now]. */
    fun heard(now: Long) { heard = true; stopAt = now + if (phoneVoice) speechMs(cue.text) else CLIP_MAX_MS }

    companion object {
        const val START_WITHIN_MS = 1_500L
        const val BACKUP_WITHIN_MS = 10_000L
        /** How long into the song a clip still being made is waited for before the phone's voice may stand in. */
        const val CLIP_WAIT_MS = 7_000L
        /** The latest a slow clip may still start when the phone's voice can't stand in. */
        const val SLOW_CLIP_MS = 10_000L
        const val CLIP_MAX_MS = 20_000L
        /** A clip that stalls once it is sounding (the new song loading over the same connection after a skip) is given this long to carry on before the
         *  line ends; it used to end at once, a second into the line (owner, 11 Nov). */
        const val DRY_GRACE_MS = 2_500L
        fun dryTooLong(drySince: Long, now: Long) = now - drySince >= DRY_GRACE_MS
        const val SPEECH_SLACK_MS = 3_000L
        /** How fast a line is read out, for its time limit (the server's estimate for the voice's cost too). */
        const val WORDS_PER_S = 2.6

        /**
         * The song [cue] was for started at [now]; [clipFailed] = its clip already failed while it was loaded ahead. Null = nothing to say (no clip and no
         * backup line). A failed clip is tried once more when the phone's voice may not say the line.
         */
        fun start(cue: DjCue, now: Long, clipFailed: Boolean): DjLine? = when {
            cue.clip != null && !(clipFailed && canFallBack(cue, 0L)) -> DjLine(cue, now, false, now + START_WITHIN_MS)
            cue.clip != null -> DjLine(cue, now, true, now + BACKUP_WITHIN_MS)
            cue.backup && cue.text.isNotBlank() -> DjLine(cue, now, true, now + START_WITHIN_MS)
            else -> null
        }

        private fun canFallBack(cue: DjCue, intoSongMs: Long) = cue.backup && cue.text.isNotBlank() && intoSongMs in 0 until BACKUP_WITHIN_MS

        /** The longest the phone's voice may take over [text]. */
        fun speechMs(text: String): Long = (text.split(' ', '\n', '\t').count { it.isNotEmpty() } / WORDS_PER_S * 1000).roundToLong() + SPEECH_SLACK_MS
    }
}

/**
 * Tells the listener's seeks from the player's own (the web's `selfSeek`). The player seeks by itself to put back a long item's place, to swap in the
 * data saver's stream and to retry after an error; those must not stop a line the DJ is saying. A seek of its own is marked ([self]) just before it is
 * made, and the report of it uses the mark up; a seek the listener makes clears a mark left over ([clear]), so it always counts. Pure, unit-tested.
 */
class SeekOrigin {
    private var mark = false
    fun self() { mark = true }
    fun clear() { mark = false }
    /** The player reports a seek inside the song: true when it was the listener's (a line being said stops). */
    fun seeked(): Boolean { val mine = mark; mark = false; return !mine }
}

/**
 * How early to ask the server for the next line (F17.2): the clip must be ready when the song ends, so the quiet before the DJ speaks stays under a second.
 * The lead is [DjCoordinator.ASK_LEAD_MS] at least, and three times the slowest of the last few answers when the server is slower than that
 * (a slow model or a weak signal), up to [MAX_LEAD_MS].
 */
class DjLead(private val clock: () -> Long = System::currentTimeMillis) {
    private val recent = ArrayDeque<Long>()

    /** When a request starts: hand the result to [answered] when its answer arrives. */
    fun asked(): Long = clock()

    fun answered(askedAt: Long) { recent.addLast((clock() - askedAt).coerceAtLeast(0L)); while (recent.size > 3) recent.removeFirst() }

    val leadMs: Long get() = ((recent.maxOrNull() ?: 0L) * 3).coerceIn(DjCoordinator.ASK_LEAD_MS, MAX_LEAD_MS)

    companion object { const val MAX_LEAD_MS = 60_000L }
}
