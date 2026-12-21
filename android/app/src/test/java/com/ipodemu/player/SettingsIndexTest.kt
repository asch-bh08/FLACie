package com.ipodemu.player

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** Owner, 21 Dec (3l5, "…"): Settings opens with its sections as one list, as in the mockup: an icon, the name,
 *  what it is set to and a chevron, a full finger tall; a tap goes to that section. The web's is .set-index (1z-settings.spec.ts). */
class SettingsIndexTest {
    private val src = java.io.File("src/main/java/com/ipodemu/player/SettingsUi.kt").readText()
    @Test fun theSectionsAreOneList() {
        assertTrue("no section list", "SettingsIndexRow(" in src)
        for (s in listOf("\"Playback\"", "\"Appearance\"", "\"Library\"", "\"Account\"", "\"About\""))
            assertTrue("$s is missing from the list", Regex("SettingsIndexRow\\(Glyph\\.[A-Z_]+, $s").containsMatchIn(src))
    }
    @Test fun theOldWordRowIsGone() = assertFalse("the underlined word row is still there", "SectionLink(label," in src)
}
