package com.ipodemu.player

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** 4w8: whose words the player's talk box shows. */
class TalkBarTest {
    @Test fun yoursWhileYouTalkThenTheAnswer() {
        val s = DjStatus()
        assertEquals("", s.talkWho)
        s.listening(); s.hearing("play something")
        assertEquals("you", s.talkWho); assertEquals("play something", s.talkText)
        s.heard("play something slower"); s.hearing("late")
        assertEquals("play something slower", s.talkText)
        s.reply("Good choice.", 1000L); s.result("Playing")
        assertEquals("dj", s.talkWho); assertEquals("Good choice.", s.talkText)
        assertTrue(s.replyUntil > 1000L + 2000L)
        s.replyDone()
        assertEquals("", s.talkWho); assertEquals("", s.talkText)
    }
    @Test fun aNewTurnDropsTheLastAnswer() {
        val s = DjStatus()
        s.reply("Here it is.", 0L); s.listening()
        assertEquals("you", s.talkWho); assertEquals("", s.talkText)
    }
    @Test fun theDjsWordsComeAtASpeakingPace() {
        assertEquals(320L, DjStatus.wordMs(3, 6000L))
        assertEquals(60L, DjStatus.wordMs(200, 4000L))
    }
}
