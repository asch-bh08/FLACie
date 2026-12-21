package com.ipodemu.player

import org.junit.Assert.assertFalse
import org.junit.Test

/** Owner, 21 Dec (3l2, "mockup verison"): song rows have the heart and ⋯ only, as in the 3k4 mockups; adding to a playlist is in the ⋯ sheet.
 *  The web's rows are the same (3l2-no-row-plus.spec.ts). */
class RowPlusGoneTest {
    @Test fun noSongRowHasAPlus() {
        val src = java.io.File("src/main/java/com/ipodemu/player/PlayerUi.kt").readText()
        assertFalse("a song row still has its +", "contentDescription = \"Add \${t.title} to a playlist\"" in src)
        assertFalse("a search row still has its +", "\"Add \$title to a playlist\"" in src)
    }
}
