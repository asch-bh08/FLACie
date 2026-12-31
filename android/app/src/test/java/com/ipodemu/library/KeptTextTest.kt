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

    @Test fun readableAgainItIsTakenInAndNothingOfEitherIsLost() {
        kept().write(one); broken = setOf(file, copy)
        val k = kept(); k.read(); var got = ""; k.late = { got = it; k.adopted(); k.write(two) }
        assertFalse(k.write("{}")); assertEquals("still away: not asked", "", got)
        broken = emptySet(); assertFalse(k.write("{}")); assertEquals(one, got); assertEquals("what the owner joined is saved", two, kept().read())
    }

    @Test fun onlyTheCopyReadableTheFileIsPutAsideBeforeItIsWrittenOver() {
        kept().write(one); file.writeText(two); broken = setOf(file); val k = kept(); assertEquals(one, k.read())
        assertTrue(k.write("""{"n":3}""")); assertTrue(k.setAside); assertEquals(two, File(dir, "a.json.damaged").readText())
    }

    @Test fun likesOfBeforeJoinTheOnesMadeWhileTheFileWasAway() {
        val saved = """{"fav":["/m/a.flac"],"plays":{"/m/a.flac":3},"lists":[{"id":"u1","n":"pop","p":["/m/a.flac"],"m":1,"jf":""}]}"""
        val f = File(dir, "userdata.json"); f.mkdir()   // a folder in its place: it can't be read
        val ud = UserData(dir); ud.toggleFavorite("/m/b.flac"); f.delete(); f.writeText(saved)
        ud.toggleFavorite("/m/c.flac")
        val until = System.currentTimeMillis() + 30_000   // written beside the main thread
        while ("/m/a.flac" !in ud.favorites && System.currentTimeMillis() < until) Thread.sleep(20)
        assertEquals(setOf("/m/a.flac", "/m/b.flac", "/m/c.flac"), ud.favorites.toSet()); assertEquals("pop", ud.playlists.single().name)
        // (its size first, and read seldom: a file open for reading can't be swapped on Windows, and the test held up the save it waited for, 31 Dec)
        val kept = File(dir, "userdata.json.bak"); until { f.length() != saved.length.toLong() && kept.length() == f.length() }
        until(500) { UserData(dir).favorites.size == 3 }
        assertEquals("and saved so", 3, UserData(dir).favorites.size)
    }

    @Test fun neverReadableAgainItIsMovedAsideSoThatSavingGoesOn() {
        kept().write(one); broken = setOf(file, copy); val k = kept(); k.read(); clock = 2 * MINUTE
        assertTrue(k.write(two)); broken = emptySet(); assertEquals(two, kept().read()); assertTrue(k.setAside)
        val next = kept(); next.read(); assertEquals("readable at a later start: given once more to be joined", one, next.older())
        assertTrue(next.write(two)); assertNull("and let go once it is saved", kept().older()); assertFalse(next.setAside)
    }

    @Test fun likesAndPlaylistsComeBackFromTheCopy() {
        val saved = """{"fav":["/m/a.flac"],"ratings":[],"lists":[{"id":"u1","n":"pop","p":["/m/a.flac"],"m":1,"jf":""}]}"""
        File(dir, "userdata.json.bak").writeText(saved); File(dir, "userdata.json").writeText(saved.take(40))
        val ud = UserData(dir); assertTrue("/m/a.flac" in ud.favorites); assertEquals("pop", ud.playlists.single().name)
    }

    @Test fun theDeletedPlaylistsKeptForRecoveryComeBackFromTheCopy() {
        val f = File(dir, "playlist-backups.json"); val copy = File(dir, "playlist-backups.json.bak")
        // (looked at by size only until both are written: on Windows a file that is open for reading can't be swapped, and the test held up the save it waited for, 31 Dec)
        fun delete(name: String) { val before = f.length(); val ud = UserData(dir); val p = ud.createPlaylist(name); ud.deletePlaylist(p.id); until { f.length() != before && copy.length() == f.length() }; assertTrue(name in f.readText() && name in copy.readText()) }
        delete("first"); f.writeText(f.readText().take(20)); delete("second")
        assertEquals(listOf("second", "first"), org.json.JSONArray(f.readText()).let { a -> List(a.length()) { a.getJSONObject(it).getString("n") } })
    }

    @Test fun theOfflineListSaysWhenItCouldNotBeRead() {
        assertFalse(com.ipodemu.library.offline.OfflineManager.readIndex(dir).file!!.unreadable)
        File(dir, "offline.json").mkdir()   // a folder in its place: it can't be read, whoever runs the test
        assertTrue(com.ipodemu.library.offline.OfflineManager.readIndex(dir).file!!.unreadable)
    }

    @Test fun signedOutNothingOfThatPersonComesBack() {
        val saved = """{"fav":["/m/a.flac"],"lists":[]}"""; val f = File(dir, "userdata.json"); f.mkdir()   // it can't be read
        val ud = UserData(dir); f.delete(); f.writeText(saved); File(dir, "userdata.json.bak").writeText(saved)
        ud.clearPersonal(); assertFalse("gone at once, not with a later save", f.exists() && "a.flac" in f.readText())
        ud.toggleFavorite("/m/b.flac"); until(500) { f.exists() && "b.flac" in f.readText() }
        assertEquals(setOf("/m/b.flac"), ud.favorites.toSet()); assertEquals(setOf("/m/b.flac"), UserData(dir).favorites.toSet())
    }

    @Test fun theNewerCopyOfAPlaylistStaysWhenTheFileComesBack() {
        fun saved(songs: String, at: Int) = """{"lists":[{"id":"u1","n":"pop","p":[$songs],"m":$at,"jf":""}]}"""
        File(dir, "userdata.json").writeText(saved("\"/m/a.flac\"", 5)); File(dir, "userdata.json.away").writeText(saved("\"/m/a.flac\",\"/m/b.flac\"", 9))
        assertEquals(listOf("/m/a.flac", "/m/b.flac"), UserData(dir).playlists.single().paths)
        File(dir, "userdata.json.away").writeText(saved("\"/m/c.flac\"", 2)); assertEquals(listOf("/m/a.flac"), UserData(dir).playlists.single().paths)
    }

    @Test fun noRoomForTheCopyLeavesNoOldOneBehind() {
        val k = kept(); k.write(one); File(dir, "a.json.bak.tmp").mkdir()   // the copy can't be written
        assertTrue(k.write(two)); assertFalse(copy.exists()); assertEquals(two, kept().read())
    }

    private fun until(every: Long = 20, done: () -> Boolean) { val end = System.currentTimeMillis() + 30_000; while (!done() && System.currentTimeMillis() < end) Thread.sleep(every) }

    private companion object { const val MINUTE = 60_000L }
}
