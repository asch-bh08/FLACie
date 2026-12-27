package com.ipodemu.playback

import com.ipodemu.library.Track
import com.ipodemu.library.TrackSource
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class DjCoordinatorTest {
    private val cue = DjCue("Next up, Adele", "Next up, Adele", "/api/dj/clip/a.mp3", false)
    private fun song(n: Int) = DjSong("Song $n", "Artist", "Album", "Artist", 2015, "Pop", 200_000, "/m/$n.flac", null, n, 1)

    /** A coordinator that has asked about [next] and been answered with [answer]. */
    private fun holding(next: String, answer: DjCue? = cue): DjCoordinator {
        val c = DjCoordinator(); val ticket = c.ask("cur\n$next")
        assertTrue(c.accept(ticket, next, answer))
        return c
    }

    @Test fun theRequestCarriesEveryFieldOfTheContract() {
        val c = DjCoordinator()
        val o = c.request(DjSurface.AUTO, song(2), song(1), "jfPlaylist", 21, 5)
        assertEquals(setOf("surface", "next", "prev", "prevPlayedOut", "skippedRecently", "playlistId", "queueDj", "localHour", "weekday", "why", "bond"), o.keys().asSequence().toSet())
        assertEquals("auto", o.getString("surface")); assertEquals("jfPlaylist", o.getString("playlistId"))
        assertEquals(21, o.getInt("localHour")); assertEquals(5, o.getInt("weekday"))
        assertTrue("asked as the previous song starts: it is expected to play out", o.getBoolean("prevPlayedOut"))
        assertFalse(o.getBoolean("skippedRecently")); assertTrue("untouched", o.isNull("queueDj")); assertTrue(o.isNull("why"))
        val next = o.getJSONObject("next")
        assertEquals(setOf("title", "artist", "album", "albumArtist", "year", "genre", "durationMs", "path", "jellyfinId", "trackNo", "discNo"), next.keys().asSequence().toSet())
        assertEquals("Song 2", next.getString("title")); assertEquals(2015, next.getInt("year")); assertEquals(200_000L, next.getLong("durationMs")); assertEquals(2, next.getInt("trackNo"))
        assertTrue(next.isNull("jellyfinId")); assertEquals("Song 1", o.getJSONObject("prev").getString("title"))
        assertEquals("phone", c.request(DjSurface.PHONE, song(2), null, null, 0, 0).getString("surface"))
    }

    @Test fun theRequestSaysNullsAsNulls() {
        val c = DjCoordinator()
        val o = c.request(DjSurface.PHONE, song(1), null, "", 8, 0)
        assertTrue(o.isNull("prev")); assertTrue("an empty id is no playlist", o.isNull("playlistId"))
        c.flip(effectiveNow = false)
        assertTrue("the queue switch once touched", c.request(DjSurface.PHONE, song(1), null, null, 8, 0).getBoolean("queueDj"))
    }

    @Test fun aSongIsSentByWhatTheServerKnowsItBy() {
        val jf = Track(path = "http://jf:8096/Audio/0123456789abcdef0123456789abcdef/stream?static=true", title = "Hello", artist = "Adele", album = "25", albumArtist = "Adele",
            genre = "Pop", trackNo = 1, discNo = 1, durationMs = 295_000, year = 2015, isMusic = true, artKey = null, mtime = 0, size = 0, source = TrackSource.JELLYFIN,
            filePath = "/media/music/Adele/25/01 Hello.flac")
        val s = DjSong.of(jf)
        assertEquals("/media/music/Adele/25/01 Hello.flac", s.path); assertEquals("0123456789abcdef0123456789abcdef", s.jellyfinId)
        assertEquals(DjSong("Hello", "Adele", "25", "Adele", 2015, "Pop", 295_000, "/media/music/Adele/25/01 Hello.flac", "0123456789abcdef0123456789abcdef", 1, 1), s)
        val local = DjSong.of(jf.copy(path = "/sdcard/Music/hello.mp3", filePath = "", source = TrackSource.LOCAL))
        assertEquals("/sdcard/Music/hello.mp3", local.path); assertNull(local.jellyfinId)
    }

    @Test fun theCueIsSaidOnlyWhenTheSongStartsByItself() {
        assertEquals(cue, holding("/b").changed(DjCoordinator.Change.AUTO, "/b"))
        assertNull("skipped to it", holding("/b").changed(DjCoordinator.Change.SKIP, "/b", 120_000))
        assertNull("a new queue that starts with it", holding("/b").changed(DjCoordinator.Change.NEW_QUEUE, "/b"))
        assertNull("Repeat one", holding("/b").changed(DjCoordinator.Change.REPEAT, "/b"))
    }

    // the owner's phone on 27 Oct: 36 songs, 35 reached by Next, and the DJ spoke about once in five songs (only after the songs that played out)
    @Test fun withTalkAfterSkipsASongReachedByNextGetsItsCue() {
        assertEquals(cue, holding("/b").changed(DjCoordinator.Change.SKIP, "/b", 30_000, talkAfterSkips = true))
        assertEquals("a quick skip too", cue, holding("/b").changed(DjCoordinator.Change.SKIP, "/b", 2_000, talkAfterSkips = true))
        assertNull("off: quiet after a skip, as before", holding("/b").changed(DjCoordinator.Change.SKIP, "/b", 30_000, talkAfterSkips = false))
        assertNull("only for the song it was fetched for", holding("/b").changed(DjCoordinator.Change.SKIP, "/c", 30_000, talkAfterSkips = true))
        assertNull("a new queue still says nothing", holding("/b").changed(DjCoordinator.Change.NEW_QUEUE, "/b", talkAfterSkips = true))
    }

    @Test fun aSkipWithNoCueAsksAboutTheSongNowAsReachedByASkip() {
        val o = DjCoordinator().skipRequest(DjSurface.PHONE, song(5), song(4), null, 9, 2)
        assertFalse("the song before did not play out", o.getBoolean("prevPlayedOut"))
        assertTrue(o.getBoolean("skippedRecently"))
        assertEquals("Song 5", o.getJSONObject("next").getString("title"))
    }

    // owner, 30 Oct: nothing was said when shuffle was first pressed on a playlist; the first song of a new queue is asked about once, as a queue start
    @Test fun aNewQueueFromAPlaylistAsksForAQueueStartLine() {
        val c = DjCoordinator()
        c.flip(true)   // "DJ for this queue" switched off by hand ...
        val o = c.queueStartRequest(DjSurface.PHONE, song(3), "jfPlaylist", "Pop", true, 20, 4)
        assertEquals("... is carried to the server", false, o.getBoolean("queueDj"))
        assertTrue(o.getBoolean("queueStart")); assertEquals("Pop", o.getString("queueName")); assertTrue(o.getBoolean("shuffled"))
        assertEquals("Song 3", o.getJSONObject("next").getString("title"))
        assertTrue("no song before the first", o.isNull("prev"))
        assertEquals("jfPlaylist", o.getString("playlistId"))
        assertFalse("a new queue is not a skip", o.getBoolean("skippedRecently")); assertTrue(o.getBoolean("prevPlayedOut"))
        assertTrue(o.isNull("why"))
        val q = DjCoordinator().queueStartRequest(DjSurface.AUTO, song(3), null, "Pop", false, 20, 4, loved = true)
        assertTrue("a queue, not a playlist: no id", q.isNull("playlistId")); assertFalse(q.getBoolean("shuffled")); assertEquals("loved", q.getString("bond"))
        assertEquals("auto", q.getString("surface"))
    }

    // owner, 2 Nov: "…": in order too ("Playing Pop"), not only on shuffle
    @Test fun aStartFromANamedPlaylistOrAlbumIsAnnouncedShuffledOrNot() {
        assertTrue(DjCoordinator.announcesQueue("Pop", null))
        assertFalse("no name for the list", DjCoordinator.announcesQueue(null, null))
        assertFalse(DjCoordinator.announcesQueue("  ", null))
        assertFalse("a home shelf or a search is not a list the listener chose", DjCoordinator.announcesQueue("New Releases", "home"))
        assertFalse(DjCoordinator.announcesQueue("Pop", "search"))
        assertTrue("a queue line may take longer to come than a skip's", DjCoordinator.QUEUE_WAIT_MS > DjCoordinator.SKIP_WAIT_MS)
    }

    // owner, 6 Nov: "…": with First song on, a song played from Search or Home is introduced too
    @Test fun firstSongOnIntroducesASongStartedFromSearchOrHome() {
        assertEquals("Pop", DjCoordinator.queueLine("Pop", null, firstSong = true))
        assertEquals("a named list is announced as before", "Pop", DjCoordinator.queueLine("Pop", null, firstSong = false))
        assertEquals("a search: the song, no list name", "", DjCoordinator.queueLine(null, "search", firstSong = true))
        assertEquals("a home shelf is not a list the listener chose", "", DjCoordinator.queueLine("New Releases", "home", firstSong = true))
        assertNull("First song off: a search starts quietly", DjCoordinator.queueLine(null, "search", firstSong = false))
        // Kokoro on the NAS takes up to 6.5 s for a clip: 5 s dropped most lines after a skip
        assertTrue(DjCoordinator.SKIP_WAIT_MS >= 8_000L)
    }

    // the owner's phone never asked about the next song: a song's tags can say 3:20 while its file is 41 s, so the end comes before the "…"
    @Test fun theAskIsTimedByTheAudioPlayingNotTheTags() {
        assertEquals(45_000L, DjCoordinator.lengthMs(tagMs = 150_000L, playerMs = 45_000L))
        assertEquals("the player does not know yet: the tags", 150_000L, DjCoordinator.lengthMs(tagMs = 150_000L, playerMs = -9_223_372_036_854_775_807L))
        assertEquals(0L, DjCoordinator.lengthMs(0L, 0L))
    }

    // lines for songs that get skipped used the DJ's daily share (115 made, 40 said): the next song is asked about only in the last 30 s
    @Test fun theNextSongIsAskedAboutOnlyNearTheEnd() {
        assertEquals(170_000L, DjCoordinator.askInMs(200_000, 0))
        assertEquals(0L, DjCoordinator.askInMs(200_000, 175_000))
        assertEquals("a short song: at once", 0L, DjCoordinator.askInMs(25_000, 0))
        assertEquals("not known: at once", 0L, DjCoordinator.askInMs(0, 0))
        assertEquals("at double speed the end comes in half the time", 85_000L, DjCoordinator.askInMs(200_000, 0, speed = 2f))
        assertEquals("a slow server is asked earlier", 140_000L, DjCoordinator.askInMs(200_000, 0, leadMs = 60_000L))
    }

    @Test fun theCueIsSaidOnlyForTheSongItWasFetchedFor() {
        assertNull("another song came next (the queue was changed)", holding("/b").changed(DjCoordinator.Change.AUTO, "/c"))
        assertNull(holding("/b").changed(DjCoordinator.Change.AUTO, null))
        assertNull("the server had nothing to say", holding("/b", answer = null).changed(DjCoordinator.Change.AUTO, "/b"))
    }

    @Test fun aCueIsUsedOnceAndAnySongChangeUsesItUp() {
        val c = holding("/b")
        assertEquals(cue, c.changed(DjCoordinator.Change.AUTO, "/b"))
        assertNull("not again", c.changed(DjCoordinator.Change.AUTO, "/b"))
        val d = holding("/b")
        assertNull(d.changed(DjCoordinator.Change.SKIP, "/x", 50_000))
        assertNull("the skip dropped it", d.changed(DjCoordinator.Change.AUTO, "/b"))
    }

    @Test fun theSameQuestionIsNotAskedTwiceAndALateAnswerIsDropped() {
        val c = DjCoordinator()
        val first = c.ask("a\nb")
        assertTrue(first > 0); assertEquals("asked already", -1, c.ask("a\nb"))
        val second = c.ask("a\nc")
        assertTrue(second > 0)
        assertFalse("the answer about b came after the question about c", c.accept(first, "b", cue)); assertNull(c.pending)
        assertTrue(c.accept(second, "c", cue)); assertEquals("c", c.pendingPath)
        assertNull("a new question drops the old song's cue", c.also { it.ask("a\nd") }.pending)
    }

    @Test fun aChangeOfSongLetsTheNextQuestionGoOut() {
        val c = DjCoordinator(); c.ask("a\nb")
        c.changed(DjCoordinator.Change.AUTO, "b")
        assertTrue(c.ask("a\nb") > 0)
    }

    @Test fun aQuickSkipInTheLastTwoChangesIsRemembered() {
        val c = DjCoordinator()
        c.changed(DjCoordinator.Change.SKIP, "/2", 4_000)
        assertTrue("skipped after 4 s", c.skippedRecently)
        assertTrue(c.request(DjSurface.PHONE, song(3), song(2), null, 0, 0).getBoolean("skippedRecently"))
        c.changed(DjCoordinator.Change.AUTO, "/3"); assertTrue("one change ago", c.skippedRecently)
        c.changed(DjCoordinator.Change.AUTO, "/4"); assertFalse("two songs played out since", c.skippedRecently)
    }

    @Test fun aSkipAfterListeningIsNotAQuickSkip() {
        val c = DjCoordinator()
        c.changed(DjCoordinator.Change.SKIP, "/2", 30_000); assertFalse(c.skippedRecently)
        c.changed(DjCoordinator.Change.SKIP, "/3", DjCoordinator.QUICK_SKIP_MS); assertFalse("10 s is listened to", c.skippedRecently)
        c.changed(DjCoordinator.Change.SKIP, "/4", -1L); assertFalse("not known", c.skippedRecently)
        c.changed(DjCoordinator.Change.SKIP, "/5", 9_999); assertTrue(c.skippedRecently)
        c.changed(DjCoordinator.Change.NEW_QUEUE, "/6"); assertTrue("a new queue is not a change that counts", c.skippedRecently)
        c.reset(); assertFalse("Clear forgets it", c.skippedRecently)
    }

    @Test fun theQueueSwitchFlipsWhatIsInForceAndANewQueueResetsIt() {
        val c = DjCoordinator()
        assertNull(c.queueDj)
        assertTrue(c.flip(effectiveNow = false)); assertEquals(true, c.queueDj)
        assertFalse(c.flip(effectiveNow = true)); assertEquals(false, c.queueDj)
        c.newQueue(); assertNull("play, a hand-over, the queue of last time", c.queueDj)
        c.flip(effectiveNow = true); c.reset(); assertNull("Clear", c.queueDj)
    }

    @Test fun flippingDropsTheCueAndAsksAgain() {
        val c = holding("/b")
        c.flip(effectiveNow = true)
        assertNull(c.pending); assertTrue("asked again with the switch in the request", c.ask("cur\n/b") > 0)
        val d = holding("/b"); d.newQueue(); assertNull(d.changed(DjCoordinator.Change.AUTO, "/b"))
    }

    @Test fun weekdaysAreCountedLikeDotNet() {
        assertEquals(0, DjCoordinator.weekday(java.time.DayOfWeek.SUNDAY))
        assertEquals(1, DjCoordinator.weekday(java.time.DayOfWeek.MONDAY))
        assertEquals(6, DjCoordinator.weekday(java.time.DayOfWeek.SATURDAY))
    }
}

