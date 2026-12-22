package com.ipodemu.player

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** Signing in (3r2, 22 Dec): where Back goes on each page, and the drawn covers behind the first one. */
class LoginStepTest {
    @Test fun back_from_a_code_or_a_password_is_the_server_and_from_the_rest_the_start() {
        assertEquals(LoginStep.SERVER, LoginStep.CODE.back)
        assertEquals(LoginStep.SERVER, LoginStep.PASSWORD.back)
        for (s in listOf(LoginStep.SERVER, LoginStep.NAS, LoginStep.DEVICE)) assertEquals(LoginStep.START, s.back)
    }

    @Test fun the_wall_fills_every_width_with_whole_rows_so_its_loop_has_no_seam() {
        for (w in listOf(320f, 411f, 700f, 1200f)) assertEquals("$w", 0, LoginWall.TILES % LoginWall.columns(w))
    }

    @Test fun no_two_covers_side_by_side_or_above_each_other_are_the_same() {
        val cols = 3
        for (i in 0 until LoginWall.TILES) for (j in listOf(i + 1, i + cols)) if (j < LoginWall.TILES) assertTrue("$i $j", LoginWall.tile(i) != LoginWall.tile(j))
    }
}
