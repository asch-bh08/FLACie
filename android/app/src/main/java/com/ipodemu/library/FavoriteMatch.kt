package com.ipodemu.library

/** Which stored favourite a song on this phone stands for: its own path, or a favourite kept under another device's path (the web, another
 * phone) whose title and artist ([UserData.meta]) are the same song. The Favourites list already matched them this way; the heart did not. */
object FavoriteMatch {
    fun storedFor(path: String, key: String, favorites: Collection<String>, meta: Map<String, Pair<String, String>>): String? {
        if (path in favorites) return path
        return favorites.firstOrNull { p -> meta[p]?.let { (t, a) -> t.isNotEmpty() && matchKey(t, a) == key } == true }
    }

    /** The paths under which [songs] has the liked songs: the like's own path where it is one of them, else the same song by title and artist. */
    fun inLibrary(favorites: Collection<String>, meta: Map<String, Pair<String, String>>, songs: List<Track>): Set<String> {
        if (favorites.isEmpty()) return emptySet()
        val here = songs.mapTo(HashSet(songs.size * 2)) { it.path }
        val wanted = favorites.filter { it !in here }.mapNotNullTo(HashSet()) { p -> meta[p]?.takeIf { it.first.isNotEmpty() }?.let { (t, a) -> matchKey(t, a) } }
        val out = favorites.filterTo(LinkedHashSet()) { it in here }
        if (wanted.isNotEmpty()) for (t in songs) if (wanted.remove(t.matchKey)) out.add(t.path)
        return out
    }
}
