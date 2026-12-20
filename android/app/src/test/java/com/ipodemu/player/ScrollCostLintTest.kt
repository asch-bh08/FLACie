package com.ipodemu.player

import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

/**
 * Scrolling stays smooth on every page (owner, 20 Dec, 3g0/3g1: "…").
 * The shared building blocks that follow a row as its list scrolls are called for every row on every frame, so they must do nothing when nothing
 * on the screen would change.
 */
class ScrollCostLintTest {
    private val lively = File("src/main/java/com/ipodemu/player/Lively.kt").readText()

    /** The tip-in rows (tipsIn) and the growing front covers (frontGrows): placed again only when their pose changes, not at every step of a scroll. */
    @Test fun posedRowsArePlacedAgainOnlyWhenTheirPoseChanges() {
        val node = lively.substringAfter("private class PosedNode").substringBefore("\n}\n")
        val calls = Regex("""invalidatePlacement\(\)""").findAll(node).count()
        assertTrue("PosedNode must place itself again from one spot only", calls == 1)
        assertTrue("PosedNode must place itself again only when the pose differs from the one it was placed with",
            Regex("""if \(q != placed\) \{[^}]*invalidatePlacement\(\)""").containsMatchIn(node))
    }

    /** A cover card's press lean (pressLift, on every shelf and grid card): one collector of its touches, not one per thing it watches. */
    @Test fun aCoverCardWatchesItsTouchesOnce() {
        val motion = File("src/main/java/com/ipodemu/player/Motion.kt").readText()
        val body = motion.substringAfter("fun Modifier.pressLift(").substringBefore("\n}\n")
        assertTrue("pressLift must not add collectIsPressedAsState: it is a second coroutine per card", !body.contains("collectIsPressedAsState"))
        assertTrue("pressLift must collect its touches from one place", Regex("""\.interactions\.collect""").findAll(body).count() == 1)
    }
}