class DuckRampTest {
    @Test fun downTo30PercentIn400MsAndBackIn600() {
        val r = DuckRamp()
        assertEquals(1f, r.level(0), 0f); assertTrue(r.settled(0)); assertFalse(r.ducking)
        r.duck(1_000)
        assertEquals(1f, r.level(1_000), 0.001f); assertEquals(0.65f, r.level(1_200), 0.001f); assertEquals(0.3f, r.level(1_400), 0.001f)
        assertTrue(r.settled(1_400)); assertFalse(r.settled(1_399)); assertTrue(r.ducking)
        assertEquals("held down while the DJ speaks", 0.3f, r.level(5_000), 0.001f)
        r.release(5_000)
        assertEquals(0.3f, r.level(5_000), 0.001f); assertEquals(0.65f, r.level(5_300), 0.001f); assertEquals(1f, r.level(5_600), 0.001f)
        assertTrue(r.settled(5_600)); assertFalse(r.ducking)
    }

    @Test fun turningBackHalfwayStartsFromWhereItIs() {
        val r = DuckRamp()
        r.duck(0); val mid = r.level(200)
        r.release(200)
        assertEquals("no jump", mid, r.level(200), 0.001f)
        // half the distance back up takes half of the 600 ms
        assertEquals(1f, r.level(500), 0.001f); assertTrue(r.settled(500)); assertTrue(r.level(350) in mid..1f)
    }

