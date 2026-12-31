package com.ipodemu.library

/**
 * The DJ's playlist steps (F9) on the phone's own playlists, by name. They go through [UserData] like a tap on the screen, so they reach the account and
 * FLACie Web the same way. A name is matched ignoring case; a playlist that is missing is made when songs are added to it.
 */
class DjPlaylistEdits(private val ud: UserData) {
    private fun find(name: String): UserPlaylist? = SharedWithYou.editable(ud.playlists).firstOrNull { it.name.trim().equals(name.trim(), ignoreCase = true) }

    private fun findOrMake(name: String): UserPlaylist = find(name) ?: ud.createPlaylist(name)

    /** Puts [paths] at the end of [name] (made if missing), skipping ones already in it. */
    fun add(name: String, paths: List<String>) {
        if (name.isBlank()) return
        val p = findOrMake(name)
        ud.addToPlaylist(p.id, paths)
    }

    /** Takes [paths] out of [name]; nothing happens when there is no such playlist. */
    fun remove(name: String, paths: List<String>) {
        val p = find(name) ?: return
        for (path in paths) ud.removeFromPlaylist(p.id, path)
    }

    /** Makes [name] with [paths], or fills the one of that name. */
    fun create(name: String, paths: List<String>) = add(name, paths)

    /** Renames [name] to [to]; nothing happens when there is no such playlist or no new name. */
    fun rename(name: String, to: String) {
        if (to.isBlank()) return
        find(name)?.let { ud.rename(it.id, to) }
    }

    /** A playlist as it was: its name and songs. */
    data class Was(val name: String, val paths: List<String>)
    /** The playlists that can be changed here, by id. */
    fun now(): Map<String, Was> = SharedWithYou.editable(ud.playlists).associate { it.id to Was(it.name, it.paths.toList()) }

    /** Undo (4q8, as the web's PlayerUndo): what the DJ changed between [before] and [after] is put back, unless it was changed again since. What was done, in words. */
    fun putBack(before: Map<String, Was>, after: Map<String, Was>): List<String> {
        val said = ArrayList<String>(); val on = now()
        for (id in before.keys + after.keys) {
            val was = before[id]; val left = after[id]
            if (was == left) continue
            if (left != null && on[id] != left) { said += "${left.name} was changed since, so I left it."; continue }
            if (was == null) { ud.deletePlaylist(id); said += "${left!!.name} is gone again." }
            else if (left == null) {
                if (find(was.name) != null) continue
                ud.setPaths(ud.createPlaylist(was.name).id, was.paths); said += "${was.name} is back."
            } else {
                if (was.name != left.name) ud.rename(id, was.name)
                if (was.paths != left.paths) ud.setPaths(id, was.paths)
                said += "${was.name} is how it was."
            }
        }
        return said
    }
}
