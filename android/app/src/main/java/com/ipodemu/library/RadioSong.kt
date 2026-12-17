package com.ipodemu.library

import org.json.JSONArray
import org.json.JSONObject

/** A song on live radio you have no copy of, with the catalogue's facts of it (asked through FLACie Web, so the web and the phone say the same). */
data class RadioSong(val song: Track, val tags: SongTags?) {
    companion object {
        fun named(title: String, artist: String) = Track(path = "", title = title, artist = artist, album = "", albumArtist = "", genre = "", trackNo = 0, discNo = 0, durationMs = 0,
            year = 0, isMusic = true, artKey = null, mtime = 0, size = 0, source = TrackSource.CLOUD)

        /** The server's answer; the station's own spelling of the name stays. */
        fun parse(json: String, title: String, artist: String): RadioSong? {
            if (json.isBlank()) return null
            val o = JSONObject(json)
            fun names(k: String): List<String> { val a: JSONArray = o.optJSONArray(k) ?: return emptyList(); return (0 until a.length()).map { a.optString(it) }.filter { it.isNotEmpty() } }
            val s = named(title, artist).copy(album = o.optString("album"), albumArtist = o.optString("albumArtist"), genre = o.optString("genre"), trackNo = o.optInt("trackNo"), discNo = o.optInt("discNo"),
                durationMs = o.optLong("durationMs"), year = o.optInt("year"))
            return RadioSong(s, SongTags(o.optString("released"), names("composers"), names("lyricists"), names("producers"), names("labels"), names("artists")))
        }
    }
}
