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

    /** 3v2, 22 Dec: a row opens its own section, whatever is above it in the list. */
    @Test fun aRowOpensItsOwnSection() {
        val spots = SettingSpots()
        for (k in listOf("find", "subnav", "playback", "dj")) spots.add(k)
        org.junit.Assert.assertEquals(3, spots.at("dj"))
        org.junit.Assert.assertNull(spots.at("sources"))
        spots.clear(); for (k in listOf("find", "dj")) spots.add(k)
        org.junit.Assert.assertEquals(1, spots.at("dj"))
    }
    @Test fun everyRowHasASectionAndNoneIsCountedByHand() {
        val list = src.substringAfter("spots.clear()").substringBefore("(Find a setting)")
        val asked = Regex("""\bgo\("(\w+)"\)""").findAll(list).map { it.groupValues[1] }.toList()
        assertTrue("no rows found", asked.size >= 6)
        for (id in asked) assertTrue("$id has no section", "spots.add(\"$id\")" in list)
        assertFalse("a section the list doesn't count", Regex("""item\(key = "|item \{ Small""").containsMatchIn(list.substringBefore("if (dashboard)")))
    }
}
