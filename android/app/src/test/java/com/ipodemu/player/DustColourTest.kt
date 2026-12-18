package com.ipodemu.player

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** 2e6 (owner, 18 Dec): "match the dust specs to the colour based on album art like the other visualisers, make sure it's not the background colour". */
class DustColourTest {
    private fun lum(c: Int) = (.2126f * (c shr 16 and 255) + .7152f * (c shr 8 and 255) + .0722f * (c and 255)) / 255f

    @Test fun aBrightCoverColourIsUsedAsItIs() {
        val p = Dust.palette(0xFFE04A6A.toInt())
        assertEquals(4, p.size)
        assertEquals(0xFFE04A6A.toInt(), p[0])
    }

    @Test fun aCoverColourAsDarkAsTheBackgroundIsLiftedSoTheSpecksShow() {
        val ground = 0xFF0B0B0E.toInt()
        val p = Dust.palette(0xFF2A1014.toInt())
        for (c in p) assertTrue("speck ${Integer.toHexString(c)} too close to the background", lum(c) - lum(ground) > .3f)
        // still the cover's colour: red stays the strongest
        assertTrue((p[0] shr 16 and 255) > (p[0] shr 8 and 255) && (p[0] shr 16 and 255) > (p[0] and 255))
    }

    @Test fun theFourAreTheCoverColourLightAndSoftNotTheOldGoldAndTeal() {
        val p = Dust.palette(0xFF3070E0.toInt())
        assertTrue(p.none { it == 0xFFF2B84B.toInt() || it == 0xFF3FC1B0.toInt() })
        assertTrue(lum(p[1]) > lum(p[0]))
        // the web draws the same
        val js = java.io.File("../../ipodsync/src/FLACie.Server/wwwroot/flacie.js").readText()
        assertTrue(js.contains("const dustPalette = ") && !js.contains("'242,184,75', '255,226,160', '63,193,176', '120,225,214'"))
    }
}
