package com.ipodemu.library

import com.ipodemu.player.alexaSays
import com.ipodemu.player.importSummary
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** An import's downloads page and the Echo link on the phone (parity list, 17 Dec). */
class ImportSongsTest {
    @Test fun anImportsSongsAreReadInTheirGroups() {
        val im = FlacieWebClient.parseImportSongs("""{"name":"Road trip","playlist":null,"songs":[
            {"title":"A","artist":"X","album":"","group":"have","says":"Downloaded · FLAC","why":null,"source":"Soulseek"},
            {"title":"B","artist":"Y","album":"Z","group":"failed","says":"Couldn't find it","why":"No copy anywhere","source":null},
            {"title":"C","artist":"Y","album":"Z","group":"coming","says":"Waiting","why":null,"source":null}]}""")
        assertEquals("Road trip", im.name); assertNull(im.playlist)
        assertEquals(listOf("A"), im.of("have").map { it.title })
        assertEquals("No copy anywhere", im.of("failed").single().why)
        assertNull(im.of("coming").single().why)
    }

    @Test fun theLineSaysOnlyWhatThereIs() {
        assertEquals("3 of 3 in your library", importSummary(3, 0, 0))
        assertEquals("1 of 4 in your library · 2 still coming · 1 couldn't be found", importSummary(1, 2, 1))
    }

    @Test fun theCodeIsReadOutDigitByDigit() = assertEquals(true, "my code is 1 2 3 4 5 6" in alexaSays("123456"))
}
