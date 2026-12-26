package com.ipodemu.playback

import com.ipodemu.library.Track
import com.ipodemu.library.TrackSource
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** (26 Dec, 4i7) Everyday asks with the server away: the twin of the server's DjEverydayTests. Each one said "I couldn't reach the server" or did half of it before. */
class OfflineEverydayTest {
    private fun t(title: String, artist: String, genre: String, year: Int, album: String = "Album") =
        Track("jf:$artist/$title", title, artist, album, artist, genre, 1, 1, 200_000, year, true, null, 0, 0, TrackSource.JELLYFIN)
    private val firestarter = t("Firestarter", "The Prodigy", "Electronic", 1996, "The Fat of the Land")
    private val all = listOf(firestarter, t("Breathe", "The Prodigy", "Electronic", 1996), t("Someone Like You", "Adele", "Pop", 2011), t("HUMBLE.", "Kendrick Lamar", "Hip-Hop", 2017, "DAMN."),
        t("N95", "Kendrick Lamar", "Hip-Hop", 2022, "Mr. Morale"), t("Rhythm of the Night", "Corona", "Dance", 1993), t("Freaks", "Timmy Trumpet", "Dance", 2014), t("Sweater Weather", "The Neighbourhood", "Alternative", 2013),
        t("Slow Hours", "Calm Act", "Ambient", 2020), t("Then He Kissed Me", "The Crystals", "Pop", 1963), t("Mr. Brightside", "The Killers", "Rock", 2004))
    private val lib = object : OfflineAsk.Lib {
        override fun songs() = all
        override fun playlists() = listOf("Driving" to all.subList(1, 4), "GYM MIX 2026" to all.subList(5, 7))
        override fun favourites() = all.take(2)
        override fun isDownloaded(path: String) = true
    }
    private fun ask(said: String, playing: Track? = firestarter) = OfflineAsk.answer(said, OfflineAsk.Why.NO_SERVER, lib, playing)
    private fun artists(a: DjAskAnswer) = a.songs.map { it.artist }.toSet()

    @Test fun theSongPlayingAnswersFromItsOwnTags() {
        for ((said, line) in listOf("what album is this" to "It's from The Fat of the Land.", "what year is this from" to "It's from 1996.", "when did this come out" to "It's from 1996.",
            "how long is this song" to "3 minutes 20.", "who is this" to "That's The Prodigy.", "what song is this" to "This is Firestarter, by The Prodigy.")) assertEquals(said, line, ask(said).say)
        assertEquals("Nothing's playing right now.", ask("what album is this", null).say)
        assertEquals("Its year isn't written down.", ask("what year is this from", firestarter.copy(year = 0)).say)
    }

    @Test fun theControlsWork() {
        for ((said, want) in listOf("turn it up to 80" to "volume 80", "turn it up to eleven" to "volume 100", "volume 50" to "volume 50", "mute" to "volume 0", "unmute" to "volume back", "rewind" to "skip -15",
            "go back 30 seconds" to "skip -30", "skip forward a minute" to "skip 60", "start this song again" to "seek 0", "stop after this song" to "sleep song", "stop in half an hour" to "sleep 30",
            "what's next" to "whatsnext ", "turn the bass up" to "eq bass+", "less treble" to "eq treble-")) {
            val s = ask(said).allSteps.single(); assertEquals(said, DjAskDo.CONTROL, s.doThis); assertEquals(said, want, "${s.title} ${s.playlist}")
        }
        assertEquals(listOf(DjAskDo.NEXT, DjAskDo.NEXT), ask("skip two songs").allSteps.map { it.doThis })
        assertEquals("one", ask("repeat this").allSteps.single().title)
        assertEquals("off", ask("turn off repeat").allSteps.single().title)
        assertFalse(ask("shuffle off").allSteps.single().shuffle)
        assertEquals(DjAskDo.SHUFFLE, ask("shuffle off").doThis)
        assertEquals(DjAskDo.RESUME, ask("play").doThis)
        assertEquals(DjAskDo.NEXT, ask("never play this again").doThis)
        assertEquals(listOf(DjAskDo.DJOFF, DjAskDo.RESUME), ask("shut up and play").allSteps.map { it.doThis })
    }

