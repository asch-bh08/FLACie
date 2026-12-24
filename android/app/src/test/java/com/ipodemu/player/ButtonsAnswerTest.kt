package com.ipodemu.player

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

/** 3t3, the phone's half of the web's ButtonsAnswerTests and OneTypeSystemTests: every button dips the same when pressed, is as faint when it can't be
 *  used, and no text is half a size off the shared ones. The iPod skins keep their own. */
class ButtonsAnswerTest {
    private val files = File("src/main/java/com/ipodemu/player").listFiles { f -> f.extension == "kt" && f.name !in KitLintTest.IPOD_FILES && f.name != "Infinity.kt" /* its SquareAction still works out a dip it never draws: Home is being rebuilt */ }!!.sortedBy { it.name }
    private fun bad(re: Regex, but: (String) -> Boolean = { false }) = files.flatMap { f -> f.readLines().filter { l -> re.containsMatchIn(l) && !but(l) }.map { "${f.name}: ${it.trim().take(160)}" } }
    private val pressed = Regex("""if \((?:pressed|down|held)\b[^)]*\) \.\d+f|pressSpring\([^)]*, 0?\.\d""")
    private val faint = Regex("""if \([^)]*(?:isBlank\(\)|ready|enabled|usable|busy|canPlay)[^)]*\)[^=]*\.copy\(alpha = 0?\.\d+f?\)|alpha = if \((?:enabled|ready|usable)\) 1f else \.\d""")
    private val half = Regex("""\b(?:size|textSp|fontSize)(?:: Float)? = (?:8|9|1[0-6])\.5f""")

    @Test fun every_button_is_pressed_to_the_shared_size() = bad(pressed) { "dip.value" in it || "drawCircle" in it /* the volume dial: a wheel, not a button */ }.let { assertTrue("use lively(), KitTokens.PRESS or PRESS_ICON:\n" + it.joinToString("\n"), it.isEmpty()) }
    @Test fun what_cant_be_used_is_as_faint_everywhere() = bad(faint) { "if (ready) accent else c.ink" in it /* Make a version's foot: a line that says how far it is, until it is a button */ }.let { assertTrue("use faintUnless(...):\n" + it.joinToString("\n"), it.isEmpty()) }
    // (ExploreUi's year dial is drawn text on a wheel, not a style)
    @Test fun no_text_is_half_a_size_off_the_shared_ones() =
        bad(half) { "ipod = " in it || "l.isEmpty()" in it }.let { assertTrue("use KitTokens.TYPE_LABEL, TYPE_META or TYPE_BODY:\n" + it.joinToString("\n"), it.isEmpty()) }

    @Test fun what_counts() {
        assertTrue(pressed.containsMatchIn("animateFloatAsState(if (pressed) .9f else 1f)")); assertTrue(pressed.containsMatchIn("pressSpring(pressed, 0.82f)"))
        assertTrue(!pressed.containsMatchIn("pressSpring(pressed, KitTokens.PRESS_ICON)"))
        assertTrue(faint.containsMatchIn("background(if (name.isBlank()) sc.accent.copy(alpha = .35f) else sc.accent)")); assertTrue(!faint.containsMatchIn("faintUnless(ready)"))
        assertTrue(half.containsMatchIn("MonoLabel(k, size = 10.5f)")); assertTrue(!half.containsMatchIn("MonoLabel(k, size = 11f)"))
    }

    @Test fun a_button_gives_one_size_an_icon_a_little_more_and_a_row_less() {
        for (w in listOf(24f, 40f, 48f, 52f)) assertEquals("$w", KitTokens.PRESS_ICON, LivelyRules.press(w), 0f)
        for (w in listOf(64f, 80f, 120f)) assertEquals("$w", KitTokens.PRESS, LivelyRules.press(w), .0001f)
        // a wide one's edges still move 4 dp, never more than a button's
        assertEquals(1f - 8f / 360f, LivelyRules.press(360f), .0001f); assertTrue(LivelyRules.press(200f) > KitTokens.PRESS)
    }
}
