package com.ipodemu.library

/** One of the account's Jellyfin playlists: its id, name and songs (path to title + artist). */
typealias ServerList = Triple<String, String, List<Pair<String, Pair<String, String>>>>

/**
 * The playlist side of the account sync, kept pure so it can be tested without Android: how the server's own Jellyfin playlists fold into the
 * phone's, and when a playlist deleted here is really gone from the server.
 */
object PlaylistMerge {

    /**
     * The account's own Jellyfin playlists (see AccountSync.pullJellyfinPlaylists): new ones are added, ones deleted on the server go unless edited
     * here since [syncedAt]. [deletedIds] / [deletedJf] are the playlists deleted here (by the app's id, and by their Jellyfin id): one still on the
     * server because its delete has not gone through yet is not brought back. [unread]: listed by the server, but its songs could not be read now: it stays as it is
     * (one refused question took a playlist off the phone, and with it the songs Jellyfin does not have; 2d1, 25 Dec).
     */
    fun fromJellyfin(playlists: MutableList<UserPlaylist>, server: List<ServerList>, syncedAt: Long, deletedIds: Set<String>, deletedJf: Set<String>,
                     meta: MutableMap<String, Pair<String, String>>, theirs: Set<String> = emptySet(), toMe: Set<String> = emptySet(),
                     sharing: Map<String, Pair<Boolean, List<String>>> = emptyMap(), unread: Set<String> = emptySet()) {
        // one the account has under its own id too: FLACie Web made its Jellyfin copy while this phone was reading (2d1, 25 Dec)
        playlists.removeAll { p -> p.id == "jf${p.jfId}" && playlists.any { it !== p && it.jfId == p.jfId } }
        val ids = server.mapTo(HashSet(unread)) { it.first }
        playlists.removeAll { it.jfId != null && it.jfId !in ids && it.mtime <= syncedAt }
        for ((jf, name, tracks) in server) {
            if (isDeleted(jf, deletedIds, deletedJf)) continue
            tracks.forEach { (p, ta) -> if (ta.first.isNotEmpty() && p !in meta) meta[p] = ta }
            val paths = tracks.mapTo(ArrayList()) { it.first }
            val mine = playlists.firstOrNull { it.jfId == jf }
            // FLACie Web's fresh copy of one that is here without its Jellyfin id yet: the push takes it up. Listed as another playlist its id was taken, and a second copy was made (2d1, 25 Dec)
            if (mine == null && jf !in theirs && playlists.any { it.jfId == null && !it.theirs && it.name == name && holds(it.paths, tracks, meta) }) continue
            // someone else's (shared with you, or public): played here, never changed on the server (1y5 gap, 18 Dec)
            mine?.theirs = jf in theirs
            // and of those, the ones shared with you by name rather than public (3d2, 19-20 Dec): only they stay apart under "Shared with you"
            mine?.toMe = jf in theirs && jf in toMe
            if (mine == null) playlists.add(UserPlaylist("jf$jf", name, paths, syncedAt.coerceAtLeast(1), jf,
                // who may see it as Jellyfin has it: taken for public, a private one made in Jellyfin was opened to everyone by the next sync (25 Dec)
                pub = sharing[jf]?.first ?: true, with = sharing[jf]?.second ?: emptyList(), theirs = jf in theirs, toMe = jf in theirs && jf in toMe))
            // somebody else's is as they have it now: their new songs and its new name never came to this phone (2d1, 25 Dec)
            else if (mine.theirs) { if (mine.name != name) mine.name = name; if (mine.paths != paths) { mine.paths.clear(); mine.paths.addAll(paths) } }
            // the account profile is the master copy of a playlist it already holds (FLACie Web edits it without touching the Jellyfin playlist, which the next push brings up to date); the server only fills one that is empty here
            // (not one emptied or renamed here since: that is still to be sent)
            else if (mine.paths.isEmpty() && mine.mtime <= syncedAt) { mine.name = name; mine.paths.addAll(paths) }
        }
    }

    /** Every song of the Jellyfin playlist [there] is in [paths]: by its Jellyfin id, or by title and artist (one played from the music drive). */
    private fun holds(paths: List<String>, there: List<Pair<String, Pair<String, String>>>, meta: Map<String, Pair<String, String>>): Boolean {
        fun id(p: String) = jfSong.find(p)?.groupValues?.get(1)?.let { plainId(it) } ?: p
        fun words(m: Pair<String, String>) = (m.first + "\t" + m.second).lowercase()
        val ids = paths.mapTo(HashSet()) { id(it) }; val names = paths.mapNotNullTo(HashSet()) { p -> meta[p]?.takeIf { it.first.isNotEmpty() }?.let { words(it) } }
        return there.all { (p, ta) -> id(p) in ids || ta.first.isNotEmpty() && words(ta) in names }
    }

