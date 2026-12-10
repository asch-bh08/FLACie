package com.ipodemu.playback

/**
 * Keeping the music going with a bad signal or none (owner, 10 Dec: "do all better [than Spotify] and do more"). Pure, unit-tested (OnPhoneTest);
 * [PlayerController] applies it.
 *  - [AheadPlan]: the songs coming up are banked as small copies (Opus 128k, made by the server) while the line is free, 40 minutes of music, so a
 *    long dead zone is covered by music already on the phone; on a good line the next song's original comes too, so listening stays lossless.
 *  - [KeepPlan]: a song fetched whole stays on the phone after it plays (the cache's size cap throws out the oldest), so going back to it, or
 *    playing it with no signal, needs nothing. Only starts and broken bits are freed.
 *  - a song that won't start gives way to a song that's ready, and plays right after it ([QueueEdit.bringForward], [QueueEdit.putBack]); it is
 *    only dropped after it has been put back twice.
 *  - [OfflineMix]: with no signal and nothing in the queue on the phone, songs that are on the phone are played instead of silence.
 */
object AheadPlan {
    /** Minutes of music banked ahead, as the small copies (Opus 128k, about 1 MB a minute: 40 MB, where FLAC took 150-600 MB; owner, 10 Dec: "can't
     *  we just transcode ... and download that version ahead"). The server converts, so the phone's battery and cache are spared too. */
    const val BANK_MS = 40 * 60_000L
    /** Never more songs than this, however short. */
    const val MAX_SONGS = 15
    /** A song whose length is not known counts as this long. */
    private const val GUESS_MS = 4 * 60_000L

    /** How much to bank now: none with "Data saver" pinned, or while the playing song is still loading (it never shares the line). */
    fun budgetMs(dataSaverPinned: Boolean, playerLoading: Boolean): Long = if (dataSaverPinned || playerLoading) 0L else BANK_MS

    /** The next song's original file is fetched whole too, ahead of the bank, but only on a good line: lossless as usual, the bank is for bad patches. */
    fun originalNext(online: Boolean, dataSaverPinned: Boolean, playerLoading: Boolean): Boolean = online && !dataSaverPinned && !playerLoading

    /** The upcoming songs ([upcoming]: address and length, in play order) to fetch until [budgetMs] of music is ready. A song already on the phone
     *  ([needsFetch] false) counts toward the minutes but is not fetched. */
    fun targets(upcoming: List<Pair<String, Long>>, budgetMs: Long, needsFetch: (String) -> Boolean): List<String> {
        if (budgetMs <= 0) return emptyList()
        val out = ArrayList<String>()
        var have = 0L
        for ((uri, len) in upcoming.take(MAX_SONGS)) {
            if (have >= budgetMs) break
            if (needsFetch(uri)) out.add(uri)
            have += if (len > 0) len else GUESS_MS
        }
        return out
    }
}

object KeepPlan {
    /** What to free now: songs that are neither playing nor coming up ([wanted]) and not whole on the phone ([whole]): starts fetched for a skip, and
     *  bits of songs skipped past. A whole song stays (the cache's cap throws out the oldest). */
    fun stale(buffered: Collection<String>, wanted: Collection<String>, whole: (String) -> Boolean): List<String> =
        buffered.filter { it !in wanted && !whole(it) }

    enum class GiveUp { LATER, SKIP }
    /** How many times a song that wouldn't start is put back behind the next one before it is skipped. */
    const val PUT_BACK_MAX = 2
    fun giveUp(timesPutBack: Int): GiveUp = if (timesPutBack < PUT_BACK_MAX) GiveUp.LATER else GiveUp.SKIP
}

object OfflineMix {
    /** How many songs from the phone are put in when the queue has nothing playable without signal. */
    const val SIZE = 25
    /** [onPhone]: songs on the phone, newest first; [queued]: the queue's songs. */
    fun pick(onPhone: List<String>, queued: Set<String>, n: Int = SIZE): List<String> = onPhone.filter { it !in queued }.distinct().take(n)
}

/** The songs played lately that are whole on the phone, newest first (the offline mix's first pick, and what the lists show as playable offline). */
object RecentKept {
    const val MAX = 400
    fun add(list: List<String>, path: String): List<String> = (listOf(path) + list.filter { it != path }).take(MAX)
}

/**
 * Switching the playing song between its original and its small banked copy at the same spot (owner, 10 Dec: "switching mid song can work, we already
 * do it for upgrades, why not downgrades"). The copy is made from the same file, so the two line up exactly: a short dip in the sound, no gap.
 *  - DOWN: the original is streaming, the line is weak or gone and the song is about to run dry (or has), and its small copy is banked whole.
 *  - UP: the small copy plays, the line has been good for a while, Streaming quality is Automatic, and the original is now whole on the phone (fetched
 *    in the background first, so the switch never waits on the line). A song whose original is whole never goes DOWN, so the two can't see-saw.
 */
object MidSwap {
    enum class Act { NONE, DOWN, UP }
    /** Less than this buffered ahead on a bad line: switch down before it runs dry. */
    const val LOW_MS = 20_000L
    /** A good line for this long before going back up. */
    const val STEADY_MS = 15_000L

    fun act(playingOriginal: Boolean, playingCopy: Boolean, signal: SignalState, goodForMs: Long, bufferedAheadMs: Long, stalled: Boolean,
            copyWhole: Boolean, originalWhole: Boolean, automatic: Boolean): Act = when {
        playingOriginal && !originalWhole && copyWhole && signal != SignalState.ONLINE && (stalled || bufferedAheadMs < LOW_MS) -> Act.DOWN
        playingCopy && automatic && originalWhole && signal == SignalState.ONLINE && goodForMs >= STEADY_MS -> Act.UP
        else -> Act.NONE
    }
}
