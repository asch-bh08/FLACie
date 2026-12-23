package com.ipodemu.player

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

/** Every pop-up, sheet and dialog on the phone opens and closes with the one shared motion (3f7, 22 Dec), as 3f7-motion-check does for the web: a new one that
 *  just appears fails here, by name. */
class EveryPopUpMovesTest {
    private val opens = Regex("""(?<![A-Za-z])(Popup|Dialog|ModalBottomSheet|DropdownMenu|AlertDialog)\((onDismissRequest|popupPositionProvider|alignment|on[A-Z]|expanded)""")
    private val moves = Regex("""rememberPopMove\(|unfoldOpen\(\)""")

    /** The windows in [lines] with no shared motion in the 45 lines before them, as "line: text". */
    private fun still(lines: List<String>) = lines.indices.filter { i -> opens.containsMatchIn(lines[i]) && lines.subList(maxOf(0, i - 45), i + 1).none { moves.containsMatchIn(it) } }.map { "${it + 1}: ${lines[it].trim().take(90)}" }

    private val sources = File("src/main/java/com/ipodemu").walkTopDown().filter { it.extension == "kt" }.toList()

    @Test fun every_window_uses_the_shared_motion() {
        assertTrue("the windows are found", sources.sumOf { f -> f.readLines().count { opens.containsMatchIn(it) } } >= 7)
        assertEquals("", sources.flatMap { f -> still(f.readLines()).map { "${f.name}:$it" } }.joinToString("\n"))
    }

    /** A dialog drawn in the page itself: its dim comes and goes with it, never all at once. */
    @Test fun no_dim_that_just_appears() = assertEquals("", sources.flatMap { f ->
        f.readLines().withIndex().filter { (_, l) -> Regex("""fillMaxSize\(\)\.background\(Color\(0x[4-9A-Da-d][0-9A-Fa-f]000000\)\).*(pointerInput|clickable)""").containsMatchIn(l) }.map { "${f.name}:${it.index + 1}" }
    }.joinToString("\n"))

    @Test fun a_still_one_is_caught() {
        assertEquals(1, still(listOf("fun A() {", "    Popup(onDismissRequest = x) {")).size)
        assertEquals(0, still(listOf("fun A() {", "    val pop = rememberPopMove(x)", "    Popup(onDismissRequest = pop.close) {")).size)
    }
}
