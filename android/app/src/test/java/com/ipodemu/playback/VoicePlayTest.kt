package com.ipodemu.playback

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** "Hey Google, play ... on FLACie": what Google sends (MEDIA_PLAY_FROM_SEARCH) turned into the words the DJ is asked. */
class VoicePlayTest {
    @Test fun justPlayMusicIsNoWordsAtAll() {
        assertNull(VoicePlay.words("", null, null, null, null))
        assertNull(VoicePlay.words("  ", "vnd.android.cursor.item/*", null, null, null))
        assertNull("Google's own words for the bare request", VoicePlay.words("music", null, null, null, null))
    }

    /** What the DJ gets for words Google passes on: [VoicePlay], then the same rule as the car's. */
    private fun asked(heard: String, answering: Boolean = false) = BrowseTree.askWords(VoicePlay.words(heard, null, null, null, null)!!, answering)

    @Test fun aSearchIsAskedOfTheDjAsAPlay() {
        assertEquals("play Bad Romance", asked("Bad Romance"))
        assertEquals("play my liked songs", asked("my liked songs"))
        assertEquals("already a play: left alone", "play something chill", asked("play something chill"))
    }

    @Test fun whatIsSaidToTheDjReachesItAsSaid() {
        for (q in listOf("add this to a playlist", "no undo that", "who sings this")) assertEquals(q, asked(q))
        assertEquals("the answer to what the DJ just asked", "Night bus", asked("Night bus", answering = true))
    }

    @Test fun googlesStructuredExtrasAreUsedWhenTheyAreThere() {
        assertEquals("play Bad Romance by Lady Gaga", VoicePlay.words("bad romance lady gaga", "vnd.android.cursor.item/audio", "Lady Gaga", null, "Bad Romance"))
        assertEquals("play the album The Fame by Lady Gaga", VoicePlay.words("the fame", "vnd.android.cursor.item/album", "Lady Gaga", "The Fame", null))
        assertEquals("play Lady Gaga", VoicePlay.words("lady gaga", "vnd.android.cursor.item/artist", "Lady Gaga", null, null))
        assertEquals("play my Gym playlist", VoicePlay.words("gym", "vnd.android.cursor.item/playlist", null, null, null))
    }
}
