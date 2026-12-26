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

    /** A row and a cover card know they are pressed or focused without a coroutine each to listen for it (4i2): every row that scrolls in would start one. */
    @Test fun rowsAndCoverCardsHearTheirTouchesWithoutACoroutine() {
        val dir = File("src/main/java/com/ipodemu/player"); fun body(file: String, from: String) = File(dir, file).readText().replace("\r\n", "\n").substringAfter(from).substringBefore("\n}\n")
        for (b in listOf(body("Widgets.kt", "fun IpodRow("), body("PlayerUi.kt", "fun AlbumCard("), body("PlayerUi.kt", "fun TrackCard("), body("PlayerUi.kt", "private fun PlaylistCard("), body("LibraryCovers.kt", "private fun PlaylistPress("))) {
            assertTrue("its touches are noted by Touches", b.contains("remember { Touches() }"))
            assertTrue("no coroutine for them", listOf("collectIs", "LaunchedEffect", ".interactions").none { it in b })
        }
        assertTrue("only a line that rolls has the marquee", File(dir, "NoCut.kt").readText().contains("if (!rolls.value) line else line.basicMarquee("))
    }
}