    @Test fun releasingWhenNotDuckedChangesNothing() {
        val r = DuckRamp()
        r.release(0); assertEquals(1f, r.level(0), 0f); assertTrue(r.settled(0))
        r.duck(0); r.reset(); assertEquals(1f, r.level(100), 0f); assertTrue(r.settled(100))
    }

    @Test fun neverOutsideTheRange() {
        val r = DuckRamp()
        r.duck(0); r.release(170); r.duck(400); r.release(650)
        for (t in -100L..2_000L step 13L) { val g = r.level(t); assertTrue("$t -> $g", g in DuckRamp.LOW..1f) }
    }
}

class DjLineTest {
    // 13 words: 5 s at 2.6 words a second
    private val text = "Up next it's Adele with Hello, from the album 25, out in 2015"
    private val clip = DjCue(text, text, "/api/dj/clip/a.mp3", backup = true)

    @Test fun aClipMustStartWithinOneAndAHalfSeconds() {
        val l = DjLine.start(clip, 10_000, clipFailed = false)!!
        assertFalse(l.phoneVoice); assertFalse(l.heard); assertEquals(11_500L, l.stopAt)
    }

    @Test fun aClipThatFailsBeforeItIsHeardIsSaidByThePhoneWhileTheSongIsYoung() {
        val l = DjLine.start(clip, 10_000, clipFailed = false)!!
        assertTrue("a 404 half a second in", l.clipFailed(10_500))
        assertTrue(l.phoneVoice); assertEquals("the phone's voice must be sounding 10 s into the song", 20_000L, l.stopAt)
        assertFalse("only once", l.clipFailed(10_600))
    }

