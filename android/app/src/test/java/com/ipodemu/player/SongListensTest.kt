package com.ipodemu.player

import com.ipodemu.library.PlayRecord
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** Song info's "Played" line (owner, 9 Dec: the whole song info). */
class SongListensTest {
    private val now = 1_000_000_000_000L
    @Test fun never_played_shows_nothing() = assertNull(SongListens.line("a", listOf(PlayRecord("b", 200.0, 200.0, now)), now))
    @Test fun plays_and_skips_read_as_words() =
        assertEquals("Twice, skipped once · last 5 min ago", SongListens.line("a", listOf(
            PlayRecord("a", 200.0, 200.0, now - 3_600_000), PlayRecord("a", 150.0, 200.0, now - 300_000), PlayRecord("a", 5.0, 200.0, now - 600_000)), now))
    @Test fun only_skips_start_with_skipped() =
        assertEquals("Skipped once · last just now", SongListens.line("a", listOf(PlayRecord("a", 5.0, 200.0, now)), now))
}