    @Test fun anArtistHoweverItIsSaid() {
        for ((said, who) in listOf("play a song by adele" to "Adele", "play some music by adele" to "Adele", "play something good by adele" to "Adele", "play me something by adele" to "Adele", "play the one by adele" to "Adele",
            "play that corona song" to "Corona", "play timmy" to "Timmy Trumpet", "play all the kendrick lamar songs" to "Kendrick Lamar", "ok play adele then" to "Adele", "play play adele" to "Adele", "play adele shuffled" to "Adele")) {
            val a = ask(said); assertEquals(said, DjAskDo.PLAY, a.doThis); assertEquals(said, setOf(who), artists(a))
        }
    }

    @Test fun aSongWithItsArtistInAnyOrder() {
        for (said in listOf("play the prodigy breathe", "play breathe the prodigy", "play that prodigy song breathe", "play the prodigy's breathe")) assertEquals(said, "Breathe", ask(said).songs.first().title)
    }

    @Test fun theLatestIsTheNewest() = assertEquals("N95", ask("play the latest by kendrick lamar").songs.first().title)

    @Test fun twoThingsInOneBreathAreBothDone() {
        ask("play sweater weather on repeat").let { a -> assertEquals(listOf(DjAskDo.PLAY, DjAskDo.REPEAT), a.allSteps.map { it.doThis }); assertEquals("one", a.allSteps[1].title) }
        assertEquals(listOf(DjAskDo.VOLUMEUP, DjAskDo.PLAY), ask("turn it up and play adele").allSteps.map { it.doThis })
        assertEquals(listOf(DjAskDo.PLAY, DjAskDo.VOLUMEUP), ask("play the prodigy louder").allSteps.map { it.doThis })
        assertEquals(listOf("Breathe", "HUMBLE."), ask("play breathe and then humble").songs.take(2).map { it.title })
    }

    @Test fun aTitleWithThoseWordsInItIsThatTitle() = assertEquals("Then He Kissed Me", ask("play then he kissed me").songs.first().title)

    @Test fun nextUpIsNotNow() {
        for (said in listOf("queue adele", "play adele next", "add adele to the queue", "play adele after this song")) {
            val a = ask(said); assertEquals(said, DjAskDo.UPNEXT, a.doThis); assertEquals(said, setOf("Adele"), artists(a))
        }
    }

    @Test fun whatIsNotWantedStaysOut() {
        for (said in listOf("no adele", "anything but adele", "play music without adele")) { val a = ask(said); assertEquals(said, DjAskDo.PLAY, a.doThis); assertFalse(said, "Adele" in artists(a)) }
        assertFalse("The Neighbourhood" in artists(ask("play something less sad")))
        assertFalse("The Prodigy" in artists(ask("play something else")))
    }

    @Test fun feelingsAndDecades() {
        assertEquals(setOf("The Neighbourhood"), artists(ask("i'm sad")))
        assertEquals(setOf("Calm Act"), artists(ask("play something slower")))
        assertEquals("I couldn't reach the server: something for a run.", ask("i'm going for a run").say)
        assertTrue(ask("something a bit more upbeat").songs.isNotEmpty())
        assertEquals(setOf("The Prodigy", "Corona"), artists(ask("play something from the nineties")))
        assertEquals(setOf("Corona"), artists(ask("play some 90s dance")))
        assertEquals(setOf("The Prodigy"), artists(ask("play music from 1996")))
        for (said in listOf("play some music", "put some tunes on", "play a song", "i'm bored")) assertEquals(said, DjAskDo.PLAY, ask(said).doThis)
    }

    @Test fun thePlaylistsOnThePhone() {
        ask("add this to driving").allSteps.single().let { assertEquals(DjAskDo.ADDTOPLAYLIST, it.doThis); assertEquals("Driving", it.playlist); assertEquals("Firestarter", it.songs.single().title) }
        assertEquals("GYM MIX 2026", ask("add sweater weather to my gym mix").allSteps.single().playlist)
        assertEquals("Breathe is in Driving already.", ask("add breathe to driving").say)
        assertEquals("I can't find a playlist called summer.", ask("add this to my summer playlist").say)
        ask("rename driving to roads").allSteps.single().let { assertEquals(DjAskDo.RENAMEPLAYLIST, it.doThis); assertEquals("Roads", it.title) }
        assertEquals(DjAskDo.UNFAVOURITE, ask("unlike this").doThis)
        assertTrue(ask("play my playlist").say.startsWith("Which one?"))
        assertEquals("GYM MIX 2026", ask("play the playlist called gym mix 2026").title)
    }

    @Test fun smallTalkIsAnswered() {
        assertEquals("Hello. What shall I play?", ask("hello").say)
        assertEquals("Anytime.", ask("cancel").say)
        assertTrue(ask("what can you do").say.startsWith("Ask me for"))
    }

