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

    /** A whole page over the app comes in through PageOver (the iPod theme's own, and signing in, stay as they are). */
    @Test fun every_page_over_the_app_moves() = assertEquals("", sources.first { it.name == "AppRoot.kt" }.readLines()
        .filter { Regex("""\bif \(ui\.\w+Open\b""").containsMatchIn(it) && "&& ipod)" !in it }.joinToString("\n") { it.trim().take(90) })

    /** What dims or raises a pop-up is read as it is drawn or measured, never while composing: there it composes the whole pop-up again in every frame it
     *  opens or is carried (3f7, 23 Dec). */
    @Test fun nothing_is_composed_again_in_every_frame() = assertEquals("", sources.flatMap { f ->
        f.readLines().withIndex().filter { (_, l) -> Regex("""^\s*if \(\w+\.value > 0f\)|^\s*if \(\w*[sS]crim > 0f\)|\.background\(.*\* scrim\)|heightIn\(max = \w+\.capDp\)""").containsMatchIn(l) }.map { "${f.name}:${it.index + 1}" }
    }.joinToString("\n"))

    /** A sheet is pulled down in one way ([SheetPull]): a finger's rule of its own forgets the flick, the dim, or the pull that is taken over (3f7, 24 Dec). */
    @Test fun every_sheet_is_pulled_down_the_same_way() {
        val own = Regex("""onDragEnd = .*(onClose|onDismiss)\(\)""")
        assertEquals("", sources.flatMap { f -> f.readLines().withIndex().filter { (_, l) -> own.containsMatchIn(l) }.map { "${f.name}:${it.index + 1}" } }.joinToString("\n"))
        assertTrue("the sheets use it", sources.sumOf { f -> f.readLines().count { ".pullToClose(" in it && "fun " !in it } } >= 2)   // (the one Sheet and the hold bar's; Now Playing's ⋯ had one of its own until 4m9)
    }

    @Test fun a_still_one_is_caught() {
        assertEquals(1, still(listOf("fun A() {", "    Popup(onDismissRequest = x) {")).size)
        assertEquals(0, still(listOf("fun A() {", "    val pop = rememberPopMove(x)", "    Popup(onDismissRequest = pop.close) {")).size)
    }
}
