package com.ipodemu.library

import org.junit.Assert.assertEquals
import org.junit.Test

/** "Did you mean ...?" on the phone, as the web's Matching.Suggest (parity list 1j: the phone only said "No exact match"). */
class SearchSuggestTest {
    private val results = listOf(arrayOf("Dog Days Are Over", "Florence + the Machine"), arrayOf("Cosmic Love", "Florence + the Machine"), arrayOf("Shake It Out", "Florence + the Machine"))

    @Test fun aMisspeltWordIsCorrectedFromTheResults() = assertEquals("florence", SearchRank.suggest(listOf("florance"), results))
    @Test fun aRightWordIsKeptAndOnlyTheWrongOneChanges() = assertEquals("cosmic love", SearchRank.suggest(listOf("cosmic", "lvoe"), results))
    @Test fun nothingToCorrectIsEmpty() = assertEquals("", SearchRank.suggest(listOf("florence"), results))
    @Test fun shortWordsAreLeftAlone() = assertEquals("", SearchRank.suggest(listOf("dgo"), results))
}
