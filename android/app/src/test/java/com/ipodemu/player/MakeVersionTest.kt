package com.ipodemu.player

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

/** What the "Make a version" sheet (3r1) and the sign-in wall (3r2) share with the web. */
class MakeVersionTest {
    @Test fun a_slowed_song_takes_longer_on_the_clock() {
        assertEquals("3:00", MakeVersion.clock(180_000, 1f)); assertEquals("3:31", MakeVersion.clock(180_000, .85f)); assertEquals("2:24", MakeVersion.clock(180_000, 1.25f))
        assertEquals("1:00:00", MakeVersion.clock(3_600_000, 1f)); assertEquals("0:00", MakeVersion.clock(-5, 1f))
    }
    @Test fun the_four_marks_are_the_web_s() {
        val razor = File("../../ipodsync/src/FLACie.App/Components/Shared/MakeVersionSheet.razor").readText()
        for (id in listOf("slowed", "deeper", "sped", "bass")) assertTrue(id, razor.contains("\"${MakeVersion.mark(id)}\""))
    }
    @Test fun the_wall_is_the_web_s() {
        val razor = File("../../ipodsync/src/FLACie.Server/Components/Pages/Login.razor").readText()
        assertTrue(razor.contains("Hues = [8, 190, 262, 34, 150, 330, 215, 96], Shades = [34, 150, 330, 215, 96, 8, 190, 262]") && razor.contains("{110 + i * 41 % 360}deg,hsl({Hues[(i * 5 + i / 8) % 8]} 55% 46%),hsl({Shades[(i * 3 + i / 8) % 8]} 48% 18%)"))
        assertEquals(110 + 41, WallTile.of(1).third)
    }

    /** 22 Dec, 3r1: on a 320 dp phone (711 dp tall) the big cover pushed the foot of Keep off the sheet. */
    @Test fun `the cover leaves room for the buttons on a short screen`() {
        assertEquals(260, MakeVersion.cover(914)); assertEquals(181, MakeVersion.cover(711)); assertEquals(110, MakeVersion.cover(360))
    }
}
