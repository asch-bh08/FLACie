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
        assertEquals(CoverLookup.key("Black Eyed Peas", "Where Is the Love CDS", "Where Is the Love"), v[0].artKey)
        assertEquals("jf${id(2)}", v[1].artKey)
    }

    @Test fun theOddOneOutTakesTheAlbumsPicture() {
        val l = listOf(t(1, "A", "Elephunk", "E"), t(2, "B", "Elephunk", "E"), t(3, "C", "Elephunk", "E"), t(4, "Where Is the Love", "Elephunk", "FLOWERS"))
        assertEquals("jf${id(1)}", CoverVetting.vet(l)[3].artKey)
    }

    @Test fun songsThatEachCarryTheirOwnPictureAreLeftAlone() {
        val l = listOf(t(1, "A", "Jungle Mania 2", "H1", "P"), t(2, "B", "Jungle Mania 2", "H2", "Q"), t(3, "C", "Jungle Mania 2", "H3", "R"))
        assertEquals(l.map { it.artKey }, CoverVetting.vet(l).map { it.artKey })
    }

    @Test fun theHashIsReadFromTheItem() {
        val o = org.json.JSONObject("""{"Id":"a","ImageTags":{"Primary":"t1"},"ImageBlurHashes":{"Primary":{"t1":"LEHV6nWB"}}}""")
        assertEquals("LEHV6nWB", pictureHashOf(o))
        assertEquals("", pictureHashOf(org.json.JSONObject("""{"Id":"a"}""")))
    }
}
