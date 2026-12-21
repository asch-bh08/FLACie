package com.ipodemu.player

import org.junit.Assert.assertTrue
import org.junit.Test

/** 3n2 (found 21 Dec): the DJ helper button covered Settings' "Fetch ahead" switch and the Devices words: both pages end with room to scroll clear. */
class DjClearTest {
    @Test fun longPagesScrollClearOfTheDjButton() {
        assertTrue(DjSpot.CLEAR_DP >= 52 + 16)
        val src = { f: String -> java.io.File("src/main/java/com/ipodemu/player/$f").readText() }
        assertTrue("bottom = DjSpot.CLEAR_DP.dp" in src("SettingsUi.kt"))
        assertTrue("bottom = DjSpot.CLEAR_DP.dp" in src("DevicesUi.kt"))
    }
}
