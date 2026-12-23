package com.ipodemu.library

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** Songs on a CD (4e6, 23 Dec): what the phone asks /api/cd/plan and what it reads from the answer. */
class CdDiscsTest {
    @Test fun theQuestionSaysTheYearsTheDiscsAndWhatIsLeftOut() {
        assertEquals("/api/cd/plan?from=1980&to=1999&discs=2", CdDiscs.path(1980, 1999, 2))
        assertEquals("/api/cd/plan?from=0&to=9999&discs=1&playlist=a+b&without=jf%3A1&without=jf%3A2", CdDiscs.path(0, 9999, 1, "a b", listOf("jf:1", "jf:2")))
    }

    @Test fun theDiscsComeWithTheirSongsAndLinks() {
        val p = CdDiscs.parse("""{"name":"80s and 90s favourites","left":12,"fitsMs":4770000,"discs":[{"ms":4769000,"link":"/api/cd/ab","songs":[{"path":"jf:1","title":"One","artist":"A","album":"LP","durationMs":200000,"year":1984}]}]}""")
        assertEquals("80s and 90s favourites", p.name); assertEquals(12, p.left); assertEquals("79:30", CdDiscs.clock(p.fitsMs)); assertEquals("79:29", CdDiscs.clock(p.discs[0].ms))
        assertEquals("/api/cd/ab", p.discs[0].link); assertEquals(1984, p.discs[0].songs[0].year); assertEquals("jf:1", p.discs[0].songs[0].pick.path)
    }

    @Test fun noFavouritesIsNoDisc() { assertTrue(CdDiscs.parse("""{"name":"Favourites","left":0,"fitsMs":4770000,"discs":[]}""").discs.isEmpty()) }
}
