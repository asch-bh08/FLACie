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

    /** Home's half circle (4m1): a station keeps its place when it becomes the most played, new ones come behind; the two offered are the next ones, round again. */
    @Test fun homesStationsKeepTheirPlaces() {
        fun s(vararg ids: String) = ids.map { DialStop(it, it, DialKind.DAB) }
        val places = HashMap<String, Int>()
        assertEquals(listOf("a", "b", "c"), HomeStations.keepOrder(s("a", "b", "c", "a"), places).map { it.id })
        assertEquals(listOf("a", "b", "c", "d"), HomeStations.keepOrder(s("c", "d", "a", "b"), places).map { it.id })
        assertEquals(listOf(emptyList<Int>(), emptyList(), listOf(0), listOf(2, 0), listOf(2, 3)), listOf(HomeStations.after(0, 0), HomeStations.after(1, 0), HomeStations.after(2, 1), HomeStations.after(3, 1), HomeStations.after(9, 1)))
        assertEquals(listOf("On air", "Ad break", "Music’s back", "DAB radio"), listOf(HomeStations.airKind(true, false, false), HomeStations.airKind(true, true, false), HomeStations.airKind(true, true, true), HomeStations.airKind(false, true, false)))
    }

    @Test fun theNearestOneIsUnderTheNeedle() {
        assertEquals(1, Dial.nearest(listOf(Triple(0, 0, 100), Triple(1, 100, 100), Triple(2, 200, 100)), 160))
        assertEquals(null, Dial.nearest(emptyList(), 160))
    }

    @Test fun theOneUnderTheNeedleIsTheBiggest() {
        assertEquals(1f, Dial.zoom(0f, 100f), .001f); assertEquals(.7f, Dial.zoom(1000f, 100f), .001f); assertTrue(Dial.zoom(60f, 100f) in .7f..1f)
    }

    /** 4k7: the first one starts under the needle with stations on both sides. */
    @Test fun stationsStandOnBothSidesOfTheNeedle() {
        assertEquals(listOf(0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6, -6, 7, 8), (0..14).map(Dial::seat))
        for (n in 1..40) { val l = (0 until n).toList(); val s = Dial.seated(l); assertEquals(l, s.sorted()); assertEquals("$n", 0, s[Dial.startOf(n)]) }
    }

    @Test fun stationsKeepTheirPlaceWhenMoreComeIn() {
        val places = HashMap<String, Int>()
        assertEquals(listOf("a", "b"), Dial.keepPlaces(listOf(st("a"), st("b")), places).map { it.id })
        // a star puts it first in the list, and local ones come in between: what is on the dial stays where it is, the new one joins at an end
        assertEquals(listOf("c", "a", "b"), Dial.keepPlaces(listOf(st("b"), st("c"), st("a"), st("b")), places).map { it.id })
        assertEquals(listOf("c", "a", "b", "d"), Dial.keepPlaces(listOf(st("d"), st("c"), st("a"), st("b")), places).map { it.id })
    }

    /** "soundtrac ks": the longest word of a mix's name stands on one line of its cover, whatever the size of the letters. */
    @Test fun a_mix_names_longest_word_is_never_broken() {
        for (room in listOf(116f, 136f, 196f)) for (scale in listOf(1f, 1.3f)) { val sp = radioNameSp("soundtracks".length, room, 18f, scale); assertTrue("$room $scale: $sp", sp in 11f..18f && 11 * sp * scale * .62f <= room + .5f) }
        assertEquals(18f, radioNameSp(4, 136f, 18f, 1f), 0f)
    }
}
