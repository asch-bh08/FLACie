package com.ipodemu.player

import org.junit.Assert.assertEquals
import org.junit.Test

/** The DJ hears with the online recogniser whenever there is a line; on-device only without one (owner, 15 Dec: the car DJ misheard). */
class MicSpeechTest {
    @Test fun online_hearing_when_there_is_a_line() {
        assertEquals(false, MicSpeech.preferOffline(online = true))
        assertEquals(true, MicSpeech.preferOffline(online = false))
    }
}
