package com.ipodemu.player

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** 4a3: the Library's rows are full, the first playlist fits the rows beside it, and no box borrows another one's cover. */
class LibLookTest {
    @Test fun noRowHasAHole() {
        assertEquals(listOf(2, 1), LibLook.rows(3, 2)); assertEquals(listOf(2, 2, 1), LibLook.rows(5, 2)); assertEquals(listOf(3, 2), LibLook.rows(5, 4)); assertEquals(listOf(4), LibLook.rows(4, 4))
        assertEquals(emptyList<Int>(), LibLook.rows(0, 2))
        for (n in 1..12) for (most in 2..4) { val r = LibLook.rows(n, most); assertEquals(n, r.sum()); assertTrue("$n in $most: $r", r.all { it in 1..most } && r.max() - r.min() <= 1) }
    }

    @Test fun aPhoneShowsSmallOnesBesideTheBigOne() {
        for (w in listOf(320f, 360f, 412f)) {
            val rest = w - 16f - LibLook.leadWidth(w, 13) - LibLook.GAP
            assertTrue("$w: $rest dp beside the big one", rest >= LibLook.small(w) * 1.2f)
        }
    }

    @Test fun fewPlaylistsFillAWideRow() {
        for (w in listOf(690f, 840f, 1280f)) for (n in 3..5) {
            val cols = n / 2; val end = 16f + LibLook.leadWidth(w, n) + cols * (LibLook.small(w) + LibLook.GAP)
            assertTrue("$n on $w end at $end", end >= w - 16f - .5f)
        }
    }

    /** 5a7: beside the name from the smallest phone to a tablet; under it only when the letters are so big that the name's words would break. */
    @Test fun theBigOnesButtonsTakeNoRow() {
        for (w in listOf(320f, 360f, 412f, 600f, 840f)) { val l = LeadLook.of(w - 56f, 1f); assertTrue("$w", l.beside && l.next >= 2) }
        assertTrue(LeadLook.of(412f - 56f, 1.3f).beside); assertTrue(!LeadLook.of(360f - 56f, 2f).beside)
    }

    /** 5a7: on a wide window the card is as high as the two rows beside it; big letters leave room for fewer songs, never for half a one. */
    @Test fun theBigOnesSongsStandInItWhole() {
        for (w in listOf(308f, 900f)) { val s = LibLook.small(1280f)
            assertTrue(LeadLook.of(w - 24f, 1f, LibLook.leadHeight(s, 1f) - 24f).next >= 2)
            assertTrue(LeadLook.of(w - 24f, 2f, LibLook.leadHeight(s, 2f) - 24f).next < LeadLook.of(w - 24f, 1f).next) }
    }

    @Test fun bigTextGetsItsRoom() = assertTrue(LibLook.cell(86f, 1.3f) - 86f >= 1.3f * 40f)

    @Test fun noCoverTwiceWhileThereIsAnother() {
        val c = LibLook.Covers()
        assertEquals("a", c.next(sequenceOf(null, "a", "b"))); assertEquals("b", c.next(sequenceOf("a", "b"))); assertEquals("a", c.next(sequenceOf("a", "b"))); assertEquals(null, c.next(emptySequence()))
    }
}
