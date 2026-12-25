package com.ipodemu.player

import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithContentDescription
import com.ipodemu.App
import com.ipodemu.library.Track
import com.ipodemu.library.TrackSource
import com.ipodemu.playback.SignalState
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config

/** 4j3 (25 Dec): on a weak signal the signal's chip stands for the quality, and Jellyfin's mark stays beside it. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class SignalSourceTest {
    @get:Rule(order = 0) val screen = BareScreen()
    @get:Rule(order = 1) val rule = createComposeRule()

    @Test fun theMarkStandsBesideTheSignalsChip() {
        val t = Track(path = "jellyfin:item/1", title = "Song", artist = "A", album = "B", albumArtist = "A", genre = "", trackNo = 1, discNo = 1, durationMs = 180_000L,
            year = 2003, isMusic = true, artKey = null, mtime = 0L, size = 30_000_000L, source = TrackSource.JELLYFIN)
        var signal by mutableStateOf(SignalState.WEAK); var mark by mutableStateOf<Color?>(Color.Green)
        rule.setContent { CompositionLocalProvider(LocalApp provides RuntimeEnvironment.getApplication() as App) {
            SignalWithSource(PlayerSnap(t, true, false, 0, 0, 1, signal = signal), mark, Color(0xFF26313A)) } }
        fun marks() = rule.onAllNodesWithContentDescription("Playing from Jellyfin").fetchSemanticsNodes().size
        fun chips() = rule.onAllNodesWithContentDescription("Weak signal", substring = true).fetchSemanticsNodes().size
        rule.waitForIdle(); assertEquals(1, chips()); assertEquals(1, marks())
        rule.runOnUiThread { mark = null }; rule.waitForIdle(); assertEquals(1, chips()); assertEquals(0, marks())
        // a good line: nothing here, the quality's own row has the mark
        rule.runOnUiThread { mark = Color.Green; signal = SignalState.ONLINE }; rule.waitForIdle(); assertEquals(0, chips()); assertEquals(0, marks())
    }
}
