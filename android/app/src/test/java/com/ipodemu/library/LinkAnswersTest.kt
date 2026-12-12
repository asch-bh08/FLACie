package com.ipodemu.library

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** Queue item 3 (owner): any address pasted into search is a link, never words to search for (a URL searched as text showed junk rows). */
class LinkAnswersTest {
    @Test fun `a music service link is a link`() = assertTrue(LinkAnswers.looksLikeLink("https://open.spotify.com/track/abc"))
    @Test fun `an address FLACie does not know is still a link, not words`() {
        assertTrue(LinkAnswers.looksLikeLink("https://example.org/harbour/song-3"))
        assertTrue(LinkAnswers.looksLikeLink("http://example.org/x"))
    }
    @Test fun `words with a link in them are words`() = assertFalse(LinkAnswers.looksLikeLink("listen to https://example.org now"))
    @Test fun `plain words are not a link`() = assertFalse(LinkAnswers.looksLikeLink("harbour lights"))

    @Test fun a_share_link_of_this_server_gives_its_id_and_nothing_else_does() {
        val home = "https://music.example.test"
        assertEquals("AbCd1234", LinkAnswers.shareId("https://music.example.test/s/AbCd1234", home))
        assertEquals("AbCd1234", LinkAnswers.shareId("https://MUSIC.example.test/s/AbCd1234/", home))
        assertEquals(null, LinkAnswers.shareId("https://other.example.test/s/AbCd1234", home))
        assertEquals(null, LinkAnswers.shareId("https://music.example.test/s/../admin", home))
        assertEquals(null, LinkAnswers.shareId("https://music.example.test/playlist/AbCd1234", home))
        assertEquals(null, LinkAnswers.shareId("not a link", home))
    }
}
