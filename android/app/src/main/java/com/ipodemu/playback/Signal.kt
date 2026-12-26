package com.ipodemu.playback

/**
 * How good the line is now, as the player sees it (owner, 9 Dec, in the car: "…"). OFFLINE only when there is no network at all, or a network that has passed nothing for a while and keeps failing; a network Android has
 * not validated, a recent failure or a slow measured line is WEAK, and still used. Before, "online" meant Android's VALIDATED mark alone, which drops
 * on a weak line, so the DJ and the voice requests went to their offline answers while a little data was still getting through.
 */
enum class SignalState { ONLINE, WEAK, OFFLINE }

/** The signal as last looked at ([now]) and as last told to the screens ([tell]). Kept apart, because anything may look: when a look was also what the next
 *  refresh compared with, the change was swallowed and the note under the song stayed as it was (the weak walk, 17 Dec). Pure, unit-tested. */
class SignalNews {
    @Volatile var now = SignalState.ONLINE
    @Volatile private var told = SignalState.ONLINE
    /** A look found a change nobody has been told of yet. */
    val untold: Boolean get() = now != told
    /** The state is [s]: what was told before when that is news, null when it isn't. */
    fun tell(s: SignalState): SignalState? { now = s; val was = told; told = s; return was.takeIf { it != s } }
}

/** Counts the line's failures and its last bytes ([clock]: elapsed ms). Thread-safe; pure apart from the clock, unit-tested. */
class SignalMeter(private val clock: () -> Long) {
    private val failures = ArrayDeque<Long>()
    @Volatile private var lastBytesAt = Long.MIN_VALUE / 2

    /** Why the line was last called weak or gone ("" on a good one), for the app's own log. */
    @Volatile var why = ""; private set
    private fun because(s: SignalState, reason: String): SignalState { why = reason; return s }

    /** A read, a connection or a request failed or timed out. */
    fun failed() { val now = clock(); synchronized(failures) { failures.addLast(now); trim(now) } }
    /** Bytes came in from the network. */
    fun bytes() { lastBytesAt = clock() }

    private fun trim(now: Long) { while (failures.isNotEmpty() && now - failures.first() > WINDOW_MS) failures.removeFirst() }
    private fun failuresSince(t: Long): Int = synchronized(failures) { failures.count { it > t } }
    private fun recentFailures(now: Long): Int = synchronized(failures) { trim(now); failures.size }

    /** [bps]: the measured line (bits per second), [measured]: enough has been downloaded for that to be a measurement, not the meter's guess.
     *  [bars]: the phone's mobile signal level 0-4 when it is on mobile data (-1: not known, or on Wi-Fi); [linkKbps]: the speed the network says its
     *  link has (0: not known). One bar or none, or a 2G-speed link, is weak before anything has failed (the next songs may be cached already). */
    fun state(hasNetwork: Boolean, validated: Boolean, bps: Long, measured: Boolean, bars: Int = -1, linkKbps: Int = 0, wifi: Boolean = false,
              vpn: Boolean = false): SignalState {
        val now = clock()
        val fails = recentFailures(now)
        // through a VPN (the owner's Tailscale) Android may leave the network unchecked and make up its link speed: bytes still flowing say more
        // (owner, 15 Dec, on Wi-Fi: "…")
        val checked = validated || (vpn && now - lastBytesAt < FLOWING_MS)
        // the player's speed estimate comes from small reads (covers, a song's first seconds) and runs low: on Wi-Fi only a really slow one is weak
        val slowBps = if (wifi) WIFI_SLOW_BPS else StreamQuality.LOW_BPS
        return when {
            !hasNetwork -> because(SignalState.OFFLINE, "no network")
            // only tries since the last bytes: with the song all in nothing is asked for, and older failures say nothing of the line now
            failuresSince(lastBytesAt) >= DEAD_FAILURES && now - lastBytesAt > DEAD_MS -> because(SignalState.OFFLINE, "nothing gets through")
            !checked -> because(SignalState.WEAK, "network not checked")
            fails > 0 -> because(SignalState.WEAK, "failed lately")
            measured && bps in 1 until slowBps -> because(SignalState.WEAK, "slow, ${bps / 1000} kbps")
            bars in 0..WEAK_BARS -> because(SignalState.WEAK, "$bars bars")
            !vpn && linkKbps in 1 until WEAK_LINK_KBPS -> because(SignalState.WEAK, "slow link, $linkKbps kbps")
            else -> because(SignalState.ONLINE, "")
        }
    }

