package com.ipodemu

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

/** One action, one name on the phone too (3t3, 22 Dec): the web's WordsTests rules, over every piece of text in the app's own source. */
class WordsTest {
    private val LABEL = "no label says a song is in your library"
    private val rules = listOf(
        "it is Try again, or Try all again" to Regex("^\\s*Retry(ing…| all| again| download)?\\s*$", RegexOption.IGNORE_CASE),
        "it is Go home" to Regex("^\\s*(Go Home|(Go )?[Bb]ack (to )?[Hh]ome)\\s*$"),
        "it is Add to playlist" to Regex("^\\s*Add to (a playlist…?|playlist…)\\s*$"),
        "it is Equaliser" to Regex("^\\s*Equalizer\\s*$"),
        // DAB radio: real stations. Live stations: FLACie's own, from the library. Mixes: endless, one person's (3w4)
        "real radio is DAB radio, an endless one is a mix" to Regex("No live stations called|Live stations you saved|Making the station|^No station for"),
        // one catalog (4l0): nothing sorts songs into the ones that are files here and the rest
        "every song is just a song" to Regex("\\b([Nn]ot|isn't|aren't|are) in (your|my|this) library|\\bof [^ ]+ in (your|my) library|[Oo]nly the .{1,12} in (your|my) library|the rest (are|is) streamed|[Oo]nly songs (I|you) have"),
        // (25 Dec, 4l0: the search results still carried it as a label of their own; "New in your library" and whole sentences may say it)
        LABEL to Regex("^[ .·]*[Ii]n your library\\s*$"),
        "a button starts with a capital" to Regex("^\\s*(clear all|undo)\\s*$"),
    )

    // an import's own page and a version that was just kept are about files, as on the web
    private val ABOUT_FILES = listOf("ImportUi.kt", "MakeVersionUi.kt")

    // the DJ's step "undo" is a name between the server and the phone, nobody reads it (4q8)
    private val STEP_NAMES = listOf("DjUndo.kt", "PlayerController.kt")

    private fun wrong(text: String) = rules.firstOrNull { it.second.containsMatchIn(text) }?.first

    @Test fun the_rules_catch_the_old_words() {
        for (w in listOf("Retry", "Retry all", "Go back home", "Add to playlist…", "Equalizer", "undo", "Making the station…", "Not in your library", "3 not in this library", "In your library", " · In your library", ". In your library", "2 of 9 in your library", "Play only the 8 in my library")) assertTrue(w, wrong(w) != null)
        for (w in listOf("Try again", "Go home", "Add to playlist", "Equaliser", "Undo", "Retry-After", "New in your library", "From your library")) assertEquals(w, null, wrong(w))
    }

    @Test fun no_button_or_menu_uses_another_name_for_the_same_thing() {
        val src = listOf(File("src/main/java"), File("app/src/main/java")).first { it.isDirectory }
        val found = src.walk().filter { it.extension == "kt" }.flatMap { f ->
            f.readLines().asSequence().filterNot { it.trimStart().startsWith("/") || it.trimStart().startsWith("*") }.flatMapIndexed { i, line ->
                Regex("\"((?:[^\"\\\\]|\\\\.)*)\"").findAll(line).filterNot { it.value == "\"undo\"" && f.name in STEP_NAMES }.mapNotNull { m -> wrong(m.groupValues[1])?.takeUnless { r -> r == LABEL && f.name in ABOUT_FILES }?.let { "${f.name}:${i + 1} \"${m.groupValues[1]}\": $it" } }
            }
        }.toList()
        assertEquals("", found.joinToString("\n"))
    }
}
