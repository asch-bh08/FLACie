package com.ipodemu.library

/**
 * Which playlists Jellyfin does not have as they are here (25 Dec, 1y5): kept per list, as the web's StillToGo. One sync-wide
 * "not sent" put "nobody sees this change yet" on every playlist's sheet, also on an unchanged private one, when another list or the profile failed.
 */
object ListsLate {
    /** A playlist as it was tried: what of it goes to Jellyfin, and when it was last changed. */
    class Tried(val id: String, val stamp: String, val mtime: Long)

    fun stamp(name: String, paths: List<String>, pub: Boolean, with: List<String>): String =
        listOf(name, pub.toString(), with.sorted().joinToString(","), paths.joinToString("\n")).joinToString("\u0000")

    /**
     * Those still to go after a try: its requests did not go through ([failed]) and it is not what Jellyfin last had right ([carried], kept up here).
     * After a restart nothing is known to be carried: then one that was late [before], or changed since the last sync ([syncedAt]).
     */
    fun after(tried: List<Tried>, failed: Set<String>, carried: MutableMap<String, String>, before: Set<String>, syncedAt: Long): Set<String> {
        val late = HashSet<String>()
        for (t in tried) {
            if (t.id !in failed) { carried[t.id] = t.stamp; continue }
            val had = carried[t.id]
            val changed = if (had != null) had != t.stamp else t.id in before || t.mtime > syncedAt
            if (changed) { late += t.id; carried.remove(t.id) }
        }
        return late
    }

    /** The line under Make public. Without a Jellyfin sign-in nobody sees anything, whatever the switch says. */
    fun publicWords(pub: Boolean, signedIn: Boolean, notYet: Boolean): String = when {
        !pub -> "Only you, and the people below"
        !signedIn -> "For everyone on this server, once you sign in to Jellyfin"
        notYet -> "For everyone on this server, once Jellyfin has taken it"
        else -> "Everyone on this server can see it"
    }
}
