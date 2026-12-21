package com.ipodemu.player

import org.junit.Assert.assertFalse
import org.junit.Test

/** Owner, 21 Dec, 3o5: "…": no button throws sparks any more. */
class NoSparksTest {
    @Test fun buttonsThrowNoSparks() = assertFalse(Sparks.ON)
}
