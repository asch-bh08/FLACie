package com.ipodemu.playback

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Owner, 21 Dec, 3n6 / 3n7 / 3n8 / 3o0: no plain-text signal badges; an icon and the quality streaming now; no signal in red with the full specs. */
class SignalChipTest {
    @Test fun weakAndLowerQualitySaysWhatPlays() = assertEquals("OPUS 128K", SignalText.chip(SignalState.WEAK, currentLocal = false, lowQuality = true, specs = "FLAC 16-bit / 44.1 kHz"))
    @Test fun weakButStillFullQualityShowsTheSpecs() = assertEquals("FLAC 16-BIT / 44.1 KHZ", SignalText.chip(SignalState.WEAK, false, false, specs = "FLAC 16-bit / 44.1 kHz"))
    @Test fun noSignalOnThePhoneShowsTheFullSpecs() = assertEquals("FLAC 16-BIT / 44.1 KHZ", SignalText.chip(SignalState.OFFLINE, true, false, specs = "FLAC 16-bit / 44.1 kHz"))
    @Test fun noSignalAndNotOnThePhoneWaits() = assertEquals("WAITING", SignalText.chip(SignalState.OFFLINE, false, false, specs = "FLAC"))
    @Test fun goodSignalHasNoChip() = assertNull(SignalText.chip(SignalState.ONLINE, false, false, specs = "FLAC"))
    @Test fun theTapNoteSaysWhenAndWhatQuality() {
        val n = SignalText.note(SignalState.WEAK, false, true)!!
        assertTrue(n, "Weak signal" in n && "Opus" in n && "128 kbps" in n && "FLAC" in n)
        assertTrue("full quality" in SignalText.note(SignalState.OFFLINE, true, false)!!)
    }
}