    /**
     * Was the Jellyfin playlist [a] made before [b]? Two that look for a copy at the same moment both find none and both make one; the one who made the later one always sees the
     * earlier, takes that up and deletes its own. Not said when Jellyfin gives no time: then nothing is deleted. The web's rule (PlaylistOwner.MadeBefore).
     */
    fun madeBefore(a: String, aId: String, b: String, bId: String): Boolean {
        // (Jellyfin leaves the zeros at the end of the fraction out)
        fun at(s: String) = s.removeSuffix("Z").split('.').let { it[0] + "." + it.getOrElse(1) { "" }.padEnd(7, '0') }
        if (a.isBlank() || b.isBlank()) return false
        return at(a) < at(b) || at(a) == at(b) && plainId(aId) < plainId(bId)
    }

    /**
     * The Jellyfin song id a playlist entry is mirrored as: the one in its stream path while Jellyfin still has it, else the song found again by its title
     * and artist ([byTitle]). A song swapped for a Hi-Res copy has a new id; sending the old one dropped it from the playlist (6 Nov). Null: not on Jellyfin.
     */
    fun mirrorId(path: String, isLive: (String) -> Boolean, byTitle: () -> String?): String? {
        val id = jfSong.find(path)?.groupValues?.get(1)
        if (id != null && isLive(id)) return id
        return byTitle()
    }

    /**
     * Is this Jellyfin playlist the account's own? Jellyfin (10.9+) never names a playlist's owner, but GET /Playlists/{id}/Users/{you} answers
     * CanEdit for the owner, and a person it is shared with is in GET /Playlists/{id}'s Shares. A Jellyfin that can't say (before 10.9: no
     * /Playlists/{id}) is taken as before: yours.
     */
    fun ownedByMe(playlistCode: Int, playlistJson: String, userCode: Int, userJson: String, me: String): Boolean {
        if (playlistCode !in 200..299) return true
        fun norm(id: String) = id.replace("-", "").lowercase()
        val shares = try { org.json.JSONObject(playlistJson).optJSONArray("Shares") } catch (_: Exception) { null }
        if (shares != null) for (i in 0 until shares.length()) if (norm(shares.optJSONObject(i)?.optString("UserId").orEmpty()) == norm(me)) return false
        if (userCode !in 200..299) return false
        return try { org.json.JSONObject(userJson).optBoolean("CanEdit", false) } catch (_: Exception) { false }
    }

    /**
     * Someone else's playlist shared with you by name, not open to everyone (owner, 19-20 Dec, 3d2: "…"): you are in GET /Playlists/{id}'s Shares and its OpenAccess is off. A public one is listed with yours.
     */
    fun sharedToMe(playlistCode: Int, playlistJson: String, me: String): Boolean {
        if (playlistCode !in 200..299) return false
        fun norm(id: String) = id.replace("-", "").lowercase()
        val o = try { org.json.JSONObject(playlistJson) } catch (_: Exception) { return false }
        if (o.optBoolean("OpenAccess", false)) return false
        val shares = o.optJSONArray("Shares") ?: return false
        for (i in 0 until shares.length()) if (norm(shares.optJSONObject(i)?.optString("UserId").orEmpty()) == norm(me)) return true
        return false
    }

    /** Who may see a Jellyfin playlist (GET /Playlists/{id}): open to everyone, and the people it is shared with. Null when this Jellyfin can't say (before 10.9). */
    fun sharingOf(playlistCode: Int, playlistJson: String): Pair<Boolean, List<String>>? {
        if (playlistCode !in 200..299) return null
        val o = try { org.json.JSONObject(playlistJson) } catch (_: Exception) { return null }
        val shares = o.optJSONArray("Shares")
        return o.optBoolean("OpenAccess", false) to List(shares?.length() ?: 0) { shares!!.optJSONObject(it)?.optString("UserId").orEmpty() }.filter { it.isNotEmpty() }
    }

    /** What the Share sheet says when [away] of [all] songs are not on Jellyfin; null when they all are. The same words as the web's. */
    fun missingWords(away: Int, all: Int): String? = if (away <= 0) null else
        (if (away == 1) "1 song is" else if (away == all) "These songs are" else "$away songs are") + " not on Jellyfin, so other people don't get " + (if (away == 1) "it" else "them") + "."

    /** A playlist as Jellyfin keeps it: its name, its songs in their order, whether everybody sees it, and who else does (plain ids). */
    data class Copy(val name: String, val ids: List<String>, val pub: Boolean, val with: Set<String>)

    fun plainId(id: String) = id.replace("-", "").lowercase()

