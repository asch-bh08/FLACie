package com.ipodemu.library

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** Lyrics as the web finds them (5 Nov: Lovegame's Jellyfin .lrc ran late and stuck on a line): LRCLIB's for the song's exact length first. */
class LyricsOrderTest {
    @Test fun theExactLrclibMatchComesBeforeJellyfin() {
        assertEquals(listOf("lrclib-exact", "lrclib-near", "jellyfin", "sidecar", "lrclib-search"), LyricsProvider.ORDER)
    }

    @Test fun aSavedCopyFromJellyfinUnderTheOldOrderIsFetchedAgainOnce() {
        assertTrue(LyricsProvider.stale("Jellyfin"))
        // saved from Jellyfin under the second order (before the length-matched search): asked again once (owner, 1 Dec: "Here" 7 s late)
        assertTrue(LyricsProvider.stale("Jellyfin\t2"))
        assertTrue(LyricsProvider.stale("LRCLIB\t3\t"))   // chosen before the version was looked at (3l3): once more
        assertFalse(LyricsProvider.stale(LyricsProvider.header("Jellyfin")))
        assertFalse(LyricsProvider.stale(LyricsProvider.header("LRCLIB") + "\t\t221")); assertFalse(LyricsProvider.stale("Jellyfin\t3\t"))
        assertFalse(LyricsProvider.stale("#none"))
        assertEquals("Jellyfin", LyricsProvider.sourceOf(LyricsProvider.header("Jellyfin")))
        assertEquals("LRCLIB", LyricsProvider.sourceOf("LRCLIB"))
    }
}
