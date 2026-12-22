package com.ipodemu.player

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** 3s5: which messages Now Playing's chip or the bar can say without a pop-up. */
class SaysTest {
    @Test fun shortAndNothingToPress() = assertTrue(Snack("Added “Harbour 19” to liked songs").quiet)
    @Test fun aButtonNeedsThePopUp() = assertFalse(Snack("Removed “Harbour 19”", "Undo", {}).quiet)
    @Test fun aLongOneNeedsThePopUp() = assertFalse(Snack("x".repeat(81)).quiet)
}