    @Test fun nothingOnThePhoneNeverHangsOrPlays() {
        val none = object : OfflineAsk.Lib { override fun songs() = emptyList<Track>(); override fun playlists() = emptyList<Pair<String, List<Track>>>(); override fun favourites() = emptyList<Track>(); override fun isDownloaded(path: String) = false }
        for (said in listOf("play adele then the killers", "no adele", "play adele on repeat", "play something else", "play the latest by adele", "play 90s music", "play a playlist", "queue adele", "x".repeat(400), "play " + "very long name ".repeat(40)))
            for (why in OfflineAsk.Why.entries) { val a = OfflineAsk.answer(said, why, none, null); assertEquals(said, DjAskDo.NONE, a.doThis); assertTrue(said, a.say.isNotBlank()) }
    }

    @Test fun aNameIsFoldedAsBefore() {
        for ((name, want) in listOf("The Prodigy" to "prodigy", "Beyoncé" to "beyonce", "Doses & Mimosas" to "doses and mimosas", "Don't Stop" to "dont stop", "It\u2019s Blitz!" to "its blitz", "HUMBLE." to "humble", "  A-Trak  (Remix) " to "a trak remix",
            "R&B" to "r and b", "&" to "and", "The" to "the", "\u5b87\u591a\u7530 2" to "\u5b87\u591a\u7530 2", "Backroads \ud83d\ude97" to "backroads", "" to "")) assertEquals(name, want, OfflineAsk.fold(name))
        assertEquals(0.5, OfflineAsk.like("abc", "abd"), 0.001)
    }

    /** A name a big library has not got: every way of saying it is tried, and it still answers (it took as many seconds as there were ways). */
    @Test(timeout = 20_000) fun aBigLibraryAnswersSoon() {
        val big = (0 until 12_000).map { t("Night River $it", "Artist ${it % 1500}", "Rock", 2000, "Album ${it % 3000}") }
        val l = object : OfflineAsk.Lib { override fun songs() = big; override fun playlists() = emptyList<Pair<String, List<Track>>>(); override fun favourites() = emptyList<Track>(); override fun isDownloaded(path: String) = true }
        assertEquals(DjAskDo.NONE, OfflineAsk.answer("play that nobody song with a name we lack", OfflineAsk.Why.NO_SERVER, l, null).doThis)
    }

    @Test fun oneOfTwoAndThreeInARow() {
        for (i in 0 until 6) assertTrue(artists(ask("play adele or kendrick")).let { it == setOf("Adele") || it == setOf("Kendrick Lamar") })
        assertEquals(listOf("humble", "breathe", "sweater weather"), ask("play humble then breathe then sweater weather").songs.take(3).map { it.title.lowercase().trimEnd('.') })
        assertTrue(ask("tell me about this song").say.startsWith("This is Firestarter, by The Prodigy, from The Fat of the Land"))
    }

    @Test fun otherWordsForTheSame() {
        for ((said, what) in listOf("boring" to DjAskDo.NEXT, "change the song" to DjAskDo.NEXT, "turn the music off" to DjAskDo.PAUSE, "stop talking between songs" to DjAskDo.DJOFF, "turn on the dj" to DjAskDo.DJON, "crank it up" to DjAskDo.VOLUMEUP,
            "it's too loud" to DjAskDo.VOLUMEDOWN, "play a random song" to DjAskDo.PLAY, "find adele" to DjAskDo.PLAY, "play sweater weather from the start" to DjAskDo.PLAY, "cheer me up" to DjAskDo.PLAY, "help me sleep" to DjAskDo.PLAY,
            "let's party" to DjAskDo.PLAY, "sleep timer 30 minutes" to DjAskDo.CONTROL, "slow it down" to DjAskDo.CONTROL, "open my library" to DjAskDo.CONTROL)) assertEquals(said, what, ask(said).doThis)
        assertEquals(setOf("Kendrick Lamar"), artists(ask("play kendrik")))
        assertEquals(setOf("Adele", "Kendrick Lamar"), artists(ask("play adele and kendrick")))
        assertEquals(setOf("The Prodigy"), artists(ask("play something like this")))
        assertEquals("The Fat of the Land", ask("play this album").title)
        assertEquals("Yes, 1 song by Adele.", ask("do i have any adele").say)
        assertEquals("It's Electronic.", ask("what genre is this").say)
    }
}
