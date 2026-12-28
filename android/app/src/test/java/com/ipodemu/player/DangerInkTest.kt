package com.ipodemu.player

import androidx.compose.ui.graphics.Color
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** 4r8: what cannot be taken back is red on the phone as on the web, and nothing else is. */
class DangerInkTest {
    @Test fun deleteLeaveAndSignOutAreRed() {
        for (w in listOf("Delete", "Delete playlist", "Leave the Jam", "Sign out")) { assertEquals(Color(0xFFFF7A8A), DangerInk.of(w, Color.White)); assertEquals(Color(0xFFB3261E), DangerInk.of(w, Color.Black)) }
        for (w in listOf("Remove from playlist", "Sign in", "Keep it", "Deleted songs", "End of this song")) assertNull(w, DangerInk.of(w, Color.White))
    }
}
