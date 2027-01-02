package com.ipodemu.playback

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** "Talk to the DJ" on the phone: the server's answer read, carried out on a fake player, and its songs found in this library. */
class DjAskTest {
    private class Fake : DjAskPlayer<String> {
        val log = mutableListOf<String>(); var volume = 0.5f; var dj: Boolean? = null
        val have = setOf("/a", "/b")
        override fun find(s: DjAskSong) = s.path.takeIf { it in have }
        override fun play(list: List<String>, title: String, shuffle: Boolean) { log += "play $title ${list.size} $shuffle" }
        override fun upNext(list: List<String>, replace: Boolean) { log += "upnext ${list.size} $replace" }
        override fun next() { log += "next" }
        override fun pause() { log += "pause" }
        override fun resume() { log += "resume" }
        override fun nudgeVolume(delta: Float) { volume = (volume + delta).coerceIn(0f, 1f) }
        override fun setDj(on: Boolean) { dj = on }
        override fun favourite(list: List<String>, on: Boolean) { log += "fav $on $list" }
        override fun control(what: String, arg: String): String? { log += "control $what $arg"; return if (what == "whatsnext") "Next is Song 2, by Blur." else null }
        override fun station(kind: String, id: String, name: String) { log += "station $kind $id $name" }
        override fun setRepeat(mode: String) { log += "repeat $mode" }
    }

    // owner, 17 Dec (2b6, 2b8): "…", and DAB radio by name
    // owner, 16 Dec (1r2), reopened 17 Dec: "…": the server's controls are carried out here too, several in one go
    @Test fun the_controls_are_carried_out_in_order() {
        val p = Fake()
        val a = DjAskAnswer.parse("""{"do":"Control","say":"Volume 40. More bass.","intent":"Control","steps":[{"do":"Control","title":"volume","playlist":"40"},{"do":"Control","title":"eq","playlist":"bass+"},{"do":"Control","title":"whatsnext"}]}""")
        org.junit.Assert.assertTrue(DjAskRunner.run(p, a))
        org.junit.Assert.assertEquals(listOf("control volume 40", "control eq bass+", "control whatsnext "), p.log.take(3))
        org.junit.Assert.assertEquals(DjAskDo.CONTROL, a.mainDo)
    }
    @Test fun the_equaliser_moves_as_on_the_web() {
        org.junit.Assert.assertArrayEquals(intArrayOf(4, 2, 0, 0, 0), DjEq.bands("bass+", null))
        org.junit.Assert.assertArrayEquals(intArrayOf(12, 5, 0, 0, 0), DjEq.bands("bass+", intArrayOf(8, 3, 0, 0, 0)))
        org.junit.Assert.assertArrayEquals(intArrayOf(8, 3, 0, 0, 0), DjEq.bands("BASS", null))
        org.junit.Assert.assertArrayEquals(intArrayOf(2, 0, -1, 1, 3), DjEq.bands("CLASSIC", null))
        org.junit.Assert.assertArrayEquals(intArrayOf(0, 0, 0, 0, 0), DjEq.bands("FLAT", intArrayOf(8, 3, 0, 0, 0)))
    }
    @Test fun a_device_is_found_by_what_people_call_it() {
        val all = listOf("Galaxy Z Fold7 FLACie", "Living Room Speaker FLACie", "Windows Edge FLACie Web")
        org.junit.Assert.assertEquals(all[0], DjEq.device(all, "my phone") { it })
        org.junit.Assert.assertEquals(all[1], DjEq.device(all, "the living room speaker") { it })
        org.junit.Assert.assertEquals(all[2], DjEq.device(all, "my computer") { it })
        org.junit.Assert.assertNull(DjEq.device(all, "the kitchen") { it })
    }

