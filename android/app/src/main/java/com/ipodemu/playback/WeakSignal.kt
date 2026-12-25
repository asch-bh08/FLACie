package com.ipodemu.playback

/**
 * Where a song in the queue is played from, with no player in it (so it can be tested; [PlayerController.item] applies it).
 * A song kept on the phone always plays from its file: no signal needed, no data used. A streamed song is the original file, read straight through
 * (with a big buffer and the disk cache behind it), never Jellyfin's live conversion just because the signal is weak: that conversion (HLS, made
 * on the fly in short pieces) lost bits of songs on a weak signal in the car, "real slim ... please stand up" (owner, 30 Oct; docs/playback-audit-2026-10-30.md).
 * The conversion is kept only where it is needed: a format this phone cannot decode, or "Data saver" chosen in Settings by the person.
 */
object PlaySource {
    enum class From {
        /** FLACie Web's own Apple Lossless decoder (a phone with no ALAC decoder). */
        OWN_ALAC,
        /** The downloaded file on the phone. */
        LOCAL,
        /** Jellyfin's conversion (HLS). */
        HLS,
        /** Jellyfin's Opus 128k conversion, picked between songs when the measured line is weak ([StreamQuality]). */
        OPUS,
        /** The original file from the server (or the NAS, or the phone's own music). */
        STREAM,
    }

    /** [weakOpus]: the line is weak and Streaming quality is Automatic ([StreamQuality.opusNow]); [opusPossible]: Jellyfin can make the Opus copy. A copy on the phone is never converted. */
    /** [bankedOpus]: the line is weak or gone, the song's small copy was banked ahead whole ([AheadPlan]) and its original was not: it plays from the
     *  bank whatever Streaming quality says (it is on the phone; the original would need the line). */
    /** File kinds the phone's player has no reader for: these are played through the server's conversion. AIFF, DSD and Musepack were missing
     *  and went silent; the decode-error fallback never sees them, as the file is turned down before any decoder (24 Dec, 3s4). */
    private val UNREADABLE = setOf("wma", "asf", "ape", "wv", "tta", "aif", "aiff", "aifc", "dsf", "dff", "mpc")
    fun cannotRead(path: String): Boolean = path.substringAfterLast('.', "").lowercase() in UNREADABLE
    fun choose(ownAlac: Boolean, local: Boolean, needsTranscode: Boolean, dataSaverPinned: Boolean, hlsPossible: Boolean, weakOpus: Boolean = false, opusPossible: Boolean = false, bankedOpus: Boolean = false): From = when {
        ownAlac -> From.OWN_ALAC
        // a copy on the phone is no use when the phone can't decode it
        needsTranscode && hlsPossible -> From.HLS
        local -> From.LOCAL
        bankedOpus && opusPossible -> From.OPUS
        dataSaverPinned && hlsPossible -> From.HLS
        weakOpus && opusPossible -> From.OPUS
        else -> From.STREAM
    }

    /** A download finished: a queued song still set to stream switches to the file, unless it is the one playing (it keeps what it has buffered; switching
     *  it would throw that away and start it again). */
    fun swapToLocal(isPlaying: Boolean, itemIsLocal: Boolean, now: From): Boolean = !isPlaying && !itemIsLocal && now == From.LOCAL
}

/**
 * How long a lost signal is waited out. In the car a dead zone of a minute or two is normal: the player must pause and carry on from exactly where it
 * stopped, never give up on the song or move to the next one. Two layers: the loader retries a failed read itself ([loaderDelayMs], [LOADER_RETRIES];
 * the audio already buffered keeps playing meanwhile), and once it does report an error the player prepares again from the same position
 * ([playerRetryDelayMs]). A server that says the song is not there ([hopeless]) is not waited for.
 */
object NetPatience {
    /** Failed reads in a row before the loader reports an error. With [loaderDelayMs] that is well over two minutes of no signal at all. */
    const val LOADER_RETRIES = 32
    /** Times the player prepares the song again (from where it stopped) after an error before it gives up and says so. */
    const val PLAYER_RETRIES = 12

    /** 300 ms after the first failure (a passing error, a 503 from a busy Jellyfin, should cost a moment, not a second of silence at the start of a song:
     *  owner, 25 Nov, songs "…"), then 2 s, 3 s ... never more than 5 s: a returning signal is used within seconds. */
    fun loaderDelayMs(errorCount: Int): Long = if (errorCount <= 1) 300L else (errorCount * 1_000L).coerceAtMost(5_000L)

    /** An answer that no amount of waiting changes: not allowed, not there, gone, a range past the end. */
    fun hopeless(httpCode: Int): Boolean = httpCode in setOf(401, 403, 404, 410, 416)

    /** After giving up on a song: one the server says isn't there is skipped, so the queue goes on (in the car the message on the phone went unseen and the
     *  music just stopped); after a lost signal the player waits where it is, since every next song would fail the same way. */
    fun skipsWhenGivingUp(hopeless: Boolean, hasNext: Boolean): Boolean = hopeless && hasNext

