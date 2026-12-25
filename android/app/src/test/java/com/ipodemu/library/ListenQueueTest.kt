package com.ipodemu.library

import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File
import java.io.IOException
import java.nio.file.Files

/** What the phone heard and liked reaches the server once each, in order, however long the phone was offline. */
class ListenQueueTest {
    private fun dir(): File = Files.createTempDirectory("listen").toFile()
    private fun ev(i: Int) = ListenEventJson("id$i", ListenKind.PLAY, 1_000L + i, "p$i", "Song $i", "Artist", 40.0, 200.0, "autoplay")

    @Test fun Days_offline_send_every_event_once_in_order() = runBlocking {
        val d = dir()
        val q = ListenQueue(d, "u")
        repeat(500) { q.add(ev(it)) }
        // the app restarts while still offline: the events are still there
        val again = ListenQueue(d, "u")
        assertEquals(500, again.pending().size)
        val received = ArrayList<ListenEventJson>(); var calls = 0
        SyncRetry.attempt(listOf(0L)) {
            again.flush { batch -> calls++; if (calls == 1) throw IOException("offline"); received.addAll(batch) }
        }
        assertEquals((0 until 500).map { "id$it" }, received.map { it.id })
        assertEquals(500, received.map { it.id }.toSet().size)
        assertTrue(again.pending().isEmpty())
        assertTrue(ListenQueue(d, "u").pending().isEmpty())
    }

    // 4k3, 25 Dec: one failed read at the start of the app set every waiting play aside
    @Test fun A_disk_that_fails_for_a_moment_loses_no_plays() {
        val d = dir(); ListenQueue(d, "u").add(ev(1)); var fails = 2
        assertEquals(listOf("id1"), ListenQueue(d, "u") { f -> if (fails-- > 0) throw IOException("I/O error") else f.readText() }.pending().map { it.id })
    }

    @Test fun A_failed_send_keeps_the_events() {
        val q = ListenQueue(dir(), "u")
        q.add(ev(1)); q.add(ev(2))
        try { q.flush { throw IOException("down") } } catch (_: IOException) { }
        assertEquals(listOf("id1", "id2"), q.pending().map { it.id })
    }

    @Test fun The_body_is_what_the_server_reads() {
        val o = org.json.JSONObject(ListenQueue.body(listOf(ev(7))))
        val e = o.getJSONArray("events").getJSONObject(0)
        assertEquals("id7", e.getString("id")); assertEquals(0, e.getInt("kind")); assertEquals(1_007L, e.getLong("at"))
        assertEquals("p7", e.getString("path")); assertEquals(40.0, e.getDouble("heard"), 0.0); assertEquals(200.0, e.getDouble("length"), 0.0)
        assertEquals("autoplay", e.getString("context"))
        assertEquals(3, ListenKind.THUMB_DOWN); assertEquals(4, ListenKind.LESS_LIKE_THIS)
    }

    @Test fun Skip_and_finish_are_measured_from_heard_time() {
        // 20 s heard, then on to the next song: a skip
        val m = PlayMeter()
        m.start(0L, playing = true)
        assertTrue(ListenRules.isSkip(m.end(20_000L)))
        // half the song heard, then a seek to the end: the position reached the end but only 100 s were heard, so not a finish
        m.start(0L, playing = true)
        m.seeked()
        val heard = m.end(100_000L)
        assertEquals(100.0, heard, 0.01)
        assertFalse(ListenRules.isFinish(heard, 200.0))
        assertFalse(ListenRules.isSkip(heard))
        // paused for a while in the middle: the pause does not count
        m.start(0L, playing = true); m.playing(false, 60_000L); m.playing(true, 600_000L)
        assertEquals(180.0, m.end(720_000L), 0.01)
        assertTrue(ListenRules.isFinish(180.0, 200.0))
        // at double speed, 100 s of listening is 200 s of song
        m.start(0L, playing = true, rate = 2f)
        assertTrue(ListenRules.isFinish(m.end(100_000L), 200.0))
    }

    @Test fun Events_queued_as_one_account_are_never_sent_as_another() {
        val d = dir()
        val a = ListenQueue(d, "userA")
        a.add(ev(1)); a.add(ev(2))
        // B signs in on this phone: B's queue has nothing of A's
        val b = ListenQueue(d, "userB")
        val sent = ArrayList<ListenEventJson>()
        b.flush { sent.addAll(it) }
        assertTrue(sent.isEmpty())
        // and signing out / switching clears every queue on the phone
        ListenQueue.clearAll(d)
        assertTrue(ListenQueue(d, "userA").pending().isEmpty())
    }

    @Test fun A_corrupt_file_is_kept_aside_not_overwritten() {
        val d = dir()
        File(d, "listen-queue-u.json").writeText("{not json")
        val q = ListenQueue(d, "u")
        assertTrue(q.pending().isEmpty())
        q.add(ev(1))
        assertEquals("{not json", File(d, "listen-queue-u.json.bad").readText())
    }

    @Test fun A_save_cut_short_by_a_crash_is_picked_up_from_the_temp_file() {
        val d = dir()
        val q = ListenQueue(d, "u"); q.add(ev(1)); q.add(ev(2))
        // the crash came after the main file was gone and before the new one took its place
        val main = File(d, "listen-queue-u.json"); main.renameTo(File(d, "listen-queue-u.json.tmp"))
        assertEquals(listOf("id1", "id2"), ListenQueue(d, "u").pending().map { it.id })
    }

    @Test fun The_car_surface_and_hour_are_kept_and_old_events_still_load() {
        val d = dir()
        val q = ListenQueue(d, "u")
        q.add(ListenEventJson("car1", ListenKind.PLAY, 1_000L, "p", "U Got 2 Know", "Cappella", 200.0, 200.0, null, "car", 8))
        val back = ListenQueue(d, "u").pending().single()
        assertEquals("car", back.surface); assertEquals(8, back.hour)
        assertTrue(ListenQueue.body(listOf(back)).contains("\"surface\":\"car\""))
        val old = ListenEventJson.from(org.json.JSONObject("{\"id\":\"o\",\"kind\":0,\"at\":1,\"path\":\"p\",\"title\":\"t\",\"artist\":\"a\",\"context\":null}"))
        assertEquals(null, old.surface); assertEquals(null, old.hour)
    }
}
