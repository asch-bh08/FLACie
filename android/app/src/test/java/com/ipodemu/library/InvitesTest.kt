package com.ipodemu.library

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** 2c6 (owner, 17 Dec: "…"): the server's invites read, and each one told once. */
class InvitesTest {
    private val json = """{"invites":[{"id":"a1","from":"Alex","kind":"station","what":"backroads","name":"Backroads","at":1000},{"id":"z9","from":"Sam","kind":"jam","what":"g1","name":"Sam's Jam","at":500}]}"""

    @Test fun reads_the_list_newest_first() {
        val l = Invite.list(json)
        assertEquals(listOf("a1", "z9"), l.map { it.id })
        assertEquals("Alex invited you to Backroads", l[0].line)
        assertEquals("Live station", l[0].sub)
        assertEquals("Jam: listen together", l[1].sub)
    }

    @Test fun each_invite_is_told_once() {
        val s = InviteSeen(); val l = Invite.list(json)
        assertEquals("a1", s.news(l, 1000)?.id)
        assertNull(s.news(l, 1000))
        assertNull(s.news(emptyList(), 1000))
        assertEquals("a1", s.news(l, 1000)?.id)   // dismissed elsewhere, then sent again: told again
    }

    @Test fun reads_people() =
        assertEquals(listOf(Person("p1", "Dad")), Invite.people("""[{"id":"p1","name":"Dad"},{"id":"","name":"x"}]"""))
}

/** 3y8, 23 Dec: the line for invites leaves the phone's radio alone in the pocket. */
class InvitePaceTest {
    @org.junit.Test fun inThePocketTheLineIsHeldLongerAndAServerOutOfReachIsAskedLessAndLess() {
        org.junit.Assert.assertEquals(25, InvitePace.hold(true)); org.junit.Assert.assertEquals(80, InvitePace.hold(false))
        org.junit.Assert.assertEquals(listOf(5L, 10L, 20L, 40L, 80L, 120L, 120L), (1..7).map { InvitePace.retryMs(it, false) / 1000 })
        org.junit.Assert.assertEquals(listOf(5L, 10L, 10L), listOf(1, 2, 400).map { InvitePace.retryMs(it, true) / 1000 })
    }
}
