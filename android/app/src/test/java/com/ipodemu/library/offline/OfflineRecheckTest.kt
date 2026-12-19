package com.ipodemu.library.offline

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** Every song already on the phone is checked once (owner, 18 Dec, 2g2: "every download that is on the phone already gets scanned and checked and saved"). */
class OfflineRecheckTest {
    private val flac = "fLaC".toByteArray() + ByteArray(20)

    @Test fun aWholeFileIsFine() = assertNull(OfflineMath.recheck(exists = true, length = 1000, expected = 1000, head = flac, whole = true))

    @Test fun aMissingFileIsFetchedAgain() = assertEquals("the file is gone", OfflineMath.recheck(false, 0, 1000, ByteArray(0), true))

    @Test fun anEmptyFileIsFetchedAgain() = assertEquals("the file is empty", OfflineMath.recheck(true, 0, 1000, ByteArray(0), true))

    @Test fun aShortFileIsFetchedAgain() = assertEquals("only 600 of 1000 bytes", OfflineMath.recheck(true, 600, 1000, flac, true))

    @Test fun aServerErrorSavedAsASongIsFetchedAgain() {
        assertEquals("the server's error page, not a song", OfflineMath.recheck(true, 1000, 1000, "<!DOCTYPE html>".toByteArray(), true))
        assertEquals("the server's error page, not a song", OfflineMath.recheck(true, 1000, 1000, "{\"error\":1}".toByteArray(), true))
    }

    @Test fun aCopyThatStoppedEarlyIsFetchedAgain() = assertEquals("the copy stops early", OfflineMath.recheck(true, 1000, 1000, "OggS".toByteArray(), false))

    @Test fun anUnknownSizeIsNotHeldAgainstIt() = assertNull(OfflineMath.recheck(true, 1000, 0, flac, true))
}