    @Test fun noBackupLineAfterSixSecondsOrWithoutBackupVoice() {
        assertFalse(DjLine.start(clip, 0, false)!!.clipFailed(DjLine.BACKUP_WITHIN_MS))
        assertTrue(DjLine.start(clip, 0, false)!!.clipFailed(DjLine.BACKUP_WITHIN_MS - 1))
        assertFalse("Backup voice off", DjLine.start(clip.copy(backup = false), 0, false)!!.clipFailed(100))
        assertFalse("nothing to say", DjLine.start(clip.copy(text = " "), 0, false)!!.clipFailed(100))
        val heard = DjLine.start(clip, 0, false)!!.also { it.heard(800) }
        assertFalse("it had started: a clip failing halfway just stops", heard.clipFailed(1_000))
    }

    // a weak signal: the clip is still on its way when the song has started; the DJ used to say nothing (owner, 1 Nov: it spoke twice in a whole session)
    @Test fun aSlowClipIsReadByThePhonesVoiceInstead() {
        val l = DjLine.start(clip, 0, false)!!
        assertEquals(DjLine.Late.WAIT, l.late(DjLine.START_WITHIN_MS, phoneReady = true))
        assertEquals(DjLine.Late.PHONE, l.late(DjLine.CLIP_WAIT_MS, phoneReady = true))
        assertTrue(l.phoneVoice)
    }

