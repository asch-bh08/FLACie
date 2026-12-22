package com.ipodemu.player

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** The Keep button of "Make a version" (3r1, 22 Dec), the web sheet's words. */
class KeepButtonTest {
    @Test fun it_says_what_it_will_do_and_how_it_is_going() {
        assertEquals("Pick a version", KeepButton.words(null, null, null))
        assertEquals("Keep slowed deeper", KeepButton.words(VersionPick.DEEPER, null, null))
        assertEquals("Keeping it", KeepButton.words(VersionPick.BASS, false, ""))
        assertEquals("Making it 40%", KeepButton.words(VersionPick.BASS, false, "Making it 40%"))
        assertEquals("In your library", KeepButton.words(VersionPick.BASS, true, "Making it 40%"))
    }

    @Test fun only_a_picked_one_not_asked_for_yet_can_be_kept() {
        assertFalse(KeepButton.canPress(null, null)); assertTrue(KeepButton.canPress(VersionPick.SPED, null))
        assertFalse(KeepButton.canPress(VersionPick.SPED, false)); assertFalse(KeepButton.canPress(VersionPick.SPED, true))
    }
}
