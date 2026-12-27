package com.ipodemu.playback

import android.net.Uri
import androidx.annotation.OptIn
import androidx.media3.common.C
import androidx.media3.common.DataReader
import androidx.media3.common.util.UnstableApi
import androidx.media3.extractor.DefaultExtractorInput
import androidx.media3.extractor.Extractor
import androidx.media3.extractor.ExtractorInput
import androidx.media3.extractor.ExtractorOutput
import androidx.media3.extractor.ExtractorsFactory
import androidx.media3.extractor.PositionHolder
import androidx.media3.extractor.flac.FlacExtractor

/**
 * A FLAC often carries its album's cover in front of the music, up to 733 KB in the owner's library, and the player read all of it before the first sound:
 * 0.1 to 0.5 s of a tap's wait on a real phone, more on mobile data (4q1, 27 Dec). Here the list of what is in front is read, a big picture or empty space is
 * jumped over when the line [bps] would take longer to bring it than to be asked again (a real phone on good Wi-Fi lost 0.1 s by every jump), and the player's own reader [inner] gets the rest as if it had never been there: the same notes, times and places in the file.
 */
@OptIn(UnstableApi::class)
class CoverSkip(private val inner: Extractor, private val bps: () -> Long = { 0L }, private val here: (Long) -> Boolean = { false }, private val skipped: (Long) -> Unit = {}) : Extractor {
    private val blocks = ArrayList<ByteArray>()
    /** Where the next block starts in the file. */
    private var at = 0L
    private var last = false
    /** No FLAC's first letters where they should be: all left to [inner]. */
    private var plain = false
    private var handed = false

    override fun sniff(input: ExtractorInput) = inner.sniff(input)
    override fun init(output: ExtractorOutput) = inner.init(output)
    override fun release() = inner.release()
    override fun getUnderlyingImplementation(): Extractor = inner.underlyingImplementation

    override fun seek(position: Long, timeUs: Long) {
        if (position == 0L) { blocks.clear(); at = 0L; last = false; plain = false; handed = false }
        inner.seek(position, timeUs)
    }

    override fun read(input: ExtractorInput, seekPosition: PositionHolder): Int {
        if (plain || handed) return inner.read(input, seekPosition)
        // (the line broke inside a block: that block again, from its start)
        if (input.position != at) { seekPosition.position = at; return Extractor.RESULT_SEEK }
        if (at == 0L) {
            val mark = ByteArray(4)
            if (!input.peekFully(mark, 0, 4, true) || !mark.contentEquals(MARK)) { input.resetPeekPosition(); plain = true; return inner.read(input, seekPosition) }
            input.resetPeekPosition(); input.skipFully(4); at = 4L
        }
        while (!last) {
            val head = ByteArray(4); input.readFully(head, 0, 4)
            val type = head[0].toInt() and 0x7F; val size = (head[1].toInt() and 0xFF shl 16) or (head[2].toInt() and 0xFF shl 8) or (head[3].toInt() and 0xFF)
            val end = at + 4 + size; val ends = head[0] < 0
            if ((type == PICTURE || type == PADDING) && blocks.isNotEmpty() && size >= FAR && (here(end) || worth(size, bps()))) {
                at = end; last = ends; skipped(end); seekPosition.position = end; return Extractor.RESULT_SEEK
            }
            val b = head.copyOf(4 + size); input.readFully(b, 4, size); b[0] = type.toByte()
            blocks += b; at = end; last = ends
        }
        blocks.last().let { it[0] = (it[0].toInt() or 0x80).toByte() }
        val front = blocks.fold(MARK) { a, b -> a + b }; var given = 0
        val reader = DataReader { to, offset, length -> if (given == front.size) C.RESULT_END_OF_INPUT else minOf(length, front.size - given).also { System.arraycopy(front, given, to, offset, it); given += it } }
        // (told so that it ends where the music starts: the reader counts every place in the file from there)
        val shorter = DefaultExtractorInput(reader, at - front.size, at)
        while (shorter.position < at) inner.read(shorter, seekPosition)
        blocks.clear(); handed = true
        return Extractor.RESULT_CONTINUE
    }

    /** The player's readers, with this one round the FLAC's (which may come wrapped itself). [skipped]: the file and where its cover ends. */
    class Factory(private val all: ExtractorsFactory, private val bps: () -> Long, private val here: (Uri, Long) -> Boolean = { _, _ -> false }, private val skipped: (Uri, Long) -> Unit) : ExtractorsFactory {
        override fun createExtractors() = createExtractors(Uri.EMPTY, emptyMap())
        override fun createExtractors(uri: Uri, responseHeaders: Map<String, List<String>>): Array<Extractor> =
            all.createExtractors(uri, responseHeaders).map { e -> if (e.underlyingImplementation is FlacExtractor) CoverSkip(e, bps, { here(uri, it) }) { skipped(uri, it) } else e }.toTypedArray()
    }

    companion object {
        private val MARK = "fLaC".toByteArray(Charsets.US_ASCII)
        private const val PICTURE = 6
        private const val PADDING = 1
        private const val FAR = 64 * 1024
        /** Where the big cover that a file's [front] runs into ends, when it runs into one; null when there is none, or the file is no FLAC. */
        fun behindCover(front: ByteArray): Long? {
            if (front.size < 8 || !front.copyOf(4).contentEquals(MARK)) return null
            var p = 4L
            while (p + 4 <= front.size) {
                val i = p.toInt(); val type = front[i].toInt() and 0x7F; val size = (front[i + 1].toInt() and 0xFF shl 16) or (front[i + 2].toInt() and 0xFF shl 8) or (front[i + 3].toInt() and 0xFF)
                p += 4 + size
                if ((type == PICTURE || type == PADDING) && size >= FAR) return p
                if (front[i] < 0) return null
            }
            return null
        }
        /** What a jump costs, the line it leaves half read and the new question, with room to spare. */
        private const val JUMP_MS = 250L
        /** Whether [size] bytes are sooner jumped over than read, on a line of [bps] bits a second (0: not known, then only what is slow on any line is jumped). */
        fun worth(size: Int, bps: Long): Boolean = size >= FAR && size * 8_000L / (if (bps > 0) bps else UNKNOWN_BPS) > JUMP_MS
        private const val UNKNOWN_BPS = 50_000_000L
    }
}
