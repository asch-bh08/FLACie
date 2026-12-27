package com.ipodemu.player

import org.junit.Assert.assertEquals
import org.junit.Test

/** 4p4/4p5: the colour the Jellyfin mark and the quality label beside it share. */
class BesideMarkTest {
    @Test fun gold_with_hi_res_the_theme_with_FLAC_and_any_other() {
        assertEquals(StatusTone.HIRES, KitTags.besideMark(hiRes = true))
        assertEquals(StatusTone.ACCENT, KitTags.besideMark(hiRes = false))
    }
}
