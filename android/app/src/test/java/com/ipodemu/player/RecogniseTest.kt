package com.ipodemu.player

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** "What's this song?" (owner, 6 Dec): FLACie Web's answer read into what the phone shows (Recognise). */
class RecogniseTest {
    private val foundJson = """{"ready":true,"found":{"path":"jf:abc","title":"Gold Dust (Shy FX Remix)","artist":"DJ Fresh","album":"Kryptonite","artKey":"jf:art1","at":102.4,"sure":98},
        "guesses":[],"progress":{"done":14400,"total":14400}}"""

    @Test fun aFoundSongIsReadWithWhereItWas() {
        val r = Recognise.parse(foundJson)
        assertTrue(r.ready)
        val f = r.found!!
        assertEquals("jf:abc", f.path); assertEquals("Gold Dust (Shy FX Remix)", f.title); assertEquals("DJ Fresh", f.artist)
        assertEquals("jf:art1", f.artKey); assertEquals(102.4, f.atSec, 0.001); assertEquals(98, f.sure)
        assertEquals(14400, r.done); assertEquals(14400, r.total)
        assertEquals(Recognise.View.FOUND, Recognise.view(r) { true })
    }

    @Test fun guessesAreReadAndKeptToThree() {
        val g = (1..5).joinToString(",") { """{"path":"p$it","title":"T$it","artist":"A","album":"","artKey":null,"at":$it,"sure":${80 - it * 10}}""" }
        val r = Recognise.parse("""{"ready":true,"found":null,"guesses":[$g],"progress":{"done":1,"total":1}}""")
        assertNull(r.found)
        assertEquals(listOf("p1", "p2", "p3"), r.guesses.map { it.path })
        // a JSON null cover is no cover, not one named "null"
        assertNull(r.guesses[0].artKey)
        assertEquals(70, r.guesses[0].sure)
        assertEquals(Recognise.View.GUESSES, Recognise.view(r) { true })
    }

    @Test fun nothingAtAllIsNotInYourLibrary() {
        val r = Recognise.parse("""{"ready":true,"found":null,"guesses":[],"progress":{"done":10,"total":10}}""")
        assertEquals(Recognise.View.NOT_FOUND, Recognise.view(r) { true })
    }

    @Test fun aSongItKnowsIsFoundEvenWhileItStillLearnsTheRest() {
        val r = Recognise.parse(foundJson.replace("\"ready\":true", "\"ready\":false"))
        assertEquals(Recognise.View.FOUND, Recognise.view(r) { true })
    }

    private fun hit(path: String, sure: Int) = Recognise.Hit(path, path, "A", "", null, 10.0, sure)
    private fun guesses(vararg h: Recognise.Hit) = Recognise.Reply(true, null, h.toList(), 1, 1)

    @Test fun aWeakOneOffGuessIsNotTheAnswer() {
        // the owner's 24%: not offered, and it listens again
        val one = listOf(guesses(hit("random", 24)))
        assertEquals(Recognise.View.NOT_FOUND, Recognise.view(Recognise.settle(one)) { true })
        assertTrue(Recognise.more(one) { true })
    }

    @Test fun theSameTopGuessTwiceIsFound() {
        val two = listOf(guesses(hit("song", 30), hit("other", 20)), guesses(hit("song", 41)))
        val s = Recognise.settle(two)
        assertEquals("song", s.found!!.path); assertEquals(41, s.found!!.sure)
        assertFalse(Recognise.more(two) { true })
    }

    @Test fun aSureGoStopsTheListening() {
        val r = Recognise.parse(foundJson)
        assertFalse(Recognise.more(listOf(guesses(hit("x", 20)), r)) { true })
        assertEquals("jf:abc", Recognise.settle(listOf(guesses(hit("x", 20)), r)).found!!.path)
    }

    @Test fun afterThreeGoesTheLikelyGuessesShowSurestFirst() {
        val three = listOf(guesses(hit("a", 50), hit("b", 36)), guesses(hit("c", 60), hit("a", 55)), guesses(hit("d", 12)))
        assertFalse(Recognise.more(three) { true })
        val s = Recognise.settle(three)
        assertNull(s.found)
        assertEquals(listOf("c", "a", "b"), s.guesses.map { it.path })
        assertEquals(55, s.guesses[1].sure)
    }

    @Test fun weakGuessesAgreeingIsNotFound() {
        // checks of overlapping sound agree on weak guesses too: under 20% they don't count
        assertNull(Recognise.settle(listOf(guesses(hit("x", 12)), guesses(hit("x", 15)))).found)
    }

    @Test fun aWavIsTheLastWindowOfSound() {
        val pcm = ByteArray(16_000 * 2 * 20) { (it % 7).toByte() }
        val w = RecogniseListen.wav(pcm, 12_000)
        assertEquals(44 + 16_000 * 2 * 12, w.size)
        assertEquals("RIFF", String(w, 0, 4)); assertEquals("WAVE", String(w, 8, 4)); assertEquals("data", String(w, 36, 4))
        // its sound is the end of the recording
        assertEquals(pcm.last(), w.last())
    }

    @Test fun theListeningWordsSayWhatItIsDoing() {
        assertEquals("Listening…", Recognise.listenTitle(0))
        assertEquals("Not sure yet, still listening…", Recognise.listenTitle(1))
        assertEquals("4 s · it stops as soon as it's sure", Recognise.listenSub(1, 4_200))
    }

