package com.ipodemu

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config

/** "…" (owner, 20 Dec, 3h1): a new phone starts with it off, and nothing switches it on by itself. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class LikedOfflineDefaultTest {
    private fun fresh(): Prefs { val ctx = RuntimeEnvironment.getApplication(); ctx.getSharedPreferences("ipod", 0).edit().clear().commit(); return Prefs(ctx) }

    @Test fun a_new_phone_does_not_download_liked_songs_by_itself() {
        val p = fresh()
        p.favouritesOfflineOnce()
        assertFalse(p.offlineAutoFavorites)
    }

    @Test fun switched_on_by_hand_it_stays_on() {
        val p = fresh()
        p.offlineAutoFavorites = true
        p.favouritesOfflineOnce()
        assertTrue(p.offlineAutoFavorites)
    }
}
