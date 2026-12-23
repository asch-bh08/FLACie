package com.ipodemu.library.offline

import com.ipodemu.library.Track
import com.ipodemu.library.TrackSource
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Owner, 20 Dec, 3j7: "…".
 *  A song kept offline whose server file is swapped for a new copy (a new id, matched by title, artist and length): the new copy comes down only
 *  when it is bigger, and the old copy keeps playing until the new one has finished; a same-size or smaller copy leaves the old one alone. */
class OfflineUpgradeTest {
    private fun id(n: Int) = n.toString().padStart(32, '0')
    private fun song(n: Int, size: Long) = Track(
        path = "http://jf/Audio/${id(n)}/stream?static=true", title = "Gold Dust", artist = "DJ Fresh", album = "Al", albumArtist = "DJ Fresh", genre = "DnB",
        trackNo = 1, discNo = 1, durationMs = 200_000, year = 2010, isMusic = true, artKey = "jf${id(n)}", mtime = 0, size = size, source = TrackSource.JELLYFIN)
    private fun kept(size: Long, kbps: Int = 0, saved: Long = size): OfflineIndex = OfflineIndex().apply {
        add(song(1, size), OfflineReason.PLAYLIST, 0L).apply { state = OfflineState.DONE; bytes = saved; total = saved; this.kbps = kbps }
    }

    @Test fun a_bigger_new_copy_is_fetched_and_the_old_one_plays_meanwhile() {
        val ix = kept(8_000_000)
        ix.learn(listOf(song(2, 30_000_000)))
        val fresh = ix.entries.single { it.key == id(2) }
        assertEquals(OfflineState.QUEUED, fresh.state)
        assertEquals(id(1), fresh.replaces)
        assertEquals(OfflineReason.PLAYLIST, fresh.reason)
        assertEquals(id(1), ix[id(2)]!!.key)   // the old copy still plays for the new address
    }

    @Test fun a_same_size_or_smaller_new_copy_leaves_the_old_one() {
        for (size in listOf(8_000_000L, 5_000_000L)) {
            val ix = kept(8_000_000)
            ix.learn(listOf(song(2, size)))
            assertEquals(1, ix.size)
            assertEquals(id(1), ix[id(2)]!!.key)
        }
    }

    @Test fun a_smaller_copy_made_on_the_phone_is_judged_by_the_original_size() {
        // a 64 kbps copy (2 MB) of an 8 MB original: a new 6 MB file is no better than the original, so nothing comes down
        val ix = kept(8_000_000, kbps = 64, saved = 2_000_000)
        ix.learn(listOf(song(2, 6_000_000)))
        assertEquals(1, ix.size)
    }

    @Test fun the_old_copy_goes_only_once_the_new_one_has_finished() {
        val ix = kept(8_000_000)
        ix.learn(listOf(song(2, 30_000_000)))
        val fresh = ix.entries.single { it.key == id(2) }
        fresh.state = OfflineState.DONE
        val old = ix.upgraded(fresh)
        assertEquals(id(1), old?.key)
        assertEquals(1, ix.size)
        assertNull(fresh.replaces)
        assertEquals(id(2), ix[id(2)]!!.key)
    }

    @Test fun a_copy_on_its_way_is_never_taken_off_by_the_playlist_or_favourites_plans() {
        val ix = kept(8_000_000)
        val newer = song(2, 30_000_000)
        val plan = PlaylistKeepPlan.plan(listOf(listOf(newer)), emptySet(), ix)
        assertTrue(plan.removeKeys.isEmpty())
        assertFalse(plan.add.any { it.path == newer.path })
    }

    @Test fun the_link_survives_a_restart() {
        val ix = kept(8_000_000)
        ix.learn(listOf(song(2, 30_000_000)))
        val back = OfflineIndex.decode(ix.encode())
        assertEquals(id(1), back.entries.single { it.key == id(2) }.replaces)
        assertEquals(id(1), back[id(2)]!!.key)   // and with no signal the old copy still plays for the new address
    }

    private fun OfflineIndex.fresh(n: Int = 2) = entries.single { it.key == id(n) }
    private fun OfflineIndex.finish(n: Int, size: Long): OfflineEntry? { val e = fresh(n); e.state = OfflineState.DONE; e.bytes = size; e.total = size; return upgraded(e) }

