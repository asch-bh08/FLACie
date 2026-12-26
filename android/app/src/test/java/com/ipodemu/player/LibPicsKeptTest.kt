package com.ipodemu.player

import com.ipodemu.App
import com.ipodemu.library.Track
import com.ipodemu.library.TrackSource
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotSame
import org.junit.Assert.assertSame
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config

/** 4l1: the Library's covers are kept between two openings, and new ones come as soon as something they are made of changes. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class LibPicsKeptTest {
    private val app get() = RuntimeEnvironment.getApplication() as App
    private fun song(i: Int) = Track("http://jf.test/Audio/%032x/stream?static=true".format(i), "Song $i", "Artist $i", "Album $i", "Artist $i", "House", i, 1,
        180_000, 2010, true, "jf%032x".format(i), 1_700_000_000_000L - i, 1_000_000, TrackSource.JELLYFIN)

    @Test fun openedAgainTheyAreTheSameUntilAHeartAPlayOrTheLibraryChanges() {
        app.library.fitShow(List(20) { song(it) })
        val first = LibPics.kept(app, 1); assertSame(first, LibPics.kept(app, 1))
        app.userData.favorites += song(7).path
        val hearted = LibPics.kept(app, 1); assertNotSame(first, hearted); assertEquals(listOf(song(7).artKey), hearted.liked); assertSame(hearted, LibPics.kept(app, 1))
        app.userData.recents.add(0, song(9).path)
        val played = LibPics.kept(app, 1); assertNotSame(hearted, played); assertEquals(LibPics.of(app).recent, played.recent)
        assertNotSame("the library changed", played, LibPics.kept(app, 2))
    }
}
