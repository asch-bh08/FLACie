package com.ipodemu.player

import com.ipodemu.library.SongTags
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** Song info's real details (owner, 10 Dec): the version a title names, who is featured, and the tags in Jellyfin's record. Same cases as the server's. */
class SongVersionTest {
    private fun v(title: String) = SongVersion.of(title, "").version

    @Test fun versions_are_named() {
        assertEquals("Remix by David Guetta", v("Titanium (David Guetta Remix)"))
        assertEquals("Remix by Alesso", v("Titanium [Alesso Remix]"))
        assertEquals("Remix by Skrillex", v("Levels - Skrillex Remix"))
        assertEquals("Extended mix", v("Strobe (Extended Mix)"))
        assertEquals("Radio edit", v("Strobe - Radio Edit"))
        assertEquals("Remastered 2011", v("Bohemian Rhapsody (Remastered 2011)"))
        assertEquals("Remastered 2011", v("Bohemian Rhapsody - 2011 Remaster"))
        assertEquals("Live at Glastonbury", v("Yellow (Live at Glastonbury)"))
        assertEquals("Acoustic version", v("Wonderwall (Acoustic Version)"))
        assertEquals("Original mix", v("Sandstorm (Original Mix)"))
        assertEquals("VIP by Noisia", v("Kill Everybody (Noisia VIP)"))
        assertEquals("Slowed + reverb", v("Heat Waves (Slowed + Reverb)"))
        assertEquals("Instrumental", v("Lose Yourself (Instrumental)"))
    }

    @Test fun a_subtitle_is_not_a_version() {
        assertEquals("", v("Scatman (Ski-ba-bop-ba-dop-bop)"))
        assertEquals("", v("Plain Song"))
    }

    @Test fun featured_artists_come_from_the_title_or_the_artist() {
        assertEquals("Justin Bieber", SongVersion.of("Stay (feat. Justin Bieber)", "Kid LAROI").featuring)
        assertEquals("Justin Bieber", SongVersion.of("Stay", "The Kid LAROI feat. Justin Bieber").featuring)
        assertEquals("", SongVersion.of("Stay", "The Kid LAROI").featuring)
        val both = SongVersion.of("Sweet But Psycho (feat. Ava Max) [Tiësto Remix]", "")
        assertEquals("Remix by Tiësto" to "Ava Max", both.version to both.featuring)
    }

    @Test fun jellyfin_tags_are_read() {
        val t = SongTags.parse(JSONObject("""{ "PremiereDate": "2011-08-26T00:00:00.0000000Z",
            "People": [ { "Name": "Sia", "Type": "Composer" }, { "Name": "David Guetta", "Type": "Composer" }, { "Name": "Afrojack", "Type": "Producer" }, { "Name": "X", "Type": "Actor" } ],
            "Studios": [ { "Name": "Parlophone" } ], "Artists": [ "David Guetta", "Sia" ] }"""))!!
        assertEquals("26 Aug 2011", t.released)
        assertEquals(listOf("Sia", "David Guetta"), t.composers)
        assertEquals(listOf("Afrojack"), t.producers)
        assertEquals(listOf("Parlophone"), t.labels)
        assertEquals(listOf("David Guetta", "Sia"), t.artists)
        assertEquals("1997", SongTags.parse(JSONObject("""{ "PremiereDate": "1997-01-01T00:00:00Z" }"""))!!.released)
        assertNull(SongTags.parse(JSONObject("{}")))
    }
}
