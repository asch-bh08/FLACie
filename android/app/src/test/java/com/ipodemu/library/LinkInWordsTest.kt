package com.ipodemu.library

import org.junit.Assert.assertEquals
import org.junit.Test

/** Owner, 13 Dec (1d2): a link is read as the link, even with words round it or without its https://, never searched as words (as the web's LinkIn). */
class LinkInWordsTest {
    @Test fun aBareLinkIsItself() = assertEquals("https://open.spotify.com/track/3S4px9f4lceWdKf0gWciFu", LinkAnswers.linkIn("https://open.spotify.com/track/3S4px9f4lceWdKf0gWciFu"))
    @Test fun aLinkInsideAShareSheetsWords() = assertEquals("https://open.spotify.com/track/3S4px9f4lceWdKf0gWciFu?si=x",
        LinkAnswers.linkIn("Cheap Thrills by Sia https://open.spotify.com/track/3S4px9f4lceWdKf0gWciFu?si=x"))
    @Test fun aLinkWithoutItsHttps() = assertEquals("https://open.spotify.com/track/abc", LinkAnswers.linkIn("open.spotify.com/track/abc"))
    @Test fun plainWordsAreNoLink() = assertEquals(null, LinkAnswers.linkIn("cheap thrills sia"))
    // 1d2, 25 Dec: a song shared from another app is read in Search; a page that is no music's is left alone
    @Test fun aSongSharedFromAnotherAppIsRead() {
        val home = "https://music.example.org"
        assertEquals("https://open.spotify.com/track/abc?si=x", LinkAnswers.sharedLink("Listen to this! https://open.spotify.com/track/abc?si=x", home))
        assertEquals("$home/s/AbCd1234", LinkAnswers.sharedLink("$home/s/AbCd1234", home))
        for (t in listOf(null, "", "just words", "https://news.example.com/story", "https://other.example.org/s/AbCd1234")) assertEquals(null, LinkAnswers.sharedLink(t, home))
    }
    @Test fun aSongLinkBecomesASearchForTheSong() = assertEquals("Cheap Thrills Sia", LinkAnswers.searchFor(LinkAnswers.Song("Sia feat. Sean Paul", "Cheap Thrills", 0, null, "spotify", false, "u")))

    // 4l2: the address was read while its last letters were still coming in, the name took its place and they landed behind the name
    @Test fun anAddressIsReadOnlyOnceItStandsStill() = kotlinx.coroutines.runBlocking {
        val first = "https://open.spotify.com/track/3S4px9f4lceWdKf0gWciFu"; var field = first; var waited = 0L
        assertEquals("letters still come", false, LinkAnswers.stoodStill(first, { field }) { waited += it; field += "?si=abc" })
        assertEquals(400L, waited)
        assertEquals("it stands still", true, LinkAnswers.stoodStill(field, { field }) { })
        assertEquals("the field was cleared", false, LinkAnswers.stoodStill(field, { "" }) { })
        assertEquals(true, LinkAnswers.stillHolds("Listen to this: $first", first)); assertEquals(false, LinkAnswers.stillHolds("Cheap Thrills Sia", first))
    }
    @Test fun aSongIsSearchedByItsPlainName() {
        val s = LinkAnswers.Song("Sia", "Cheap Thrills (feat. Sean Paul) - Remastered 2020", 0, null, "Spotify", false, "u")
        assertEquals("Cheap Thrills", LinkAnswers.titleOf(s)); assertEquals("Cheap Thrills Sia", LinkAnswers.searchFor(s))
        assertEquals("a version is another song", "Cheap Thrills (Live)", LinkAnswers.titleOf(s.copy(title = "Cheap Thrills (Live)")))
    }
}
