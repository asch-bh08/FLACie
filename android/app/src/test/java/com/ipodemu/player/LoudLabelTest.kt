package com.ipodemu.player

import org.junit.Assert.assertEquals
import org.junit.Test

/** Loudness's "DB AVERAGE NOW" never runs into the peak on a narrow phone (seen at 320 dp, 18 Dec): the words go whole, never cut. */
class LoudLabelTest {
    @Test fun the_whole_label_when_it_fits() = assertEquals("DB AVERAGE NOW", LoudLabel.pick(room = 300f, full = 250f))
    @Test fun just_db_when_it_would_touch_the_peak() = assertEquals("DB", LoudLabel.pick(room = 200f, full = 250f))
}
