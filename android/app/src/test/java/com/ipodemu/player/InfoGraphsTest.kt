package com.ipodemu.player

import org.junit.Assert.assertEquals
import org.junit.Test

class InfoGraphsTest {
    // the web's order (TrackInfoPanel.razor Picks), with Orbit and Skyline (owner, 12 Nov: "…")
    @Test fun theGraphsInTheWebsOrder() = assertEquals(
        listOf("breathe", "ribbons", "halo", "hills", "drops", "curve", "leds", "wall", "loud", "ring", "scope", "orbit", "skyline", "dust", "bars", "aura", "stereo", "rate"),
        infoGraphs(320, 2).map { it.first },
    )

    @Test fun theListIsTheSameWhenTheFileHasNotSaidItsBitRate() = assertEquals(infoGraphs(320, 2), infoGraphs(0, 2))

    // a swipe on the chosen graph goes round (owner's pick B and C, 16 Dec, 1r5)
    @Test fun aSwipeStepsRoundTheGraphs() {
        val g = listOf("curve", "leds", "dust")
        assertEquals("leds", stepGraph(g, "curve", 1)); assertEquals("curve", stepGraph(g, "dust", 1)); assertEquals("dust", stepGraph(g, "curve", -1))
        assertEquals("leds", stepGraph(g, "gone", 1)); assertEquals("curve", stepGraph(emptyList(), "curve", 1))
    }
}
