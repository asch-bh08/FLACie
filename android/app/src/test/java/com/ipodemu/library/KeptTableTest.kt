package com.ipodemu.library

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.io.File

/** 3y8, 23 Dec: the server's tables are fetched and read in once, not at every start. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], application = android.app.Application::class)
class KeptTableTest {
    private val dir = File(System.getProperty("java.io.tmpdir"), "kept-" + System.nanoTime()).apply { mkdirs(); deleteOnExit() }
    private val file = File(dir, "table.json")

    @Test fun theSameTableIsNotSentOrReadAgain() {
        val t = KeptTable(file); val asked = ArrayList<String?>(); var read = 0
        t.refresh(false, { asked += it; KeptTable.Answer("one", "\"1\"") }) { read++ }
        t.refresh(true, { asked += it; null }) { read++ }
        assertEquals(listOf(null, "\"1\""), asked); assertEquals(1, read); assertEquals("one", file.readText())
        t.refresh(true, { asked += it; KeptTable.Answer("two", "\"2\"") }) { read++ }
        assertEquals("two", file.readText()); assertEquals("\"2\"", t.mark()); assertEquals(2, read)
    }

    @Test fun aKeptTableThatWasNotReadInIsFetchedWhole() {
        KeptTable(file).refresh(false, { KeptTable.Answer("one", "\"1\"") }) { }
        KeptTable(file).refresh(false, { assertNull(it); KeptTable.Answer("one", "\"1\"") }) { }
        file.delete()
        assertNull(KeptTable(file).mark())
    }

    @Test fun aTableThatCannotBeReadLeavesTheKeptOne() {
        val t = KeptTable(file); t.refresh(false, { KeptTable.Answer("one", "\"1\"") }) { }
        try { t.refresh(true, { KeptTable.Answer("broken", "\"2\"") }) { throw java.io.IOException("broken") } } catch (_: java.io.IOException) { }
        assertEquals("one", file.readText()); assertEquals("\"1\"", t.mark())
        t.refresh(true, { KeptTable.Answer("no mark", null) }) { }   // an older server
        assertEquals("no mark", file.readText()); assertNull(t.mark())
    }

    @Test fun theFactsAreReadAsTheyCome() {
        AudioFacts.read("""{"pending":3,"new":{"x":[1]},"facts":{"a/b.flac":["flac",96000,24,2900],"c":["mp3",44100,0,320,"more"]}}""".reader())
        assertEquals(2, AudioFacts.size); assertEquals(3, AudioFacts.pending)
        try { AudioFacts.read("""{"pending":0,"facts":{"a":["fl""".reader()) } catch (_: java.io.IOException) { }
        assertEquals(2, AudioFacts.size)   // half a table changes nothing
        AudioFacts.read("""{"pending":0,"facts":{}}""".reader())
    }
}
