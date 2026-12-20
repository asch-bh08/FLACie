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
    }
}
