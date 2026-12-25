package com.ipodemu.player

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

/** 3t3, the phone's half of the web's ButtonsAnswerTests and OneTypeSystemTests: every button gives when pressed, dips the same, and is as faint when it
 *  can't be used. The iPod skins keep their own. (The text sizes: TextSizesTest.) */
class ButtonsAnswerTest {
    private val files = File("src/main/java/com/ipodemu/player").listFiles { f -> f.extension == "kt" && f.name !in KitLintTest.IPOD_FILES && f.name != "Infinity.kt" /* its SquareAction still works out a dip it never draws: Home is being rebuilt */ }!!.sortedBy { it.name }
    private fun bad(re: Regex, but: (String) -> Boolean = { false }) = files.flatMap { f -> f.readLines().filter { l -> re.containsMatchIn(l) && !but(l) }.map { "${f.name}: ${it.trim().take(160)}" } }
    private val pressed = Regex("""if \((?:pressed|down|held)\b[^)]*\) \.\d+f|pressSpring\([^)]*, 0?\.\d""")
    private val faint = Regex("""if \([^)]*(?:isBlank\(\)|ready|enabled|usable|busy|canPlay)[^)]*\)[^=]*\.copy\(alpha = 0?\.\d+f?\)|alpha = if \((?:\w+\.)?(?:enabled|ready|usable)\) 1f else \.\d|alpha\(if \((?:off|busy|!\w+)\) 0?\.\d""")

    @Test fun every_button_is_pressed_to_the_shared_size() = bad(pressed) { "dip.value" in it || "drawCircle" in it /* the volume dial: a wheel, not a button */ }.let { assertTrue("use lively(), KitTokens.PRESS or PRESS_ICON:\n" + it.joinToString("\n"), it.isEmpty()) }
    @Test fun what_cant_be_used_is_as_faint_everywhere() = bad(faint) { "if (ready) accent else c.ink" in it /* Make a version's foot: a line that says how far it is, until it is a button */ }.let { assertTrue("use faintUnless(...):\n" + it.joinToString("\n"), it.isEmpty()) }
    /** What takes a tap but is no button, or still waits (file to how many): fewer is fine, one more is not. */
    private val still = mapOf(
        "DeviceFrame.kt" to 1,    // the iPod's frame: its scroll arrow
        "Focus.kt" to 1,          // the tap that opens a text field
        "FullPageUi.kt" to 1,     // the cover's picture: the Play button on it gives
        "InfoPanel.kt" to 1,      // the graph itself, a picture
        "Infinity.kt" to 1,       // Home's cover: it moves its own way
        "LibraryCovers.kt" to 1,  // a playlist card: its cover lifts (pressLift)
        "PlayerUi.kt" to 1,       // the dim ground behind a pop-up
        "Widgets.kt" to 1,        // the helper under the iPod-shared buttons, which carry pressSpring
        // 25 Dec: being changed by other work; take the line out when they have the press
        "DjHelperUi.kt" to 2,     // the dim ground, and the tip card
        "RadioTuner.kt" to 1,     // a station on the dial
    )
    private val tap = Regex("""\.(?:clickable|combinedClickable|selectable|toggleable)\b\s*[({]""")
    private val gives = Regex("""\b(?:lively|pressLift|pressSpring)\(""")
    private val words = Regex("""'(?:\\.|[^'\\\n])'|"(?:\\.|[^"\\\n])*"|//[^\n]*|/\*[\s\S]*?\*/""")
    private val joins = Regex("""\.(?:then|let)\s*$""")

    /** The modifier chain that ends at [at]: back to where it begins (a comma, an "=", or the bracket it sits in; .then( and .let { are part of it). */
    private fun chain(s: String, at: Int): String {
        var depth = 0; var i = at - 1
        while (i >= 0) {
            val c = s[i]
            if (c == ')' || c == ']' || c == '}') depth++
            else if (c == '(' || c == '[' || c == '{') { if (depth > 0) depth-- else if (!joins.containsMatchIn(s.substring(maxOf(0, i - 12), i))) break }
            else if (depth == 0 && (c == ',' || c == '=')) break
            else if (depth == 0 && c == '\n') { val next = s.substring(i + 1).substringBefore('\n').trim(); if (next.isNotEmpty() && next[0] != '.' && next[0] != '?') break }
            i--
        }
        return s.substring(i + 1, at)
    }

    private fun silent(src: String): List<Int> {
        val s = words.replace(src) { m -> m.value.map { if (it == '\n') '\n' else ' ' }.joinToString("") }
        return tap.findAll(s).filter { !gives.containsMatchIn(chain(s, it.range.first)) }.map { m -> s.substring(0, m.range.first).count { it == '\n' } + 1 }.toList()
    }

    @Test fun every_button_gives_under_the_finger() {
        val found = File("src/main/java/com/ipodemu/player").listFiles { f -> f.extension == "kt" && f.name != "IpodPicker.kt" && f.name != "UpNextDrawer.kt" }!!.sortedBy { it.name }
            .associate { f -> f.name to silent(f.readText()).map { "${f.name}:$it" } }
        val over = found.filter { (f, l) -> l.size > (still[f] ?: 0) }.values.flatten()
        assertEquals("put Modifier.lively() first on it:", "", over.joinToString("\n"))
    }

    @Test fun what_gives() {
        assertEquals(listOf(1), silent("Row(Modifier.fillMaxWidth().clickable { go() })"))
        assertEquals(emptyList<Int>(), silent("Row(Modifier.lively().fillMaxWidth()\n    .semantics { role = Role.Button }\n    .clickable(onClick = go))"))
        assertEquals(emptyList<Int>(), silent("Box(m.lively().then(if (on) Modifier else Modifier.clickable { go() }))"))
        assertEquals(listOf(1), silent("Row(Modifier.lively()) { Box(Modifier.clickable { go() }) }"))
    }

    @Test fun what_counts() {
        assertTrue(pressed.containsMatchIn("animateFloatAsState(if (pressed) .9f else 1f)")); assertTrue(pressed.containsMatchIn("pressSpring(pressed, 0.82f)"))
        assertTrue(!pressed.containsMatchIn("pressSpring(pressed, KitTokens.PRESS_ICON)"))
        assertTrue(faint.containsMatchIn("background(if (name.isBlank()) sc.accent.copy(alpha = .35f) else sc.accent)")); assertTrue(!faint.containsMatchIn("faintUnless(ready)"))
        assertTrue(faint.containsMatchIn("graphicsLayer { alpha = if (b.enabled) 1f else .38f }")); assertTrue(faint.containsMatchIn("Modifier.alpha(if (off) .4f else 1f)"))
    }

    @Test fun a_button_gives_one_size_an_icon_a_little_more_and_a_row_less() {
        for (w in listOf(24f, 40f, 48f, 52f)) assertEquals("$w", KitTokens.PRESS_ICON, LivelyRules.press(w), 0f)
        for (w in listOf(64f, 80f, 120f)) assertEquals("$w", KitTokens.PRESS, LivelyRules.press(w), .0001f)
        // a wide one's edges still move 4 dp, never more than a button's
        assertEquals(1f - 8f / 360f, LivelyRules.press(360f), .0001f); assertTrue(LivelyRules.press(200f) > KitTokens.PRESS)
    }
}
