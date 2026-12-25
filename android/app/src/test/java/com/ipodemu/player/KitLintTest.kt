package com.ipodemu.player

import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

/**
 * The kit's lint: text on the modern screens comes from the five kit styles (Title, Section, Body, Small, Label), not a hand-picked size. No modern
 * code has a `Txt(..., size = <number>)` (owner, 28 Nov: the allowlist went to zero). The iPod's sizes are the deliberate exceptions: the iPod
 * theme's own files (txt-size-allowlist.txt, which may name no other file), and `KitTxt(..., ipod = <number>)` on the screens both themes share.
 * Fewer than listed is fine. Run with UPDATE_TXT_ALLOWLIST=1 to rewrite the list from the code.
 */
class KitLintTest {
    private val dir = File("src/main/java/com/ipodemu/player")
    private val listFile = File("src/test/resources/txt-size-allowlist.txt")

    /** 3t3, option A: a name, a button or a value is 15, what explains it 13, a small label 11, nothing in between (the web's OneTypeSystemTests; KitTokens
     *  BODY, SMALL, LABEL). Above 17 it is a heading. */
    @Test
    fun noTextSitsBetweenANameAndANote() {
        val own = Regex("""(?<![A-Za-z])(SText|MonoLabel|SignalLine|DownloadTagLine|LiveRadioLine|KindFacts|AirWord)\(""")
        val size = Regex("""\bsize(?:: Float)? = ([0-9.]+)f""")
        val shared = setOf(KitTokens.LABEL, KitTokens.SMALL, KitTokens.BODY)
        val bad = dir.listFiles()!!.filter { it.extension == "kt" }.flatMap { f ->
            // Now Playing's own file is still on 16 and 14 beside them: take this line out once it has moved
            val ok = if (f.name == "LivingSleeve.kt") shared + setOf(14f, 16f) else shared
            f.readLines().withIndex().filter { (_, l) -> own.containsMatchIn(l) }.flatMap { (i, l) ->
                size.findAll(l).map { it.groupValues[1].toFloat() }.filter { v -> v < 18f && v !in ok }.map { v -> "${f.name}:${i + 1} $v" }.toList() } }
        assertTrue("A name is 15, a note 13, a label 11: $bad", bad.isEmpty())
    }

    /** The same for text styles written out by hand, anywhere in the app. What is typed stays 16, as on the web. */
    @Test
    fun noTextStyleIsOffTheSharedSizes() {
        val off = Regex("""\b(?:fontSize|textSize) = (?:[89]|10|12|14|17|18)(?:\.\d+)?(?:\.sp|f)\b""")
        val bad = File("src/main/java/com/ipodemu").walkTopDown().filter { it.extension == "kt" && it.name !in IPOD_FILES && it.name != "LoginUi.kt" /* sign-in keeps its own look, as on the web */ }.flatMap { f ->
            f.readLines().withIndex().filter { (_, l) -> off.containsMatchIn(l) }.map { (i, l) -> "${f.name}:${i + 1} ${off.find(l)!!.value}" } }.toList()
        assertTrue("use KitTokens.TYPE_BODY, TYPE_META or TYPE_LABEL: $bad", bad.isEmpty())
    }

    @Test fun noNewHandSizedText() {
        val counts = dir.listFiles { f -> f.extension == "kt" }!!.sortedBy { it.name }
            .associate { it.name to handSized(it.readText()) }.filterValues { it > 0 }
        if (System.getenv("UPDATE_TXT_ALLOWLIST")?.trim() == "1") {
            listFile.parentFile.mkdirs()
            listFile.writeText("# The iPod theme's own files: their Txt(..., size = <number>) calls are deliberate (KitLintTest). Modern code has none.\n" +
                counts.entries.joinToString("") { "${it.key} ${it.value}\n" })
        }
        val allowed = listFile.readLines().filter { it.isNotBlank() && !it.startsWith("#") }
            .associate { it.substringBefore(' ') to it.substringAfter(' ').trim().toInt() }
        val notIpod = allowed.keys - IPOD_FILES
        assertTrue("Only the iPod theme's files may keep hand-sized text; on modern code use the kit styles (or KitTxt): $notIpod", notIpod.isEmpty())
        val over = counts.filter { (f, n) -> n > (allowed[f] ?: 0) }
        assertTrue(
            "New Txt(size = number) calls; use the kit's Title/Section/Body/Small/Label instead: " +
                over.entries.joinToString { "${it.key} has ${it.value}, allowed ${allowed[it.key] ?: 0}" },
            over.isEmpty(),
        )
    }

    @Test fun theCounterSeesOneLineAndManyLineCalls() {
        assertTrue(handSized("""Txt("a", size = 14f)""") == 1)
        assertTrue(handSized("Txt(\n  title,\n  Modifier.padding(4.dp),\n  size = 12.5f,\n)") == 1)
        assertTrue(handSized("""Txt(t.title, maxLines = 1)""") == 0)
        assertTrue(handSized("""Txt(x, size = fit.titleSp)""") == 0)
        assertTrue(handSized("""Txt("x", Modifier.size(18.dp))""") == 0)
        assertTrue(handSized("""fun Txt(text: String, size: Float = 16f)""") == 0)
    }

    companion object {
        /** The iPod theme's own screens (the model picker, its Now Playing, its Up next drawer): outside the frame, untouched. */
        val IPOD_FILES = setOf("IpodPicker.kt", "NowPlayingUi.kt", "UpNextDrawer.kt")
        private val call = Regex("""(?<![A-Za-z0-9_])Txt\(""")
        private val literalSize = Regex("""(?<![A-Za-z0-9_.])size\s*=\s*[0-9]""")

        /** How many Txt(...) calls in [src] set size to a number (the call's own arguments, up to its closing bracket). */
        fun handSized(src: String): Int = call.findAll(src).count { m ->
            if (src.substring(maxOf(0, m.range.first - 4), m.range.first).endsWith("fun ")) return@count false
            var depth = 0; var i = m.range.last; var inStr = false
            val sb = StringBuilder()
            while (i < src.length) {
                val c = src[i]
                if (c == '"' && (i == 0 || src[i - 1] != '\\')) inStr = !inStr
                if (!inStr) { if (c == '(') depth++ else if (c == ')') { depth--; if (depth == 0) break } }
                // only the call's own arguments: what is inside a nested bracket is someone else's
                if (depth == 1 && !inStr) sb.append(c)
                i++
            }
            literalSize.containsMatchIn(sb)
        }
    }
}