    // the server makes a line's voice in 1.5-4.5 s after a skip or a new queue: the line was dropped at 1.5 s for a phone voice that was not awake, or at
    // 4 s just after its swoosh (owner, 7 Nov: "…", and nothing on the first song)
    @Test fun aClipStillBeingMadeIsWaitedForAndNeverDroppedForAPhoneVoiceThatIsNotAwake() {
        val l = DjLine.start(clip, 0, false)!!
        assertEquals(DjLine.Late.WAIT, l.late(DjLine.START_WITHIN_MS, phoneReady = false))
        assertEquals(DjLine.Late.WAIT, l.late(DjLine.CLIP_WAIT_MS, phoneReady = false)); assertFalse(l.phoneVoice)
        assertEquals(DjLine.Late.GIVE_UP, l.late(DjLine.SLOW_CLIP_MS, phoneReady = false))
    }

    @Test fun aLineWhoseSwooshHasPlayedIsGivenTimeToSpeak() {
        val l = DjLine.start(clip.copy(backup = false), 0, false)!!
        l.late(DjLine.START_WITHIN_MS, phoneReady = false)
        l.begins(DjLine.SLOW_CLIP_MS - 200)
        assertEquals(DjLine.Late.WAIT, l.late(DjLine.SLOW_CLIP_MS, phoneReady = false))
        assertEquals(DjLine.SLOW_CLIP_MS - 200 + DjLine.START_WITHIN_MS, l.stopAt)
        assertEquals(DjLine.Late.GIVE_UP, l.late(l.stopAt, phoneReady = false))
    }

