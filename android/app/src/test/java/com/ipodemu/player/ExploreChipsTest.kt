package com.ipodemu.player

import com.ipodemu.library.Track
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class ExploreChipsTest {
    private fun chip(text: String) = ExploreChips.QUALITY.first { it.text == text }
    private fun song(i: Int, genre: String) = Track(
        path = "/music/$i.flac", title = "S$i", artist = "A", album = "B", albumArtist = "A", genre = genre, trackNo = 1, discNo = 1,
        durationMs = 1, year = 2000, isMusic = true, artKey = null, mtime = 0, size = 0, filePath = "$i.flac")

    @Test fun theQualityRowHasTheWebsSixInItsOrder() {
        assertEquals(listOf("Lossless", "✦ Hi-Res", "CD quality 16/44.1", "Lossy", "MP3", "AAC"), ExploreChips.QUALITY.map { it.text })
    }

    @Test fun aTapPutsItOnAndTheSameTapTakesItOff() {
        val on = chip("Lossless").tap(AudioSpec())
        assertEquals(AudioSpec(quality = "lossless"), on)
        assertTrue(chip("Lossless").on(on))
        assertEquals(AudioSpec(), chip("Lossless").tap(on))
    }

    @Test fun cdQualitySetsDepthAndRateTogetherAndClearsBoth() {
        val on = chip("CD quality 16/44.1").tap(AudioSpec(codec = "flac"))
        assertEquals(AudioSpec(depth = "16", rate = "44", codec = "flac"), on)
        assertEquals(AudioSpec(codec = "flac"), chip("CD quality 16/44.1").tap(on))
    }

    @Test fun cdQualityIsOnlyOnWhenBothMatch() {
        assertFalse(chip("CD quality 16/44.1").on(AudioSpec(depth = "16", rate = "48")))
    }

    @Test fun lossyReplacesLosslessAndLeavesTheCodecAlone() {
        val s = chip("Lossy").tap(AudioSpec(quality = "lossless", codec = "mp3"))
        assertEquals(AudioSpec(quality = "lossy", codec = "mp3"), s)
        assertFalse(chip("Lossless").on(s))
        assertTrue(chip("MP3").on(s))
    }

    @Test fun mp3ThenAacSwapsTheCodec() {
        val s = chip("AAC").tap(chip("MP3").tap(AudioSpec()))
        assertEquals(AudioSpec(codec = "aac"), s)
    }

    @Test fun topGenresAreTheBiggestKnownOnesMostFirstTiesAToZ() {
        val songs = List(5) { song(it, "Rock") } + List(3) { song(10 + it, "pop") } + List(3) { song(20 + it, "Jazz") } + List(9) { song(30 + it, "Unknown tag") }
        assertEquals(listOf("Rock", "Jazz", "Pop"), ExploreChips.topGenres(songs, listOf("Jazz", "Pop", "Rock")))
    }

    // six: the chips wrap rather than run off the screen edge (owner, 1 Dec: nothing clipped), so the panel keeps to a few lines
    @Test fun topGenresStopAtSix() {
        val known = (1..14).map { "G$it" }
        val songs = known.flatMapIndexed { i, g -> List(i + 1) { song(i * 100 + it, g) } }
        val top = ExploreChips.topGenres(songs, known)
        assertEquals(6, top.size)
        assertEquals("G14", top.first())
    }

    @Test fun specCountCountsTheExactOnesSet() {
        assertEquals(0, ExploreChips.specCount("", "", "", ""))
        assertEquals(2, ExploreChips.specCount("flac", "", "24", ""))
    }
}
