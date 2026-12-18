package com.ipodemu.player

import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

/** 1y7: the phone says what FLACie Web's Settings says, word for word. */
class TasteImportWordsTest {
    @Test fun theWebSaysTheSame() {
        val root = generateSequence(File("").absoluteFile) { it.parentFile }.first { File(it, "ipodsync").isDirectory }
        val web = File(root, "ipodsync/src/FLACie.Server/Components/Pages/Settings.razor").readText()
        assertTrue(web.contains(TasteImportWords.TITLE))
        assertTrue(web.contains(TasteImportWords.HOW))
    }
}
