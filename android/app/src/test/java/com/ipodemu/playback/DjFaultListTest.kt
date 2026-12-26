package com.ipodemu.playback

import com.ipodemu.library.Track
import com.ipodemu.library.TrackSource
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertSame
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * 4i7 (24 Dec): the phone's side of the points the DJ is held to (the list of 22 is on DjFaultListTests in ipodsync/tests/FLACie.Tests). The server understands and
 * writes for both; here is what the phone does by itself, and where each is proved. Understanding: 1, 2, 3, 4 (here), 5 (OfflineEverydayTest, OfflineAskTest).
 * Sound and queue: 6 (OfflineAskTest, DjAskTest), 7 no silence (DjAskGateTest, OfflineEverydayTest), 8 no late voice (DjAskGateTest), 9 (here), 10 (DjCoordinatorTest),
 * 11 (here, OfflineEverydayTest). Script, the phone's own line: 12, 13, 14, 15, 16 (OfflineDjLineTest). Actions: 17 (here), 18 (here, OfflineEverydayTest, DjPlaylistEditsTest), 19, 20, 21 (here), 22 (DjAskGateTest).
 */
class DjFaultListTest {
    private fun t(title: String, artist: String, genre: String = "Rock") = Track("jf:$artist/$title", title, artist, "Album", artist, genre, 1, 1, 200_000, 2009, true, null, 0, 0, TrackSource.JELLYFIN)
    private val lab = t("Lab 4", "Rico Ace", "Hip-Hop"); private val kid = t("Phantom", "EsDeeKid", "Hip-Hop"); private val billie = t("bad guy", "Billie Eilish", "Pop")
    private val fire = t("Firestarter", "The Prodigy", "Electronic"); private val breathe = t("Breathe", "The Prodigy", "Electronic"); private val adele = t("Someone Like You", "Adele", "Pop")
    private val calm = (0 until 12).map { t("Slow Hours $it", "Calm Act ${it % 4}", "Ambient") }
    private val all = listOf(lab, kid, billie, fire, breathe, adele) + calm

    private val lib = object : OfflineAsk.Lib {
        override fun songs() = all
        override fun playlists() = listOf("Gym" to listOf(fire, lab), "Driving" to listOf(adele))
        override fun favourites() = emptyList<Track>()
        override fun isDownloaded(path: String) = true
    }
    private fun ask(s: String, playing: Track? = null) = OfflineAsk.answer(s, OfflineAsk.Why.NO_SERVER, lib, playing)

    // 1: the same sounds as the server's DjSoundsLike
    @Test fun namesAreHeardAsTheServerHearsThem() {
        assertEquals(DjSoundsLike.key("EsDeeKid"), DjSoundsLike.key("SD kid"))
        assertEquals(DjSoundsLike.key("Lab 4"), DjSoundsLike.key("lab four"))
        assertEquals(DjSoundsLike.key("Gym"), DjSoundsLike.key("jim"))
        assertEquals("Billie Eilish", DjSoundsLike.nearest("billy eyelash", listOf("Billie Eilish", "Adele", "The Killers"), 0.77))
        assertNull(DjSoundsLike.nearest("hello", listOf("Halo"), 0.5))
        assertNull(DjSoundsLike.nearest("adelaide", listOf("Adele"), 0.77))
    }

    @Test fun aMisheardNameIsFoundWithoutTheServer() {
        assertEquals("EsDeeKid", ask("play SD kid").songs[0].artist)
        assertEquals("Lab 4", ask("play lab four").songs[0].title)
        assertEquals("bad guy", ask("play bad guy by billy eyelash").songs[0].title)
        assertEquals("Gym", ask("play my jim playlist").title)
    }

