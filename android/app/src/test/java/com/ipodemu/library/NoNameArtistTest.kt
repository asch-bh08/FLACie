package com.ipodemu.library

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** Owner, 11 Dec ("LOL" at a Various Artists card): no-name credits are never an artist. */
class NoNameArtistTest {
    @Test fun noNamesAreNotArtists() {
        for (n in listOf("", "  ", "Various Artists", "various", "VA", "Unknown Artist", "unknown", "<unknown>")) assertTrue(n, noNameArtist(n))
        for (n in listOf("Blur", "Vanessa Carlton", "Various Cruelties", "Unknown Mortal Orchestra")) assertFalse(n, noNameArtist(n))
    }
}
