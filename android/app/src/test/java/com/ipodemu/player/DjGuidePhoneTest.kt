package com.ipodemu.player

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

/** 3s4 (25 Dec): every page the DJ helper's answers name is a page the phone goes to, and every button it lights is one the phone has
 *  (the web's DjGuideTests, for the phone; the list is the server's, one for both). */
class DjGuidePhoneTest {
    private val guide = File("../../ipodsync/src/FLACie.Core/Dj/DjGuide.cs").readText()
    private val player = File("src/main/java/com/ipodemu/player")
    private val answers = Regex("\"([a-z]+)\", \"([a-z-]+)\", \"[A-Z]").findAll(guide).map { it.groupValues[1] to it.groupValues[2] }.toList()

    @Test fun everyPageIsGoneTo() {
        assertEquals("every answer was read", guide.split("E(@\"").size - 1, answers.size)
        val goes = File(player, "DjHelperUi.kt").readText().substringAfter("fun PlayerNav.goToHelp(").substringBefore("\n}")
        for ((page, _) in answers) assertTrue("no way to \"$page\"", Regex("\"$page\" ->").containsMatchIn(goes))
    }

    @Test fun everyLitButtonIsThereOrThePageItselfIsTheAnswer() {
        val code = player.walk().filter { it.extension == "kt" }.joinToString("\n") { it.readText() }
        assertTrue("the tabs carry their own names", "helpSpot(t.name.lowercase())" in code)
        val tabs = setOf("devices", "settings")
        // the web lights its menu's row for these; the phone has no such menu: it opens the page and the label stands over it
        val pageOnly = setOf("radio", "car", "jam", "import", "headphones")
        for ((_, spot) in answers) assertTrue("nothing lights \"$spot\"", spot in pageOnly || spot in tabs || "helpSpot(\"$spot\")" in code)
    }
}
