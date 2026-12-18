package com.ipodemu.player

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Test
import java.io.File

/**
 * The wide Now Playing panel's switch (folds, tablets, phones on their side) matches the web's (owner, 15 Dec, 1l2: "dont add text maek the
 * mamcth web but make them in ordrer like have lutrocs on the left uo nedt on the far rifht"): icons, Lyrics first, Up next last.
 */
class SleevePanelTabsTest {
    @Test fun lyricsIsFirstAndUpNextIsLastAsOnTheWeb() {
        assertEquals(listOf("lyrics", "viz", "info", "queue"), SleevePanelTabs.all.map { it.id })
    }

    @Test fun eachTabIsTheIconTheWebAndTheFootButtonsUse() {
        assertEquals(listOf(Glyph.LYRICS, Glyph.WAVE, Glyph.INFO, Glyph.QUEUE), SleevePanelTabs.all.map { it.glyph })
        // the words stay, for screen readers
        assertEquals(listOf("Lyrics", "Visualisers", "Info", "Up next"), SleevePanelTabs.all.map { it.word })
    }

    @Test fun thePanelDrawsIconSlotsNotWords() {
        val src = File("src/main/java/com/ipodemu/player/LivingSleeve.kt").readText()
        val panel = src.substringAfter("private fun SleevePanel(").substringBefore("Box(Modifier.weight(1f).fillMaxWidth().fadeEdges())")
        assertFalse("no word tabs in the wide panel", panel.contains("SleeveTab("))
    }
}
