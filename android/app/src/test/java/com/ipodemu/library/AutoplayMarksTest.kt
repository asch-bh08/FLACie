package com.ipodemu.library

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** The songs Autoplay chose stay known as its own, the newest above all (26 Dec): after many of them any 200 were kept. */
class AutoplayMarksTest {
    @Test fun theNewestStay() {
        val marks = LinkedHashSet<String>()
        for (i in 1..AutoplayMarks.MOST + 1) AutoplayMarks.add(marks, listOf("song-$i"))
        assertEquals((AutoplayMarks.MOST + 2 - AutoplayMarks.KEPT..AutoplayMarks.MOST + 1).map { "song-$it" }, marks.toList())
    }

    @Test fun aSongChosenAgainIsNewAgain() {
        val marks = LinkedHashSet<String>()
        AutoplayMarks.add(marks, (1..AutoplayMarks.MOST).map { "song-$it" })
        AutoplayMarks.add(marks, listOf("song-1", "song-new"))
        assertTrue("song-1" in marks); assertTrue("song-new" in marks); assertEquals(AutoplayMarks.KEPT, marks.size)
    }
}
