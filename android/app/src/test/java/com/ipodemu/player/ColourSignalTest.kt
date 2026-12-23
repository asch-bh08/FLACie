package com.ipodemu.player

import org.junit.Assert.assertEquals
import org.junit.Test

/** What a page says about the colours it stands in (4d4, 23 Dec): pictures and walks wait for "cover". */
class ColourSignalTest {
    @Test fun only_the_covers_own_colours_count_as_the_covers() {
        assertEquals("cover", ColourSignal.from("a", read = true, any = true))
        assertEquals("last", ColourSignal.from("a", read = false, any = true))
        assertEquals("default", ColourSignal.from("a", read = false, any = false))
    }

    @Test fun a_song_without_a_cover_has_nothing_to_wait_for() = assertEquals("none", ColourSignal.from(null, read = false, any = true))
}
