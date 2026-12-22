package com.ipodemu.player

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** 3s5: which messages Now Playing's chip or the bar can say without a pop-up. */
class SaysTest {
    @Test fun shortAndNothingToPress() = assertTrue(Snack("Added “Harbour 19” to liked songs").quiet)
    @Test fun aButtonNeedsThePopUp() = assertFalse(Snack("Removed “Harbour 19”", "Undo", {}).quiet)
    @Test fun finishedDownloadsAreSaidInAFewWords() {
        val w = com.ipodemu.library.offline.OfflineMath::savedWords
        org.junit.Assert.assertNull(w(0, "Harbour 19")); org.junit.Assert.assertEquals("Saved “Harbour 19” offline", w(1, "Harbour 19"))
        org.junit.Assert.assertEquals("Saved 11 songs offline", w(11, "Harbour 19")); org.junit.Assert.assertEquals("Saved 1 song offline", w(1, "x".repeat(90)))
    }
    @Test fun theBarTakesOnlyWhatFitsItOnANarrowPhone() {
        val on = Speakers(); val bar = Any(); val chip = Any()
        on.set(bar, true, Snack.BAR); assertTrue(on.fits(45)); assertFalse(on.fits(46))
        on.set(chip, true, Snack.MOST); assertTrue(on.fits(80)); on.set(chip, false, Snack.MOST); assertFalse(on.fits(80)); assertTrue(on.fits(45))
        assertTrue(Snack("Saved “Harbour 19” offline").fitsBar); assertFalse(Snack("x".repeat(46)).fitsBar)
    }
    @Test fun aLongOneNeedsThePopUp() = assertFalse(Snack("x".repeat(81)).quiet)
}
