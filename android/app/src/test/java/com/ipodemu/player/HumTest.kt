package com.ipodemu.player

import org.junit.Assert.assertEquals
import org.junit.Test

/** Hum to search on the phone (queue 1b5): FLACie Web's /api/hum answer read as songs, best first. */
class HumTest {
    @Test fun the_answer_is_read_best_first() {
        val h = Hum.parse("""{"songs":[{"path":"/p/2","title":"Two","artist":"B","artKey":"k2","sure":91},{"path":"/p/1","title":"One","artist":"A","artKey":null,"sure":62}]}""")
        assertEquals(listOf("Two", "One"), h.map { it.title })
        assertEquals(91, h[0].sure); assertEquals("/p/1", h[1].path)
    }

    @Test fun nothing_or_a_bad_answer_is_no_songs() {
        assertEquals(0, Hum.parse("""{"songs":[]}""").size)
        assertEquals(0, Hum.parse("""{"error":"Hum to search isn't ready on this server."}""").size)
        assertEquals(0, Hum.parse("nope").size)
        assertEquals("Hum to search isn't ready on this server.", Hum.error("""{"error":"Hum to search isn't ready on this server."}"""))
    }
}
