package com.ipodemu.library

import com.ipodemu.App
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotSame
import org.junit.Assert.assertSame
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config

/** 4i2, 25 Dec: putting the library together again with nothing new in it sorts nothing; anything new still shows at once. Counted, in the real app. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class LibraryAgainTest {
    private fun song(i: Int, title: String = "Song $i") = Track("jellyfin:item/again$i", title, "Artist ${i % 5}", "Album ${i % 9}", "Artist ${i % 5}", "House", i, 1,
        180_000, 2010, true, null, 1_700_000_000_000L - i, 1_000_000, TrackSource.JELLYFIN)

    @Test fun theSameSongsAgainAreNotSortedAgain() {
        val lib = (RuntimeEnvironment.getApplication() as App).library
        val all = List(200) { song(it) }
        lib.fitShow(all)
        val songs = lib.songs(); val made = lib.viewsMade
        assertEquals(200, songs.size)
        repeat(3) { lib.fitShow(all.map { it.copy() }) }
        assertEquals("sorted again for the same songs", made, lib.viewsMade)
        assertSame("the lists the pages hold stay the same ones", songs, lib.songs())

        lib.fitShow(all.map { if (it.path == "jellyfin:item/again3") song(3, "Aardvark") else it })
        assertEquals(made + 1, lib.viewsMade); assertNotSame(songs, lib.songs())
        assertEquals("Aardvark", lib.songs().first().title)
        lib.fitShow(all.drop(1))
        assertEquals("a song that is gone is gone", 199, lib.songs().size)
    }

    /** 4l1, 26 Dec: a catalogue page asks which copy is the library's own; one lookup, the album's copy, and a change of the library shows. */
    @Test fun theLibrarysOwnCopyIsFoundByName() {
        val lib = (RuntimeEnvironment.getApplication() as App).library
        val all = List(50) { song(it) }
        lib.fitShow(all)
        for (t in listOf(song(8), song(49))) assertEquals(t.path, lib.findSong(t.title, t.artist)?.path)
        assertSame("made once per library", lib.byMatch(), lib.byMatch())
        assertEquals(null, lib.findSong("Not here", "Nobody"))
        lib.fitShow(all.filter { it.title != "Song 49" })
        assertEquals("a song that is gone is not owned any more", null, lib.findSong("Song 49", "Artist 4"))
    }
}
