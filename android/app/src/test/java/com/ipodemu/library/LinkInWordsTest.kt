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
    @Test fun aSongLinkBecomesASearchForTheSong() = assertEquals("Cheap Thrills Sia", LinkAnswers.searchFor(LinkAnswers.Song("Sia feat. Sean Paul", "Cheap Thrills", 0, null, "spotify", false, "u")))
}