    @Test fun aStationIsTunedInTo() {
        val p = Fake()
        assertTrue(DjAskRunner.run(p, DjAskAnswer.parse("""{"do":"none","say":"KISS, on DAB.","intent":"Station","steps":[{"do":"station","title":"dab","playlist":"abc","say":"KISS"}]}""")))
        assertEquals(listOf("station dab abc KISS"), p.log)
        assertEquals(DjAskDo.STATION, DjAskAnswer.parse("""{"do":"none","say":"","steps":[{"do":"station","title":"live","playlist":"made-1"}]}""").mainDo)
    }

    @Test fun aWholeListIsHeartedThenPlayedOnRepeat() {
        val p = Fake()
        val a = DjAskAnswer.parse("""{"do":"play","say":"","intent":"Chain","steps":[{"do":"favourite","paths":["/a","/b","/zzz"]},{"do":"play","paths":["/a","/b"],"title":"Mix","shuffle":true},{"do":"repeat","title":"all"},{"do":"unfavourite","paths":["/a"]}]}""")
        assertTrue(DjAskRunner.run(p, a))
        assertEquals(listOf("fav true [/a, /b]", "play Mix 2 true", "repeat all", "fav false [/a]"), p.log)
    }

    @Test fun answersAreReadAndCarriedOut() {
        val p = Fake()
        val play = DjAskAnswer.parse("""{"do":"play","say":"Here's your Pop playlist.","paths":["/a","/b","/zzz"],"title":"Pop","shuffle":true,"clip":"/api/dj/clip/x.mp3"}""")
        assertEquals(DjAskDo.PLAY, play.doThis); assertEquals("/api/dj/clip/x.mp3", play.clip)
        assertTrue(DjAskRunner.run(p, play)); assertEquals("play Pop 2 true", p.log.last())
        for ((json, want) in listOf("next" to "next", "pause" to "pause", "resume" to "resume")) { DjAskRunner.run(p, DjAskAnswer.parse("""{"do":"$json","say":""}""")); assertEquals(want, p.log.last()) }
        DjAskRunner.run(p, DjAskAnswer.parse("""{"do":"volumeup","say":""}""")); assertEquals(0.65f, p.volume, 0.001f)
        DjAskRunner.run(p, DjAskAnswer.parse("""{"do":"djoff","say":"Okay, I'll keep quiet."}""")); assertEquals(false, p.dj)
        DjAskRunner.run(p, DjAskAnswer.parse("""{"do":"djon","say":""}""")); assertEquals(true, p.dj)
        DjAskRunner.run(p, DjAskAnswer.parse("""{"do":"upnext","say":"","paths":["/b"],"replace":true}""")); assertEquals("upnext 1 true", p.log.last())
    }

    @Test fun anAnswerOrADownloadChangesNothing() {
        val p = Fake()
        val wait = DjAskAnswer.parse("""{"do":"none","say":"Can't find that one, getting it now.","clip":null,"wait":{"artist":"Akon","title":"Smack That"}}""")
        assertFalse(DjAskRunner.run(p, wait)); assertEquals("Akon", wait.waitArtist); assertNull(wait.clip)
        assertFalse(DjAskRunner.run(p, DjAskAnswer.parse("""{"do":"play","say":"x","paths":["/nothere"]}""")))
        assertTrue(p.log.isEmpty())
    }

    @Test fun songsAreFoundByPathThenFileThenTitle() {
        val s = DjAskSong("/server/a.flac", "/media/a.flac", "Smack That", "Akon")
        assertEquals("p", DjAskRunner.resolve(s, { if (it == "/server/a.flac") "p" else null }, { "f" }, { _, _, _ -> "t" }))
        assertEquals("f", DjAskRunner.resolve(s, { null }, { if (it == "/media/a.flac") "f" else null }, { _, _, _ -> "t" }))
        assertEquals("t", DjAskRunner.resolve(s, { null }, { null }, { t, a, _ -> if (t == "Smack That" && a == "Akon") "t" else null }))
        assertNull(DjAskRunner.resolve(DjAskSong("/x"), { null }, { "f" }, { _, _, _ -> "t" }))
    }

