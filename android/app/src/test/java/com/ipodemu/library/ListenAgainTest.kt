package com.ipodemu.library

import org.junit.Assert.assertEquals
import org.junit.Test

/**
 * Listen again holds every song played, the last played first, each once (owner, 20 Dec, 3e3: "…"). The same case as the web's PlayCountsTests.Listen_again_holds_every_song_in_the_listening_log..., so both
 * give the same row for the same listening.
 */
class ListenAgainTest {
    private val now = 1_800_000_000_000L
    private val day = 86_400_000L
    private fun t(n: Int) = Track("/m/$n.flac", "Song $n", "Artist ${n % 7}", "Album ${n % 9}", "Artist ${n % 7}", if (n % 2 == 0) "Pop" else "Rock", 1, 1, 200_000, 2000, true, null, 0, 0, source = TrackSource.JELLYFIN)

    @Test fun everySongInTheHistoryAndThePlayLogNewestFirstEachOnce() {
        val songs = (0 until 120).map { t(it) }
        val byKey = songs.associateBy { it.matchKey }
        // the recent starts: songs 0-29, newest first
        val recent = (0 until 30).map { songs[it] to (now - (it * 0.1 * day).toLong()) }
        // older plays of songs 40-99 in the play log (skips too), and an old play of song 5, kept oldest first
        val log = ((40 until 100).map { n -> PlayRecord(songs[n].matchKey, if (n % 3 == 0) 5.0 else 190.0, 200.0, now - (10 + (n - 40)) * day) } +
            PlayRecord(songs[5].matchKey, 190.0, 200.0, now - 80 * day)).sortedBy { it.at }
        val again = HomeShelves.listenAgain(recent, log) { byKey[it] }.map { it.title }
        assertEquals(((0 until 30) + (40 until 100)).map { "Song $it" }, again)
    }

    @Test fun theLocalHomeShowsMoreThanSixteen() {
        val songs = (0 until 60).map { t(it) }
        val recent = songs.take(40).mapIndexed { i, s -> s to now - i * 1000L }
        assertEquals(40, HomeShelves.listenAgain(recent, emptyList()) { null }.size)
    }
}