    @Test fun aSlowClipWithoutBackupVoiceIsWaitedForAFewSecondsMore() {
        val l = DjLine.start(clip.copy(backup = false), 0, false)!!
        assertEquals(DjLine.Late.WAIT, l.late(DjLine.START_WITHIN_MS, phoneReady = true)); assertEquals(DjLine.CLIP_WAIT_MS, l.stopAt)
        assertEquals(DjLine.Late.WAIT, l.late(DjLine.CLIP_WAIT_MS, phoneReady = true)); assertEquals(DjLine.SLOW_CLIP_MS, l.stopAt)
        assertEquals(DjLine.Late.GIVE_UP, l.late(DjLine.SLOW_CLIP_MS, phoneReady = true))
        val heard = DjLine.start(clip, 0, false)!!.also { it.heard(800) }
        assertEquals("a line that started and never ended just stops", DjLine.Late.GIVE_UP, heard.late(30_000))
    }

    @Test fun aClipThatFailedWhileLoadingAheadGoesStraightToThePhonesVoice() {
        val l = DjLine.start(clip, 0, clipFailed = true)!!
        assertTrue(l.phoneVoice); assertEquals(DjLine.BACKUP_WITHIN_MS, l.stopAt)
        val retry = DjLine.start(clip.copy(backup = false), 0, clipFailed = true)!!
        assertFalse("no Backup voice: the clip is tried once more", retry.phoneVoice); assertEquals(DjLine.START_WITHIN_MS, retry.stopAt)
    }

    @Test fun aCueWithoutAClipIsThePhonesVoiceOrNothing() {
        val l = DjLine.start(clip.copy(clip = null), 0, false)!!
        assertTrue(l.phoneVoice); assertEquals(DjLine.START_WITHIN_MS, l.stopAt)
        assertNull(DjLine.start(clip.copy(clip = null, backup = false), 0, false))
        assertNull(DjLine.start(clip.copy(clip = null, text = ""), 0, false))
    }

    // "Device voice", the first line of a session: the engine takes longer than 1.5 s to wake, and the line was dropped for it
    @Test fun aLineForThePhonesVoiceWaitsForTheEngineToWakeButNotIntoTheMiddleOfTheSong() {
        val l = DjLine.start(clip.copy(clip = null), 1_000, false)!!
        assertEquals(DjLine.Late.WAIT, l.late(1_000 + DjLine.START_WITHIN_MS, phoneReady = false)); assertEquals(1_000 + DjLine.CLIP_WAIT_MS, l.stopAt)
        assertEquals(DjLine.Late.GIVE_UP, l.late(1_000 + DjLine.CLIP_WAIT_MS, phoneReady = false))
        val fell = DjLine.start(clip, 0, clipFailed = true)!!
        assertEquals("a clip's stand-in has its own 10 s, no more", DjLine.Late.GIVE_UP, fell.late(fell.stopAt, phoneReady = false))
        val heard = DjLine.start(clip.copy(clip = null), 0, false)!!.also { it.heard(300) }
        assertEquals("one that sounds and never ends is still stopped", DjLine.Late.GIVE_UP, heard.late(5_000))
    }

    @Test fun thePhonesVoiceIsWokenForASlowClipOnlyWhenItMaySayTheLine() {
        val l = DjLine.start(clip, 0, false)!!
        assertTrue(l.mayNeedPhone)
        l.heard(900); assertFalse("the clip is heard", l.mayNeedPhone)
        assertFalse("the server's voice only: never a second voice", DjLine.start(clip.copy(backup = false), 0, false)!!.mayNeedPhone)
    }

