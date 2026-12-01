package com.ipodemu.player

import com.ipodemu.playback.DjSettings
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** Item 18: the DJ panel's "Where" choices are the ones in Settings → DJ (one [DjEditor] saves both), and each also turns the DJ on. */
class DjPanelTest {
    @Test fun aWhereChoiceTurnsTheDjOnAndTalksOnlyWhereChosen() {
        val s = DjSettings(enabled = false).withWhere(phone = false, auto = true, web = false, windows = false)
        assertTrue(s.enabled)
        assertFalse(s.phone); assertTrue(s.auto); assertFalse(s.web); assertFalse(s.windows)
    }

    @Test fun aWhereChoiceLeavesEveryOtherSettingAlone() {
        val was = DjSettings(volume = 55, duck = 35, captions = false, cue = false, before = true, deviceVoice = true, talkAfterSkips = false)
        val now = was.withWhere(true, true, true, true)
        assertEquals(was.copy(enabled = true), now)
    }
}
