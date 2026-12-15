package com.ipodemu.player

import com.ipodemu.library.Track
import com.ipodemu.library.TrackSource
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** "Make a version…" on a song FLACie just downloaded (owner, 15 Dec: "i mean make a song remicx version"; queue 1o9). */
class RemixItemTest {
    private val id = "a8623f90db3a89c445e9d315731937e3"
    private fun t(path: String) = Track(path, "Pass Out", "Tinie Tempah", "Disc-Overy", "Tinie Tempah", "", 1, 1, 1000, 2010, true, null, 0, 0, TrackSource.LOCAL)

    @Test fun a_jellyfin_song_is_its_own_item() =
        assertEquals(id, RemixUi.itemOf(t("https://jf.example/Audio/$id/universal")) { _, _ -> null })

    @Test fun a_just_downloaded_song_uses_the_library_s_copy() =
        assertEquals(id, RemixUi.itemOf(t("/downloads/Pass Out.flac")) { ti, ar -> if (ti == "Pass Out" && ar == "Tinie Tempah") t("https://jf.example/Audio/$id/universal") else null })

    @Test fun no_copy_no_item() = assertNull(RemixUi.itemOf(t("/downloads/Pass Out.flac")) { _, _ -> null })
}