    /** Who was allowed to change a playlist in Jellyfin itself (GET /Playlists/{id}): sharing it from here must not take that away. */
    fun editorsOf(playlistCode: Int, playlistJson: String): Set<String> {
        if (playlistCode !in 200..299) return emptySet()
        val shares = try { org.json.JSONObject(playlistJson).optJSONArray("Shares") } catch (_: Exception) { null } ?: return emptySet()
        return (0 until shares.length()).mapNotNull { shares.optJSONObject(it) }.filter { it.optBoolean("CanEdit", false) }.map { plainId(it.optString("UserId")) }.toSet()
    }

    /**
     * May a Jellyfin playlist of the same name be taken as this playlist's copy (FLACie Web made it a moment ago)? Only the account's own, and only when its songs are all in this
     * one: another playlist that happens to have the name keeps its own. The web's rule; without it a first sign-in made two of each (2d1, 25 Dec).
     */
    fun isCopyOf(ids: Collection<String>, playlistCode: Int, playlistJson: String, userCode: Int, userJson: String, me: String): Boolean {
        if (playlistCode !in 200..299 || !ownedByMe(playlistCode, playlistJson, userCode, userJson, me)) return false
        val there = try { org.json.JSONObject(playlistJson).optJSONArray("ItemIds") } catch (_: Exception) { null } ?: return false
        val want = ids.map { plainId(it) }.toSet()
        return (0 until there.length()).all { plainId(there.optString(it)) in want }
    }

    /** Whether a playlist without a Jellyfin copy gets one now: with songs always; without, once somebody else is to see it and the songs are known ([known]). */
    fun makesCopy(songs: Int, known: Boolean, pub: Boolean, people: Int) = songs > 0 || known && (pub || people > 0)

    /** The profile as it is sent, with the Jellyfin ids its playlists have just been given: without them FLACie Web did not know of the copies and could make them again (2d1, 25 Dec). */
    fun withNewIds(profile: org.json.JSONObject, jfIds: Map<String, String?>) {
        val lists = profile.optJSONArray("playlists") ?: return
        for (i in 0 until lists.length()) lists.optJSONObject(i)?.let { o -> if (o.isNull("jf")) jfIds[o.optString("id")]?.let { o.put("jf", it) } }
    }

    /** A Jellyfin playlist deleted on this phone (or on another device, by the id it had there). */
    fun isDeleted(jfId: String, deletedIds: Set<String>, deletedJf: Set<String>) = jfId in deletedJf || "jf$jfId" in deletedIds

    /** The answer to the delete of a Jellyfin playlist that means it is gone: done, or already not there (404). Anything else (offline, refused) is tried again. */
    fun goneOnServer(code: Int) = code in 200..299 || code == 404

    /**
     * Deletes the Jellyfin copies of playlists deleted here: [delete] sends one and returns the HTTP code (throws when offline). Returns the ids still to
     * delete; each stays a tombstone until the server says it is gone.
     */
    suspend fun sendDeletes(tombstones: Collection<String>, delete: suspend (String) -> Int): Set<String> {
        val left = LinkedHashSet<String>()
        for (dead in tombstones) {
            val gone = try { goneOnServer(delete(dead)) } catch (e: kotlinx.coroutines.CancellationException) { throw e } catch (_: Exception) { false }
            if (!gone) left += dead
        }
        return left
    }

    /** How many deleted playlists are kept in the backup file (newest first). */
    const val BACKUPS = 20
    private val jfSong = Regex("/Audio/([0-9a-fA-F]{32})/")

    /**
     * The backup file with one more deleted playlist in front (name, its Jellyfin id, when, and its songs: path plus the Jellyfin song id when it has one),
     * the last [BACKUPS] kept, so a playlist deleted by mistake (or by a sync) can be put back by hand later. [old] is the file's text, or null.
     */
    fun withBackup(old: String?, id: String, name: String, jfId: String?, paths: List<String>, at: Long): String {
        val arr = try { org.json.JSONArray(old ?: "[]") } catch (_: Exception) { org.json.JSONArray() }
        val out = org.json.JSONArray().put(org.json.JSONObject().put("id", id).put("n", name).put("jf", jfId ?: "").put("w", at)
            .put("songs", org.json.JSONArray().also { a -> paths.forEach { p -> a.put(org.json.JSONObject().put("p", p).put("id", jfSong.find(p)?.groupValues?.get(1) ?: "")) } }))
        for (i in 0 until minOf(arr.length(), BACKUPS - 1)) out.put(arr.get(i))
        return out.toString()
    }

    /** A playlist another device deleted (its id in the profile's "deleted"): its Jellyfin copy goes too, so the server's list can't bring it back. */
    fun jellyfinIdOfDeleted(id: String, local: UserPlaylist?): String? = local?.jfId ?: id.removePrefix("jf").takeIf { id.startsWith("jf") && it.isNotEmpty() }
}
