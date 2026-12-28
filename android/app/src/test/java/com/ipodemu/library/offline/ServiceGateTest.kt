package com.ipodemu.library.offline

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** 28 Dec: a short song was saved before Android had started the download service; stopping it then closed the whole app. */
class ServiceGateTest {
    @Test fun a_service_on_its_way_is_not_stopped_but_ends_as_it_arrives() {
        val g = ServiceGate(); g.asked()
        assertFalse(g.stopNow()); assertFalse("nothing left to do", g.arrived())
    }
    @Test fun one_that_is_there_is_stopped() {
        val g = ServiceGate(); g.asked(); assertTrue(g.arrived()); assertTrue(g.stopNow())
    }
    @Test fun more_work_before_it_arrives_keeps_it() {
        val g = ServiceGate(); g.asked(); g.stopNow(); g.asked()
        assertTrue(g.arrived()); assertTrue(g.arrived()); assertTrue(g.stopNow())
    }
    @Test fun asked_again_while_there_and_done_at_once() {
        val g = ServiceGate(); g.asked(); g.arrived(); g.asked()
        assertFalse(g.stopNow()); assertFalse(g.arrived())
    }
    @Test fun a_refused_start_is_forgotten() { val g = ServiceGate(); g.asked(); g.refused(); assertTrue(g.stopNow()) }
}
