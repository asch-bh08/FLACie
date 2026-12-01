package com.ipodemu.player

import org.junit.Assert.assertEquals
import org.junit.Test

class SongMenuGroupsTest {
    private fun row(label: String, group: String? = null) = SheetItem(label, Glyph.LIST, group = group) {}

    @Test fun theLabelsAreTheWebsInItsOrder() {
        // the sheet draws them in capitals: GO TO, SHARE AND SAVE, FOR YOU AND THE DJ, MORE
        assertEquals(listOf("GO TO", "SHARE AND SAVE", "FOR YOU AND THE DJ", "MORE"), SongMenuGroups.ORDER.map { it.uppercase() })
    }

    @Test fun rowsComeOutInGroupOrderKeepingTheirOrderInside() {
        val G = SongMenuGroups
        val rows = listOf(
            row("Share", G.SHARE_AND_SAVE), row("Go to artist", G.GO_TO), row("Not for me…", G.FOR_YOU), row("Move up"), row("Fix the match…", G.MORE),
            row("Rate…", G.FOR_YOU), row("Go to album", G.GO_TO), row("Select", G.MORE),
        )
        val out = G.arrange(rows)
        assertEquals(listOf("Go to artist", "Go to album", "Share", "Move up", "Not for me…", "Rate…", "Fix the match…", "Select"), out.map { it.label })
        // a caller's row with no group sits under Share and save, as the web's playlist rows do
        assertEquals(G.SHARE_AND_SAVE, out.first { it.label == "Move up" }.group)
    }

    @Test fun underKeepsEverythingButTheGroup() {
        var hit = false
        val a = SheetItem("Rate…", Glyph.STAR, selected = true, detail = "4 stars") { hit = true }
        val b = a.under(SongMenuGroups.FOR_YOU)
        assertEquals(listOf("Rate…", Glyph.STAR, true, "4 stars", SongMenuGroups.FOR_YOU), listOf(b.label, b.glyph, b.selected, b.detail, b.group))
        b.onClick(); assertEquals(true, hit)
    }
}
