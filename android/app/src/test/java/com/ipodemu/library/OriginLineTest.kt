package com.ipodemu.library

import org.junit.Assert.assertEquals
import org.junit.Test

/** The Info panel's "Came from" in the web's words (TrackInfoPanel.razor Origin; parity list, 15 Dec). */
class OriginLineTest {
    @Test fun the_web_sentences() {
        assertEquals("Downloaded from Soulseek, 3 days ago.", OriginLine.text("downloaded", "Soulseek", "3 days ago"))
        assertEquals("Downloaded by FLACie.", OriginLine.text("downloaded", "", null))
        assertEquals("On your NAS. FLACie has no download record for it.", OriginLine.text("nas", "", null))
        assertEquals("In your library. FLACie has no download record for it.", OriginLine.text("library", "", null))
    }
}
