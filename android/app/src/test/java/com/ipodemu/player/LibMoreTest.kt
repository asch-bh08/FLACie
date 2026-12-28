package com.ipodemu.player

import org.junit.Assert.assertTrue
import org.junit.Test

/** Owner, 21 Dec (3m4): the Library holds Radio (live vs made from your music, saying which), Jams, Devices and Mixes, as the web's (3m0-page-kinds.spec.ts). */
class LibMoreTest {
    private val src = java.io.File("src/main/java/com/ipodemu/player/Modern.kt").readText()
    @Test fun liveRadioSaysItIsReal() = assertTrue(LibMore.LIVE.startsWith("Real stations") && "LibTile(\"Live radio\", Glyph.RADIO, LibMore.LIVE)" in src)
    @Test fun madeRadioSaysItIsNotLive() = assertTrue(LibMore.MADE.startsWith("Not live") && "LibTile(\"Stations from your music\", Glyph.WAVE, LibMore.MADE)" in src)
    /** 28 Dec: the real stations' tile opened the page of your own library's live stations. */
    @Test fun eachOpensItsOwnKindOfRadio() = assertTrue("LibMore.LIVE) { nav.radioAsk = DialKind.DAB; nav.push(Screen.Radio) }" in src && "LibMore.MADE) { nav.radioAsk = DialKind.MIX; nav.push(Screen.Radio) }" in src)
    @Test fun jamsAndMixesAreThere() = assertTrue("LibTile(\"Jams\", Glyph.JAM" in src && "LibTile(\"Mixes\", Glyph.NOTE, LibMore.MIXES)" in src)
    /** 3h9: they were only in the profile menu. */
    @Test fun audioTestAndRetroAreThere() = assertTrue("LibTile(\"Audio test\", Glyph.HEADPHONES, LibMore.TEST)" in src && "LibTile(\"Retro\", Glyph.CASSETTE, LibMore.RETRO)" in src)
}
