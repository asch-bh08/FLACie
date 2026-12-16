package com.ipodemu.library

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import java.io.File

/** Song info is kept on the phone, so it reads the same with no signal (owner, 16 Dec, 1p3: "It should get the info not dependent on FLACie web so offline and low signal works same"). */
class SongTagsKeptTest {
    private val tags = SongTags("26 Aug 2011", listOf("Ann", "Bo"), listOf("Ann"), listOf("Cy"), listOf("Parlophone"), listOf("X", "Y"))

    @Test fun whatWasReadOnceIsThereAfterARestart() {
        val f = File.createTempFile("tags", ".json").also { it.delete() }
        try {
            KeptInfo(f).apply { put("a", KeptInfo.Row(tags, "Downloaded from Soulseek, 5 days ago.", "Parklife")); put("b", KeptInfo.Row(null)); save() }
            val again = KeptInfo(f)
            assertEquals(tags, again["a"]?.tags); assertEquals("Parklife", again["a"]?.album); assertEquals("Downloaded from Soulseek, 5 days ago.", again["a"]?.from)
            assertEquals("asked, and there were none", KeptInfo.Row(null), again["b"]); assertNull(again["c"])
        } finally { f.delete() }
    }

    @Test fun aBrokenFileIsStartedAgainAndAFullOneDropsTheOldest() {
        val f = File.createTempFile("tags", ".json"); f.writeText("{not json")
        try {
            val k = KeptInfo(f, max = 2); assertNull(k["a"])
            k.put("a", KeptInfo.Row(tags)); k.put("b", KeptInfo.Row(tags)); k["a"]; k.put("c", KeptInfo.Row(tags))
            assertNull("the one unused longest", k["b"]); assertEquals(tags, k["a"]?.tags); assertEquals(tags, k["c"]?.tags)
        } finally { f.delete() }
    }

    @Test fun theWebsWordsForLoudnessAndAdded() {
        assertEquals("+2.5 dB to match your other songs", InfoLines.loudness(2.5f)); assertEquals("-7.0 dB to match your other songs", InfoLines.loudness(-7f))
        assertNull(InfoLines.loudness(Float.NaN)); assertNull(InfoLines.loudness(null))
        assertEquals("16 Dec 2026", InfoLines.added(1_797_422_400_000L, java.time.ZoneOffset.UTC)); assertNull(InfoLines.added(0L, java.time.ZoneOffset.UTC))
    }
}
