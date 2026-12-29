package com.ipodemu.playback

import com.ipodemu.library.JellyfinFacts
import org.json.JSONObject
import kotlin.math.pow
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class LoudnessTest {
    @Test fun offChangesNothing() { assertEquals(1f, Loudness.factor(-6f, false), 0f); assertEquals(1f, Loudness.factor(Float.NaN, false), 0f) }

    // Jellyfin's gain aims at -18 LUFS, songs play at -11; one nobody measured yet plays like a usual song, not untouched (4w5, 4x9)
    @Test fun songsPlayAtTheStreamingLevelAndAnUnmeasuredOneLikeAUsualSong() {
        for (file in listOf(-6.2f, -8.4f, -11.4f, -14.2f)) assertEquals(-11f, file + Loudness.db(-18f - file), 1e-4f)
        val usual = Loudness.factor(Loudness.TYPICAL_GAIN_DB, true)
        assertTrue(usual < 1f); assertEquals(usual, Loudness.factor(Float.NaN, true), 0f); assertEquals(usual, Loudness.factor(Float.POSITIVE_INFINITY, true), 0f)
    }

    @Test fun decibelsBecomeAFactor() {
        assertEquals(1f, Loudness.factor(-7f, true), 0.0001f)
        assertEquals(0.5012f, Loudness.factor(-13f, true), 0.001f)      // -6 dB is about half the amplitude
        assertEquals(1.9953f, Loudness.factor(-1f, true), 0.001f)
    }

    @Test fun extremesAreClamped() {
        assertEquals(Loudness.factor(-22f, true), Loudness.factor(-40f, true), 0f)
        assertEquals(Loudness.factor(6f, true), Loudness.factor(20f, true), 0f)
    }

    @Test fun aQuietSongGetsTheRestFromTheLift() {
        assertEquals(0, Loudness.liftMb(1f, 0.6f)); assertEquals(0, Loudness.liftMb(0.5f, 1.9f)); assertEquals(0, Loudness.liftMb(1f, 1.01f))
        assertEquals(400f, Loudness.liftMb(1f, Loudness.factor(-3f, true)).toFloat(), 2f)       // -15 LUFS: 4 dB to go at full volume
        assertEquals(1f, Loudness.output(1f, 1f, 1.5f), 0f); assertEquals(0.2f, Loudness.output(1f, 0.2f, 1.5f), 1e-6f)   // a fade or the DJ takes its share of the whole
    }

    @Test fun outputNeverPassesFullVolume() {
        assertEquals(1f, Loudness.output(0.9f, 1f, 2f), 0f)
        assertEquals(0.3f, Loudness.output(0.6f, 1f, 0.5f), 0.0001f)
        assertEquals(0f, Loudness.output(0.6f, 0f, 1f), 0f)       // the sleep fade at silence
        assertTrue(Loudness.output(0.5f, 0.5f, 1.5f) < 0.5f)
    }

    @Test fun jellyfinGainIsReadFromTheItem() {
        val item = JSONObject("""{"Id":"a","NormalizationGain":-7.25,"MediaSources":[{"Size":1000,"MediaStreams":[{"Type":"Audio","Codec":"flac","SampleRate":44100,"BitDepth":16,"BitRate":900000}]}]}""")
        val p = JellyfinFacts.parse(item)
        assertEquals(-7.25f, p.fact!!.gainDb, 0.001f)
        val none = JellyfinFacts.parse(JSONObject("""{"Id":"b","MediaSources":[{"Size":1,"MediaStreams":[{"Type":"Audio","Codec":"mp3","SampleRate":44100,"BitRate":320000}]}]}"""))
        assertTrue(none.fact!!.gainDb.isNaN())
    }

    // the Remix studio's preview (owner, 13 Dec queue 10: "…"): the app's volume and the song's evening-out, like the song itself
    @Test fun preview_plays_at_the_songs_own_level() {
        assertEquals(0.5f * 10.0.pow(-2.8 / 20.0).toFloat(), Loudness.preview(0.5f, -9.8f, true), 1e-4f)
        assertEquals(0.5f, Loudness.preview(0.5f, -9.8f, false), 1e-6f)
        assertEquals(0.8f, Loudness.preview(0.8f, Float.NaN, false), 1e-6f)
        assertEquals(1f, Loudness.preview(1f, 6f, true), 1e-6f)   // never past full volume
    }
}
