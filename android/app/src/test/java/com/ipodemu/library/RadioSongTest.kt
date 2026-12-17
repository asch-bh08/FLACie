package com.ipodemu.library

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** Owner, 17 Dec (1x1): "this is not the smae as a normal song info": a radio song you don't own has the catalogue's facts too. */
class RadioSongTest {
    @Test fun the_catalogues_facts_under_the_stations_own_spelling() {
        val r = RadioSong.parse("""{"album":"Danger","genre":"Dance","trackNo":2,"durationMs":185000,"year":2024,"released":"3 May 2024","composers":["A","B"],"labels":["L"]}""", "Danger Danger", "Some One")!!
        assertEquals("Danger Danger", r.song.title); assertEquals("Some One", r.song.artist); assertEquals("Danger", r.song.album); assertEquals(185_000L, r.song.durationMs)
        assertEquals("3 May 2024", r.tags!!.released); assertEquals(listOf("A", "B"), r.tags!!.composers); assertEquals(listOf("L"), r.tags!!.labels); assertEquals(emptyList<String>(), r.tags!!.producers)
    }
    @Test fun nothing_known_is_null() = assertNull(RadioSong.parse("", "T", "A"))
}