    // owner, 9 Nov: "…" on the album and on "…" share title and artist; the album the server sent picks the right copy
    @Test fun theAlbumTellsSameNamedVersionsApart() {
        val a = DjAskAnswer.parse("""{"do":"play","say":"x","paths":["/s/live"],"songs":[{"path":"/s/live","title":"Out of Space","artist":"The Prodigy","album":"Live at Brixton"}]}""")
        val s = a.songs.single()
        assertEquals("Live at Brixton", s.album)
        val copies = mapOf("Experience" to "album", "Live at Brixton" to "live")
        assertEquals("live", DjAskRunner.resolve(s, { null }, { null }, { _, _, al -> copies[al] }))
    }

    @Test fun theBodyCarriesOnlyTheWords() {
        val b = JSONObject(DjAskAnswer.body("play my pop playlist", "Creep", "Radiohead", DjSurface.PHONE, 21))
        assertEquals("play my pop playlist", b.getString("text"))
        assertEquals("Creep", b.getJSONObject("currentSong").getString("title"))
        assertEquals("PHONE", b.getString("surface")); assertEquals(21, b.getInt("hour"))
        assertEquals(setOf("text", "currentSong", "surface", "hour"), b.keys().asSequence().toSet())
        assertEquals(600, JSONObject(DjAskAnswer.body("x".repeat(900), null, null, DjSurface.AUTO, 0)).getString("text").length)
    }
}

/** 4q8: the phone sends what the web sends, and undoes as the web does. */
class DjPhoneSceneTest {
    @Test fun theSceneGoesAlongInTheServersWords() {
        val b = JSONObject(DjAskAnswer.body("take that one out", null, null, DjSurface.PHONE, 9, scene = DjPhoneScene(List(150) { "id$it" }, "/playlist/Road%20trip", true)))
        assertEquals(100, b.getJSONArray("queue").length()); assertEquals("/Audio/id0/", b.getJSONArray("queue").getString(0))
        assertEquals("/playlist/Road%20trip", b.getString("page")); assertTrue(b.getBoolean("paused")); assertTrue(b.getBoolean("hands"))
    }
    @Test fun aPageIsNamedAsOnTheWeb() {
        val name = { id: String -> if (id == "u1") "Road trip" else null }
        fun path(s: com.ipodemu.player.Screen) = com.ipodemu.player.DjPages.pathOf(s, name)
        assertEquals("/", path(com.ipodemu.player.Screen.Home))
        assertEquals("/playlist/Road%20trip", path(com.ipodemu.player.Screen.Detail(com.ipodemu.player.DetailKind.USER, "u1")))
        assertNull(path(com.ipodemu.player.Screen.Detail(com.ipodemu.player.DetailKind.USER, "gone")))
        assertEquals("/album/a%7Cb", path(com.ipodemu.player.Screen.Detail(com.ipodemu.player.DetailKind.ALBUM, "a|b")))
        assertEquals("/settings", path(com.ipodemu.player.Screen.Settings))
        assertEquals(com.ipodemu.player.Screen.Detail(com.ipodemu.player.DetailKind.ALBUM, "a|b/c"), com.ipodemu.player.DjPages.namedScreen("album/a|b/c"))
        assertNull(com.ipodemu.player.DjPages.namedScreen("album"))
    }

