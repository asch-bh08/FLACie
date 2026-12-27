package com.ipodemu.playback

import androidx.media3.common.C
import androidx.media3.common.DataReader
import androidx.media3.common.Format
import androidx.media3.common.util.ParsableByteArray
import androidx.media3.extractor.DefaultExtractorInput
import androidx.media3.extractor.Extractor
import androidx.media3.extractor.ExtractorOutput
import androidx.media3.extractor.PositionHolder
import androidx.media3.extractor.SeekMap
import androidx.media3.extractor.TrackOutput
import androidx.media3.extractor.flac.FlacExtractor
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.io.ByteArrayOutputStream
import java.io.EOFException
import java.io.IOException

/** The cover in front of a FLAC's music is jumped over (4q1): the same music, times and places as the player's own reader gives, for a tenth of the bytes. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class CoverSkipTest {
    private val tone = javaClass.getResourceAsStream("/tone.flac")!!.readBytes()

    private class Heard : ExtractorOutput, TrackOutput {
        val music = ByteArrayOutputStream(); val times = ArrayList<Long>(); var format: Format? = null; var map: SeekMap? = null
        override fun track(id: Int, type: Int): TrackOutput = this
        override fun endTracks() { }
        override fun seekMap(seekMap: SeekMap) { map = seekMap }
        override fun format(format: Format) { this.format = format }
        override fun sampleData(input: DataReader, length: Int, allowEndOfInput: Boolean, sampleDataPart: Int): Int { val b = ByteArray(length); val n = input.read(b, 0, length); if (n == C.RESULT_END_OF_INPUT) { if (allowEndOfInput) return n; throw EOFException() }; music.write(b, 0, n); return n }
        override fun sampleData(data: ParsableByteArray, length: Int, sampleDataPart: Int) { val b = ByteArray(length); data.readBytes(b, 0, length); music.write(b) }
        override fun sampleMetadata(timeUs: Long, flags: Int, size: Int, offset: Int, cryptoData: TrackOutput.CryptoData?) { times += timeUs }
    }

    /** [file] read as the player does: opened again at every place asked for. [breaks]: the line breaks once after so many bytes. */
    private fun play(file: ByteArray, e: Extractor, from: Pair<Long, Long>? = null, breaks: Int = Int.MAX_VALUE, out: Heard = Heard()): Triple<Heard, Int, Int> {
        if (from == null) e.init(out) else e.seek(from.first, from.second)
        val hold = PositionHolder(); var pos = from?.first ?: 0L; var read = 0; var opens = 0; var broken = false
        while (true) {
            opens++; var p = pos.toInt()
            val input = DefaultExtractorInput({ to, o, n -> if (!broken && read >= breaks) { broken = true; throw IOException("line") }; if (p >= file.size) C.RESULT_END_OF_INPUT else minOf(n, file.size - p, 1400).also { System.arraycopy(file, p, to, o, it); p += it; read += it } }, pos, file.size.toLong())
            var r = Extractor.RESULT_CONTINUE
            try { while (r == Extractor.RESULT_CONTINUE) r = e.read(input, hold) } catch (_: EOFException) { r = Extractor.RESULT_END_OF_INPUT } catch (x: IOException) { if (x.message != "line") throw x; hold.position = input.position; r = Extractor.RESULT_SEEK }
            if (r == Extractor.RESULT_END_OF_INPUT) return Triple(out, read, opens)
            pos = hold.position
        }
    }

    /** [tone] with a block of [type] put behind its first one, or at the end of all of them. */
    private fun with(type: Int, size: Int, atEnd: Boolean = false): ByteArray {
        var p = 4; var lastAt = 4; while (true) { lastAt = p; val n = ((tone[p + 1].toInt() and 255) shl 16) or ((tone[p + 2].toInt() and 255) shl 8) or (tone[p + 3].toInt() and 255); val end = tone[p] < 0; p += 4 + n; if (end) break }
        val body = if (type == 6) picture(size) else ByteArray(size)
        val head = byteArrayOf((if (atEnd) type or 0x80 else type).toByte(), (size shr 16).toByte(), (size shr 8).toByte(), size.toByte())
        if (!atEnd) return tone.copyOf(42) + head + body + tone.copyOfRange(42, tone.size)
        return tone.copyOf(p).also { it[lastAt] = (it[lastAt].toInt() and 0x7F).toByte() } + head + body + tone.copyOfRange(p, tone.size)
    }
    private fun picture(size: Int): ByteArray { val b = java.nio.ByteBuffer.allocate(size); b.putInt(3); b.putInt(10); b.put("image/jpeg".toByteArray()); b.putInt(0); repeat(4) { b.putInt(1) }; b.putInt(size - b.position() - 4); return b.array() }

    private fun same(file: ByteArray, most: Int, breaks: Int = Int.MAX_VALUE) {
        val (a, all, _) = play(file, FlacExtractor()); var end = 0L; val skip = CoverSkip(FlacExtractor(), { 4_000_000L }) { end = it }; val (b, read, _) = play(file, skip, breaks = breaks)
        assertTrue("there is music in it", a.times.size > 20)
        assertArrayEquals("the same music", a.music.toByteArray(), b.music.toByteArray()); assertEquals("at the same times", a.times, b.times)
        assertEquals(a.format!!.sampleRate, b.format!!.sampleRate); assertArrayEquals(a.format!!.initializationData[0], b.format!!.initializationData[0])
        for (t in listOf(0L, 700_000L, 2_500_000L)) assertEquals("a jump in the song lands at the same place", a.map!!.getSeekPoints(t).first.position, b.map!!.getSeekPoints(t).first.position)
        assertTrue("read $read of $all, $most more than the music at most", read <= tone.size + most)
        // the seek bar used once it plays
        val plain = FlacExtractor(); val h1 = Heard(); play(file, plain, out = h1); val h2 = Heard(); play(file, skip.also { it.init(h2) }, from = h1.map!!.getSeekPoints(0).first.position to 0L, out = h2)
        assertEquals("from the first note again", a.times.size, h2.times.size)
    }

    @Test fun aBigCoverIsNotRead() = same(with(6, 700_000), 40_000)
    @Test fun aBigCoverAsTheLastBlock() = same(with(6, 700_000, atEnd = true), 40_000)
    @Test fun emptySpaceIsNotRead() = same(with(1, 300_000), 40_000)
    @Test fun aSmallCoverAndNoneAreReadAsBefore() { same(with(6, 9_000), 60_000); same(tone, 40_000) }
    @Test fun aLineThatBreaksInFrontOfTheMusicGoesOnWhereItWas() { for (n in listOf(1, 5, 60, 1500, 6000)) same(with(6, 700_000), 60_000, breaks = n) }
    @Test fun whatIsNoFlacIsLeftToThePlayersReader() { val e = CoverSkip(FlacExtractor()); try { play(ByteArray(5000), e); } catch (_: IOException) { return }; throw AssertionError("a file of nothing played") }
    @Test fun aFactoryPutsItRoundTheFlacReaderOnly() {
        val l = CoverSkip.Factory(androidx.media3.extractor.DefaultExtractorsFactory(), { 0L }) { _, _ -> }.createExtractors()
        assertEquals(listOf("FlacExtractor"), l.filter { it is CoverSkip }.map { it.underlyingImplementation.javaClass.simpleName }); assertEquals(1, l.count { it.underlyingImplementation is FlacExtractor }); assertTrue(l.size > 8)
    }
    @Test fun aGoodLineReadsWhatItWouldLoseByJumping() {
        assertTrue("4G", CoverSkip.worth(500_000, 12_000_000)); assertTrue("a weak line, a small cover", CoverSkip.worth(70_000, 900_000)); assertTrue("Wi-Fi", !CoverSkip.worth(733_000, 100_000_000))
        assertTrue("nothing known: an ordinary cover is read", !CoverSkip.worth(700_000, 0)); assertTrue("a very big one is not", CoverSkip.worth(5_000_000, 0)); assertTrue("next to nothing", !CoverSkip.worth(9_000, 100_000))
        val file = with(6, 700_000); val (_, all, opens) = play(file, CoverSkip(FlacExtractor(), { 100_000_000L })); val (_, plain, once) = play(file, FlacExtractor()); assertEquals(plain, all); assertEquals(once, opens)
    }
    @Test fun aCoverWhoseMusicIsHereAlreadyIsJumpedOverOnAnyLine() {
        val file = with(6, 700_000); val (_, read, _) = play(file, CoverSkip(FlacExtractor(), { 1_000_000_000L }, { true })); assertTrue("$read", read < tone.size + 40_000)
        val small = with(6, 20_000); val (_, all, _) = play(small, FlacExtractor()); val (_, same, _) = play(small, CoverSkip(FlacExtractor(), { 1_000_000_000L }, { true })); assertEquals("a small one is read", all, same)
    }

    @Test fun whatASongNeedsToSoundAtOnce() {
        val front = with(6, 700_000).copyOf(RowsReady.FRONT.toInt()); val behind = 42L + 4 + 700_000
        assertEquals("behind the cover", behind, CoverSkip.behindCover(front)); assertEquals("a cover that is no jump", null, CoverSkip.behindCover(with(6, 20_000))); assertEquals("none", null, CoverSkip.behindCover(tone)); assertEquals("an mp3", null, CoverSkip.behindCover(ByteArray(70_000) { 7 }))
        // 30 MB in 4 minutes: 3 s of it, a third more to be sure
        val r = RowsReady.rest(front, 30_000_000, 240_000); assertEquals(behind, r.first); assertEquals(487_500L, r.last - r.first + 1)
        assertEquals("no cover: on from the front", RowsReady.FRONT, RowsReady.rest(tone.copyOf(RowsReady.FRONT.toInt()), 30_000_000, 240_000).first)
        assertTrue("never past the end", RowsReady.rest(tone.copyOf(RowsReady.FRONT.toInt()), 100_000, 3_000).last < 100_000); assertEquals("a whole file in the front", 0, RowsReady.rest(tone.copyOf(RowsReady.FRONT.toInt()), RowsReady.FRONT, 3_000).count())
        assertTrue(RowsReady.soundBytes(0, 0) > 0); assertTrue("a long recording", RowsReady.soundBytes(4_000_000_000, 60_000) <= 2 * 1024 * 1024)
    }

    @Test fun theRowsInViewAreFoundByTheirKeys() {
        val songs = listOf("jellyfin:a", "jellyfin:b", "http://x/7"); assertEquals(listOf("jellyfin:b", "http://x/7"), RowsReady.seen(listOf("select", 4, "1jellyfin:b", "2http://x/7", "0jellyfin:z", "9jellyfin:a"), songs) { it })
        assertEquals("no more than a screen", RowsReady.ROWS, RowsReady.seen((0..40).map { "${it}p" }, List(41) { "p" }) { it }.size)
    }
}