    /** The wait before preparing again after error number [attempt] (1, 2, 4, 8, 15, then 30 s), or null to give up. A [hopeless] error gets one more
     *  try (the server may have been restarting). */
    fun playerRetryDelayMs(attempt: Int, hopeless: Boolean): Long? = when {
        attempt < 1 -> 1_000L
        hopeless -> if (attempt <= 1) 2_000L else null
        attempt > PLAYER_RETRIES -> null
        attempt <= 4 -> 1_000L shl (attempt - 1)
        attempt == 5 -> 15_000L
        else -> 30_000L
    }
}

/**
 * The server is away (it restarts), which is not a dead zone: the line is there and says so at once, refused or "bad gateway". A song that has been silent for
 * [HOLD_MS] because of it is paused where it is, and one press on Play goes on: FLACie never starts playing by itself when the server is back (4j6, 24 Dec).
 * A shorter gap, and a dead zone in the car ([NetPatience]), still carry on by themselves.
 */
object ServerAway {
    const val HOLD_MS = 10_000L
    /** However it came (a tunnel, a server that takes the call and says nothing, a station that is gone): after this much silence the music waits for Play too,
     *  or it would start by itself hours later, on the first Wi-Fi (25 Dec). A dead zone in the car is a minute or two. */
    const val LONG_MS = 180_000L
    const val SAYS = "The server is away for a moment. Press play to go on."
    const val SAYS_LONG = "No connection for a while. Press play to go on."
    /** Such a note stays until Play is pressed or it is tapped away: it alone says why it is quiet, and it was gone in 2.5 s, before anybody had looked (25 Dec). */
    fun isSaid(text: String?): Boolean = text == SAYS || text == SAYS_LONG

    /** [online]: the phone has a network. Android's own http says only "Failed to connect to /10.0.2.2:8297", without why (it drops the reason): with a
     *  network that is a server that turned it away, a dead zone times out instead (the walk of 24 Dec: it was never seen as away). */
    fun says(e: Throwable?, httpCode: Int, online: Boolean = true): Boolean {
        if (httpCode in 502..504) return true
        // the line itself is gone, which only the inner cause tells ("Failed to connect to ..." stands around it)
        if (generateSequence(e) { it.cause }.take(8).any { "unreach" in it.message.orEmpty().lowercase() }) return false
        var c = e; var n = 0
        while (c != null && n++ < 8) {
            if (c is java.net.ConnectException && c.message.orEmpty().let { "ECONNREFUSED" in it || "refused" in it || (online && it.startsWith("Failed to connect to")) }) return true
            c = c.cause
        }
        return false
    }

    /** What the watch over a song stuck at its start may do while the server is away: nothing of fetching it afresh or going on to the next song, which
     *  is not there either (each also began the ten seconds again). A song that is on the phone may play. */
    fun act(act: StartWatch.Act, startedAtMs: Long, awayAtMs: Long): StartWatch.Act =
        if (awayAtMs >= startedAtMs && (act == StartWatch.Act.FRESH || act == StartWatch.Act.SKIP)) StartWatch.Act.WAIT else act

    /** The ten seconds start as soon as a song both loads and is meant to play, whichever of the two came first; a count that runs is kept. */
    fun countsFrom(loading: Boolean, wantsToPlay: Boolean, stalledAtMs: Long): Boolean = loading && wantsToPlay && stalledAtMs < 0

    /** [stalledAtMs]: when the sound stopped, -1 when it has not; [awayAtMs]: when the server last said it was away. */
    fun hold(stalledAtMs: Long, awayAtMs: Long, nowMs: Long, live: Boolean, wantsToPlay: Boolean): Boolean =
        wantsToPlay && stalledAtMs >= 0 && (nowMs - stalledAtMs >= LONG_MS || !live && nowMs - stalledAtMs >= HOLD_MS && awayAtMs >= stalledAtMs)
}

/**
 * What the lock screen, the car and a watch are told while the line is lost. The player stands in error then, idle, and a card for an idle player is taken
 * away: after a long outage there was nothing left to press Play on, and with the screen off the music lost its place in front (4j6, 25 Dec).
 * So: still loading while it means to play, paused where it is when it waits for Play.
 */
object LostLine {
    fun shown(empty: Boolean, state: Int, error: Boolean, playWhenReady: Boolean): Int = when {
        empty -> androidx.media3.common.Player.STATE_IDLE
        !error || state != androidx.media3.common.Player.STATE_IDLE -> state
        playWhenReady -> androidx.media3.common.Player.STATE_BUFFERING
        else -> androidx.media3.common.Player.STATE_READY
    }
}

/**
 * Play or Pause from the car, a headset, the lock screen or a watch. Between two tries to get a lost station or song back the player is in error, which the app
 * shows as "not playing" while it is still meant to play: a Pause pressed then was dropped, and the sound started by itself when the line was back (4j6, 25 Dec).
 */
object RemotePress {
    enum class Do { TOGGLE, PAUSE, NOTHING }