    private fun q(songs: String, at: Int, shuffle: Boolean = false, station: Boolean = false) =
        DjQueueWas(songs.map { it.toString() }, songs.indices.toList(), at, 1_000L, true, shuffle, station)
    @Test fun theQueueIsPutBackOnlyWhereTheDjChangedIt() {
        val was = q("abcd", 1)
        assertEquals(DjUndo.Queue.LEAVE, DjUndo.queue(was, was, q("abcd", 2)))                 // the song only went on by itself
        assertEquals(DjUndo.Queue.AROUND, DjUndo.queue(was, q("abd", 1), q("abd", 1)))          // one taken out: b plays on
        assertEquals(DjUndo.Queue.START, DjUndo.queue(was, q("xyz", 0), q("xyz", 1)))           // something else put on
        assertEquals(DjUndo.Queue.START, DjUndo.queue(was, q("xyz", 0), q("xyzpq", 1)))         // Autoplay added to it since
        assertEquals(DjUndo.Queue.LEAVE, DjUndo.queue(was, q("xyz", 0), q("mno", 0)))           // the person started another list since
        assertEquals(DjUndo.Queue.JUMP, DjUndo.queue(was, q("abcd", 2), q("abcd", 2)))          // skipped
        assertEquals(DjUndo.Queue.CLEAR, DjUndo.queue(q("", -1), q("xyz", 0), q("xyz", 0)))
        assertEquals(DjUndo.Queue.START, DjUndo.queue(was, was, q("s", 0, station = true), tuned = true))
        assertEquals(DjUndo.Queue.LEAVE, DjUndo.queue(was, was, q("s", 0, station = true)))
    }
    @Test fun aLookIsNothingToUndo() {
        assertFalse(DjUndo.counts(listOf(DjAskStep(DjAskDo.CONTROL, title = "open"), DjAskStep(DjAskDo.ASK, say = "Which?"))))
        assertTrue(DjUndo.counts(listOf(DjAskStep(DjAskDo.CONTROL, title = "volume")))); assertTrue(DjUndo.counts(listOf(DjAskStep(DjAskDo.PLAY))))
        assertTrue(DjUndo.mine(1, 2, 2)); assertFalse(DjUndo.mine(1, 2, 3)); assertFalse(DjUndo.mine(1, 1, 3))
    }
    @Test fun aSongGoesToTheEndOfWhatIsComing() {
        val last = QueueEdit.Step.LAST
        assertEquals(listOf(2, 4, 3), QueueEdit.movedUpcoming(listOf(2, 3, 4), 3, last)); assertNull(QueueEdit.movedUpcoming(listOf(2, 3), 3, last))
        // the plain queue: the moves give the same songs in the same order, wrapped round (repeat all) or not
        for (cur in 0..4) for (wrap in listOf(false, true)) {
            val up = QueueEdit.upcoming(IntArray(5) { it }, cur, wrap)
            for (item in up) {
                val want = QueueEdit.movedUpcoming(up, item, last) ?: continue
                val list = (0..4).toMutableList()
                for ((from, to) in QueueEdit.linearMoves(cur, up, item, last)) list.add(to, list.removeAt(from))
                val at = list.indexOf(cur)
                assertEquals("$cur $wrap $item", want, list.drop(at + 1) + if (wrap) list.take(at) else emptyList())
            }
        }
    }
}

/** The car's voice search goes to the DJ's request reader. */
class DjAskCarTest {
    @Test fun aCarRequestRoundTripsAndReadsAsARequest() {
        assertEquals("my pop playlist", BrowseTree.parseAsk(BrowseTree.askId("my pop playlist")))
        assertNull(BrowseTree.parseAsk("song:abc"))
        assertEquals("play my pop playlist", BrowseTree.askWords("my pop playlist"))
        assertEquals("play Smack That", BrowseTree.askWords(" Smack That "))
        assertEquals("shuffle my library", BrowseTree.askWords("shuffle my library"))
        assertEquals("next", BrowseTree.askWords("next"))
        assertEquals("play nextdoor", BrowseTree.askWords("nextdoor"))
    }
    @Test fun aQuestionTheServerAskedWaitsForItsAnswer() {
        assertTrue(DjAskAnswer(DjAskDo.NONE, "Which playlist should I add it to? Say a name and I'll make it.", intent = "Clarify").wantsReply)
        assertTrue(DjAskAnswer(DjAskDo.NONE, "Did you mean Pop or Gym?").wantsReply)
        assertFalse(DjAskAnswer(DjAskDo.NONE, "Playing What's Up? by 4 Non Blondes.", intent = "Play").wantsReply)
    }
    @Test fun whatIsSaidToTheDjIsNotASongToPlay() {
        for (q in listOf("add this to a playlist", "no undo that", "undo that", "like this song", "make me a playlist of jazz", "what's playing", "who sings this",
            "is Song 5 in the queue", "what's coming up"))
            assertEquals(q, BrowseTree.askWords(q))
        for (q in listOf("Undo", "Add It Up", "Like This", "Stop", "Make You Feel My Love", "What's Up", "Night bus", "Is This Love", "Coming Up")) assertEquals("play $q", BrowseTree.askWords(q))
        assertEquals("Night bus", BrowseTree.askWords("Night bus", answering = true))
    }
}

