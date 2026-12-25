package com.ipodemu.playback

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Weak signal in the car (owner, 9 Dec): "…" */
class SignalTest {
    private var now = 1_000_000L
    private fun meter() = SignalMeter { now }

    @Test fun aLookInBetweenNeverSwallowsTheNews() {
        // the weak walk, 17 Dec: aeroplane mode, and the bar still said "Weak signal" 30 s later. A queue item had asked for the signal first, so the next
        // refresh compared the new state with itself, saw no change and told nobody
        val news = SignalNews()
        assertEquals(SignalState.ONLINE, news.tell(SignalState.WEAK))
        news.now = SignalState.OFFLINE
        assertTrue(news.untold)
        assertEquals(SignalState.WEAK, news.tell(SignalState.OFFLINE))
        assertTrue(!news.untold)
        assertNull(news.tell(SignalState.OFFLINE))
    }

    @Test fun failuresFromBeforeTheLastBytesAreNotNoSignal() {
        // the weak walk, 17 Dec: the line was back and the song all in, so nothing more was asked for; half a minute later it said "No signal"
        val m = meter(); fun s() = m.state(hasNetwork = true, validated = true, bps = 20_000_000, measured = true)
        repeat(SignalMeter.DEAD_FAILURES) { m.failed() }
        now += 1_000; m.bytes()
        now += SignalMeter.DEAD_MS + 1_000
        assertEquals(SignalState.WEAK, s())
        repeat(SignalMeter.DEAD_FAILURES) { m.failed() }
        assertEquals(SignalState.OFFLINE, s())   // tries since then that all failed do say it
    }

    @Test fun noNetworkIsOffline() {
        assertEquals(SignalState.OFFLINE, meter().state(hasNetwork = false, validated = false, bps = 0, measured = false))
    }

    @Test fun aNetworkAndroidHasNotValidatedIsWeakNotOffline() {
        // the old check (VALIDATED only) called this "no signal" and the DJ went to its offline voice
        assertEquals(SignalState.WEAK, meter().state(hasNetwork = true, validated = false, bps = 0, measured = false))
    }

    @Test fun aGoodLineIsOnline() {
        assertEquals(SignalState.ONLINE, meter().state(hasNetwork = true, validated = true, bps = 20_000_000, measured = true))
        // nothing measured yet: the meter's guess is not held against it
        assertEquals(SignalState.ONLINE, meter().state(hasNetwork = true, validated = true, bps = 300_000, measured = false))
    }

    @Test fun aSlowMeasuredLineIsWeak() {
        assertEquals(SignalState.WEAK, meter().state(hasNetwork = true, validated = true, bps = 600_000, measured = true))
    }

    @Test fun oneBarOrNoneIsWeakBeforeAnythingFails() {
        assertEquals(SignalState.WEAK, meter().state(true, true, 0, false, bars = 1))
        assertEquals(SignalState.WEAK, meter().state(true, true, 0, false, bars = 0))
        assertEquals(SignalState.ONLINE, meter().state(true, true, 0, false, bars = 2))
        // Wi-Fi, or nothing known
        assertEquals(SignalState.ONLINE, meter().state(true, true, 0, false, bars = -1))
    }

    @Test fun aSlowLinkIsWeak() {
        assertEquals(SignalState.WEAK, meter().state(true, true, 0, false, linkKbps = 236))
        assertEquals(SignalState.ONLINE, meter().state(true, true, 0, false, linkKbps = 30_000))
        assertEquals(SignalState.ONLINE, meter().state(true, true, 0, false, linkKbps = 0))
    }

    // the dj walk: FLACie Web killed on a good line made the phone say "Weak signal"; a refused connection or a slow answer is the server, not the line
    @Test fun onlyAConnectionThatCouldNotBeMadeIsTheLinesFault() {
        assertTrue(SignalMeter.lineFailure(java.net.UnknownHostException("flacie.example")))
        assertTrue(SignalMeter.lineFailure(java.net.NoRouteToHostException("no route")))
        assertTrue(SignalMeter.lineFailure(java.net.SocketTimeoutException("failed to connect to /10.0.2.2 (port 8298) after 3000ms")))
        assertTrue(SignalMeter.lineFailure(java.net.SocketTimeoutException("connect timed out")))
        assertEquals(false, SignalMeter.lineFailure(java.net.ConnectException("failed to connect to /10.0.2.2 (port 8298): ECONNREFUSED (Connection refused)")))
        assertEquals(false, SignalMeter.lineFailure(java.net.SocketTimeoutException("Read timed out")))
        assertEquals(false, SignalMeter.lineFailure(java.io.IOException("HTTP 500")))
        // wrapped, as some clients throw it
        assertTrue(SignalMeter.lineFailure(java.io.IOException("call failed", java.net.UnknownHostException("x"))))
    }

