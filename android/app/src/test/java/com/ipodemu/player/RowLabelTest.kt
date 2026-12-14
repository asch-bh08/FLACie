package com.ipodemu.player

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** Owner, 13 Dec (1b6/1b9): the phone rows get the web's codec label; the tick only for a song kept on the phone. */
class RowLabelTest {
    @Test fun aLibrarySongSaysItsCodec() { assertEquals("FLAC", RowLabel.of("flac", false, false)); assertEquals("M4A", RowLabel.of("aac", false, false)); assertEquals("MP3", RowLabel.of("mpeg", false, false)) }
    @Test fun hiResSaysHiRes() = assertEquals("✦ Hi-Res", RowLabel.of("flac", true, false))
    @Test fun theTickIsOnlyForOffline() { assertEquals("FLAC ✓", RowLabel.of("flac", false, true)); assertEquals("✦ Hi-Res ✓", RowLabel.of("flac", true, true)) }
    @Test fun anUnknownFormatShowsNothing() { assertNull(RowLabel.of(null, false, false)); assertEquals("✓", RowLabel.of("", false, true)) }
}
