package com.ipodemu.player

import org.junit.Assert.assertEquals
import org.junit.Test

/** Which device is on top of the Devices page until one is picked (4e2), the same as the web's (WhereStoreTests). */
class DevicesOrderTest {
    private fun top(all: String): String = DevicesOrder.top(all.split(" ").map { it.split(":") }, { it[0] == "self" }, { it[1] == "play" }, { it[1] != "idle" })[0]
    @Test fun whatPlaysIsOnTopThisPhoneFirst() {
        assertEquals("self", top("self:play a:play")); assertEquals("c", top("self:idle a:idle b:song c:play")); assertEquals("a", top("self:song a:play"))
        assertEquals("self", top("self:song a:song")); assertEquals("a", top("self:idle a:song")); assertEquals("self", top("self:idle a:idle"))
    }
}
