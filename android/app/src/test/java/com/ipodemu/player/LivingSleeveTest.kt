package com.ipodemu.player

import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

/** The pure parts of the Living Sleeve player: the cover's two colours, the song's loudness shape and its cache, the bars, and when the background may drift. */
class LivingSleeveTest {
    private fun argb(r: Int, g: Int, b: Int) = (0xFF shl 24) or (r shl 16) or (g shl 8) or b
    private fun r(c: Int) = (c shr 16) and 255
    private fun g(c: Int) = (c shr 8) and 255
    private fun b(c: Int) = c and 255
    private fun light(c: Int) = (maxOf(r(c), g(c), b(c)) + minOf(r(c), g(c), b(c))) / 510.0

    // ---- colours -------------------------------------------------------------------------------------------------

    @Test fun aRedCoverGivesALightRedMainColour() {
        val c = SleeveColours.extract(IntArray(24 * 24) { argb(200, 20, 20) })
        assertTrue(c.fromCover)
        assertTrue("red leads", r(c.main) > g(c.main) + 40 && r(c.main) > b(c.main) + 40)
        // the main colour is light, so dark text on it reads (one lightness for every cover: ThemeColourTest)
        assertTrue("light", light(c.main) > .6)
    }

    @Test fun theSecondColourIsTheNextHueAndMuchDarker() {
        // two thirds green, one third blue: green is the main hue, blue the second
        val c = SleeveColours.extract(IntArray(24 * 24) { i -> if (i % 3 == 0) argb(20, 30, 220) else argb(20, 220, 40) })
        assertTrue("main is green", g(c.main) > r(c.main) && g(c.main) > b(c.main))
        assertTrue("second is blue", b(c.second) > g(c.second) && b(c.second) > r(c.second))
        assertEquals(0.32, light(c.second), 0.03)
    }

    @Test fun aVividPatchBeatsALargerGreyArea() {
        // grey-blue this dull counts as no colour at all, so the orange patch is the cover's colour
        val c = SleeveColours.extract(IntArray(24 * 24) { i -> if (i < 60) argb(255, 120, 0) else argb(120, 128, 140) })
        assertTrue("orange wins", r(c.main) > b(c.main) + 60)
    }

    @Test fun aBlackAndWhiteCoverGetsAPlainNeutralAndOnlyNoPictureFallsBack() {
        // no colour in the cover: a grey, not FLACie's orange default (which looked like the cover's own colour)
        val c = SleeveColours.extract(IntArray(100) { if (it % 2 == 0) argb(0, 0, 0) else argb(255, 255, 255) })
        assertTrue(c.fromCover)
        assertTrue("grey", r(c.main) == g(c.main) && g(c.main) == b(c.main))
        assertEquals(SleeveColours.DEFAULT, SleeveColours.extract(IntArray(0)))
    }

    // a black and green cover once got orange buttons (owner, 1 Nov): dark covers fell back to the orange default
    @Test fun aBlackAndGreenCoverIsGreenEvenWithAnOrangeSpeck() {
        val c = SleeveColours.extract(IntArray(24 * 24) { i -> when { i < 8 -> argb(255, 120, 0); i < 400 -> argb(5, 5, 5); else -> argb(40, 150, 70) } })
        assertTrue(c.fromCover)
        assertTrue("green leads", g(c.main) > r(c.main) + 40 && g(c.main) > b(c.main) + 20)
    }

    @Test fun aVeryDarkGreenCoverIsStillGreen() {
        val c = SleeveColours.extract(IntArray(24 * 24) { i -> if (i < 240) argb(2, 2, 2) else argb(8, 42, 20) })
        assertTrue(c.fromCover)
        assertTrue("green leads", g(c.main) > r(c.main) + 40 && g(c.main) > b(c.main) + 20)
    }

    @Test fun theColourMostOfTheCoverIsBeatsABrighterCorner() {
        val c = SleeveColours.extract(IntArray(24 * 24) { i -> if (i < 20) argb(255, 230, 0) else argb(50, 80, 160) })
        assertTrue("blue leads", b(c.main) > r(c.main) + 40 && b(c.main) > g(c.main))
    }

    // "…" (owner, 15 Dec): the Play button was the cover's red and the menus its speck of green
    @Test fun aSmallSecondColourNeverColoursThePageOrTheMenus() {
        val c = SleeveColours.extract(IntArray(24 * 24) { i -> if (i % 5 == 0) argb(20, 200, 60) else argb(200, 30, 30) })
        assertTrue("main is red", r(c.main) > g(c.main) + 40)
        assertTrue("the ground is the same red", r(c.ground) > g(c.ground) + 10)
        assertTrue("and the tone", r(c.tone) > g(c.tone) + 10)
        assertTrue("the glow keeps the green", g(c.second) > r(c.second))
        // a cover that really is half and half keeps its second colour behind the first
        val half = SleeveColours.extract(IntArray(24 * 24) { i -> if (i % 9 < 4) argb(20, 200, 60) else argb(200, 30, 30) })
        assertTrue("half green: green ground", g(half.ground) > r(half.ground))
    }

