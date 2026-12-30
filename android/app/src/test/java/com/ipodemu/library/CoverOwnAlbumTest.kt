package com.ipodemu.library

import org.junit.Assert.assertEquals
import org.junit.Test

/** Queue item 7, as the web's CoverOwnAlbumTests: a song's own picture gives way to its album's, or to a lookup when the picture is another album's. */
class CoverOwnAlbumTest {
    private fun id(n: Int) = n.toString().padStart(32, '0')
    private fun t(n: Int, title: String, album: String, hash: String, artist: String = "Black Eyed Peas") = Track(
        "http://jf.test/Audio/${id(n)}/stream", title, artist, album, artist, "", 1, 1, 200_000, 2003, true, "jf${id(n)}", 0, 0,
        source = TrackSource.JELLYFIN, filePath = "/m/$album/$n.flac", pictureHash = hash)

    @Test fun aPictureThatBelongsToAnotherAlbumIsLookedUpForItsOwn() {
        val l = listOf(t(1, "Where Is the Love", "Where Is the Love CDS", "LOVE"), t(2, "S1", "Love Songs 2020", "LOVE", "X"), t(3, "S2", "Love Songs 2020", "LOVE", "Y"))
        val v = CoverVetting.vet(l)
        assertEquals(CoverLookup.key("Black Eyed Peas", "Where Is the Love CDS", "Where Is the Love", "jf${id(1)}"), v[0].artKey)
        assertEquals("jf${id(2)}", v[1].artKey)
    }

    @Test fun theOddOneOutTakesTheAlbumsPicture() {
        val l = listOf(t(1, "A", "Elephunk", "E"), t(2, "B", "Elephunk", "E"), t(3, "C", "Elephunk", "E"), t(4, "Where Is the Love", "Elephunk", "FLOWERS"))
        assertEquals("jf${id(1)}", CoverVetting.vet(l)[3].artKey)
    }

    /** 4y6: the phone saves the judged list and judges it again at every start; in a folder of many albums the borrowed cover became a title lookup's. */
    @Test fun judgedAgainTheCoversStayTheSame() {
        fun p(n: Int, title: String, album: String, hash: String, folder: String) = t(n, title, album, hash, "M.I.A.").copy(filePath = "/m/$folder/$n.flac")
        val l = listOf(p(1, "Paper Planes", "Kala", "OLD", "Mixed"), p(2, "Come Around", "Kala", "NEW", "M.I.A"), p(3, "Paper Planes", "Kala", "NEW", "Singles"), p(4, "Boyz", "Kala", "NEW", "M.I.A"), p(5, "Bad Girls", "Matangi", "MAT", "Mixed"))
        val once = CoverVetting.vet(l); val twice = CoverVetting.vet(once)
        assertEquals("jf${id(2)}", once[0].artKey)
        assertEquals(once.map { it.artKey }, twice.map { it.artKey })
        // a list saved with the wrong cover on it is right again at the next start
        assertEquals(once.map { it.artKey }, CoverVetting.vet(once.map { if (it === once[0]) it.copy(artKey = CoverLookup.key("M.I.A.", "", "Paper Planes")) else it }).map { it.artKey })
    }

    @Test fun songsThatEachCarryTheirOwnPictureAreLeftAlone() {
        val l = listOf(t(1, "A", "Jungle Mania 2", "H1", "P"), t(2, "B", "Jungle Mania 2", "H2", "Q"), t(3, "C", "Jungle Mania 2", "H3", "R"))
        assertEquals(l.map { it.artKey }, CoverVetting.vet(l).map { it.artKey })
    }

    /** 5a3: a compilation is not the song's album. Its own release is looked up, its file's picture the last resort; judged again nothing changes. */
    @Test fun aSongOnACompilationShowsItsOwnReleaseAndTheCardItsOwnPicture() {
        val l = listOf(t(1, "Rhythm of the Night", "Now 28", "NOW", "Corona").copy(albumArtist = "Various Artists"),
            t(2, "Gold Dust (Shy FX Remix)", "Summer Anthems", "SUMMER", "DJ Fresh").copy(albumArtist = "Ministry"))
        val v = CoverVetting.vet(l)
        assertEquals(CoverLookup.key("Corona", "", "Rhythm of the Night", "jf${id(1)}"), v[0].artKey)
        assertEquals(CoverLookup.key("DJ Fresh", "", "Gold Dust (Shy FX Remix)", "jf${id(2)}"), v[1].artKey)
        assertEquals("jf${id(1)}", CoverLookup.ownPicture(v[0].artKey!!))
        assertEquals(v.map { it.artKey }, CoverVetting.vet(v).map { it.artKey })
        assertEquals("jf${id(1)}", CoverVetting.albumArt(listOf(v[0])))
    }

    @Test fun aPlaylistSavedAsAnAlbumIsNotTheSongsAlbum() {
        val v = CoverVetting.vet(listOf(t(1, "A", "My Drive", "P", "X"), t(2, "B", "My Drive", "P", "Y"), t(3, "C", "My Drive", "P", "Z")))
        assertEquals(CoverLookup.key("X", "", "A", "jf${id(1)}"), v[0].artKey)
        assertEquals(3, v.count { it.artKey!!.startsWith("it") })
    }

    @Test fun theSongsOfOneAlbumHaveOneCover() {
        val two = listOf(t(1, "Gold Dust", "Kryptonite", "A", "DJ Fresh"), t(2, "Louder", "Kryptonite", "B", "DJ Fresh"))
        val key = CoverLookup.key("DJ Fresh", "Kryptonite", "", "jf${id(1)}"); val v = CoverVetting.vet(two)
        for (l in listOf(v, CoverVetting.vet(v), CoverVetting.vet(two.reversed()))) assertEquals(listOf(key, key), l.map { it.artKey })
    }

    @Test fun aSingleAndARemixReleaseKeepTheirOwnCover() {
        val l = listOf(t(1, "Bird Flu", "Kala", "KALA", "M.I.A."), t(2, "Boyz", "Kala", "KALA", "M.I.A."), t(3, "Paper Planes", "Kala", "KALA", "M.I.A."),
            t(4, "Paper Planes", "Paper Planes - Single", "SINGLE", "M.I.A."), t(5, "Paper Planes (DFA Remix)", "Kala (Remixes)", "REMIX", "M.I.A."))
        assertEquals(l.map { it.artKey }, CoverVetting.vet(l).map { it.artKey })
    }

    /** What the phone reads from a lookup stays the same with a picture on it, and a name too long for three lines carries none. */
    @Test fun aLookupCarriesTheOwnPictureOnItsFourthLine() {
        assertEquals(CoverLookup.key("A", "B", "C"), CoverLookup.key("A", "B", "C", null))
        assertEquals(null, CoverLookup.ownPicture(CoverLookup.key("A", "B", "C")!!))
        assertEquals(null, CoverLookup.ownPicture(CoverLookup.key("A".repeat(200), "B", "C", "jfx")!!))
        assertEquals("jfx", CoverLookup.ownPicture(CoverLookup.key("A", "B", "Ü".repeat(200), "jfx")!!))
    }

    @Test fun theHashIsReadFromTheItem() {
        val o = org.json.JSONObject("""{"Id":"a","ImageTags":{"Primary":"t1"},"ImageBlurHashes":{"Primary":{"t1":"LEHV6nWB"}}}""")
        assertEquals("LEHV6nWB", pictureHashOf(o))
        assertEquals("", pictureHashOf(org.json.JSONObject("""{"Id":"a"}""")))
    }
}
