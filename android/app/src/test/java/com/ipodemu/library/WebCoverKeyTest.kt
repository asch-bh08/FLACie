package com.ipodemu.library

import org.junit.Assert.assertTrue
import org.junit.Assert.assertFalse
import org.junit.Test

/** A song FLACie downloaded keeps its cover from the web ("ex" key): the phone asks FLACie Web for it, as for "it" covers (queue 1m2, 15 Dec). */
class WebCoverKeyTest {
    @Test fun downloaded_song_covers_come_from_flacie_web() {
        assertTrue(Library.fromWeb("exaHR0cHM6Ly9jZG4"))
        assertTrue(Library.fromWeb("itRXJhc3VyZQ"))
        assertFalse(Library.fromWeb("px123"))
    }
}
