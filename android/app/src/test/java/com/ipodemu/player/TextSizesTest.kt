package com.ipodemu.player

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

/**
 * 3t3, picked 23 Dec (option A), the phone's half of the web's OneTypeSystemTests: a name, a button, a chip or a value is 15, what explains it 13, a
 * small label 11. Nothing sits in between (12, 14, 16, 17) and nothing is half a size off (10.5, 12.5, 14.5). Headings (18 and up) are their own. The
 * iPod's sizes (`ipod = n`, and its own files) are not looked at. Every exception below is named with how many it may hold: fewer is fine, one more is not.
 */
class TextSizesTest {
    private val ipodOnly = setOf("IpodPicker.kt", "UpNextDrawer.kt")

    private val allowed = mapOf(
        // the iPod's own, in files the modern look shares
        "NowPlayingUi.kt" to 7,   // the iPod's bar, card and Now Playing (the modern bar in the same file is on the shared sizes)
        "Widgets.kt" to 1,        // Txt's default size, the iPod's text
        "LiveRadioUi.kt" to 1,    // LiveRadioLine's default, which only the iPod's Now Playing takes
        "ExploreUi.kt" to 2,      // the years on the dial: words drawn on a wheel
        // still to move to the shared sizes (25 Dec: these files were being changed by other work): take the line out when they have
        "LivingSleeve.kt" to 20,  // Now Playing: 14 is a note (13), 16 a name (15)
        "RadioTuner.kt" to 1,     // AirWord's default 12; every caller passes 11
    )

    private val size = Regex("""\b(?:size|textSp|titleSp|fontSize)(?:: Float)?\s*=\s*(?:if\s*\((?:[^()]|\([^()]*\))*\)\s*)?([0-9.]+)f(?:\s+else\s+([0-9.]+)f)?|(?<![\w.])([0-9]*\.?[0-9]+)\.sp\b""")
    private val ipod = Regex("""\bipod\s*=\s*[0-9.]+f|letterSpacing = [0-9.]*\.(?:sp|em)""")
    private val comment = Regex("""("(?:\\.|[^"\\\n])*")|//[^\n]*|/\*[\s\S]*?\*/""")

    private fun between(v: Float) = v == 12f || v == 14f || v == 16f || v == 17f || (v > 8f && v < 18f && v % 1f == .5f)

    /** The sizes in [line] that the pick rules out. */
    private fun stray(line: String): List<Float> {
        // KindFacts with mono = false draws its words in KitStyle.SMALL: the number is the icon's and the iPod's
        if ("mono = false" in line) return emptyList()
        return size.findAll(ipod.replace(line, "")).flatMap { m -> m.groupValues.drop(1).mapNotNull { it.toFloatOrNull() }.asSequence() }
            // what is typed stays 16 (sign-in's own field 17), as on the web: a text field's style, not a word on the page
            .filter { between(it) && !((it == 16f || it == 17f) && "textStyle" in line) }.toList()
    }

    @Test fun no_text_sits_between_a_name_and_a_note() {
        val found = File("src/main/java/com/ipodemu/player").listFiles { f -> f.extension == "kt" && f.name !in ipodOnly }!!.sortedBy { it.name }.associate { f ->
            val src = comment.replace(f.readText()) { m -> m.groups[1]?.value ?: m.value.filter { it == '\n' } }
            f.name to src.lines().flatMapIndexed { i, l -> stray(l).map { "${f.name}:${i + 1} $it" } }
        }
        val over = found.filter { (f, l) -> l.size > (allowed[f] ?: 0) }.values.flatten()
        assertEquals("A name is KitTokens.TYPE_BODY (15), a note TYPE_META (13), a label TYPE_LABEL (11):", "", over.joinToString("\n"))
    }

    @Test fun what_counts() {
        for (s in listOf("MonoLabel(k, size = 10.5f)", "SText(a, size = 14f)", "Txt(t, size = if (big) 17f else 15f)", "TextStyle(fontSize = 12.sp)", "size: Float = 16f"))
            assertTrue(s, stray(s).isNotEmpty())
        for (s in listOf("MonoLabel(k, size = 11f)", "SText(a, size = 15f)", "KitTxt(t, KitStyle.SMALL, ipod = 12.5f)", "SerifTitle(t, size = 24f)",
            "textStyle = TextStyle(fontSize = 16.sp)", "IconAction(g, size = 44.dp)", "letterSpacing = .06.sp", "KindFacts(k, f, size = 14f, mono = false)"))
            assertTrue(s, stray(s).isEmpty())
    }
}
