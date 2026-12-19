package com.ipodemu.library

import org.junit.Assert.assertEquals
import org.junit.Test

// owner, 18 Dec (2g2 on 2d1/1y5): "Yeah just do shared with you": playlists someone else shared (or made public) are a group of their own, after yours
class SharedWithYouTest {
    private fun pl(id: String, theirs: Boolean = false) = UserPlaylist(id, id, mutableListOf(), jfId = id, theirs = theirs)

    @Test fun yours_first_then_shared_with_you_in_the_same_order() {
        val g = SharedWithYou.split(listOf(pl("a"), pl("b", true), pl("c"), pl("d", true)))
        assertEquals(listOf("a", "c"), g.mine.map { it.id })
        assertEquals(listOf("b", "d"), g.shared.map { it.id })
    }

    @Test fun no_group_when_nobody_shared_anything() {
        assertEquals(emptyList<UserPlaylist>(), SharedWithYou.split(listOf(pl("a"))).shared)
    }
}