    @Test fun oneHueOnlyUsesItForBothFields() {
        val c = SleeveColours.extract(IntArray(50) { argb(30, 40, 230) })
        assertTrue(b(c.main) > r(c.main) && b(c.second) > r(c.second))
        assertTrue("the second is the darker one", light(c.second) < light(c.main))
    }

    // ---- loudness slices -------------------------------------------------------------------------------------------

    @Test fun rmsOfEachSliceIsNormalisedToTheLoudest() {
        // 4 slices over 4 seconds of mono audio at constant amplitudes 1000, 2000, 4000, 0
        val s = WaveSlicer(slices = 4, durationUs = 4_000_000L)
        for ((i, amp) in listOf(1000, 2000, 4000, 0).withIndex()) {
            val block = ShortArray(1000) { amp.toShort() }
            s.add(i * 1_000_000L, block, block.size, channels = 1)
        }
        assertArrayEquals(intArrayOf(64, 128, 255, 0), s.result())   // 255 * 1000 / 4000 = 63.75
    }

    @Test fun onlyTheFirstChannelCounts() {
        val s = WaveSlicer(2, 2_000_000L)
        // interleaved L,R: the right channel is the opposite of the left and must be ignored
        s.add(0L, ShortArray(200) { if (it % 2 == 0) 3000 else 1 }, 200, channels = 2)
        s.add(1_000_000L, ShortArray(200) { if (it % 2 == 0) 1500 else 30000 }, 200, channels = 2)
        assertArrayEquals(intArrayOf(255, 128), s.result())
    }

    @Test fun aBlockPastTheEndLandsInTheLastSliceAndSilenceStaysZero() {
        val s = WaveSlicer(3, 3_000_000L)
        s.add(9_000_000L, ShortArray(10) { 500 }, 10, 1)
        s.add(-5L, ShortArray(10) { 0 }, 10, 1)
        assertArrayEquals(intArrayOf(0, 0, 255), s.result())
        assertArrayEquals(IntArray(3), WaveSlicer(3, 3_000_000L).result())   // nothing decoded: all zero, never a division by zero
    }

    @Test fun anUnknownLengthIsRefused() {
        assertNull(WaveSlicer.orNull(slices = 200, durationUs = 0L))
        assertNull(WaveSlicer.orNull(slices = 200, durationUs = -1L))
    }

    // ---- cache ---------------------------------------------------------------------------------------------------

    @Test fun cacheKeyIsStableHexAndDiffersPerPath() {
        val a = WaveCache.key("content://media/external/audio/media/42")
        assertEquals(a, WaveCache.key("content://media/external/audio/media/42"))
        assertNotEquals(a, WaveCache.key("content://media/external/audio/media/43"))
        assertEquals(40, a.length); assertTrue(a.all { it in "0123456789abcdef" })
    }

    @Test fun aShapeSurvivesTheDiskAndABrokenFileIsIgnored() {
        val dir = File.createTempFile("waves", "").apply { delete(); mkdirs() }
        try {
            val shape = IntArray(200) { it }
            WaveCache.write(dir, "/a/b.flac", shape)
            assertArrayEquals(shape, WaveCache.read(dir, "/a/b.flac"))
            assertNull(WaveCache.read(dir, "/other.flac"))
            File(dir, WaveCache.key("/short.flac") + ".wave").writeBytes(ByteArray(7))
            assertNull("a file of the wrong length is not a shape", WaveCache.read(dir, "/short.flac"))
        } finally { dir.deleteRecursively() }
    }

    // ---- bars ----------------------------------------------------------------------------------------------------

    @Test fun levelBarsWhileThereIsNoShape() {
        val h = WaveBars.heights(null, 5)
        assertEquals(5, h.size); assertTrue(h.all { it == 0.4f })
    }

    @Test fun eachBarTakesTheLoudestSliceUnderIt() {
        // a ramp from 0 to 199: the 3rd percentile is 6 and the 97th is 194
        val shape = IntArray(200) { it }
        val h = WaveBars.heights(shape, 2)
        assertEquals(0.12f + 0.88f * (99 - 6) / 188f, h[0], 0.001f)
        assertEquals(1.0f, h[1], 0.001f)
        assertEquals("more bars than slices still gives every bar a height", 400, WaveBars.heights(shape, 400).size)
    }

    @Test fun aLoudlyMasteredSongIsStretchedSoItsShapeShows() {
        // everything between 130 and 180, as a brick-walled master: the quiet part reads low and the loud part high
        val shape = IntArray(200) { if (it < 100) 130 + it % 3 else 178 + it % 3 }
        val h = WaveBars.heights(shape, 2)
        assertTrue("quiet half low: ${h[0]}", h[0] < .2f)
        assertTrue("loud half high: ${h[1]}", h[1] > .95f)
    }