    /** [wantsToPlay]: what the app's own button shows; [playWhenReady]: whether the player would start as soon as it can. */
    fun of(play: Boolean, wantsToPlay: Boolean, playWhenReady: Boolean): Do = when {
        play != wantsToPlay -> Do.TOGGLE
        !play && playWhenReady -> Do.PAUSE
        else -> Do.NOTHING
    }
}

/**
 * The songs fetched ahead into the disk cache, so a dead zone is covered by audio already on the phone. The player itself reads ahead through the same
 * cache as soon as the playing song is in (up to ten minutes), so the fetcher only starts when the player has stopped loading for now: it never takes
 * the line from the song that is playing. Any connection, mobile data too (two songs ahead, three on Wi-Fi), unless the person chose "Data saver".
 */
object PrefetchPlan {
    fun count(dataSaverPinned: Boolean, metered: Boolean, playerLoading: Boolean): Int = when {
        dataSaverPinned || playerLoading -> 0
        metered -> 2
        else -> 3
    }

    /** How many of the next songs get just their start fetched ([HEAD_BYTES]) while the playing one is still loading: a skip or a tap on the next song then
     *  starts at once instead of from the network. Only once the playing song has [HEAD_AFTER_MS] in hand, so it never starves for them. */
    fun heads(dataSaverPinned: Boolean, playerLoading: Boolean, bufferedAheadMs: Long): Int =
        if (dataSaverPinned || !playerLoading || bufferedAheadMs < HEAD_AFTER_MS) 0 else 2
    /** About 6 s of a lossless song, 30 s of a 320 kbps one: enough to start playing while the rest comes. */
    const val HEAD_BYTES = 768L * 1024
    const val HEAD_AFTER_MS = 15_000L

    /** The first [n] of the upcoming songs' real addresses that are worth caching (not a downloaded file, not a conversion's one-off pieces). */
    fun targets(upcoming: List<String>, n: Int, cacheable: (String) -> Boolean): List<String> = if (n <= 0) emptyList() else upcoming.filter(cacheable).take(n)

    /** The download queue (songs kept offline) holds back while a streamed song is coming in: on a weak signal the two shared the line and the music
     *  stalled. [networkNearby]: the playing song or the next one is streamed. */
    fun streamNeedsLine(loading: Boolean, wantsToPlay: Boolean, networkNearby: Boolean): Boolean = loading && wantsToPlay && networkNearby
}

/**
 * A song that never gets going: loading at its very start for [FRESH_MS] with signal is fetched again fresh (not from its downloaded file or the saved start of
 * it), and one still loading at [SKIP_MS] is skipped, so the queue goes on. With no signal it waits (every song would fail the same way). Pure, unit-tested.
 * (Owner, 2 Nov: Wild Ones stayed silent and loading for ever, every time, while the file played fine on the server.)
 */
object StartWatch {
    const val FRESH_MS = 12_000L
    const val SKIP_MS = 30_000L
    /** With no signal, how long a song may sit loading before a song on the phone further down the queue plays instead. */
    const val LOCAL_OFFLINE_MS = 6_000L
    /** With a signal too weak to start the song (fetched fresh already), how long before a song on the phone plays instead. */
    const val LOCAL_WEAK_MS = 20_000L
    /** With no signal and nothing on the phone to play, when the person is told it is waiting (once): a spinner alone looked endless. */
    const val SAY_MS = 15_000L
    /** LOCAL: play the next song kept on the phone (owner, 3 Dec, in the car: "…"); SAY: tell the person it waits for signal. */
    enum class Act { WAIT, FRESH, SKIP, LOCAL, SAY }

    /** [loadingMs]: how long this song has been loading at its start; [freshTried]: it was fetched fresh already; [localAhead]: a song later in the
     *  queue plays from the phone; [said]: the person was told already. */
    fun act(loadingMs: Long, online: Boolean, freshTried: Boolean, hasNext: Boolean, localAhead: Boolean = false, said: Boolean = false): Act = when {
        !online && localAhead && loadingMs >= LOCAL_OFFLINE_MS -> Act.LOCAL
        !online && !said && loadingMs >= SAY_MS -> Act.SAY
        !online -> Act.WAIT
        freshTried && localAhead && loadingMs >= LOCAL_WEAK_MS -> Act.LOCAL
        !freshTried && loadingMs >= FRESH_MS -> Act.FRESH
        freshTried && loadingMs >= SKIP_MS && hasNext -> Act.SKIP
        else -> Act.WAIT
    }
}

/**
 * The stream's connection limits. A seek over Tailscale can take a few seconds to answer, so not the library's 8 s; but 15 s to connect and 20 s to
 * read held a dead connection in the car that long before the loader tried again (owner, 9 Dec: "…"). A failed
 * read costs a moment now: the loader retries it at once ([NetPatience.loaderDelayMs]) while what is buffered plays on.
 */
object StreamTimeouts {
    const val CONNECT_MS = 8_000
    const val READ_MS = 12_000
}
