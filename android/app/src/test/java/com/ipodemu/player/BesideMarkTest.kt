package com.ipodemu.player

import org.junit.Assert.assertEquals
import org.junit.Test

/** 4p4/4p5: the colour the Jellyfin mark and the quality label beside it share. */
class BesideMarkTest {
    @Test fun gold_with_hi_res_green_with_lossless_theme_otherwise() {
        assertEquals(StatusTone.HIRES, KitTags.besideMark(hiRes = true, lossless = true))
        assertEquals(StatusTone.ON, KitTags.besideMark(hiRes = false, lossless = true))
        assertEquals(StatusTone.ACCENT, KitTags.besideMark(hiRes = false, lossless = false))
    }
}
