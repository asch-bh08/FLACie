package com.ipodemu.playback

import com.ipodemu.playback.TapClock.Step
import org.junit.Assert.assertEquals
import org.junit.Test

class TapClockTest {
    private val said = mutableListOf<String>()
    private val c = TapClock { said += it }

    @Test fun eachStepIsCountedFromTheFinger() {
        c.touched(1_000); c.asked("tap", 1_060); c.step(Step.OPEN, 1_070, true); c.step(Step.ANSWER, 1_150, true); c.step(Step.BYTES, 1_151, true)
        c.step(Step.DECODER, 1_200); c.step(Step.READY, 1_240); c.step(Step.SOUND, 1_300)
        assertEquals(listOf("tap: app asks 60, line opens 70, server answers 150, first bytes 151, decoder 200, player ready 240, speaker 300 ms, from the line"), said)
    }

    @Test fun onlyTheFirstOfEachStepAndNothingAfterTheSound() {
        c.touched(0L + 10); c.asked("next", 20); c.step(Step.READY, 30); c.step(Step.READY, 90); c.step(Step.SOUND, 40); c.step(Step.OPEN, 50, true); c.step(Step.SOUND, 60)
        assertEquals(listOf("next: app asks 10, player ready 20, speaker 30 ms, from the phone"), said)
    }

    @Test fun aSecondPressBeginsAfreshAndAnOldTouchIsNotThePress() {
        c.touched(100); c.asked("tap", 110); c.step(Step.OPEN, 120, true); c.asked("tap", 5_000); c.step(Step.SOUND, 5_050)
        assertEquals(listOf("tap without a touch: app asks 0, speaker 50 ms, from the phone"), said)
    }
}
