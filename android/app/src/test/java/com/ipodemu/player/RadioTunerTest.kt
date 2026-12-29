package com.ipodemu.player

import com.ipodemu.library.LiveRadio
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** The dial's own rules (4i4, 24 Dec); how it moves under a finger is walked on the emulator. */
class RadioTunerTest {
    private fun st(id: String) = LiveRadio.Station(id, "Station $id", "http://x/$id", "", emptyList(), "", "", "", "", 0, 0)

    @Test fun aFaceSaysTheStationInTwoOrThreeLetters() {
        for ((name, face) in listOf("Capital FM" to "CF", "Radio 1" to "R1", "Heart 80s" to "H80", "Kiss" to "KI", "Radio 100.7" to "R10", "(Jazz) FM" to "JF", "!!!" to "FM", "" to "FM")) assertEquals(name, face, Dial.short(name))
    }

    @Test fun aSongOverTheAdvertsLeavesTheStationOn() {
        val station = LiveRadio.asTrack(st("a"), "http://web"); val other = LiveRadio.asTrack(st("b"), "http://web"); val song = station.copy(path = "/music/own.flac", album = "Own", durationMs = 180_000)
        assertEquals("a", dabOn(stationOn(station, null))); assertEquals("a", dabOn(stationOn(song, station)))
        assertEquals("b", dabOn(stationOn(other, station))); assertEquals(null, dabOn(stationOn(song, null)))
        assertEquals(listOf("ON AIR", "AD BREAK", "MUSIC’S BACK", "STOPPED", "DAB RADIO"),
            listOf(airWord(true, false, false), airWord(true, true, false), airWord(true, true, true), airWord(false, true, false), airWord(false, false, false, still = "DAB RADIO")))
    }

    @Test fun homesStripMakesWayOnAShortScreenOnly() {
        for ((height, under) in listOf(568 to true, 616 to true, 699 to true, 700 to false, 756 to false, 891 to false)) assertEquals("$height dp", under, Dial.stripUnder(height))
    }

    /** 4l9: a swipe changes only once it is long enough, left is up, and the stations go round. */
    @Test fun aSwipeOverTheDisplayChangesOnlyWhenLongEnough() {
        assertEquals(0, DabKnown.swipe(-40f, 56f)); assertEquals(1, DabKnown.swipe(-60f, 56f)); assertEquals(-1, DabKnown.swipe(60f, 56f))
        assertEquals(0, DabKnown.at(5, 1, 6)); assertEquals(5, DabKnown.at(0, -1, 6))
    }

    @Test fun onlyWhatIsKnownOfAStationIsSaid() {
        assertEquals(emptyList<String>(), DabKnown.pills(st("a"))); assertEquals(emptyList<Pair<String, String>>(), DabKnown.facts(st("a")))
        val full = LiveRadio.Station("b", "B", "http://x", "", listOf("jazz"), "France", "FR", "french", "mp3", 128, 0)
        assertEquals(listOf("MP3", "128 kbps"), DabKnown.pills(full))
        assertEquals(listOf("Kind", "Country", "Language", "You hear"), DabKnown.facts(full).map { it.first })
    }

    @Test fun stationsKeepTheirPlaceWhenMoreComeIn() {
        val places = HashMap<String, Int>()
        assertEquals(listOf("a", "b"), Dial.keepPlaces(listOf(st("a"), st("b")), places).map { it.id })
        // a star puts it first in the list, and local ones come in between: the keys keep what is on them, the new one joins at the end
        assertEquals(listOf("a", "b", "c"), Dial.keepPlaces(listOf(st("b"), st("c"), st("a"), st("b")), places).map { it.id })
        assertEquals(listOf("a", "b", "c", "d"), Dial.keepPlaces(listOf(st("d"), st("c"), st("a"), st("b")), places).map { it.id })
    }

    /** "soundtrac ks": the longest word of a mix's name stands on one line of its cover, whatever the size of the letters. */
    @Test fun a_mix_names_longest_word_is_never_broken() {
        for (room in listOf(116f, 136f, 196f)) for (scale in listOf(1f, 1.3f)) { val sp = radioNameSp("soundtracks".length, room, 18f, scale); assertTrue("$room $scale: $sp", sp in 11f..18f && 11 * sp * scale * .62f <= room + .5f) }
        assertEquals(18f, radioNameSp(4, 136f, 18f, 1f), 0f)
    }
}