/** The DJ button's settings link leaves Now Playing first (it opened Settings underneath the player on the web). */
class DjSettingsLinkTest {
    @Test fun settingsOpenOverNowPlayingClosed() {
        val nav = com.ipodemu.player.PlayerNav()
        nav.nowPlaying = true
        com.ipodemu.player.openDjSettings(nav)
        assertFalse(nav.nowPlaying)
        assertEquals("dj", nav.settingsSection)
        assertEquals(com.ipodemu.player.Screen.Settings, nav.top)
    }

    /** A player that logs every step, with the F9 ones too. */
    private class Steps : DjAskPlayer<String> {
        val log = mutableListOf<String>()
        override fun find(s: DjAskSong) = s.path.takeIf { it.startsWith("/") }
        override fun play(list: List<String>, title: String, shuffle: Boolean) { log += "play $title $list $shuffle" }
        override fun upNext(list: List<String>, replace: Boolean) { log += "upnext $list" }
        override fun next() { log += "next" }
        override fun pause() { log += "pause" }
        override fun resume() { log += "resume" }
        override fun nudgeVolume(delta: Float) { log += "volume $delta" }
        override fun setDj(on: Boolean) { log += "dj $on" }
        override fun addToPlaylist(name: String, list: List<String>) { log += "add $name $list" }
        override fun removeFromPlaylist(name: String, list: List<String>) { log += "remove $name $list" }
        override fun createPlaylist(name: String, list: List<String>) { log += "create $name $list" }
        override fun renamePlaylist(name: String, to: String) { log += "rename $name $to" }
        override fun ask(question: String) { log += "ask $question" }
        override fun setShuffle(on: Boolean) { log += "shuffle $on" }
    }

    @Test fun stepsRunInOrder() {
        val p = Steps()
        val a = DjAskAnswer.parse("""{"do":"none","say":"Done.","steps":[
            {"do":"addtoplaylist","playlist":"Pop","songs":[{"path":"/a"},{"path":"/b"}]},
            {"do":"upnext","songs":[{"path":"/a"}],"replace":true},
            {"do":"shuffle","shuffle":true},{"do":"next"},{"do":"pause"},{"do":"resume"},{"do":"volumeup"},{"do":"volumedown"},{"do":"djon"},{"do":"djoff"},
            {"do":"removefromplaylist","playlist":"Pop","songs":[{"path":"/b"}]},
            {"do":"createplaylist","playlist":"Backroads","songs":[{"path":"/a"}]},
            {"do":"play","title":"Backroads","songs":[{"path":"/a"}]},
            {"do":"renameplaylist","playlist":"Backroads","title":"Country Roads"},
            {"do":"ask","say":"Are you sure?"}]}""")
        assertTrue(DjAskRunner.run(p, a))
        assertEquals(listOf("add Pop [/a, /b]", "upnext [/a]", "shuffle true", "next", "pause", "resume", "volume 0.15", "volume -0.15", "dj true", "dj false",
            "remove Pop [/b]", "create Backroads [/a]", "play Backroads [/a] false", "rename Backroads Country Roads", "ask Are you sure?"), p.log)
        assertTrue("an ask step is a question back", a.asked)
        assertEquals(15, a.allSteps.size)
    }

