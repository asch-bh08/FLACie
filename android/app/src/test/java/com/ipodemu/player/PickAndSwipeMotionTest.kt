package com.ipodemu.player

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

/**
 * 2d8 (owner, 17 Dec: "make them and that style into every page pop up menu scrolling slecoing swpipoing chanying mopbile web"): what becomes
 * chosen springs into place with 11B's spring, and a swipe that does something throws 5A's sparks, as the web's moves.js.
 */
class PickAndSwipeMotionTest {
    @Test fun thePickSpringStartsAsTheWebsDoes() {
        // the web: scale .9, past 1 (1.06) and back, on its spring
        assertEquals(.9f, LivelyRules.PICK_FROM, 0f)
        assertTrue("it overshoots a little, as the web's 1.06", LivelyRules.PICK_DAMPING in .35f..0.6f)
    }

    private fun read(f: String) = File("src/main/java/com/ipodemu/player", f).readText()

    @Test fun theKitsChosenThingsSpring() {
        val kit = read("Kit.kt")
        for (name in listOf("fun SmallButton(", "fun Slot(", "fun IconButton(")) {
            val body = kit.substringAfter(name).substringBefore("\n@Composable")
            assertTrue("$name springs when chosen", body.contains(".pickPop("))
        }
    }

    @Test fun aSwipeThatDoesSomethingSparks() {
        val row = read("Gestures.kt").substringAfter("fun SwipeRow(").substringBefore("object WheelFocus")
        assertTrue(row.contains("Sparks.fly("))
    }
}
