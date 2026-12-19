package com.ipodemu.library

import org.json.JSONArray
import org.json.JSONObject

/** Someone on this FLACie server who can be invited (owner, 17 Dec, 2c6). */
data class Person(val id: String, val name: String)

/** An invite to a jam ([kind] "jam", [what] its group) or a live station ([kind] "station", [what] its id), from [from]. */
data class Invite(val id: String, val from: String, val kind: String, val what: String, val name: String, val at: Long, val seen: Boolean = false) {
    /** What the notice and the notification say. */
    val line: String get() = "$from invited you to $name"
    val sub: String get() = if (kind == "jam") "Jam: listen together" else "Live station"

    companion object {
        fun list(json: String): List<Invite> {
            val a = JSONObject(json).optJSONArray("invites") ?: return emptyList()
            return (0 until a.length()).mapNotNull { i -> a.optJSONObject(i)?.let { o ->
                Invite(o.optString("id"), o.optString("from"), o.optString("kind"), o.optString("what"), o.optString("name"), o.optLong("at"), o.optBoolean("seen")).takeIf { it.id.isNotBlank() && it.name.isNotBlank() }
            } }
        }
        fun people(json: String): List<Person> {
            val a = JSONArray(json)
            return (0 until a.length()).mapNotNull { i -> a.optJSONObject(i)?.let { Person(it.optString("id"), it.optString("name")) }?.takeIf { it.id.isNotBlank() && it.name.isNotBlank() } }
        }
    }
}

/** Which invite was last shown, so one is told once: on the open line, the newest invite that is not [seen] is news. */
class InviteSeen {
    var seen: String = ""; private set
    /** The invite to tell about now, or null; the first answer after start only counts when it is newer than [startedAt] (no old ones at every start). */
    @Synchronized fun news(list: List<Invite>, startedAt: Long): Invite? {
        val top = list.firstOrNull() ?: run { seen = ""; return null }
        if (top.id == seen) return null
        seen = top.id
        return top.takeIf { it.at >= startedAt - 12 * 3_600_000L }
    }
}
