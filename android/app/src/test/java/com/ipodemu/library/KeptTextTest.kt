package com.ipodemu.library

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File
import java.io.IOException

/** 4k3, 24 Dec: the server lost its sound index because a file that could not be read for a moment was saved over with nothing. The phone kept its likes,
 *  playlists and list of offline songs the same way (and would have deleted every saved song as nobody's). */
class KeptTextTest {
    private val dir = kotlin.io.path.createTempDirectory("kept").toFile()
    private val file = File(dir, "a.json"); private val copy = File(dir, "a.json.bak")
    private var broken = emptySet<File>(); private var clock = 0L
    private fun kept() = KeptText(file, { org.json.JSONObject(it); true }, { if (it in broken) throw IOException("I/O error") else it.readText() }, { clock })
    private val one = """{"n":1}"""; private val two = """{"n":2}"""

    @Test fun aFirstStartHasNothingAndSaves() { val k = kept(); assertNull(k.read()); assertFalse(k.unreadable); assertTrue(k.write(one)); assertEquals(one, kept().read()); assertEquals(one, copy.readText()) }

    @Test fun cutOffHalfWayTheCopyIsUsedAndTheDamagedOneKept() {
        kept().write(one); file.writeText("""{"n":""")
        assertEquals(one, kept().read()); assertEquals("""{"n":""", File(dir, "a.json.damaged").readText())
    }

    @Test fun notReadableTheCopyIsUsed() { kept().write(one); broken = setOf(file); val k = kept(); assertEquals(one, k.read()); assertFalse(k.unreadable) }

    @Test fun neitherReadableNothingIsWrittenOverThem() {
        kept().write(one); broken = setOf(file, copy)
        val k = kept(); assertNull(k.read()); assertTrue(k.unreadable); assertFalse(k.write("{}"))
        broken = emptySet(); clock = 10 * MINUTE
        assertFalse("there again: the next start takes it in", k.write("{}")); assertEquals(one, kept().read())
    }

    @Test fun neverReadableAgainItIsMovedAsideSoThatSavingGoesOn() {
        kept().write(one); broken = setOf(file, copy); val k = kept(); k.read(); clock = 2 * MINUTE
        assertTrue(k.write(two)); broken = emptySet(); assertEquals(two, kept().read()); assertTrue(File(dir, "a.json.damaged").exists())
    }

    @Test fun likesAndPlaylistsComeBackFromTheCopy() {
        val saved = """{"fav":["/m/a.flac"],"ratings":[],"lists":[{"id":"u1","n":"pop","p":["/m/a.flac"],"m":1,"jf":""}]}"""
        File(dir, "userdata.json.bak").writeText(saved); File(dir, "userdata.json").writeText(saved.take(40))
        val ud = UserData(dir); assertTrue("/m/a.flac" in ud.favorites); assertEquals("pop", ud.playlists.single().name)
    }

    @Test fun theOfflineListSaysWhenItCouldNotBeRead() {
        assertFalse(com.ipodemu.library.offline.OfflineManager.readIndex(dir).file!!.unreadable)
        File(dir, "offline.json").mkdir()   // a folder in its place: it can't be read, whoever runs the test
        assertTrue(com.ipodemu.library.offline.OfflineManager.readIndex(dir).file!!.unreadable)
    }

    private companion object { const val MINUTE = 60_000L }
}
