package com.ipodemu.player

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

// owner, 13 Dec, shot of a blank, tall Up next row ("Bugg"): the move buttons squeezed the title to nothing at big text
class UpNextFitTest {
    @Test fun the_move_buttons_show_only_when_the_title_keeps_its_room() {
        assertTrue(UpNextFit.rowMoves(411f, 1f))
        assertFalse(UpNextFit.rowMoves(408f, 1.3f))   // the owner's phone at big text
        assertFalse(UpNextFit.rowMoves(360f, 1f))
        assertTrue(UpNextFit.rowMoves(600f, 1.5f))
    }
}