    @Test fun aFlatShapeDrawsLevelBars() = assertTrue(WaveBars.heights(IntArray(200) { 150 }, 8).all { it == 0.4f })

    @Test fun barCountFollowsTheWidthInThreeAndTwo() {
        assertEquals(8, WaveBars.count(10f, 3f, 2f))      // never fewer than 8
        assertEquals(60, WaveBars.count(300f, 3f, 2f))    // (300 + 2) / 5
    }

    // ---- motion --------------------------------------------------------------------------------------------------

    @Test fun theBackgroundDriftsOnlyWhilePlayingWithMotionOn() {
        assertTrue(SleeveMotion.drifts(playing = true, motionPref = true, animatorScale = 1f))
        assertFalse(SleeveMotion.drifts(false, true, 1f))
        assertFalse(SleeveMotion.drifts(true, false, 1f))
        assertFalse("system animations off", SleeveMotion.drifts(true, true, 0f))
    }

    // ---- design I: ground and tone, the title, the pill, the ring ------------------------------------------------

    @Test fun theGroundIsDarkAndTheToneSitsBetweenItAndTheText() {
        val c = SleeveColours.extract(IntArray(24 * 24) { if (it % 2 == 0) argb(200, 20, 20) else argb(20, 40, 200) })
        assertEquals(0.16, light(c.ground), 0.03)
        assertEquals(0.26, light(c.tone), 0.03)
        assertTrue("text on the tone is light", light(c.toneFg) > .85)
    }

    @Test fun theDefaultGroundMatchesTheWeb() {
        assertEquals(argb(22, 58, 63), SleeveColours.DEFAULT.ground)
        assertEquals(argb(36, 82, 90), SleeveColours.DEFAULT.tone)
    }

    @Test fun theLastWordOfTheTitleIsSplitOffForTheItalics() {
        assertEquals("Hey " to "Jude", SleeveText.split("Hey Jude"))
        assertEquals("Here Comes the " to "Sun", SleeveText.split("Here Comes the Sun  "))
        assertEquals("" to "Yesterday", SleeveText.split("Yesterday"))
        assertEquals("" to "", SleeveText.split(""))
    }

    @Test fun thePillNamesTheAlbumAndTrackElseWhereItPlaysFrom() {
        assertEquals("ABBEY ROAD · TRACK 7", SleeveText.where("Abbey Road", 7, "Jellyfin"))
        // owner, 12 Dec: "…": the album alone when there is no number, never the source
        assertEquals("ABBEY ROAD", SleeveText.where("Abbey Road", 0, "Road trip"))
        assertEquals("ROAD TRIP", SleeveText.where(" ", 3, "Road trip"))
        assertEquals("", SleeveText.where("", 0, ""))
    }

    @Test fun theRingStartsAtTwelveAndGoesClockwise() {
        val w = 200f
        assertEquals(0f, RingSeek.fraction(100f, 5f, w, w)!!, 0.001f)        // 12 o'clock
        assertEquals(.25f, RingSeek.fraction(195f, 100f, w, w)!!, 0.001f)    // 3 o'clock
        assertEquals(.5f, RingSeek.fraction(100f, 195f, w, w)!!, 0.001f)     // 6 o'clock
        assertEquals(.75f, RingSeek.fraction(5f, 100f, w, w)!!, 0.001f)      // 9 o'clock
    }

    @Test fun aTouchOnThePlayButtonOrOutsideTheRingIsNoSeek() {
        assertNull(RingSeek.fraction(100f, 100f, 200f, 200f))
        assertNull(RingSeek.fraction(100f, 60f, 200f, 200f))   // 40% of the radius: the play button
        assertNull(RingSeek.fraction(100f, -20f, 200f, 200f))  // well outside
    }

    @Test fun barsArePlayedUpToTheirMiddle() {
        assertTrue(RingSeek.isPlayed(0, 80, .5f / 80))
        assertFalse(RingSeek.isPlayed(1, 80, .5f / 80))
        assertFalse(RingSeek.isPlayed(0, 80, 0f))
        assertTrue(RingSeek.isPlayed(79, 80, 1f))
        // the bar being played fills from empty to full, then the next one starts (3e8)
        assertEquals(.5f, RingSeek.filling(80, 0f), .001f); assertEquals(0f, RingSeek.filling(80, .5f / 80), .05f); assertEquals(.92f, RingSeek.filling(80, 1.48f / 80), .05f)
        assertEquals(50L, RingSeek.lookEveryMs(200, 120_000)); assertEquals(100L, RingSeek.lookEveryMs(80, 3_600_000)); assertEquals(16L, RingSeek.lookEveryMs(200, 5_000))
    }

