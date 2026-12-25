package com.ipodemu.library

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import java.io.File

// 25 Dec, 4k5: a playlist somebody shared says who made it.
class ListMakersTest {
    private fun file() = File.createTempFile("makers", ".json").also { it.delete(); it.deleteOnExit() }
    private fun pl(jf: String?, theirs: Boolean = true) = UserPlaylist("p", "p", mutableListOf(), jfId = jf, theirs = theirs)

    @Test fun the_name_is_known_at_once_and_after_a_restart_however_the_id_is_written() {
        val f = file(); val m = ListMakers(f)
        m.take("me", """{"AA-11":"Dad"}""")
        assertEquals("Dad", m.of(pl("aa11"), "me")); assertEquals("Dad", ListMakers(f).of(pl("AA11"), "me"))
        assertEquals("From Dad · 18\u00a0songs", ListMakers.line("Dad", "18 songs")); assertEquals("18 songs", ListMakers.line(null, "18 songs"))
    }

    @Test fun nothing_is_said_about_your_own_an_unknown_one_or_to_another_account() {
        val m = ListMakers(file()); m.take("me", """{"a":"Dad","b":null,"c":" "}""")
        assertNull(m.of(pl("a", theirs = false), "me")); assertNull(m.of(pl("b"), "me")); assertNull(m.of(pl("c"), "me")); assertNull(m.of(pl(null), "me")); assertNull(m.of(null, "me"))
        assertNull(m.of(pl("a"), "somebody else")); assertNull(m.of(pl("a"), ""))
    }

    @Test fun a_bad_answer_or_a_damaged_file_breaks_nothing_and_one_taken_back_goes() {
        val f = file(); val m = ListMakers(f); m.take("me", """{"a":"Dad"}""")
        m.take("me", "<html>"); assertEquals("Dad", m.of(pl("a"), "me"))
        m.take("me", "{}"); assertNull(m.of(pl("a"), "me"))
        f.writeText("{ half"); assertNull(ListMakers(f).of(pl("a"), "me"))
    }
}
