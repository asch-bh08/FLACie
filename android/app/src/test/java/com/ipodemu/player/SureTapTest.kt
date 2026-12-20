package com.ipodemu.player

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * The account button counts a tap even while the page under it is still settling (owner, 20 Dec, 3d1: "…"): a finger that goes down and up in about the same place is a tap; one that moved is a scroll.
 */
class SureTapTest {
    private val slop = 20f
    @Test fun aStillFingerIsATap() = assertTrue(SureTap.isTap(movedPx = 3f, slopPx = slop, heldMs = 120, inside = true))
    @Test fun aFingerThatMovedIsAScroll() = assertFalse(SureTap.isTap(movedPx = 45f, slopPx = slop, heldMs = 120, inside = true))
    @Test fun liftedOutsideTheButtonIsNotATap() = assertFalse(SureTap.isTap(3f, slop, 120, inside = false))
    @Test fun aLongHoldIsNotATap() = assertFalse(SureTap.isTap(3f, slop, 1500, inside = true))
}
