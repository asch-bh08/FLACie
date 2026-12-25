package com.ipodemu.library

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

// owner, 18 Dec (2g2 on 2d1/1y5): "…": playlists someone else shared are a group of their own, after yours.
// owner, 19-20 Dec (3d2): "…": a public one (open to everyone) sits with yours and counts in "All N"; only one shared with you by name stays apart.
class SharedWithYouTest {
    private fun pl(id: String, theirs: Boolean = false, toMe: Boolean = false) = UserPlaylist(id, id, mutableListOf(), jfId = id, theirs = theirs, toMe = toMe)

    @Test fun yours_and_public_first_then_shared_with_you_by_name_in_the_same_order() {
        val g = SharedWithYou.split(listOf(pl("a"), pl("b", true, toMe = true), pl("c"), pl("pub", true), pl("d", true, toMe = true)))
        assertEquals(listOf("a", "c", "pub"), g.mine.map { it.id })
        assertEquals(listOf("b", "d"), g.shared.map { it.id })
    }

    @Test fun no_group_when_nobody_shared_anything_by_name() {
        assertEquals(emptyList<UserPlaylist>(), SharedWithYou.split(listOf(pl("a"), pl("pub", true))).shared)
    }

    private val me = "0123456789abcdef0123456789abcdef"
    private val dashed = "01234567-89ab-cdef-0123-456789abcdef"

    @Test fun named_in_the_shares_and_not_public_is_shared_with_me() =
        assertTrue(PlaylistMerge.sharedToMe(200, """{"OpenAccess":false,"Shares":[{"UserId":"$dashed","CanEdit":false}]}""", me))

    @Test fun a_public_playlist_is_not_shared_with_me_by_name() =
        assertFalse(PlaylistMerge.sharedToMe(200, """{"OpenAccess":true,"Shares":[]}""", me))

    @Test fun public_wins_even_when_i_am_named_too() =
        assertFalse(PlaylistMerge.sharedToMe(200, """{"OpenAccess":true,"Shares":[{"UserId":"$me"}]}""", me))

    @Test fun the_merge_marks_which_ones_were_shared_with_me_by_name() {
        val lists = ArrayList<UserPlaylist>()
        PlaylistMerge.fromJellyfin(lists, listOf(Triple("p1", "Paper Planes", emptyList()), Triple("p2", "Dad's mix", emptyList())), 0, emptySet(), emptySet(),
            HashMap(), theirs = setOf("p1", "p2"), toMe = setOf("p2"))
        assertEquals(listOf(false, true), lists.map { it.toMe })
        assertEquals(listOf("jfp1"), SharedWithYou.split(lists).mine.map { it.id })
    }

    @Test fun somebody_elses_are_not_offered_to_be_changed() {
        val own = UserPlaylist("a", "Mine", mutableListOf())
        val named = UserPlaylist("b", "Dad's", mutableListOf(), theirs = true, toMe = true)
        val public = UserPlaylist("c", "Everyone's", mutableListOf(), theirs = true)
        org.junit.Assert.assertEquals(listOf("a"), SharedWithYou.editable(listOf(named, own, public)).map { it.id })
    }
}
