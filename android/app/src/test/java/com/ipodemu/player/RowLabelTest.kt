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

/** Owner, 21 Dec (3k9): "…": every song row and card on the phone draws the same label
 *  (codec, Hi-Res, ✓ when kept offline) through [rememberRowLabel], not only the album, artist and playlist lists. */
class EverySongListHasTheLabelTest {
    private fun body(file: String, fn: String): String {
        val src = java.io.File("src/main/java/com/ipodemu/player/$file").readText()
        val at = src.indexOf("fun $fn(").also { check(it >= 0) { "$fn not in $file" } }
        val next = Regex("\n(private |internal )?fun ").find(src, at + 10)?.range?.first ?: src.length
        return src.substring(at, next)
    }
    @Test fun everyRowUsesTheLabel() {
        for ((file, fn) in listOf("PlayerUi.kt" to "TrackCard", "PlayerUi.kt" to "WebRow", "UpNextDrawer.kt" to "DrawerRow", "ForYouUi.kt" to "PickRow"))
            org.junit.Assert.assertTrue("$fn ($file) has no format label", body(file, fn).let { "SongTag(" in it })
    }
}