    @Test fun aVoiceThatWakesAfterTheClipsTimeReadsTheLineOnceAndNeverOverAClipSetGoing() {
        val l = DjLine.start(clip, 0, false)!!
        assertFalse("the clip still has its time", l.phoneAwake(DjLine.CLIP_WAIT_MS - 1))
        assertTrue(l.phoneAwake(DjLine.CLIP_WAIT_MS + 800)); assertTrue(l.phoneVoice); assertEquals(DjLine.BACKUP_WITHIN_MS, l.stopAt)
        assertFalse("only once", l.phoneAwake(DjLine.CLIP_WAIT_MS + 900))
        assertFalse("too far into the song", DjLine.start(clip, 0, false)!!.phoneAwake(DjLine.BACKUP_WITHIN_MS))
        val going = DjLine.start(clip, 0, false)!!.also { it.begins(DjLine.CLIP_WAIT_MS - 100) }
        assertFalse("two voices at once", going.phoneAwake(DjLine.CLIP_WAIT_MS + 100))
        assertFalse("the server's voice only", DjLine.start(clip.copy(backup = false), 0, false)!!.phoneAwake(DjLine.CLIP_WAIT_MS + 800))
    }

    @Test fun onceHeardALineThatNeverEndsIsStoppedAnyway() {
        val c = DjLine.start(clip, 0, false)!!
        c.heard(700); assertTrue(c.heard); assertEquals("a clip that stalls: 20 s", 20_700L, c.stopAt)
        val v = DjLine.start(clip.copy(clip = null), 0, false)!!
        v.heard(300); assertEquals("13 words at 2.6 a second, plus 3 s", 300L + 5_000L + 3_000L, v.stopAt)
        assertEquals(DjLine.SPEECH_SLACK_MS, DjLine.speechMs(""))
        assertEquals("3 words", 1_154L + 3_000L, DjLine.speechMs("Next up, Adele"))
        assertEquals("words, not spaces", DjLine.speechMs("Next up, Adele"), DjLine.speechMs("  Next\nup,\t Adele  "))
    }
}

class SeekOriginTest {
    @Test fun theListenersSeekStopsTheLine() { assertTrue(SeekOrigin().seeked()) }

    @Test fun thePlayersOwnSeekDoesNotAndUsesItsMarkUp() {
        val s = SeekOrigin()
        s.self(); assertFalse("a long item's place put back", s.seeked())
        assertTrue("the next one is the listener's again", s.seeked())
    }

    @Test fun aMarkLeftOverNeverSwallowsTheListenersSeek() {
        val s = SeekOrigin()
        s.self(); s.clear(); assertTrue("cleared by the listener's seek, or at the end of the loop turn", s.seeked())
    }

    // ---- F17.2: ask early enough for the clip to be ready when the song ends ----

    @Test fun theLeadIsTheDefaultUntilTheServerHasAnswered() {
        assertEquals(DjCoordinator.ASK_LEAD_MS, DjLead { 0L }.leadMs)
    }

    @Test fun aQuickServerKeepsTheDefaultLead() {
        var t = 0L; val lead = DjLead { t }
        val at = lead.asked(); t += 4_000; lead.answered(at)
        assertEquals(DjCoordinator.ASK_LEAD_MS, lead.leadMs)
    }

    @Test fun aSlowServerIsAskedEarlierUpToAMinute() {
        var t = 0L; val lead = DjLead { t }
        var at = lead.asked(); t += 15_000; lead.answered(at)
        assertEquals(45_000L, lead.leadMs)
        at = lead.asked(); t += 40_000; lead.answered(at)
        assertEquals(DjLead.MAX_LEAD_MS, lead.leadMs)
    }

    @Test fun theAskComesEarlyEnoughForTheClipToBeReadyAtTheSongsEnd() {
        // a 200 s song, the answer takes 12 s: asked at 164 s (3 x 12 s = 36 s before the end), answered at 176 s, 24 s to spare, so the gap is only the clip starting
        var t = 0L; val lead = DjLead { t }
        val at = lead.asked(); t += 12_000; lead.answered(at)
        val askAt = DjCoordinator.askInMs(200_000, 0, leadMs = lead.leadMs)
        assertEquals(164_000L, askAt)
        assertTrue(askAt + 12_000 <= 200_000)
    }

    @Test fun aSongShorterThanTheLeadIsAskedAboutAtOnce() {
        assertEquals(0L, DjCoordinator.askInMs(20_000, 0, leadMs = 36_000L))
    }
}
