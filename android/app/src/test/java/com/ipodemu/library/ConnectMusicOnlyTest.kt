package com.ipodemu.library

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** Owner, 21 Dec (3m5): a film playing in Jellyfin's own player showed as music on another device. Only songs count (the web's ConnectMusicOnlyTests). */
class ConnectMusicOnlyTest {
    @Test fun aFilmIsNotMusic() = assertFalse(isMusic("Movie", "Video"))
    @Test fun anEpisodeIsNotMusic() = assertFalse(isMusic("Episode", "Video"))
    @Test fun aSongIsMusic() = assertTrue(isMusic("Audio", "Audio"))
    @Test fun nothingIsNotMusic() = assertFalse(isMusic(null, null))
}