    @Test fun the_caller_is_told_when_a_bigger_copy_is_put_in_line() {
        val ix = kept(8_000_000)
        assertTrue(ix.learn(listOf(song(2, 30_000_000))))
        assertFalse(ix.learn(listOf(song(2, 30_000_000))))
        assertFalse(kept(8_000_000).learn(listOf(song(2, 8_000_000))))
    }

    @Test fun removing_the_song_takes_both_copies() {
        for (n in listOf(1, 2)) {
            val ix = kept(8_000_000); ix.learn(listOf(song(2, 30_000_000)))
            assertEquals(setOf(id(1), id(2)), ix.removeSong(id(n)).map { it.key }.toSet())
            assertEquals(0, ix.size)
        }
    }

    @Test fun stopping_the_new_copy_keeps_the_old_one_and_does_not_ask_again() {
        val ix = kept(8_000_000); ix.learn(listOf(song(2, 30_000_000)))
        ix.stopUpgrade(ix.fresh())
        assertEquals(id(1), ix.entries.single().key)
        assertEquals(id(1), ix[id(2)]!!.key)
        val back = OfflineIndex.decode(ix.encode())
        assertFalse(back.learn(listOf(song(2, 30_000_000))))
        assertTrue(back.learn(listOf(song(3, 60_000_000))))   // a bigger one still
    }

    @Test fun after_the_swap_a_list_that_names_the_old_address_finds_the_new_copy() {
        val ix = kept(8_000_000); ix.learn(listOf(song(2, 30_000_000))); ix.finish(2, 30_000_000)
        val plan = PlaylistKeepPlan.plan(listOf(listOf(song(1, 8_000_000))), emptySet(), ix)
        assertTrue(plan.add.isEmpty()); assertTrue(plan.removeKeys.isEmpty())
    }

    @Test fun a_song_saved_by_hand_meanwhile_stays_saved_by_hand() {
        val ix = kept(8_000_000); ix.learn(listOf(song(2, 30_000_000)))
        ix.add(song(2, 30_000_000), OfflineReason.MANUAL, 1L)
        ix.finish(2, 30_000_000)
        assertEquals(OfflineReason.MANUAL, ix.fresh().reason)
    }

    @Test fun changed_twice_on_the_server_one_copy_is_left() {
        val ix = kept(8_000_000); ix.learn(listOf(song(2, 30_000_000))); ix.learn(listOf(song(3, 60_000_000)))
        assertEquals(id(1), ix.finish(2, 30_000_000)?.key)
        assertEquals(id(2), ix.finish(3, 60_000_000)?.key)
        assertEquals(id(3), ix.entries.single().key)
    }

    @Test fun a_failed_new_copy_goes_again_when_asked() {
        val ix = kept(8_000_000); ix.learn(listOf(song(2, 30_000_000)))
        ix.fresh().state = OfflineState.FAILED
        assertEquals(OfflineState.DONE, ix[id(2)]!!.state)   // the song still plays
        ix.add(song(2, 30_000_000), OfflineReason.PLAYLIST, 1L)
        assertEquals(OfflineState.QUEUED, ix.fresh().state)
    }

    @Test fun what_came_down_no_bigger_leaves_the_old_copy() {
        val ix = kept(8_000_000); ix.learn(listOf(song(2, 30_000_000)))
        assertFalse(ix.keepOld(ix.fresh(), 30_000_000)); assertEquals(2, ix.size)
        assertTrue(ix.keepOld(ix.fresh(), 7_000_000))
        assertEquals(id(1), ix.entries.single().key)
    }

    @Test fun an_original_is_not_replaced_by_a_smaller_pick_made_since() {
        val old = kept(8_000_000).entries.single()          // about 320 kbps
        assertEquals(0, OfflineUpgrade.pick(old, 64))
        assertEquals(320, OfflineUpgrade.pick(old, 320))    // it came as it is under that pick: the new one follows the pick
        assertEquals(64, OfflineUpgrade.pick(kept(8_000_000, kbps = 64, saved = 2_000_000).entries.single(), 0))
    }

    @Test fun only_songs_the_library_lost_are_looked_for() {
        val ix = kept(8_000_000)
        assertEquals(listOf(id(2)), OfflineUpgrade.candidates(listOf(song(2, 30_000_000)), ix.entries).map { OfflineMath.keyOf(it.path) })
        assertTrue(OfflineUpgrade.candidates(listOf(song(1, 8_000_000), song(2, 30_000_000)), ix.entries).isEmpty())   // a second copy beside it
    }
}
