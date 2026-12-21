package com.ipodemu.player

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** Owner, 20 Dec, 3k5: "…": the held row stays lit while its menu is open, and the menu
 *  says which song it is for. */
class HeldSongTest {
    @Test fun theHeldRowIsLitOnlyWhileItsMenuIsOpen() {
        assertTrue(HeldSong.lit(sheetOpen = true, heldPath = "a", path = "a"))
        assertFalse(HeldSong.lit(sheetOpen = true, heldPath = "a", path = "b"))
        assertFalse(HeldSong.lit(sheetOpen = false, heldPath = "a", path = "a"))
    }
    @Test fun theMenuSaysWhoItIsFor() = assertEquals("This menu is for", HeldSong.LABEL)
}