    @Test fun aFailureMakesItWeakForAMinute() {
        val m = meter()
        m.failed()
        assertEquals(SignalState.WEAK, m.state(true, true, 0, false))
        now += SignalMeter.WINDOW_MS + 1
        assertEquals(SignalState.ONLINE, m.state(true, true, 0, false))
    }

    @Test fun aNetworkThatPassesNothingIsOffline() {
        val m = meter()
        m.bytes()
        now += SignalMeter.DEAD_MS + 1
        repeat(SignalMeter.DEAD_FAILURES) { m.failed() }
        assertEquals(SignalState.OFFLINE, m.state(hasNetwork = true, validated = false, bps = 0, measured = false))
        // bytes come through again: weak (the failures are recent), not offline
        m.bytes()
        assertEquals(SignalState.WEAK, m.state(hasNetwork = true, validated = false, bps = 0, measured = false))
    }

    @Test fun failuresWhileBytesStillArriveAreOnlyWeak() {
        val m = meter()
        repeat(5) { m.failed(); m.bytes() }
        assertEquals(SignalState.WEAK, m.state(true, true, 0, false))
    }

    // ---- what is said about it -------------------------------------------------------------------------------------------------------------

    @Test fun aGoodLineSaysNothing() {
        assertNull(SignalText.line(SignalState.ONLINE, currentLocal = false, lowQuality = false))
        assertNull(SignalText.short(SignalState.ONLINE))
    }

    @Test fun theLineSaysWhatIsHappening() {
        assertEquals("No signal · playing songs on this phone", SignalText.line(SignalState.OFFLINE, currentLocal = true, lowQuality = false))
        assertEquals("Weak signal · still loading, trying again", SignalText.line(SignalState.WEAK, currentLocal = false, lowQuality = false, starting = true))
        assertEquals("No signal · waiting to stream this song", SignalText.line(SignalState.OFFLINE, currentLocal = false, lowQuality = false))
        assertEquals("Weak signal · lower quality to keep playing", SignalText.line(SignalState.WEAK, currentLocal = false, lowQuality = true))
        assertEquals("Weak signal · downloaded songs first", SignalText.line(SignalState.WEAK, currentLocal = true, lowQuality = false))
        assertEquals("Weak signal", SignalText.short(SignalState.WEAK))
        assertEquals("No signal", SignalText.short(SignalState.OFFLINE))
    }

    @Test fun theDjSaysWhyItsVoiceChanged() {
        assertEquals("No signal: the DJ is using the offline voice", SignalText.djOfflineVoice(SignalState.OFFLINE))
        assertEquals("Weak signal: the DJ is using the offline voice", SignalText.djOfflineVoice(SignalState.WEAK))
        // a good line and still no answer: the server, not the signal
        assertEquals("FLACie Web didn't answer: the DJ is using the offline voice", SignalText.djOfflineVoice(SignalState.ONLINE))
        assertEquals("The signal's weak right now, so you're getting my offline voice.", SignalText.djOfflineSpoken(SignalState.WEAK))
    }

    // ---- downloaded songs first ------------------------------------------------------------------------------------------------------------

    @Test fun onAGoodLineTheOrderStays() {
        val o = intArrayOf(3, 0, 2, 1)
        assertEquals(o.toList(), OfflineFirst.order(o, { it == 1 }, SignalState.ONLINE, keepFirst = false).toList())
    }

    @Test fun onAWeakLineDownloadedSongsComeFirstInTheirShuffledOrder() {
        val o = intArrayOf(3, 0, 2, 1, 4)
        val local = setOf(2, 4)
        assertEquals(listOf(2, 4, 3, 0, 1), OfflineFirst.order(o, { it in local }, SignalState.WEAK, keepFirst = false).toList())
        assertEquals(listOf(2, 4, 3, 0, 1), OfflineFirst.order(o, { it in local }, SignalState.OFFLINE, keepFirst = false).toList())
    }

    @Test fun aSongPickedOnPurposeStaysFirst() {
        val o = intArrayOf(3, 0, 2, 1, 4)
        assertEquals(listOf(3, 2, 4, 0, 1), OfflineFirst.order(o, { it == 2 || it == 4 }, SignalState.WEAK, keepFirst = true).toList())
    }

