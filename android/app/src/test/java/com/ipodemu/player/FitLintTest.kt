package com.ipodemu.player

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

/**
 * The fit lint (owner, 20 Dec, 3f1: a new feature should "…" by itself), the phone half of the web's
 * FitLintTests: no words cut with "…" anywhere (TextOverflow.Ellipsis: use NoCut's NoCutText / KitTxt, which shrink a little, then wrap), and
 * no more fixed widths of 120 dp or more than today, per file (a fixed width is too wide on an S22 at 360 dp, or with bigger text; use
 * widthIn(max = ...) or fillMaxWidth(fraction)). Shelf cards in a sideways-scrolling row are the usual fixed ones. Fewer than listed is fine.
 * UPDATE_FIT_LINT=1 rewrites the list from the code.
 */
class FitLintTest {
    private val root = File("src/main/java/com/ipodemu")
    private val listFile = File("src/test/resources/fit-width-allowlist.txt")

    @Test fun noWordsCutWithAnEllipsis() {
        val files = root.walkTopDown().filter { it.extension == "kt" && ellipses(it.readText()) > 0 }.map { it.name }.toList()
        assertTrue("TextOverflow.Ellipsis cuts words with \"…\": use NoCutText / KitTxt (they shrink a little, then wrap) in $files", files.isEmpty())
    }

    @Test fun noNewFixedWidths() {
        val counts = root.walkTopDown().filter { it.extension == "kt" }.sortedBy { it.path }
            .associate { it.relativeTo(root).invariantSeparatorsPath to fixedWidths(it.readText()) }.filterValues { it > 0 }
        if (System.getenv("UPDATE_FIT_LINT")?.trim() == "1") {
            listFile.parentFile.mkdirs()
            listFile.writeText("# Today's fixed widths of 120 dp or more per file (FitLintTest). It may only go down.\n" + counts.entries.joinToString("") { "${it.key} ${it.value}\n" })
        }
        val allowed = listFile.readLines().filter { it.isNotBlank() && !it.startsWith("#") }.associate { it.substringBeforeLast(' ') to it.substringAfterLast(' ').trim().toInt() }
        val over = counts.filter { (f, n) -> n > (allowed[f] ?: 0) }
        assertTrue("New fixed widths (120 dp or more) that won't fit a small phone or bigger text; use widthIn(max = ...) or fillMaxWidth(fraction): " +
            over.entries.joinToString { "${it.key} has ${it.value}, allowed ${allowed[it.key] ?: 0}" }, over.isEmpty())
    }

    /** 24 Dec, a real crash on Home: `val x by state` in a row's `items(x.size, key = { x[it] })` counts the list as it was drawn and looks the tile up in the
     *  newest one, so a shorter list that comes in between is read past its end. The row takes the list's value once. */
    @Test fun noRowCountsOneListAndReadsAnother() {
        val bad = root.walkTopDown().filter { it.extension == "kt" }.flatMap { f -> movingRows(f.readText()).map { "${f.name}: $it" } }.toList()
        assertTrue("a lazy row over a list declared with \"by\"; take its value first (val now = list): $bad", bad.isEmpty())
    }

    @Test fun theCounterSeesTheHabits() {
        assertEquals(listOf("grid"), movingRows("fun a() {\n  val grid by State.grid\n  Row { items(grid.size, key = { grid[it].key }) { } }\n}"))
        assertEquals(emptyList<String>(), movingRows("fun a() {\n  val grid = State.grid.value\n  Row { items(grid.size) { } }\n}"))
        assertEquals(emptyList<String>(), movingRows("fun a() {\n  val all by State.grid\n  val grid = all\n  Row { items(grid.size) { } }\n}"))
        assertEquals(1, fixedWidths("Modifier.width(140.dp)"))
        assertEquals(0, fixedWidths("Modifier.width(48.dp)"))
        assertEquals(0, fixedWidths("Modifier.widthIn(max = 420.dp)"))
        assertEquals(1, ellipses("Text(t, maxLines = 1, overflow = TextOverflow.Ellipsis)"))
        assertEquals(0, ellipses("overflow = TextOverflow.Clip"))
    }

    companion object {
        private val width = Regex("""(?<![A-Za-z])width\(\s*(\d{3,})(\.\d+)?\.dp\s*\)""")
        fun fixedWidths(src: String) = width.findAll(src).count { it.groupValues[1].toInt() >= 120 }
        private val rows = Regex("""\bitems\(\s*(?:count\s*=\s*)?(\w+)\.size\b""")
        /** The lists of lazy rows whose nearest declaration above is a delegated state. */
        fun movingRows(src: String): List<String> = rows.findAll(src).mapNotNull { m ->
            val name = m.groupValues[1]
            Regex("\\b(?:val|var)\\s+" + name + "\\b[^=\\n]*?(\\bby\\b|=)").findAll(src.substring(0, m.range.first)).lastOrNull()?.takeIf { it.groupValues[1] == "by" }?.let { name }
        }.toList()
        fun ellipses(src: String) = Regex("""TextOverflow\.Ellipsis""").findAll(src).count()
    }
}
