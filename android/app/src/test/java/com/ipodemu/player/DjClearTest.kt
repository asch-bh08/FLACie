package com.ipodemu.player

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** 4k8 (25 Dec): no button floats over the pages any more; the DJ is asked by holding Search or from Settings. */
class DjClearTest {
    private fun src(f: String) = java.io.File("src/main/java/com/ipodemu/player/$f").readText()
    @Test fun nothingFloatsOverAPage() {
        val dj = src("DjHelperUi.kt")
        assertTrue("if (open || tip) Column(place" in dj); assertFalse("Glyph.DJ" in dj)
    }
    @Test fun itIsReachedBySearchHeldAndBySettings() {
        assertTrue("DjSpot.asked = true" in src("Modern.kt")); assertTrue("SettingRow(\"Ask the DJ how\"" in src("SettingsUi.kt"))
    }
}
