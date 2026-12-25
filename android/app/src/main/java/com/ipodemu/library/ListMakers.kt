package com.ipodemu.library

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import org.json.JSONObject
import java.io.File

/**
 * Who made the playlists other people share with you (4k5, 25 Dec), by name. Jellyfin never names a playlist's owner; FLACie Web knows it for people
 * who use FLACie. Kept in a small file, so Library says it at once and without a signal; made by someone FLACie does not know: nothing is said.
 */
class ListMakers(private val file: File) {
    /** Whose table this is ([account]) and the names, by the playlist's Jellyfin id. */
    private var kept by mutableStateOf(try { read(file.readText()) } catch (_: Exception) { "" to emptyMap() })

    /** The name of who made [pl]; null for your own, for another account's table, or when it is not known. */
    fun of(pl: UserPlaylist?, account: String): String? = pl?.takeIf { it.theirs && account.isNotEmpty() && kept.first == account }?.jfId?.let { kept.second[PlaylistMerge.plainId(it)] }

    /** What FLACie Web has just answered: { "<Jellyfin playlist id>": "Dad" }. Anything else leaves the names as they were. */
    fun take(account: String, answer: String) {
        val now = account to (try { names(JSONObject(answer)) } catch (_: Exception) { return })
        if (now == kept) return
        kept = now
        try { file.writeText(JSONObject().put("who", account).put("by", JSONObject(now.second as Map<*, *>)).toString()) } catch (_: Exception) { /* asked again at the next sync */ }
    }

    companion object {
        private fun names(o: JSONObject): Map<String, String> = o.keys().asSequence().mapNotNull { k -> o.optString(k).trim().takeIf { it.isNotEmpty() && !o.isNull(k) }?.let { PlaylistMerge.plainId(k) to it } }.toMap()
        private fun read(t: String) = JSONObject(t).let { it.optString("who") to names(it.getJSONObject("by")) }
        /** The line under a playlist: "From Dad · 18 songs", or [line] as it is. */
        fun line(by: String?, line: String): String = if (by == null) line else "From $by · " + line.replace(Regex("(\\d) (?=\\p{L})"), "$1\u00a0")   // (a count stays with its word when the line breaks)
    }
}
