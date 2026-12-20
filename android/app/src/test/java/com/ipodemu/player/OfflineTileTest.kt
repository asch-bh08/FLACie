package com.ipodemu.player

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** Library's Offline music tile (owner, 20 Dec, 3g9: "…"). */
class OfflineTileTest {
    @Test fun a_listener_with_songs_offline_sees_it() = assertTrue(OfflineTile.shown(admin = false, offlineSongs = 12, waiting = 0, autoLiked = false))
    @Test fun a_listener_with_liked_songs_on_auto_sees_it_so_it_can_be_switched_off() = assertTrue(OfflineTile.shown(admin = false, offlineSongs = 0, waiting = 0, autoLiked = true))
    @Test fun songs_still_coming_count() = assertTrue(OfflineTile.shown(admin = false, offlineSongs = 0, waiting = 3, autoLiked = false))
    @Test fun a_listener_with_nothing_offline_does_not() = assertFalse(OfflineTile.shown(admin = false, offlineSongs = 0, waiting = 0, autoLiked = false))
    @Test fun the_admin_always_does() = assertTrue(OfflineTile.shown(admin = true, offlineSongs = 0, waiting = 0, autoLiked = false))
}
