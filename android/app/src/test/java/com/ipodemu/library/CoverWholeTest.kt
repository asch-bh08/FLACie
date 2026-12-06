package com.ipodemu.library

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

/** Owner, 6 Dec: Fancy's cover just after its download was a blue strip over a grey block: a cut-off JPEG, kept and drawn. */
class CoverWholeTest {
    private val jpeg = byteArrayOf(0xFF.toByte(), 0xD8.toByte(), 1, 2, 3, 4, 5, 6, 0xFF.toByte(), 0xD9.toByte())
    private val png = byteArrayOf(0x89.toByte(), 'P'.code.toByte(), 'N'.code.toByte(), 'G'.code.toByte(), 0, 0, 'I'.code.toByte(), 'E'.code.toByte(), 'N'.code.toByte(), 'D'.code.toByte(), 1, 2, 3, 4)

    @Test fun aWholeJpegOrPngIsKept() {
        assertTrue(CoverFiles.complete(jpeg))
        assertTrue(CoverFiles.complete(jpeg + byteArrayOf(0, 0, 0)))   // padding after the end mark
        assertTrue(CoverFiles.complete(png))
        assertTrue(CoverFiles.complete(jpeg, contentLength = jpeg.size.toLong()))
    }

    @Test fun aCutOffOneIsNot() {
        assertFalse(CoverFiles.complete(jpeg.copyOf(7)))
        assertFalse(CoverFiles.complete(png.copyOf(6)))
        assertFalse(CoverFiles.complete(jpeg, contentLength = 4000))
        assertFalse(CoverFiles.complete(ByteArray(0)))
    }

    @Test fun otherFormatsAreTakenAsTheyCome() {
        assertTrue(CoverFiles.complete("RIFF....WEBPVP8 ".toByteArray()))
    }

    @Test fun aSavedFileIsCheckedFromItsEnds() {
        val f = File.createTempFile("cover", ".r")
        try {
            f.writeBytes(jpeg + ByteArray(5000) + byteArrayOf(0xFF.toByte(), 0xD9.toByte()))
            assertTrue(CoverFiles.complete(f))
            f.writeBytes(jpeg.copyOf(2) + ByteArray(5000))
            assertFalse(CoverFiles.complete(f))
        } finally { f.delete() }
    }
}
