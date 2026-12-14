package com.ipodemu.ui.widget

import org.junit.Assert.assertEquals
import org.junit.Test

/** Owner, 13 Dec (1d0: "and the mini palyer"): the widget says LIVE on radio, as the Now Playing bar and the web's mini player do. */
class WidgetLiveTest {
    @Test fun liveRadioSaysLive() = assertEquals("● LIVE · Kiss", WidgetNow.artistLine("Kiss", live = true))
    @Test fun aSongShowsItsArtist() = assertEquals("Sia", WidgetNow.artistLine("Sia", live = false))
    @Test fun liveWithNoNameStillSaysLive() = assertEquals("● LIVE", WidgetNow.artistLine("", live = true))
}
