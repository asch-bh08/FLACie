package com.ipodemu.playback

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Driving through patchy signal (owner, 30 Oct): where each song plays from, how long a dead zone is waited out, and what is fetched ahead. */
class WeakSignalTest {
    @Test fun whatThePhoneCannotReadIsConverted() {
        for (n in listOf("a.wma", "a.APE", "a.aiff", "a.aif", "a.dsf", "a.dff", "a.mpc", "a.wv")) org.junit.Assert.assertTrue(n, PlaySource.cannotRead("/music/$n"))
        for (n in listOf("a.flac", "a.mp3", "a.m4a", "a.ogg", "a.opus", "a.wav", "noextension")) org.junit.Assert.assertFalse(n, PlaySource.cannotRead("/music/$n"))
    }

    private fun choose(own: Boolean = false, local: Boolean = false, transcode: Boolean = false, pinned: Boolean = false, hls: Boolean = true) =
        PlaySource.choose(ownAlac = own, local = local, needsTranscode = transcode, dataSaverPinned = pinned, hlsPossible = hls)

    @Test fun aDownloadedSongPlaysFromThePhone() {
        assertEquals(PlaySource.From.LOCAL, choose(local = true))
        // even with "Data saver" pinned: the file on the phone uses no data at all
        assertEquals(PlaySource.From.LOCAL, choose(local = true, pinned = true))
    }

    @Test fun aStreamedSongIsTheOriginalFileNotTheLiveConversion() {
        // the automatic weak-signal switch to Jellyfin's live HLS conversion is gone: it jumped forward on a weak signal
        assertEquals(PlaySource.From.STREAM, choose())
        assertEquals(PlaySource.From.STREAM, choose(pinned = false, hls = true))
    }

    @Test fun theConversionIsOnlyForWhatThePhoneCannotPlayOrWhenThePersonPinnedDataSaver() {
        assertEquals(PlaySource.From.HLS, choose(transcode = true))
        // a file the phone can't decode is converted even when a copy is on the phone (the copy would be silent)
        assertEquals(PlaySource.From.HLS, choose(transcode = true, local = true))
        assertEquals(PlaySource.From.HLS, choose(pinned = true))
        // not a Jellyfin song (the NAS, a file on the phone): there is no conversion to use
        assertEquals(PlaySource.From.STREAM, choose(pinned = true, hls = false))
        assertEquals(PlaySource.From.OWN_ALAC, choose(own = true, local = true, transcode = true, pinned = true))
    }

    @Test fun aFinishedDownloadReplacesUpcomingStreamsButNeverThePlayingSong() {
        assertTrue(PlaySource.swapToLocal(isPlaying = false, itemIsLocal = false, now = PlaySource.From.LOCAL))
        assertFalse("the playing song keeps what it has buffered", PlaySource.swapToLocal(isPlaying = true, itemIsLocal = false, now = PlaySource.From.LOCAL))
        assertFalse(PlaySource.swapToLocal(isPlaying = false, itemIsLocal = true, now = PlaySource.From.LOCAL))
        assertFalse(PlaySource.swapToLocal(isPlaying = false, itemIsLocal = false, now = PlaySource.From.STREAM))
    }

    @Test fun theLoaderWaitsOutADeadZoneOfTwoMinutes() {
        // no signal: every try fails at once; the waits between tries must add up to more than two minutes before the player reports an error
        var waited = 0L
        for (n in 1..NetPatience.LOADER_RETRIES) waited += NetPatience.loaderDelayMs(n)
        assertTrue("waited $waited ms", waited >= 120_000L)
        // but a returning signal is never left unused for long
        for (n in 2..100) assertTrue(NetPatience.loaderDelayMs(n) in 1_000L..5_000L)
    }

