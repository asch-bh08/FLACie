package com.ipodemu.playback

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class OfflineDjLineTest {
    @Test fun everyOtherSongGetsALineInThePhonesVoice() {
        val c = OfflineDjLine.cue("Zero", "Yeah Yeah Yeahs", "Spitfire", "The Prodigy", 0)
        assertNotNull(c); c!!
        assertNull("no clip: the phone says it", c.clip)
        assertTrue(c.backup)
        assertEquals("That was Zero. Next, Spitfire by The Prodigy.", c.text)
        assertNull(OfflineDjLine.cue("Zero", "Yeah Yeah Yeahs", "Spitfire", "The Prodigy", 1))
    }
    @Test fun theWordsChangeAndBlanksAreFilled() {
        val a = OfflineDjLine.cue("A", "", "B", "", 2)!!.text
        assertEquals("A by them there. Here's B.", a)
        assertEquals("Still with you. Up next, B by Y.", OfflineDjLine.cue("A", "X", "B", "Y", 4)!!.text)
        assertNull("nothing to name: quiet", OfflineDjLine.cue("A", "x", "", "y", 0))
    }

    // (4i7) 12: the names as a person says them; the server's twin is DjPlannerTests Titles_lose_their_version_tags
    @Test fun namesAreSaidWithoutTheirTags() {
        for ((title, said) in listOf("Yellow (Remastered 2011)" to "Yellow", "Yellow - 2011 Remaster" to "Yellow", "Freaks (feat. Savage)" to "Freaks", "HUMBLE." to "HUMBLE", "Mr. Brightside" to "Mr. Brightside", "M.I.A." to "M.I.A.",
            "Alive" to "Alive", "Live Forever" to "Live Forever", "(Live)" to "(Live)", "Heads Will Roll (A-Trak Remix)" to "Heads Will Roll (A-Trak Remix)")) assertEquals(title, said, DjNames.title(title))
        for ((artist, said) in listOf("A;B" to "A", "Drake feat. Rihanna" to "Drake", "P!nk" to "Pink", "<unknown>" to "", "Tyler, The Creator" to "Tyler, The Creator", "Simon & Garfunkel" to "Simon & Garfunkel")) assertEquals(artist, said, DjNames.artist(artist))
        assertEquals("That was HUMBLE. Next, Yellow by Coldplay.", OfflineDjLine.cue("HUMBLE.", "Kendrick Lamar", "Yellow (Remastered 2011)", "Coldplay;Someone", 0)!!.text)
        assertEquals("That was Who Are You? Next, B by someone good.", OfflineDjLine.cue("Who Are You?", "The Who", "B", "<unknown>", 0)!!.text)
    }

    // (4i7) 13, 14, 15, 16: never the same words twice running, and nothing said that the phone does not know (the feel, the hour, the signal)
    @Test fun theWordsNeverRepeatAndClaimNothing() {
        val lines = (0 until 40 step 2).map { OfflineDjLine.cue("One", "Ann", "Two", "Bob", it)!!.text }
        assertTrue(lines.zipWithNext().all { (a, b) -> a != b }); assertEquals(4, lines.toSet().size)
        val guess = Regex("\\b(?:morning|afternoon|evening|night|today|tonight|chill|happy|sad|energy|vibe|signal|offline|favourite|classic|new|best)\\b", RegexOption.IGNORE_CASE)
        for (l in lines) assertNull(l, guess.find(l))
    }
}
