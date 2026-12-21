package com.ipodemu.player

import org.junit.Assert.assertTrue
import org.junit.Test

/** 3g5 / 3k8 (owner, 21 Dec: "…"): on an S22 with Samsung's
 *  three-button bar and bigger text, Now Playing still keeps room for the one-line Up next under the controls. */
class UpNextRoomTest {
    private fun spare(p: NowPlayingFit.Plan) = p.height - p.fixed - p.side
    @Test fun anS22WithItsButtonBarKeepsRoomForUpNext() {
        for (fs in listOf(1f, 1.15f, 1.3f)) {
            val p = NowPlayingFit.plan(360f, 780f, fs, top = 24f, bottom = 48f)
            // the plan leaves the line's room out of the cover: the frame is that much smaller than with no room kept
            assertTrue("at $fs: $p", p.fits && p.upNextRoom >= 40f)
            assertTrue("at $fs reserve", NowPlayingFit.upNextReserve(780f) >= 40f)
        }
    }
    @Test fun aSmallPhoneAtBigTextKeepsItsLyricsRowRatherThanMakeRoom() {
        // 360 x 640 at 1.5: before 3g5 it kept the row of Lyrics / Up next / Info / More; it still does
        val p = NowPlayingFit.plan(360f, 640f, 1.5f)
        assertTrue("$p", p.actions != NowPlayingFit.Actions.MORE_ONLY)
        assertTrue("$p", p.upNextRoom == 0f)
    }
    @Test fun aTallPhoneKeepsItsBigCover() = assertTrue(NowPlayingFit.upNextReserve(844f) == 0f)
}
