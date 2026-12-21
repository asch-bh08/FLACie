package com.ipodemu.player

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** Owner, 21 Dec (3m1 / 3n1): menus grow out of the button that opened them, on the phone as on the web (3m0-page-kinds.spec.ts). */
class GrowFromTest {
    @Test fun growsFromTheTapPoint() = assertEquals(.25f to 1f, GrowFrom.origin(25f, 400f, 100f, 300f))
    @Test fun startsSmallEndsFull() { assertEquals(.08f, GrowFrom.scale(0f), 1e-4f); assertEquals(1f, GrowFrom.scale(1f), 1e-4f) }
    @Test fun everyMenuUsesIt() = assertTrue("GrowFrom.origin(tap.x - at.x, tap.y - at.y" in java.io.File("src/main/java/com/ipodemu/player/MotionPicks.kt").readText())
}