    // 2, 21
    @Test fun aMoodOrAGenreIsAMixWithNoArtistTwiceInARow() {
        for (said in listOf("play something chill", "play some ambient", "play relaxing music")) repeat(5) {
            val a = ask(said)
            assertEquals(said, DjAskDo.PLAY, a.doThis); assertEquals(said, 12, a.songs.size)
            assertTrue(said, a.songs.zipWithNext().all { (x, y) -> x.artist != y.artist })
        }
        assertEquals(setOf("Hip-Hop"), ask("play some rap").songs.map { s -> all.first { it.path == s.path }.genre }.toSet())
    }

    // 20, 21: a library with one artist all over it, a strong line and a weak one (the downloaded songs first, each half mixed)
    @Test fun aMixIsFullAndNoArtistComesTwiceInARow() {
        val big = (0 until 600).map { i -> t("Song $i", if (i % 5 == 0) "Main Act" else "Act ${i % 40}", if (i % 2 == 0) "Country" else "Hip-Hop") }
        val here = big.filterIndexed { i, _ -> i % 3 == 0 }.mapTo(HashSet()) { it.path }
        val l = object : OfflineAsk.Lib {
            override fun songs() = big
            override fun playlists() = emptyList<Pair<String, List<Track>>>()
            override fun favourites() = emptyList<Track>()
            override fun isDownloaded(path: String) = path in here
        }
        for (why in listOf(OfflineAsk.Why.NO_SERVER, OfflineAsk.Why.WEAK_SIGNAL)) for (said in listOf("play some music", "surprise me", "play some country", "no pop", "play song 7", "play music from 2009", "a mix of country and rap")) {
            val a = OfflineAsk.answer(said, why, l); val m = "$why $said"
            assertEquals(m, DjAskDo.PLAY, a.doThis); assertFalse(m, a.shuffle); assertTrue("$m: ${a.songs.size}", a.songs.size >= 60)
            assertEquals(m, a.songs.size, a.songs.distinctBy { it.path }.size)
            assertTrue(m, a.songs.zipWithNext().all { (x, y) -> x.artist != y.artist })
            if (why == OfflineAsk.Why.WEAK_SIGNAL) assertTrue(m, l.isDownloaded(a.songs[1].path))
        }
    }

    // 2, 5, 11: the same asks as the server's twin
    @Test fun aMixOfTwoKindsTwoSongsQueuedAndTheVolumeAfterASong() {
        for (said in listOf("make me a mix of rap and electronic", "play a mix of rap and electronic")) {
            val a = ask(said); assertEquals(said, "Rap and electronic", a.title); assertEquals(said, setOf(lab, kid, fire, breathe).map { it.path }.toSet(), a.songs.map { it.path }.toSet())
        }
        for (said in listOf("chill", "play chill")) assertEquals(said, "Chill", ask(said).title)
        val q = ask("queue firestarter then someone like you")
        assertEquals(DjAskDo.UPNEXT, q.doThis); assertEquals(listOf(fire.path, adele.path), q.songs.map { it.path })
        val v = ask("play firestarter and then turn it up")
        assertEquals(listOf(DjAskDo.PLAY, DjAskDo.VOLUMEUP), v.allSteps.map { it.doThis }); assertEquals(fire.path, v.songs[0].path)
        assertEquals("Your library", ask("shuffle my music").title)
    }

    // 3
    @Test fun moreByThemIsWhoeverIsPlaying() {
        for (said in listOf("play more by them", "play something else by them", "play another one by him", "play their other songs")) {
            val a = ask(said, fire)
            assertEquals(said, listOf(breathe.path), a.songs.map { it.path })
        }
    }

    // 4
    @Test fun wordsTheMicCutOffOrFilledIn() {
        assertEquals("The Prodigy", ask("lay the prodigy").songs[0].artist)
        assertEquals("Adele", ask("play um adele").songs[0].artist)
        for (said in listOf("play the", "play some of my")) { val a = ask(said); assertEquals(said, DjAskDo.NONE, a.doThis); assertEquals(MicTurn.NOT_CAUGHT, a.say) }
    }