    @Test fun aServerThatIsAwayIsToldFromADeadZone() {
        assertTrue(ServerAway.says(java.io.IOException(java.net.ConnectException("failed to connect to /10.0.2.2: connect failed: ECONNREFUSED (Connection refused)")), 0))
        for (c in 502..504) assertTrue("$c", ServerAway.says(null, c))
        assertFalse("no signal", ServerAway.says(java.net.SocketTimeoutException("timeout"), 0))
        assertFalse("no network", ServerAway.says(java.net.ConnectException("failed to connect: ENETUNREACH (Network is unreachable)"), 0))
        val bare = java.io.IOException(java.net.ConnectException("Failed to connect to /10.0.2.2:8297"))   // all Android's own http says
        assertTrue(ServerAway.says(bare, 0)); assertFalse("no network at all", ServerAway.says(bare, 0, online = false))
        assertFalse("the line is gone, whatever stands around it", ServerAway.says(java.net.ConnectException("Failed to connect to /10.0.2.2:8297").apply { initCause(java.net.ConnectException("connect failed: ENETUNREACH (Network is unreachable)")) }, 0))
        for (a in StartWatch.Act.entries) assertEquals(if (a == StartWatch.Act.FRESH || a == StartWatch.Act.SKIP) StartWatch.Act.WAIT else a, ServerAway.act(a, 1_000, 1_500))
        assertEquals("away before this song, there again", StartWatch.Act.FRESH, ServerAway.act(StartWatch.Act.FRESH, 1_000, 900))
        assertFalse(ServerAway.says(java.net.UnknownHostException("x"), 0)); assertFalse(ServerAway.says(null, 500))
    }

    // the walk of 24 Dec: a song tapped with the music paused loads first and is told to play after, and its ten seconds never began
    @Test fun theTenSecondsBeginWhicheverComesFirstLoadingOrPlay() {
        assertFalse("loads, not told to play yet", ServerAway.countsFrom(true, false, -1)); assertTrue("then told to play", ServerAway.countsFrom(true, true, -1))
        assertFalse("plays, nothing to load", ServerAway.countsFrom(false, true, -1)); assertFalse("a count that runs is kept", ServerAway.countsFrom(true, true, 1_000))
    }

    @Test fun aSongSilentForTenSecondsBecauseTheServerIsAwayWaitsForPlay() {
        fun hold(stalled: Long = 1_000, away: Long = 5_000, now: Long = 11_000, live: Boolean = false, plays: Boolean = true) = ServerAway.hold(stalled, away, now, live, plays)
        assertTrue(hold())
        assertFalse("a short gap carries on", hold(now = 10_900))
        assertFalse("a dead zone carries on", hold(away = -1))
        assertFalse("away before, there again when it stopped", hold(away = 900))
        assertFalse("a station has its own watch", hold(live = true)); assertFalse("a dead zone of two minutes carries on", hold(away = -1, now = 121_000))
        // 25 Dec: a server that takes the call and says nothing, or a long tunnel, started the music by itself whenever it was over
        assertTrue("minutes of silence, whatever the cause", hold(away = -1, now = 181_000)); assertTrue("a station too", hold(away = -1, now = 181_000, live = true))
        assertFalse("paused already", hold(away = -1, now = 181_000, plays = false))
        assertFalse(hold(plays = false)); assertFalse("it never stopped", hold(stalled = -1))
        // the note that says why it is quiet stays until Play (25 Dec)
        assertTrue(ServerAway.isSaid(ServerAway.SAYS)); assertTrue(ServerAway.isSaid(ServerAway.SAYS_LONG)); assertFalse(ServerAway.isSaid("Added to Mix")); assertFalse(ServerAway.isSaid(null))
    }

    // owner, 25 Nov: songs "…". A passing error at the start of a song (a 503 from a busy Jellyfin, a dropped connection) cost
    // a whole second of silence before the first try again, and each later one waited longer: the first try again is quick, as on the web server
    @Test fun theFirstTryAgainAfterAFailedReadIsQuick() {
        assertTrue(NetPatience.loaderDelayMs(1) <= 300L)
        assertTrue(NetPatience.loaderDelayMs(0) <= 300L)
    }

    @Test fun aSongThatIsGoneFailsAtOnceInsteadOfWaiting() {
        for (c in listOf(401, 403, 404, 410, 416)) assertTrue("$c", NetPatience.hopeless(c))
        // no answer at all, a timeout, a busy or restarting server: worth waiting for
        for (c in listOf(0, 408, 429, 500, 502, 503, 504)) assertFalse("$c", NetPatience.hopeless(c))
    }

    @Test fun thePlayerKeepsRetryingFromTheSamePlaceWithGrowingWaits() {
        val waits = (1..NetPatience.PLAYER_RETRIES).map { NetPatience.playerRetryDelayMs(it, hopeless = false) }
        waits.forEach { assertNotNull(it) }
        assertEquals(1_000L, waits.first())
        assertTrue(waits.zipWithNext().all { (a, b) -> b!! >= a!! })
        assertTrue(waits.all { it!! <= 30_000L })
        assertNull("it gives up only after many tries", NetPatience.playerRetryDelayMs(NetPatience.PLAYER_RETRIES + 1, hopeless = false))
        // a song that is gone is tried once more (the server may have been mid-restart), then left
        assertNotNull(NetPatience.playerRetryDelayMs(1, hopeless = true))
        assertNull(NetPatience.playerRetryDelayMs(2, hopeless = true))
    }

