package com.ipodemu.player

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

/**
 * Nothing asks for a new frame 60 times a second when nobody is looking (owner, 16 Dec: "why ... in phone app (heavy cpu)"; measured: the
 * song list sitting still with a song playing used 25-93% CPU and 90% of frames were late). An infinite transition or a frame loop redraws
 * the screen every frame for as long as it is on screen, so the always-there pieces step a few times a second instead.
 */
class IdleFramesLintTest {
    private val dir = File("src/main/java/com/ipodemu/player")
    private fun src(name: String) = File(dir, name).readText()

    @Test fun homeCarouselSwayIsNotAnEveryFrameAnimation() =
        assertFalse("Carousel.kt: the idle sway must not be an infinite transition", "rememberInfiniteTransition" in src("Carousel.kt"))

    @Test fun micPulseOnlyExistsWhileListening() {
        val s = src("DjMicUi.kt")
        val at = s.indexOf("rememberInfiniteTransition(label = \"mic\")")
        assertTrue("DjMicUi.kt: the mic pulse is made only while listening", at > 0 && s.lastIndexOf("if (on)", at) > s.lastIndexOf("\n    }", at))
    }

    @Test fun sleeveAuraStepsInsteadOfAskingForEveryFrame() {
        val s = src("LivingSleeve.kt")
        val body = s.substring(s.indexOf("fun SleeveAura("), s.indexOf("fun SleeveAura(") + 900)
        assertFalse("LivingSleeve.kt SleeveAura: no frame loop", "withFrameNanos" in body)
    }

    @Test fun playingBarsStepInsteadOfEveryFrame() {
        val m = src("MiniDock.kt"); val b = m.substring(m.indexOf("private fun PlayingBars("), m.indexOf("private fun PlayingBars(") + 700)
        assertFalse("MiniDock.kt PlayingBars: on every page while playing, so no infinite transition", "rememberInfiniteTransition" in b)
        val w = src("Widgets.kt"); assertFalse("Widgets.kt eq bars: no infinite transition", "rememberInfiniteTransition(label = \"eq\")" in w)
    }
}
