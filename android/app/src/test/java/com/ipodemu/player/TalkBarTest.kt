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
    /** 4z3: a line between songs is in the talk box while the DJ says it, phrase after phrase, and gone when it stops; your own words come first. */
    @Test fun whatTheDjSaysBetweenSongsIsShownWhileItSpeaks() {
        val s = DjStatus()
        s.speaks("That was a slow one."); assertEquals("dj", s.talkWho); assertEquals("That was a slow one.", s.talkText)
        s.speaks("Here is a faster one."); assertEquals("Here is a faster one.", s.talkText)
        s.listening(); s.hearing("skip this"); assertEquals("you", s.talkWho); assertEquals("skip this", s.talkText)
        s.heard("skip this"); s.reply("Skipped.", 0L); s.result("Skipped."); assertEquals("Skipped.", s.talkText)
        s.replyDone(); s.speaks(null); assertEquals("", s.talkWho)
    }
    @Test fun aNewTurnDropsTheLastAnswer() {
        val s = DjStatus()
        s.reply("Here it is.", 0L); s.listening()
        assertEquals("", s.talkWho); assertEquals("", s.talkText)
    }
    @Test fun theDjsWordsComeAtASpeakingPace() {
        assertEquals(320L, DjStatus.wordMs(3, 6000L))
        assertEquals(60L, DjStatus.wordMs(200, 4000L))
    }
}