    @Test fun songsAheadAreFetchedOnAnyConnectionOnceThePlayerHasWhatItNeeds() {
        assertEquals(2, PrefetchPlan.count(dataSaverPinned = false, metered = true, playerLoading = false))
        assertEquals(3, PrefetchPlan.count(dataSaverPinned = false, metered = false, playerLoading = false))
        // the song playing is still coming in: it has the line to itself
        assertEquals(0, PrefetchPlan.count(dataSaverPinned = false, metered = true, playerLoading = true))
        assertEquals(0, PrefetchPlan.count(dataSaverPinned = true, metered = false, playerLoading = false))
    }

    @Test fun onlyStreamedSongsAreFetchedNotOnesAlreadyOnThePhone() {
        val ups = listOf("file:///offline/a.flac", "https://jf/Audio/1/stream", "https://jf/Audio/2/universal?x", "https://jf/Audio/3/stream", "https://jf/Audio/4/stream")
        val cacheable = { u: String -> u.startsWith("https") && !u.contains("/universal") }
        assertEquals(listOf("https://jf/Audio/1/stream", "https://jf/Audio/3/stream"), PrefetchPlan.targets(ups.take(4), 2, cacheable))
        assertEquals(emptyList<String>(), PrefetchPlan.targets(ups, 0, cacheable))
    }

    @Test fun downloadsGiveWayWhileAStreamedSongIsComingIn() {
        assertTrue(PrefetchPlan.streamNeedsLine(loading = true, wantsToPlay = true, networkNearby = true))
        assertFalse(PrefetchPlan.streamNeedsLine(loading = false, wantsToPlay = true, networkNearby = true))
        assertFalse(PrefetchPlan.streamNeedsLine(loading = true, wantsToPlay = false, networkNearby = true))
        assertFalse("downloaded songs need no line", PrefetchPlan.streamNeedsLine(loading = true, wantsToPlay = true, networkNearby = false))
    }

    // a skip or a tap on the next song starts within a second (owner, 1 Nov): the first seconds of the next two songs are on the phone early, even while
    // the playing song is still coming in on a weak signal
    @Test fun theStartsOfTheNextSongsAreFetchedWhileThePlayingOneLoads() {
        assertEquals(2, PrefetchPlan.heads(dataSaverPinned = false, playerLoading = true, bufferedAheadMs = 20_000))
        assertEquals("not before the playing song has some in hand", 0, PrefetchPlan.heads(dataSaverPinned = false, playerLoading = true, bufferedAheadMs = 5_000))
        assertEquals("the whole songs are fetched then", 0, PrefetchPlan.heads(dataSaverPinned = false, playerLoading = false, bufferedAheadMs = 60_000))
        assertEquals(0, PrefetchPlan.heads(dataSaverPinned = true, playerLoading = true, bufferedAheadMs = 60_000))
    }

    // owner, 2 Nov: a 50-song playlist in the car stopped after about 20; a song the server doesn't have stopped the whole queue (the message was on the phone, not the car)
    @Test fun aSongTheServerDoesNotHaveIsSkippedButALostSignalStillWaits() {
        assertTrue(NetPatience.skipsWhenGivingUp(hopeless = true, hasNext = true))
        assertFalse("the last song: nothing to skip to", NetPatience.skipsWhenGivingUp(hopeless = true, hasNext = false))
        assertFalse("no signal: skipping would run through the whole queue", NetPatience.skipsWhenGivingUp(hopeless = false, hasNext = true))
    }