    // ---- one song, one accent (owner, 11 Dec: the bar orange, Now Playing blue for the same song) ---------------------------------

    @Test fun everyPlaceShowingACoverGetsTheColoursReadFirst() {
        val memo = CoverColourMemo(4)
        val blue = SleeveColours.extract(IntArray(24 * 24) { argb(40, 90, 200) })
        val red = SleeveColours.extract(IntArray(24 * 24) { argb(200, 20, 20) })
        assertEquals(blue, memo.remember("song-a", blue, emptyList()).first)
        // a second reading of the same cover (the bar's small copy) never replaces the first: both places show one colour
        assertEquals(blue, memo.remember("song-a", red, emptyList()).first)
        assertEquals(blue, memo["song-a"]?.first)
    }

    @Test fun aCoverStillLoadingStartsFromTheLastColoursNotTheOrangeDefault() {
        val memo = CoverColourMemo(4)
        assertNull(memo.startFor("new"))
        val blue = SleeveColours.extract(IntArray(24 * 24) { argb(40, 90, 200) })
        memo.remember("song-a", blue, emptyList())
        assertEquals(blue, memo.startFor("song-b")?.first)
        assertNotEquals(SleeveColours.DEFAULT, memo.startFor("song-b")?.first)
    }

    // 4d4, 23 Dec: after a start Now Playing stood in teal and orange, a teal strip over a red page, until its cover's colours were read
    @Test fun aSongWithACoverNeverShowsTheFallbackColours() {
        val memo = CoverColourMemo(4)
        val first = memo.pageFor("song-a").first
        assertEquals(CoverColourMemo.WAITING.first, first)
        for ((name, c) in listOf("ground" to first.ground, "tone" to first.tone, "main" to first.main)) {
            val rgb = listOf(16, 8, 0).map { (c shr it) and 255 }
            assertTrue("$name is a plain grey: $rgb", rgb.max() - rgb.min() <= 6)
        }
        val red = SleeveColours.extract(IntArray(24 * 24) { argb(200, 20, 20) })
        memo.remember("song-a", red, emptyList())
        assertEquals("its own once read", red, memo.pageFor("song-a").first)
        assertEquals("the next song keeps them until its own are in", red, memo.pageFor("song-b").first)
    }

    @Test fun aSongWithNoCoverHasTheDesignsOwnColoursEverywhereAtOnce() {
        val memo = CoverColourMemo(4)
        memo.remember("song-a", SleeveColours.extract(IntArray(24 * 24) { argb(200, 20, 20) }), emptyList())
        assertEquals(CoverColourMemo.NO_COVER, memo.pageFor(null))
        assertEquals(SleeveColours.DEFAULT, memo.pageFor(null).first)
    }

    @Test fun theGreysOfACoverOnItsWayGoAtOnceOneCoverFadesToTheNext() {
        assertEquals(0, CoverColourMemo.fadeMs(CoverColourMemo.WAITING.first, motion = true))
        val red = SleeveColours.extract(IntArray(24 * 24) { argb(200, 20, 20) })
        assertEquals(1200, CoverColourMemo.fadeMs(red, motion = true))
        assertEquals(0, CoverColourMemo.fadeMs(red, motion = false))
    }

    @Test fun theMemoKeepsOnlyTheNewestCovers() {
        val memo = CoverColourMemo(2)
        val c = SleeveColours.DEFAULT
        memo.remember("a", c, emptyList()); memo.remember("b", c, emptyList()); memo.remember("c", c, emptyList())
        assertNull(memo["a"]); assertEquals(c, memo["c"]?.first)
    }

    // owner, 15 Dec (1p8): "…"
    @Test
    fun a_tablet_or_an_open_fold_comes_back_to_its_page_a_phone_to_the_cover() {
        assertEquals("lyrics", NowPlayingPages.reopen("lyrics", 600))
        assertEquals("viz", NowPlayingPages.reopen("viz", 840))
        assertEquals("art", NowPlayingPages.reopen("lyrics", 411))
        assertEquals("art", NowPlayingPages.reopen(null, 840))
        assertEquals("art", NowPlayingPages.reopen("a page that went", 840))
    }

    // owner, 12 Dec: the web's tab row on the phone's Now Playing pages, Cover first so the way back is one tap
    @Test
    fun the_pages_are_tabs_with_Cover_first() {
        assertEquals(listOf("Cover", "Up next", "Lyrics", "Visuals", "Info"), NowPlayingPages.TABS.map { it.second })
        assertEquals(listOf("art", "queue", "lyrics", "viz", "info"), NowPlayingPages.TABS.map { it.first })
        assertTrue(NowPlayingPages.selected("viz", "viz"))
        assertFalse(NowPlayingPages.selected("art", "lyrics"))
    }
}