    companion object {
        /** Whether a failed request to a server (FLACie Web's DJ) says the line is bad: the connection couldn't be made (no lookup, no route, the connect
         *  timed out). A refused connection, an HTTP error or a slow answer is the server, not the signal (the dj walk, 9 Dec: FLACie Web down on a good
         *  line was called a weak signal). The player's own stream errors count whatever they are ([PatientLoadErrorPolicy]). */
        fun lineFailure(e: Throwable?): Boolean {
            var c: Throwable? = e
            for (depth in 0 until 4) {
                val now = c ?: return false
                if (now is java.net.UnknownHostException || now is java.net.NoRouteToHostException) return true
                if (now is java.net.SocketTimeoutException) return (now.message ?: "").contains("connect", ignoreCase = true)
                c = now.cause
            }
            return false
        }

        /** Whether a player load error says the line is bad: a server's answer (404, 500: the file is missing, the server failed) is the server, not
         *  the signal; it was counted, and one missing file made a good Wi-Fi "weak" for a minute. */
        fun lineError(e: Throwable?): Boolean {
            var c: Throwable? = e
            for (depth in 0 until 4) {
                val now = c ?: return true
                if (now is androidx.media3.datasource.HttpDataSource.InvalidResponseCodeException) return false
                if (now is java.io.FileNotFoundException) return false
                c = now.cause
            }
            return true
        }

        /** Whether a playback error counts against the line. A live station that ends, refuses or answers badly is the station: three of those said "no signal"
         *  on a good line, and then no other station started either (25 Dec). For one only a connection that cannot be made at all counts. */
        fun counts(e: Throwable?, live: Boolean): Boolean = if (live) lineFailure(e) else lineError(e)

        /** Bytes within this long count as a line that works. */
        const val FLOWING_MS = 20_000L
        /** On Wi-Fi a measured line under this is weak (enough for the small copy to keep playing). */
        const val WIFI_SLOW_BPS = 400_000L
        /** A failure counts against the line for this long. */
        const val WINDOW_MS = 60_000L
        /** With this many failures and no bytes for [DEAD_MS], the network is there but passes nothing: offline. */
        const val DEAD_FAILURES = 3
        const val DEAD_MS = 30_000L
        /** Mobile signal at this level or under (Android's 0 none .. 4 great) is weak. */
        const val WEAK_BARS = 1
        /** A link slower than this (2G, EDGE) is weak. */
        const val WEAK_LINK_KBPS = 1_000
    }
}

/** What is said about the line: on Now Playing, the mini bar and the car, and when the DJ changes voice. A good line says nothing. Pure, unit-tested. */
object SignalText {
    /** The line under the song on the phone: why, and what the player does about it. */
    fun line(state: SignalState, currentLocal: Boolean, lowQuality: Boolean, starting: Boolean = false): String? = when (state) {
        SignalState.ONLINE -> null
        SignalState.OFFLINE -> if (currentLocal) "No signal · playing songs on this phone" else "No signal · waiting to stream this song"
        SignalState.WEAK -> when {
            // stuck at its start: say what happens next, so the spinner never looks endless (a song on the phone plays if it takes too long)
            starting && !currentLocal -> "Weak signal · still loading, trying again"
            lowQuality && !currentLocal -> "Weak signal · lower quality to keep playing"
            currentLocal -> "Weak signal · downloaded songs first"
            else -> "Weak signal"
        }
    }

    /**
     * The words on the signal chip, beside its icon (owner, 21 Dec, 3n6 / 3n7: "…"; "…"): what plays now. A weak signal that dropped the stream to Opus says so; no signal, playing the
     * copy on the phone, gives its full specs, as it plays at full quality (3n8). Null on a good line.
     */
    fun chip(state: SignalState, currentLocal: Boolean, lowQuality: Boolean, starting: Boolean = false, specs: String?): String? = when (state) {
        SignalState.ONLINE -> null
        SignalState.WEAK -> when {
            starting && !currentLocal -> "LOADING"
            lowQuality && !currentLocal -> "OPUS ${StreamQuality.OPUS_BPS / 1000}K"
            else -> specs?.uppercase() ?: "WEAK"
        }
        SignalState.OFFLINE -> if (currentLocal) specs?.uppercase() ?: "ON THIS PHONE" else "WAITING"
    }

    /** What a tap on the chip says: why, since when it applies, and at what quality. */
    fun note(state: SignalState, currentLocal: Boolean, lowQuality: Boolean): String? = when (state) {
        SignalState.ONLINE -> null
        SignalState.WEAK -> if (lowQuality && !currentLocal) "Weak signal: saving data. Songs stream as Opus, ${StreamQuality.OPUS_BPS / 1000} kbps, so they keep playing. Back to FLAC when the signal is good again."
            else if (currentLocal) "Weak signal: playing the copy on this phone at full quality."
            else "Weak signal: still streaming at full quality. If it slows, the next songs drop to Opus, ${StreamQuality.OPUS_BPS / 1000} kbps."
        SignalState.OFFLINE -> if (currentLocal) "No signal: playing the copy on this phone at full quality. Songs not on the phone wait for the signal."
            else "No signal: this song isn't on the phone, so it waits for the signal."
    }