    @Test fun noStepsIsTheOldAnswerAsItsOneStep() {
        val p = Steps()
        val a = DjAskAnswer.parse("""{"do":"play","say":"x","paths":["/a"],"title":"Pop","shuffle":true}""")
        assertEquals(1, a.allSteps.size)
        DjAskRunner.run(p, a)
        assertEquals(listOf("play Pop [/a] true"), p.log)
        assertTrue(DjAskAnswer.parse("""{"do":"none","say":"x"}""").allSteps.isEmpty())
    }

    @Test fun stepsThatCannotRunAreSkippedAndTheRestGoOn() {
        val p = Steps()
        val a = DjAskAnswer.parse("""{"do":"none","say":"x","steps":[{"do":"addtoplaylist","playlist":"Pop","songs":[{"path":"gone"}]},{"do":"addtoplaylist","songs":[{"path":"/a"}]},
            {"do":"renameplaylist","playlist":"Pop"},{"do":"ask"},{"do":"createplaylist","playlist":"Empty"},{"do":"next"}]}""")
        assertTrue(DjAskRunner.run(p, a))
        assertEquals(listOf("create Empty []", "next"), p.log)
        assertFalse(DjAskAnswer.parse("""{"do":"none","say":"x","steps":[{"do":"ask"}]}""").asked)
    }

    @Test fun anAnswerOfStepsLeavesTheConversationToTheMainStep() {
        val a = DjAskAnswer.parse("""{"do":"none","say":"Done","steps":[{"do":"createplaylist","playlist":"B"},{"do":"play","songs":[{"path":"/a"}]}]}""")
        assertEquals(DjAskDo.PLAY, a.mainDo)
        assertEquals(DjTurn.END_MUSIC_CHOSEN, DjConversation.after(a.mainDo, a.asked, 1, a.intent))
        val q = DjAskAnswer.parse("""{"do":"none","say":"Are you sure?","intent":"Clarify","steps":[{"do":"ask","say":"Are you sure?"}]}""")
        assertEquals(DjTurn.LISTEN_AGAIN, DjConversation.after(q.mainDo, q.asked, 1, q.intent))
        // a question back wins over a song that starts: the mic still opens for the reply
        val both = DjAskAnswer.parse("""{"do":"none","say":"Made Backroads. Call it something else?","intent":"Clarify","steps":[{"do":"play","songs":[{"path":"/a"}]},{"do":"ask","say":"x"}]}""")
        assertEquals(DjTurn.LISTEN_AGAIN, DjConversation.after(both.mainDo, both.asked, 1, both.intent))
    }

    @Test fun aSongFetchedForAPlaylistIsAddedThenThePlaylistShuffledWithItFirst() {
        // owner, 6 Nov: "…"
        val a = DjAskAnswer.parse("""{"do":"none","say":"Getting it.","wait":{"artist":"Corona","title":"The Rhythm of the Night","addTo":"Pop","shuffle":true}}""")
        assertEquals("Pop", a.waitAddTo)
        assertTrue(a.waitShuffle)
        val order = DjAskRunner.landedOrder("/new", listOf("/a", "/new", "/b", "/c"), shuffle = true)
        assertEquals("/new", order.first())
        assertEquals(setOf("/a", "/b", "/c", "/new"), order.toSet())
        assertEquals(4, order.size)
        assertEquals(listOf("/new"), DjAskRunner.landedOrder("/new", listOf("/a"), shuffle = false))
        val plain = DjAskAnswer.parse("""{"do":"none","say":"Getting it.","wait":{"artist":"Corona","title":"X"}}""")
        assertNull(plain.waitAddTo)
        assertFalse(plain.waitShuffle)
    }
}
