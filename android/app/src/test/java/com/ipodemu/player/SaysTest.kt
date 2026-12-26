package com.ipodemu.player

import org.junit.Assert.assertEquals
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
    /** What the player says about the line and a song that won't play: always short enough for the chip, whatever the songs are called, in the web's words. */
    @Test fun aLineThatFailsIsSaidInTheChipWhateverTheTitles() {
        val s = com.ipodemu.playback.SignalText; val off = com.ipodemu.playback.SignalState.OFFLINE; val weak = com.ipodemu.playback.SignalState.WEAK
        assertEquals("No signal: “Harbour 1” from this phone first, then “Harbour 2”", s.phoneFirst(off, "Harbour 1", "Harbour 2"))
        assertEquals("Weak signal: “Harbour 1” from this phone first", s.phoneFirst(weak, "Harbour 1", "x".repeat(60)))
        assertEquals("Weak signal: a song from this phone first", s.phoneFirst(weak, null, "Harbour 2"))
        assertEquals("No signal: “Harbour 1” plays when the signal is back", s.waits("Harbour 1"))
        assertEquals("Weak signal: “Harbour 1” plays after the next song", s.later("Harbour 1"))
        assertEquals("“Harbour 1” wouldn't play, so it was skipped", s.wouldNotPlay("Harbour 1", skipped = true))
        assertEquals("“Harbour 1” wouldn't play", s.wouldNotPlay("Harbour 1", skipped = false))
        assertEquals("A song wouldn't play, so it was skipped", s.wouldNotPlay("x".repeat(60), skipped = true))
        for (n in 0..200) { val t = "x".repeat(n); for (w in listOf(s.phoneFirst(off, t, t), s.phoneFirst(weak, "a", t), s.phoneMix(), s.waits(t), s.later(t), s.wouldNotPlay(t, true), s.wouldNotPlay(t, false), s.djOfflineVoice(off), s.djOfflineVoice(weak))) assertTrue(w, Snack(w, warn = true).quiet) }
    }
    @Test fun theIconSaysWhatItIsAbout() {
        assertEquals(Glyph.CHECK, Snack("Saved").glyph); assertEquals(Glyph.INFO, Snack("It failed", warn = true).glyph)
        assertEquals(Glyph.SIGNAL_OFF, Snack("No signal", warn = true, sign = Glyph.SIGNAL_OFF).glyph)
    }
    /** The app's own message only where it can be seen; else Android's note, so nothing the player says is lost. */
    @Test fun offTheScreenOrUnderCarModeAndroidSaysIt() { assertTrue(Snack.inApp(seen = true, over = false)); assertFalse(Snack.inApp(seen = true, over = true)); assertFalse(Snack.inApp(seen = false, over = false)) }
    @Test fun aLongOneNeedsThePopUp() = assertFalse(Snack("x".repeat(81)).quiet)
}
