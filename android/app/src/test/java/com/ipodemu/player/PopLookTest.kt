package com.ipodemu.player

import org.junit.Assert.assertTrue
import org.junit.Test

/** Owner, 21 Dec, 3o6 / 3o7: EQ, Sound and DJ pop-ups look the same, as the DJ one ("…"): each has its icon beside its name. */
class PopLookTest {
    @Test fun eachPopUpHasItsIcon() {
        val src = { f: String -> java.io.File("src/main/java/com/ipodemu/player/$f").readText() }
        assertTrue("}, icon = Glyph.WAVE)" in src("NowPlayingUi.kt"))
        assertTrue("SheetSpec(\"Equaliser\", null, emptyList(), icon = Glyph.EQ" in src("EqUi.kt"))
        assertTrue("SheetSpec(\"DJ\", null, emptyList(), icon = Glyph.DJ" in src("DjPanelUi.kt"))
    }
}
