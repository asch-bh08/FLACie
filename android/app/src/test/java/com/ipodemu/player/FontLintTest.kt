package com.ipodemu.player

import org.junit.Assert.assertEquals
import org.junit.Test
import java.io.File

/** One set of fonts on every page (3v0): a text style with a size of its own names its face too, or Android draws it in its own. */
class FontLintTest {
    // still in Android's own face, to be fixed by whoever next works on the file: Home's search box and the search pill, the hold bar's two lines.
    // The one in LiveRadioUi is a star character, not words.
    private val left = mapOf("Focus.kt" to 1, "HoldBar.kt" to 2, "LiveRadioUi.kt" to 1, "PlayerUi.kt" to 1)

    private fun bare(s: String): Int = Regex("""\bTextStyle\(""").findAll(s).count { m ->
        var depth = 0; var i = m.range.last
        while (i < s.length) { if (s[i] == '(') depth++ else if (s[i] == ')' && --depth == 0) break; i++ }
        val inside = s.substring(m.range.last + 1, i)
        "fontSize" in inside && "fontFamily" !in inside
    }

    @Test fun everySizedTextStyleNamesItsFace() {
        val found = File("src/main/java/com/ipodemu").walk().filter { it.extension == "kt" }.map { it.name to bare(it.readText()) }.filter { it.second > 0 }.toMap()
        val more = found.filter { (f, n) -> n > (left[f] ?: 0) }
        assertEquals("text in Android's own face", emptyMap<String, Int>(), more)
    }
}
