package com.ipodemu.player

import androidx.compose.ui.graphics.Color
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Test

// Owner, 13 Dec (queue 1b4): "the phone doesnt follow the nowplaying or carry on popalying theme like web does form the cvover everhwre only in
// nowpalying not ont buttonms or accents". With cover colours on, the playing song's colour is the accent on every page, as on the web;
// a colour picked by hand still wins, and with nothing playing it's the usual pink.
class CoverAccentTest {
    @After fun reset() { Tweaks.accent = null }

    @Test fun the_playing_covers_colour_is_the_accent_everywhere() {
        val cover = Color(0xFF3FA2E8)
        assertEquals(cover, buildModernScheme(null, coverAccent = cover).accent)
    }

    @Test fun nothing_playing_keeps_the_usual_accent() {
        assertEquals(Palette.pink, buildModernScheme(null, coverAccent = null).accent)
    }

    @Test fun a_colour_picked_by_hand_wins() {
        Tweaks.accent = Color(0xFF00FF00)
        assertEquals(Color(0xFF00FF00), buildModernScheme(null, coverAccent = Color(0xFF3FA2E8)).accent)
    }
}
