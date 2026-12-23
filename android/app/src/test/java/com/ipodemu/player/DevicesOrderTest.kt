package com.ipodemu.player

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** Owner, 21 Dec (3l5): Devices as in the mockup: when nothing plays here the playing device comes first; times read "…". The web: 1z-devices.spec.ts. */
class DevicesOrderTest {
    @Test fun idleHereShowsTheOthersFirst() = assertTrue(DevicesOrder.othersFirst(playingHere = false))
    @Test fun playingHereStaysFirst() = assertFalse(DevicesOrder.othersFirst(playingHere = true))
    @Test fun timesSayOf() {
        val src = java.io.File("src/main/java/com/ipodemu/player/DevicesUi.kt").readText()
        assertFalse("a time still reads 1:05 / 3:30", "} / \${WhereYouWere.clock(" in src)
    }
}