    @Test fun nothingDownloadedLeavesTheOrder() {
        val o = intArrayOf(1, 0)
        assertEquals(listOf(1, 0), OfflineFirst.order(o, { false }, SignalState.OFFLINE, keepFirst = false).toList())
    }

    @Test fun listsToo() {
        assertEquals(listOf("b", "d", "a", "c"), OfflineFirst.list(listOf("a", "b", "c", "d")) { it == "b" || it == "d" })
    }

    // ---- the DJ's next line on a slow line --------------------------------------------------------------------------------------------------

    @Test fun theDjsLineIsWaitedForAsLongAsTheSongLeavesTime() {
        // asked 30 s before the song ends: 10 s was cut off on a weak line, and the phone's offline voice took over "randomly"
        assertEquals(25_000L, DjNextWait.readMs(30_000L))
        assertEquals(DjNextWait.MAX_READ_MS, DjNextWait.readMs(60_000L))
        assertEquals(DjNextWait.MIN_READ_MS, DjNextWait.readMs(5_000L))
    }

    @Test fun theOfflineVoiceIsOnlyForAnAnswerThatNeverCame() {
        assertTrue(DjNextWait.useOfflineLine(why = "timeout"))
        assertEquals(false, DjNextWait.useOfflineLine(why = ""))
    }

    // ---- quality: start small when the line is known to be weak ----------------------------------------------------------------------------

    @Test fun aWeakLineStreamsTheSmallCopyOnAutomatic() {
        assertEquals(StreamQuality.Pick.OPUS, StreamQuality.withSignal(StreamQuality.Pick.FLAC, SignalState.WEAK))
        assertEquals(StreamQuality.Pick.OPUS, StreamQuality.withSignal(StreamQuality.Pick.FLAC, SignalState.OFFLINE))
        assertEquals(StreamQuality.Pick.FLAC, StreamQuality.withSignal(StreamQuality.Pick.FLAC, SignalState.ONLINE))
        assertEquals(StreamQuality.Pick.OPUS, StreamQuality.withSignal(StreamQuality.Pick.OPUS, SignalState.ONLINE))
    }

    @Test fun theAskDeadlineGrowsOnAWeakLine() {
        assertEquals(DjAskGate.ASK_DEADLINE_MS, DjAskGate.deadlineMs(SignalState.ONLINE))
        assertEquals(DjAskGate.WEAK_DEADLINE_MS, DjAskGate.deadlineMs(SignalState.WEAK))
        assertTrue(DjAskGate.WEAK_DEADLINE_MS < DjAskGate.STALE_MS)
    }
}

/** 15 Dec (owner, on Wi-Fi at 250 KB/s: "…"). */
class SignalOnWifiTest {
    @Test fun wifi_is_not_weak_from_a_low_speed_estimate_or_an_unchecked_vpn() {
        val m = SignalMeter { 100_000L }; m.bytes()
        // the player's estimate from small reads (covers, the start of a song) is low; on Wi-Fi that alone isn't a weak line
        assertEquals(SignalState.ONLINE, m.state(true, true, 900_000L, true, wifi = true))
        // through a VPN (Tailscale) Android may not mark the network checked, and its link speed is made up: bytes are flowing, so it's fine
        assertEquals(SignalState.ONLINE, m.state(true, false, 0L, false, linkKbps = 100, wifi = true, vpn = true))
        // a really slow Wi-Fi still is weak
        assertEquals(SignalState.WEAK, m.state(true, true, 200_000L, true, wifi = true))
        // on mobile data nothing changes
        assertEquals(SignalState.WEAK, m.state(true, true, 900_000L, true))
    }

    @Test fun a_station_that_stops_is_not_a_bad_line() {
        val refused = java.io.IOException("source", java.net.ConnectException("failed to connect to /127.0.0.1: ECONNREFUSED")); val ended = java.io.EOFException("unexpected end of stream")
        for (e in listOf(refused, ended)) { assertEquals(false, SignalMeter.counts(e, live = true)); assertEquals(true, SignalMeter.counts(e, live = false)) }
        assertEquals(true, SignalMeter.counts(java.io.IOException("source", java.net.UnknownHostException("radio.example")), live = true))
    }

    @Test fun a_server_error_is_not_a_bad_line() {
        assertEquals(false, SignalMeter.lineError(java.io.IOException("load", java.io.FileNotFoundException("gone"))))
        assertEquals(true, SignalMeter.lineError(java.net.SocketTimeoutException("timeout")))
    }
}