    // owner, 2 Nov: Wild Ones "…", every time; the file is fine on the server. A song stuck loading at its start, with signal, is
    // fetched fresh (not from a saved copy), and skipped if that doesn't start either; with no signal it waits as before
    @Test fun aSongStuckLoadingAtItsStartIsFetchedFreshThenSkipped() {
        assertEquals(StartWatch.Act.WAIT, StartWatch.act(loadingMs = 5_000, online = true, freshTried = false, hasNext = true))
        assertEquals(StartWatch.Act.FRESH, StartWatch.act(loadingMs = StartWatch.FRESH_MS, online = true, freshTried = false, hasNext = true))
        assertEquals(StartWatch.Act.WAIT, StartWatch.act(loadingMs = StartWatch.FRESH_MS + 1_000, online = true, freshTried = true, hasNext = true))
        assertEquals(StartWatch.Act.SKIP, StartWatch.act(loadingMs = StartWatch.SKIP_MS, online = true, freshTried = true, hasNext = true))
        assertEquals("the last song: nothing to skip to", StartWatch.Act.WAIT, StartWatch.act(loadingMs = StartWatch.SKIP_MS, online = true, freshTried = true, hasNext = false))
        assertEquals("no signal, nothing on the phone: waiting is right", StartWatch.Act.WAIT, StartWatch.act(loadingMs = 600_000, online = false, freshTried = false, hasNext = true, said = true))
    }

    // owner, 3 Dec, in the car: "…"
    @Test fun withNoSignalASongOnThePhonePlaysInstead() {
        assertEquals(StartWatch.Act.WAIT, StartWatch.act(loadingMs = 3_000, online = false, freshTried = false, hasNext = true, localAhead = true))
        assertEquals(StartWatch.Act.LOCAL, StartWatch.act(loadingMs = StartWatch.LOCAL_OFFLINE_MS, online = false, freshTried = false, hasNext = true, localAhead = true))
    }
    @Test fun withNoSignalAndNothingOnThePhoneThePersonIsToldOnce() {
        assertEquals(StartWatch.Act.SAY, StartWatch.act(loadingMs = StartWatch.SAY_MS, online = false, freshTried = false, hasNext = true))
        assertEquals(StartWatch.Act.WAIT, StartWatch.act(loadingMs = StartWatch.SAY_MS + 5_000, online = false, freshTried = false, hasNext = true, said = true))
    }
    @Test fun aSignalTooWeakToStartTheSongGivesWayToOneOnThePhone() {
        assertEquals("fetched fresh first", StartWatch.Act.FRESH, StartWatch.act(loadingMs = StartWatch.FRESH_MS, online = true, freshTried = false, hasNext = true, localAhead = true))
        assertEquals(StartWatch.Act.LOCAL, StartWatch.act(loadingMs = StartWatch.LOCAL_WEAK_MS, online = true, freshTried = true, hasNext = true, localAhead = true))
        assertTrue(StartWatch.SKIP_MS > StartWatch.FRESH_MS)
    }

    /** 25 Dec (4j6): Pause from the car or a headset between two tries to get the line back counts, so nothing starts by itself later. */
    @Test fun `a pause from outside counts while the player is between two tries`() {
        assertEquals(RemotePress.Do.PAUSE, RemotePress.of(play = false, wantsToPlay = false, playWhenReady = true))
        assertEquals("plays", RemotePress.Do.TOGGLE, RemotePress.of(play = false, wantsToPlay = true, playWhenReady = true))
        assertEquals("paused already", RemotePress.Do.NOTHING, RemotePress.of(play = false, wantsToPlay = false, playWhenReady = false))
        assertEquals("Play when it gave up", RemotePress.Do.TOGGLE, RemotePress.of(play = true, wantsToPlay = false, playWhenReady = true))
        assertEquals("plays already", RemotePress.Do.NOTHING, RemotePress.of(play = true, wantsToPlay = true, playWhenReady = true))
    }

    /** 25 Dec (4j6): after a long outage the player stands in error; the lock screen keeps its card, to press Play on. */
    @Test fun `the card on the lock screen stays while the line is lost`() {
        val p = androidx.media3.common.Player.STATE_IDLE; val loads = androidx.media3.common.Player.STATE_BUFFERING; val ready = androidx.media3.common.Player.STATE_READY
        assertEquals("waits for Play", ready, LostLine.shown(empty = false, state = p, error = true, playWhenReady = false))
        assertEquals("between two tries", loads, LostLine.shown(empty = false, state = p, error = true, playWhenReady = true))
        assertEquals("nothing put on", p, LostLine.shown(empty = true, state = p, error = true, playWhenReady = false))
        assertEquals("the queue of last time, untouched", p, LostLine.shown(empty = false, state = p, error = false, playWhenReady = false))
        for (s in listOf(loads, ready, androidx.media3.common.Player.STATE_ENDED)) assertEquals(s, LostLine.shown(false, s, false, true))
    }
}