    // What the player says when the line makes it change its plan (3s5), short enough for Now Playing's chip; a title that is too long for that is left out
    private fun fits(text: String): String? = text.takeIf { it.length <= com.ipodemu.player.Snack.MOST }
    private fun named(title: String?): String? = title?.takeIf { it.isNotBlank() }?.let { "“$it”" }

    /** A song on the phone plays before the one that can't load. */
    fun phoneFirst(state: SignalState, first: String?, then: String?): String {
        val why = if (state == SignalState.OFFLINE) "No signal" else "Weak signal"; val a = named(first); val b = named(then)
        return (if (a != null && b != null) fits("$why: $a from this phone first, then $b") else null)
            ?: (if (a != null) fits("$why: $a from this phone first") else null) ?: "$why: a song from this phone first"
    }
    fun phoneMix(): String = "No signal: playing songs on this phone"
    fun waits(title: String?): String = named(title)?.let { fits("No signal: $it plays when the signal is back") } ?: "No signal: this song plays when the signal is back"
    fun later(title: String?): String = named(title)?.let { fits("Weak signal: $it plays after the next song") } ?: "Weak signal: this song plays after the next one"
    /** A song that would not play, in the web's words (PlayerState). */
    fun wouldNotPlay(title: String?, skipped: Boolean): String { val end = if (skipped) " wouldn't play, so it was skipped" else " wouldn't play"; return named(title)?.let { fits(it + end) } ?: ("A song" + end) }

    /** Said out loud before the DJ's first line in the phone's voice. */
    fun djOfflineSpoken(state: SignalState): String = when (state) {
        SignalState.OFFLINE -> "No signal right now, so you're getting my offline voice."
        SignalState.WEAK -> "The signal's weak right now, so you're getting my offline voice."
        SignalState.ONLINE -> "I can't reach FLACie Web right now, so you're getting my offline voice."
    }

    /** The car's few words, after the artist. */
    fun short(state: SignalState): String? = when (state) {
        SignalState.ONLINE -> null
        SignalState.WEAK -> "Weak signal"
        SignalState.OFFLINE -> "No signal"
    }

    /** Said once when the DJ starts using the phone's own voice, so it never changes voice "randomly" (owner, 9 Dec). */
    fun djOfflineVoice(state: SignalState): String = when (state) {
        SignalState.OFFLINE -> "No signal: the DJ is using the offline voice"
        SignalState.WEAK -> "Weak signal: the DJ is using the offline voice"
        SignalState.ONLINE -> "FLACie Web didn't answer: the DJ is using the offline voice"
    }
}

/** On a weak line or none, the songs on the phone play first (in the order they had), then the rest; a good line keeps the order. Pure, unit-tested. */
object OfflineFirst {
    /** [order]: a play order (queue indexes); [keepFirst]: the first song was picked on purpose and stays first. */
    fun order(order: IntArray, isLocal: (Int) -> Boolean, state: SignalState, keepFirst: Boolean): IntArray {
        if (state == SignalState.ONLINE || order.size < 2) return order
        val head = if (keepFirst) listOf(order[0]) else emptyList()
        val rest = order.drop(head.size)
        val (local, far) = rest.partition(isLocal)
        if (local.isEmpty()) return order
        return (head + local + far).toIntArray()
    }

    fun <T> list(list: List<T>, isLocal: (T) -> Boolean): List<T> { val (l, r) = list.partition(isLocal); return l + r }
}

/**
 * The DJ's next line (`/api/dj/next`) is asked for [DjCoordinator.ASK_LEAD_MS] or more before the song ends; the server writes the line and makes its
 * voice, which on a weak line took longer than the 10 s the phone used to wait, so the phone said its own offline line in the device voice although
 * the server's was on its way. Now it waits as long as the song leaves (a little under the lead), within [MIN_READ_MS]..[MAX_READ_MS]. Pure, unit-tested.
 */
object DjNextWait {
    const val MIN_READ_MS = 10_000L
    const val MAX_READ_MS = 40_000L
    /** Kept back from the lead, so the line is still in time for the song change. */
    private const val SPARE_MS = 5_000L

    fun readMs(leadMs: Long): Long = (leadMs - SPARE_MS).coerceIn(MIN_READ_MS, MAX_READ_MS)

    /** The phone's own line is for an answer that never came ([why]: the error), not for a server that chose to say nothing. */
    fun useOfflineLine(why: String): Boolean = why.isNotEmpty()
}
