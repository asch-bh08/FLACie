package com.ipodemu.library

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** The same cases as the web's StationPictureTests (4v7). */
class StationPictureTest {
    @Test fun ownPictureOnlyWhenSquareAndLargeEnough() {
        assertTrue(StationPicture.ownFits(180, 180)); assertTrue(StationPicture.ownFits(96, 96)); assertTrue(StationPicture.ownFits(100, 109))
        assertFalse(StationPicture.ownFits(64, 64)); assertFalse(StationPicture.ownFits(400, 180))
    }

    @Test fun shapeAndColoursAsTheWeb() {
        fun shape(n: String) = StationPicture.shapes[StationPicture.shape(n)].name
        assertEquals("sax", shape("Harbour Jazz")); assertEquals("disco", shape("KISS Dance")); assertEquals("talk", shape("Big Talk Radio"))
        assertEquals(4533, StationPicture.seed("City One"))
    }

    @Test fun longNamesTakeTwoLines() {
        assertEquals(listOf("Sunday Soul", "Sessions"), StationPicture.lines("Sunday Soul Sessions"))
    }
}
