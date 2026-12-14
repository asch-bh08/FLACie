package com.ipodemu.playback

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** The car's words: titles a car screen can show whole, lines for stations and live radio, and cover addresses (owner, 13 Dec, queue 1d0). */
class CarTextTest {
    @Test fun aSongTitleLosesRemasterAndExplicitTags() {
        assertEquals("Song 2", CarText.short("Song 2 (2012 Remaster)"))
        assertEquals("Wonderwall", CarText.short("Wonderwall - Remastered 2014"))
        assertEquals("Wonderwall", CarText.short("Wonderwall - 2014 Remaster"))
        assertEquals("Gold Dust", CarText.short("Gold Dust [Explicit]"))
        assertEquals("Parklife", CarText.short("Parklife (Deluxe Edition)"))
        assertEquals("Thriller", CarText.short("Thriller (25th Anniversary Edition)"))
    }

    @Test fun aTitleThatIsOnlyItsTagOrHasMeaningfulBracketsIsKept() {
        assertEquals("(Remastered)", CarText.short("(Remastered)"))
        assertEquals("Smack That (feat. Eminem)", CarText.short("Smack That (feat. Eminem)"))
        assertEquals("Song 2 (Radio Edit)", CarText.short("Song 2 (Radio Edit)"))
        assertEquals("Live - At Wembley", CarText.short("Live - At Wembley"))
    }

    @Test fun aStationNameLosesItsSlogan() {
        assertEquals("Capital FM", CarText.station("Capital FM - London's No.1 Hit Music Station"))
        assertEquals("Kiss", CarText.station("Kiss | The Beat of the UK"))
        assertEquals("BBC Radio 1", CarText.station("  BBC Radio 1  "))
        // a short front is part of the name ("Hits - 80s" would be just "Hits")
        assertEquals("XS - Manchester", CarText.station("XS - Manchester"))
    }

    // seen on the car emulator: "Radio Paradise Mai…" and stream details in names, a city or a year as the genre
    @Test fun aStationNameLosesStreamDetailsAndBrackets() {
        assertEquals("Radio Paradise Main Mix", CarText.station("Radio Paradise Main Mix (EU) 320k AAC"))
        assertEquals("Jazz FM", CarText.station("Jazz FM [128kbps MP3]"))
        assertEquals("Classic Vinyl HD", CarText.station("Classic Vinyl HD"))
        assertEquals("(Bracketed)", CarText.station("(Bracketed)"))
    }

    @Test fun aStationLinePrefersARealGenreOverAPlaceOrAYear() {
        assertEquals("United States · Rock", CarText.stationLine("United States", listOf("california", "rock")))
        assertEquals("United States · Jazz", CarText.stationLine("United States", listOf("1930", "jazz")))
        assertEquals("United States", CarText.stationLine("United States", listOf("1930")))
    }

    @Test fun aStationLineSaysWhereItIsFromAndItsGenre() {
        assertEquals("United Kingdom · Pop", CarText.stationLine("United Kingdom", listOf("pop", "top 40")))
        assertEquals("Hip Hop", CarText.stationLine("", listOf("hip hop")))
        assertEquals("Live radio", CarText.stationLine("", emptyList()))
    }

    @Test fun aMixIsNamedLikeThePhonesRadioPage() {
        assertEquals("Blur Radio", CarText.mixName("blur"))
        assertEquals("Film Soundtracks Radio", CarText.mixName(" film  soundtracks "))
    }

    // live radio in the car: the song on air and the station, never "Live radio · FLACie"
    @Test fun theLiveLineIsTheSongsArtistAndTheStation() {
        assertEquals("Blur · Capital", CarText.liveLine("Blur", "Capital"))
        assertEquals("Live radio · Capital", CarText.liveLine("", "Capital"))
        assertEquals("Live radio · Capital", CarText.liveLine(null, "Capital"))
    }

    @Test fun aWebCoverGetsAnAddressWithNoSlashesAndComesBack() {
        val url = "https://cdn.example.test/logos/kiss.png?size=300"
        val key = CarArt.webKey(url)
        assertTrue(key.startsWith(CarArt.WEB) && !key.contains('/') && !key.contains('\\'))
        assertEquals(url, CarArt.urlOf(key))
        assertNull(CarArt.urlOf("jf0123"))
        assertNull(CarArt.urlOf(CarArt.WEB + "not base64 !!"))
        // only web addresses: never a file or the phone's own content
        assertNull(CarArt.urlOf(CarArt.webKey("file:///data/data/app/secret")))
    }

    // the car may only fetch the pictures FLACie itself handed out, so no other app can make the phone fetch an address through it
    @Test fun onlyAddressesFlacieGaveOutAreFetched() {
        val url = "https://cdn.example.test/only-this-" + System.nanoTime() + ".png"
        assertTrue(!CarArt.allowed(url))
        CarArt.keyFor(url)
        assertTrue(CarArt.allowed(url))
        assertEquals("jf01", CarArt.keyFor("jf01"))
        assertNull(CarArt.keyFor(null)); assertNull(CarArt.keyFor(""))
    }
}
