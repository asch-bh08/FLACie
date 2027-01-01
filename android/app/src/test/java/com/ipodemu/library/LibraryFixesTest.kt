package com.ipodemu.library

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertSame
import org.junit.Assert.assertTrue
import org.junit.Test

/** The server's fixes on the phone (owner, 13 Nov: "…"): version names, songs' own albums, hidden second copies. */
class LibraryFixesTest {
    /** 4w7: the file an earlier version saved is read as it is; the song shows its own album and keeps everything else, its number too. */
    @Test fun aSavedFileOfBeforeStillLoads() {
        val file = java.io.File.createTempFile("library-fixes", ".json"); val id = "e".repeat(32)
        try {
            file.writeText("""{"fixes":[{"id":"$id","title":null,"album":"Lanterns","albumArtist":"Mira Vale","art":null,"artKey":null}],"hidden":[]}""")
            LibraryFixes.load(file); val was = t(id, "Glass", "Road Tape").copy(trackNo = 7)
            assertEquals(was.copy(album = "Lanterns", albumArtist = "Mira Vale"), LibraryFixes.over(was))
        } finally { file.delete(); LibraryFixes.parse("""{"fixes":[],"hidden":[]}""") }
    }

    private fun t(id: String, title: String, album: String) = Track(path = "http://jf/Audio/$id/stream?static=true", title = title, artist = "A", album = album,
        albumArtist = "A", genre = "", trackNo = 1, discNo = 1, durationMs = 200_000, year = 2010, isMusic = true, artKey = "jf$id", mtime = 0, size = 0, source = TrackSource.JELLYFIN)

    @Test fun fixesAreAppliedByJellyfinIdAndCopiesHidden() {
        val a = "a".repeat(32); val b = "b".repeat(32); val c = "c".repeat(32); val d = "d".repeat(32)
        LibraryFixes.parse("""{"fixes":[{"id":"$b","title":"Voodoo People (05 Edit)","album":null,"albumArtist":null,"artKey":null},
            {"id":"$d","title":null,"album":"Doo-Wops & Hooligans","albumArtist":"Bruno Mars","artKey":"ext:abc"}],"hidden":["$c"]}""")
        val keep = t(a, "Voodoo People", "Music for the Jilted Generation")
        val out = LibraryFixes.apply(listOf(keep, t(b, "Voodoo People", "Their Law"), t(c, "Voodoo People", "Greatest Hits"), t(d, "Grenade", "Pop Megahits")))
        assertSame(keep, out[0])
        assertEquals("Voodoo People (05 Edit)", out[1].title)
        assertEquals(Triple("Doo-Wops & Hooligans", "Bruno Mars", "ext:abc"), Triple(out[3].album, out[3].albumArtist, out[3].artKey))
        assertTrue(LibraryFixes.isHidden(out[2])); assertFalse(LibraryFixes.isHidden(out[0]))
        LibraryFixes.parse("""{"fixes":[],"hidden":[]}""")
    }
}

/** Owner, 13 Dec (1b3): "…" for one song: the "…" card showed Jellyfin's picture, not the one FLACie Web shows. */
class LibraryFixesArtTest {
    @org.junit.Test fun anotherDevicesSongShowsTheCoverFlacieWebShows() {
        LibraryFixes.parse("""{"fixes":[{"id":"877E7BB10EEC5EEF416C403EBB265F65","album":"Impossible","artKey":"exCover"}],"hidden":[]}""")
        org.junit.Assert.assertEquals("exCover", LibraryFixes.artFor("877e7bb10eec5eef416c403ebb265f65"))
        org.junit.Assert.assertNull(LibraryFixes.artFor("00000000000000000000000000000000"))
        org.junit.Assert.assertNull(LibraryFixes.artFor(null))
    }
}

/** Owner, 13 Dec (1b3): the phone showed "…" and its cover for a song FLACie Web files under "Impossible": a song asked for by its id gets the fixes too. */
class LibraryFixesOneSongTest {
    @org.junit.Test fun aSongTakenByItsIdHasTheServersAlbumAndCover() {
        LibraryFixes.parse("""{"fixes":[{"id":"877e7bb10eec5eef416c403ebb265f65","album":"Impossible","artKey":"exCover"}],"hidden":[]}""")
        val raw = Track(path = "http://jf.invalid/Audio/877e7bb10eec5eef416c403ebb265f65/stream?static=true", title = "Impossible (Radio Edit)", artist = "Captain Hollywood Project",
            album = "D.J.HITS VOL.5", albumArtist = "Various Artists", genre = "", trackNo = 2, discNo = 1, durationMs = 254_400, year = 1993, isMusic = true,
            artKey = "jfOther", mtime = 0, size = 0, source = TrackSource.JELLYFIN)
        val t = LibraryFixes.over(raw)
        org.junit.Assert.assertEquals("Impossible", t.album)
        org.junit.Assert.assertEquals("exCover", t.artKey)
    }
}