    @Test fun stillFingerprintingIsLearningWhateverElseCame() {
        val r = Recognise.parse("""{"ready":false,"found":null,"guesses":[],"progress":{"done":3200,"total":14400}}""")
        assertEquals(Recognise.View.LEARNING, Recognise.view(r) { true })
        assertEquals("Still learning your library: 3,200 of 14,400 songs", Recognise.learning(r.done, r.total))
        assertEquals("Still learning your library", Recognise.learning(0, 0))
    }

    @Test fun songsThePhoneLacksCantBeTheAnswer() {
        val r = Recognise.parse(foundJson)
        // the found song isn't in this phone's library (it is behind the server's): not a guess, plainly not here
        assertEquals(Recognise.View.NOT_FOUND, Recognise.view(r) { false })
        val g = Recognise.parse("""{"ready":true,"found":null,"guesses":[{"path":"a","sure":40},{"path":"b","sure":20}]}""")
        assertEquals(Recognise.View.GUESSES, Recognise.view(g) { it.path == "b" })
        assertEquals(Recognise.View.NOT_FOUND, Recognise.view(g) { false })
    }

    @Test fun anOldServerWithoutProgressStillReads() {
        val r = Recognise.parse("""{"found":{"path":"x"}}""")
        assertTrue(r.ready); assertEquals(0, r.total)
        assertEquals("", r.found!!.title); assertEquals(0.0, r.found!!.atSec, 0.0); assertEquals(0, r.found!!.sure)
        // a hit with no path can't be found in the library
        assertNull(Recognise.parse("""{"ready":true,"found":{"title":"x"}}""").found)
    }

    @Test fun heardAtIsMinutesAndSeconds() {
        assertEquals("1:42", Recognise.clock(102.9))
        assertEquals("0:05", Recognise.clock(5.0))
        assertEquals("12:00", Recognise.clock(720.0))
        assertEquals("0:00", Recognise.clock(-3.0))
        assertEquals("0:04 · listening up to 0:10", Recognise.listenLine(4_300))
    }

    @Test fun carryOnPicksUpWhereTheRoomIsNow() {
        // heard from 1:42, the answer came 12 s after the clip began: the song is at 1:54 now
        assertEquals(114_000L, Recognise.carryOnMs(102.0, 12_000, 240_000))
        // never past the end (two seconds left so it is heard)
        assertEquals(238_000L, Recognise.carryOnMs(235.0, 12_000, 240_000))
        assertEquals(0L, Recognise.carryOnMs(0.0, -50, 240_000))
        // no length known: as heard
        assertEquals(5_000L, Recognise.carryOnMs(5.0, 0, 0))
    }

    @Test fun theMicLevelIsDecibelsFromQuietToLoud() {
        assertEquals(0f, Recognise.level(0), 0f)
        assertEquals(1f, Recognise.level(32767), 0.001f)
        assertEquals(0f, Recognise.level(10), 0.001f)   // about -70 dB: nothing
        val mid = Recognise.level(1036)                 // about -30 dB
        assertTrue(mid in 0.35f..0.45f)
        assertTrue(Recognise.level(40000) <= 1f)
    }

    @Test fun theMeterSaysWhetherTheMicHearsAnything() {
        assertFalse(Recognise.hears(emptyList()))
        assertFalse(Recognise.hears(List(30) { .05f }))
        assertTrue(Recognise.hears(List(30) { .05f } + .5f))
        // only the last second or so counts: a loud start then silence is "hears nothing"
        assertFalse(Recognise.hears(listOf(.9f) + List(20) { 0f }))
    }

    @Test fun problemsSayWhatToDo() {
        assertTrue(Recognise.problem(0).contains("FLACie Web"))
        assertTrue(Recognise.problem(401).contains("Sign in"))
        assertTrue(Recognise.problem(429).contains("Wait"))
        assertEquals("Found it · 98% sure", Recognise.foundLine(98))
        assertEquals("Found it", Recognise.foundLine(0))
    }

    // a song in another app on the phone (owner, 13 Dec, 1b5): with headphones in, the mic hears nothing, so the phone's own sound is listened to
    @Test fun thePhonesOwnSoundIsUsedWhenTheMicCantHearIt() {
        assertTrue(Recognise.ownSound(Recognise.OWN_HEADPHONES, playing = true, headphones = true))
        assertFalse("the speaker: the mic hears it, with no question asked", Recognise.ownSound(Recognise.OWN_HEADPHONES, playing = true, headphones = false))
        assertFalse("nothing playing here: it is in the room", Recognise.ownSound(Recognise.OWN_ALWAYS, playing = false, headphones = true))
        assertTrue(Recognise.ownSound(Recognise.OWN_ALWAYS, playing = true, headphones = false))
        assertFalse(Recognise.ownSound(Recognise.OWN_NEVER, playing = true, headphones = true))
    }

    @Test fun anAppThatKeepsItsSoundToItselfIsNoticed() {
        assertFalse("too early to say", Recognise.hushed(0, 1_500))
        assertTrue(Recognise.hushed(0, 3_000))
        assertFalse("a quiet start is still sound", Recognise.hushed(40, 3_000))
    }
}