    @Test fun whatWasWrittenDownSoFarIsUsedWhenTheRecogniserGivesUp() {
        assertEquals("play the prodigy", MicTurn.words(null, "play the prodigy"))
        assertEquals("play the prodigy", MicTurn.words("", " play the prodigy "))
        assertEquals("play the prodigy", MicTurn.words("the prodigy", "play the prodigy"))
        assertEquals("play adele", MicTurn.words("play adele", "play a dell"))
        assertNull(MicTurn.words(" ", null))
    }

    // 5, 19
    @Test fun aLikeAndASongNotWantedWorkWithoutTheServer() {
        for (said in listOf("like this", "i love this song", "save this one", "add this to my liked songs")) {
            val a = ask(said, fire)
            assertEquals(said, DjAskDo.FAVOURITE, a.doThis); assertEquals(said, listOf(fire.path), a.songs.map { it.path })
        }
        assertEquals(DjAskDo.NEXT, ask("nah not this one", fire).doThis)
    }

    // 9
    @Test fun aLineAskedForBeforeAnAnswerIsKnownToBeOld() {
        val gate = DjAskGate { 0L }; val asked = gate.said
        assertEquals(asked, gate.said)
        gate.answerSaid()
        assertNotEquals(asked, gate.said)
    }

    // 19: "like this" for a song liked already, or named twice, leaves its heart on
    @Test fun aLikeNeverUndoesOne() {
        val liked = mutableSetOf("a"); fun flip(s: String) { if (!liked.remove(s)) liked += s }
        DjAskRunner.hearts(listOf("a", "b", "b"), true, { it in liked }, ::flip); assertEquals(setOf("a", "b"), liked)
        DjAskRunner.hearts(listOf("b", "b", "c"), false, { it in liked }, ::flip); assertEquals(setOf("a"), liked)
    }

    private class Player : DjAskPlayer<String> {
        val log = mutableListOf<String>()
        override fun find(s: DjAskSong) = s.path.takeIf { it == "/here" }
        override fun play(list: List<String>, title: String, shuffle: Boolean) { log += "play" }
        override fun upNext(list: List<String>, replace: Boolean) { log += "upnext" }
        override fun addToPlaylist(name: String, list: List<String>) { log += "add $name" }
        override fun next() {}
        override fun pause() {}
        override fun resume() {}
        override fun nudgeVolume(delta: Float) { log += "volume" }
        override fun setDj(on: Boolean) {}
    }

    // 17
    @Test fun aSongThatIsNotOnThePhoneIsNotSaidToPlay() {
        val p = Player()
        val a = DjAskAnswer(DjAskDo.PLAY, "Halo, by Beyoncé.", listOf(DjAskSong("/gone", title = "Halo")), clip = "/clip")
        val b = DjAskRunner.honest(p, a)
        assertEquals("Halo isn't on this phone yet. Give it a minute and ask again.", b.say); assertNull(b.clip)
        assertFalse(DjAskRunner.run(p, b)); assertTrue(p.log.isEmpty())
        // what can be done is still done
        val two = DjAskAnswer(DjAskDo.PLAY, "Louder, and Halo.", steps = listOf(DjAskStep(DjAskDo.VOLUMEUP), DjAskStep(DjAskDo.PLAY, listOf(DjAskSong("/gone")))))
        assertTrue(DjAskRunner.run(p, DjAskRunner.honest(p, two))); assertEquals(listOf("volume"), p.log)
        // and an answer with one of its songs here is left as it is
        val some = DjAskAnswer(DjAskDo.PLAY, "Here's some Adele.", listOf(DjAskSong("/gone"), DjAskSong("/here")))
        assertSame(some, DjAskRunner.honest(p, some))
    }

    // 17, 18: the playlist a fetched song goes into is read from the server's answer
    @Test fun thePlaylistOfAFetchedSongIsRead() {
        val a = DjAskAnswer.parse("""{"do":"None","say":"Getting it.","wait":{"artist":"Corona","title":"Baby Baby","addTo":"Pop","shuffle":true}}""")
        assertEquals("Pop", a.waitAddTo); assertTrue(a.waitShuffle)
    }
}
