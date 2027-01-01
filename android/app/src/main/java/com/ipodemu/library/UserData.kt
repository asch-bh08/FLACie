package com.ipodemu.library

import android.content.Context
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.setValue
import org.json.JSONArray
import org.json.JSONObject
import java.io.File

/** How long a removal from a playlist page can be undone: a little longer than the Undo message stays on screen. */
const val UNDO_MS = 6_500L

/** Where a pending removal really is now: the recorded [index] if it still holds [path], else the first copy of it, else -1. */
fun removalIndex(paths: List<String>, index: Int, path: String): Int = if (paths.getOrNull(index) == path) index else paths.indexOf(path)

/** [mtime] = last edit (newest wins when two devices' copies are merged); [jfId] = the mirrored Jellyfin playlist. */
/** [pub]: open to everyone on the server, [with]: the Jellyfin user ids it is shared with (owner, 17 Dec, 1y5/2d1); playlists from before are public. */
class UserPlaylist(val id: String, var name: String, val paths: MutableList<String>, var mtime: Long = System.currentTimeMillis(), var jfId: String? = null,
                   var pub: Boolean = true, var with: List<String> = emptyList(),
                   /** someone else's playlist from Jellyfin (shared with you, or public): played here, never changed or deleted on the server */
                   var theirs: Boolean = false,
                   /** someone else's playlist shared with you by name (not public): listed apart under "Shared with you" with a "Shared" tag (3d2, 19-20 Dec) */
                   var toMe: Boolean = false)

/** Favourites, hand-made playlists and play history. Persisted as JSON; [rev] lets Compose observe changes. */
class UserData(dir: File) {
    constructor(ctx: Context) : this(ctx.filesDir)
    companion object { const val PLAY_LOG_MAX = 3000 }
    /** The file as it was last checked, so it is read into an object once and not twice when the app opens (4k3, 14,000 songs). */
    @Volatile private var checked: Pair<String, JSONObject>? = null
    private val kept = KeptText(File(dir, "userdata.json"), { checked = it to JSONObject(it); true })
    /** The playlists as the account held them when it was last read or saved ([PlaylistSync]). */
    val held = PlaylistSync.Held(File(dir, "account-lists.json"))
    val favorites = LinkedHashSet<String>()
    /** When each favourite was made (ms), and the favourites taken away with when: other devices follow by the latest change (FavoriteSync). */
    val favAt = HashMap<String, Long>()
    /** The liked songs, the newest like first (4u4), as on the web; one without a time comes last. */
    fun favouritesNewestFirst(): List<String> = favorites.toList().let { l -> FavoriteSync.newestFirst(l, favAt.toMap(), l.associateWith { meta[it] ?: ("" to "") }) }
    /** The liked songs as [songs] has them: a like is the song's, not one file's, so one given to another copy counts too (4u4). */
    fun favouritesIn(songs: List<Track>): Set<String> = FavoriteMatch.inLibrary(favorites.toList(), meta, songs)
    val favGone = ArrayList<FavoriteSync.Fav>()
    val playlists = ArrayList<UserPlaylist>()
    val recents = ArrayList<String>() // newest first
    /** When each recent song was last started (ms): the history shared with FLACie Web merges by it (HistorySync). */
    val recentAt = HashMap<String, Long>()
    /** Finished downloads, newest first: what was asked for and, for a Soulseek file, the path it plays from. */
    val downloads = ArrayList<DownloadEntry>()
    /** How many times each track has been started; feeds the recommendations. */
    val plays = HashMap<String, Int>()
    /** Every finished play with how much was heard (newest last, the last [PLAY_LOG_MAX] kept): Home's "Frequently played" counts real plays from it. */
    val playLog = ArrayList<PlayRecord>()
    /** Title + artist for paths that came from another device's playlists/favourites, so they can be matched to this
     * device's copy of the same song (see Library.resolve). */
    val meta = HashMap<String, Pair<String, String>>()
    /** Ids of playlists deleted here, so a sync doesn't bring them back; and their Jellyfin copies still to delete. */
    val deletedPlaylists = LinkedHashSet<String>()
    val deletedPlaylistJf = java.util.Collections.synchronizedSet(LinkedHashSet<String>())
    /** Called after a change worth syncing to the account (not play counts/history). */
    var onChanged: (() -> Unit)? = null

    var rev by mutableIntStateOf(0)
        private set

    /** As [rev], without what only listening changes (play counts, the history): a playlist's or the liked songs' page is worked out again by it, not at every
     *  song that starts (4l1). */
    var listsRev by mutableIntStateOf(0)
        private set

    /** Star ratings (see [RatingStore]); [onRated] lets the app write a rating to Jellyfin. Made before load() runs: declared below it, it was
     * still null there, load() gave up at its first line, and nothing saved came back at a restart (13 to 25 Oct). */
    val ratings = RatingStore()

    /** The likes by title and artist ([LikeIndex]); above load(), which may already ask. */
    private val likes = LikeIndex()

    init { load() }

    fun isFavorite(path: String) = path in favorites

    var onRated: ((Track, Int) -> Unit)? = null
    fun rating(t: Track): Int { @Suppress("UNUSED_EXPRESSION") rev; return ratings.get(t) }
    fun setRating(t: Track, stars: Int) { ratings.set(t, stars); changed(); onRated?.invoke(t, RatingStore.clamp(stars)) }
    fun mergeRatings(incoming: List<RatingEntry>) { if (ratings.merge(incoming)) changed(sync = false) }

    private val favStates = HashMap<String, androidx.compose.runtime.MutableState<Boolean>>()
    /** Per-track observable flag: toggling one favourite recomposes only that row, not every row. */
    fun favState(path: String): androidx.compose.runtime.State<Boolean> = favStates.getOrPut(path) { androidx.compose.runtime.mutableStateOf(path in favorites) }

    /** The same for a song: also on when it was made a favourite on another device (kept under that device's path, see [FavoriteMatch]). */
    fun favState(t: Track): androidx.compose.runtime.State<Boolean> {
        trackKeys[t.path] = t.matchKey
        return favStates.getOrPut(t.path) { androidx.compose.runtime.mutableStateOf(storedFavorite(t) != null) }
    }
    private val trackKeys = HashMap<String, String>()
    fun isFavorite(t: Track) = storedFavorite(t) != null
    private fun storedFavorite(t: Track) = likes.storedFor(t.path, t.matchKey, favorites, meta)
    /** A song's heart: takes away the favourite it stands for (whichever device's path it is kept under), else adds this one. */
    /** Says what a heart did (set by the app: the same words as FLACie Web, owner, 26 Nov). */
    var say: ((String, () -> Unit) -> Unit)? = null
    fun toggleFavorite(t: Track) {
        flipFavoriteQuietly(t)
        // with Undo, as the web's toast: the same heart again puts it back
        say?.invoke(if (isFavorite(t)) "Added “${t.title}” to liked songs" else "Removed “${t.title}” from liked songs") { toggleFavorite(storedFavorite(t) ?: t.path) }
    }
    /** The heart turned over without a message (a whole list at once, by the DJ). */
    fun flipFavoriteQuietly(t: Track) {
        // its name kept with it, so the library's copy that arrives later (another path) has the heart too: a song hearted from search before
        // it is saved (owner, 13 Dec, 1d3: every row has every option)
        if (storedFavorite(t) == null && t.title.isNotEmpty() && t.path !in meta) meta[t.path] = t.title to t.artist
        toggleFavorite(storedFavorite(t) ?: t.path)
    }
    /** Every heart on screen follows a change, including songs matched to another device's favourite by title and artist. */
    private fun refreshFavStates() {
        likes.changed()
        for ((p, s) in favStates) s.value = likes.storedFor(p, trackKeys[p] ?: "", favorites, meta) != null
    }

    /** A heart or a playlist change, for the listening log: the kind, the song's path and the playlist's id. */
    var onListen: ((Int, String, String?) -> Unit)? = null
    private fun listened(kind: Int, path: String, playlist: String?) { try { onListen?.invoke(kind, path, playlist) } catch (_: Exception) { } }

    /** Called after a favourite is added or removed (the offline library follows it). */
    var onFavoritesChanged: (() -> Unit)? = null

    fun toggleFavorite(path: String) {
        // a like is later than its last removal and the other way round, also when another device's clock runs ahead: or the merge takes the press back (as on the web, 28 Dec)
        val clock = System.currentTimeMillis(); val m = meta[path]
        if (favorites.remove(path)) {
            val now = maxOf(clock, (favAt.remove(path) ?: 0L) + 1)
            favGone.add(0, FavoriteSync.Fav(path, m?.first ?: "", m?.second ?: "", now))
            while (favGone.size > FavoriteSync.KEEP_REMOVALS) favGone.removeAt(favGone.size - 1)
        } else {
            val gone = favGone.filter { it.p == path || m != null && m.first.isNotEmpty() && it.t == m.first && it.a == m.second }.maxOfOrNull { it.w } ?: 0L
            // (and later than the like just before it, so two of one moment keep their order)
            val last = favAt.values.filter { it < clock + 1_000 }.maxOrNull() ?: 0L
            favorites.add(path); favAt[path] = maxOf(clock, gone + 1, last + 1)
        }
        listened(if (path in favorites) ListenKind.HEART else ListenKind.UNHEART, path, null)
        refreshFavStates()
        changed()
        onFavoritesChanged?.invoke()
    }

    fun recordDownload(e: DownloadEntry) {
        downloads.removeAll { it.title.equals(e.title, true) && it.artist.equals(e.artist, true) }
        downloads.add(0, e)
        if (e.path.isNotEmpty() && e.path !in meta) meta[e.path] = e.title to e.artist
        while (downloads.size > 200) downloads.removeAt(downloads.lastIndex)
        changed(sync = false)
    }

    fun recordPlay(path: String) {
        plays[path] = (plays[path] ?: 0) + 1
        recents.remove(path); recents.add(0, path); recentAt[path] = System.currentTimeMillis()
        while (recents.size > 120) recents.removeAt(recents.lastIndex)
        changed(sync = false, heard = true)
    }

    /** A play is over: [heard] and [length] in seconds, for PlayCounts. */
    fun recordHeard(key: String, heard: Double, length: Double, at: Long = System.currentTimeMillis()) {
        synchronized(playLog) { playLog.add(PlayRecord(key, heard, length, at)); if (playLog.size > PLAY_LOG_MAX) playLog.subList(0, playLog.size - PLAY_LOG_MAX).clear() }
        changed(sync = false, heard = true)
    }

    fun createPlaylist(name: String, first: String? = null): UserPlaylist {
        // new playlists are the person's own until they share them (owner, 17 Dec, 1y5)
        // named by the moment, and the next one free: two made in the same millisecond had one id between them, and showed each other's songs (25 Dec)
        var at = System.currentTimeMillis(); while (playlists.any { it.id == "u" + at.toString(36) }) at++
        val p = UserPlaylist("u" + at.toString(36), name.trim().ifEmpty { "New Playlist" }, ArrayList(), pub = false)
        if (first != null) p.paths.add(first)
        playlists.add(p); changed(); return p
    }

    /** The playlist [id] when it is this person's to change. Somebody else's is not: a change to it stayed on this account alone, while the shelf says only they can change it (2d1, 25 Dec). */
    private fun own(id: String): UserPlaylist? = playlists.firstOrNull { it.id == id && !it.theirs }

    fun addToPlaylist(id: String, path: String) = addToPlaylist(id, listOf(path))
    /** Several songs, as one change: the ones already in it are left where they are (4l1: every song was a change of its own, looked for in the whole list). */
    fun addToPlaylist(id: String, paths: List<String>) {
        if (paths.isEmpty()) return
        own(id)?.let { val have = it.paths.toHashSet(); for (path in paths) if (have.add(path)) { it.paths.add(path); listened(ListenKind.PLAYLIST_ADD, path, it.jfId ?: it.id) }; it.mtime = System.currentTimeMillis(); changed() }
    }

    /** A song taken out of a playlist page that is not gone yet: it stays pending for [UNDO_MS] so Undo brings it back untouched, then the removal is applied. */
    class PendingRemoval(val playlistId: String, val path: String, val index: Int)
    var pending by androidx.compose.runtime.mutableStateOf<PendingRemoval?>(null)
        private set
    private val pendingHandler by lazy { android.os.Handler(android.os.Looper.getMainLooper()) }

    /** Starts a removal that Undo can cancel (see [PendingRemoval]); a removal already pending is applied first. Returns the song, or null. */
    fun removeLater(id: String, index: Int): String? {
        commitPending()
        val path = own(id)?.paths?.getOrNull(index) ?: return null
        val pr = PendingRemoval(id, path, index)
        pending = pr; rev++; listsRev++
        pendingHandler.postDelayed({ if (pending === pr) commitPending() }, UNDO_MS)
        return path
    }
    /** Undo: the song was never taken out. */
    fun cancelRemoval() { if (pending != null) { pending = null; rev++; listsRev++ } }
    /** Applies the pending removal now (the time is up, or another edit is about to happen). */
    fun commitPending() {
        val pr = pending ?: return
        pending = null
        playlists.firstOrNull { it.id == pr.playlistId }?.let { p ->
            val i = removalIndex(p.paths, pr.index, pr.path)
            if (i >= 0) { p.paths.removeAt(i); p.mtime = System.currentTimeMillis(); changed() } else { rev++; listsRev++ }
        }
    }
    /** The songs of a playlist as the page shows them: the one with a pending removal is already out of sight. */
    fun visiblePaths(id: String): List<String> {
        val p = playlists.firstOrNull { it.id == id } ?: return emptyList()
        val pr = pending?.takeIf { it.playlistId == id } ?: return p.paths.toList()
        val i = removalIndex(p.paths, pr.index, pr.path)
        return if (i < 0) p.paths.toList() else p.paths.filterIndexed { n, _ -> n != i }
    }

    /** Takes the song at [index] out (the Undo puts it back with [insertAt]). */
    fun removeAt(id: String, index: Int): String? = own(id)?.let { p ->
        commitPending()
        if (index !in p.paths.indices) null else p.paths.removeAt(index).also { p.mtime = System.currentTimeMillis(); changed() }
    }

    fun insertAt(id: String, index: Int, path: String) {
        commitPending()
        own(id)?.let { it.paths.add(index.coerceIn(0, it.paths.size), path); it.mtime = System.currentTimeMillis(); changed() }
    }

    /** Moves the song at [from] to [to] (up or down in the list). */
    fun move(id: String, from: Int, to: Int) {
        commitPending()
        own(id)?.let { p ->
            if (from !in p.paths.indices || to !in p.paths.indices || from == to) return
            p.paths.add(to, p.paths.removeAt(from)); p.mtime = System.currentTimeMillis(); changed()
        }
    }

    /** Drops later copies of a song already in the playlist ([keyOf] says what counts as the same song); returns how many went. */
    fun removeDuplicates(id: String, keyOf: (String) -> String): Int {
        commitPending()
        val p = own(id) ?: return 0
        val seen = HashSet<String>(); val keep = ArrayList<String>()
        for (path in p.paths) if (seen.add(keyOf(path))) keep.add(path)
        val removed = p.paths.size - keep.size
        if (removed > 0) { p.paths.clear(); p.paths.addAll(keep); p.mtime = System.currentTimeMillis(); changed() }
        return removed
    }

    /** The playlist's songs as given, in that order (the DJ's undo puts them back). */
    fun setPaths(id: String, paths: List<String>) {
        commitPending()
        own(id)?.let { it.paths.clear(); it.paths.addAll(paths); it.mtime = System.currentTimeMillis(); changed() }
    }

    fun removeFromPlaylist(id: String, path: String) {
        commitPending()
        own(id)?.let { if (it.paths.remove(path)) listened(ListenKind.PLAYLIST_REMOVE, path, it.jfId ?: it.id); it.mtime = System.currentTimeMillis(); changed() }
    }

    /** The last [PlaylistMerge.BACKUPS] deleted playlists (name and songs), so one can be recovered by hand (no screen for it yet). */
    private val backups = KeptText(File(dir, "playlist-backups.json"), { org.json.JSONArray(it); true })   // (it was written in place: the app stopped half way lost all of them, 4k3)
    private fun backUp(p: UserPlaylist) {
        val songs = p.paths.toList(); val at = System.currentTimeMillis()
        ioThread.execute { try { backups.write(PlaylistMerge.withBackup(backups.read(), p.id, p.name, p.jfId, songs, at)) } catch (_: Exception) { } }
    }

    fun deletePlaylist(id: String) {
        commitPending()
        playlists.firstOrNull { it.id == id }?.let { backUp(it) }
        // someone else's is only hidden here: its id stays a tombstone so the server's list doesn't bring it back, and no delete goes to Jellyfin
        playlists.firstOrNull { it.id == id }?.takeIf { !it.theirs }?.jfId?.let { deletedPlaylistJf.add(it) }
        playlists.removeAll { it.id == id }; deletedPlaylists.add(id); changed()
    }

    /** Make public (owner, 17 Dec, 2d1): everyone on the server, or back to the person's own. */
    fun setPublic(id: String, on: Boolean) { own(id)?.let { it.pub = on; it.mtime = System.currentTimeMillis() }; changed() }
    /** Shares a playlist with one person (their Jellyfin user id), or stops. */
    fun share(id: String, jfUserId: String, on: Boolean) {
        val p = own(id) ?: return
        if (on == (jfUserId in p.with)) return
        p.with = if (on) p.with + jfUserId else p.with - jfUserId; p.mtime = System.currentTimeMillis(); changed()
    }
    fun rename(id: String, name: String) { own(id)?.let { it.name = name.trim().ifEmpty { "Playlist" }; it.mtime = System.currentTimeMillis() }; changed() }

    /** Saves a change made by the sync itself (e.g. a new Jellyfin playlist id) without triggering another push. */
    fun touchedExternally() { android.os.Handler(android.os.Looper.getMainLooper()).post { changed(sync = false) } }

    /** Folds in the account's copy (see AccountSync): favourites union, playlists by id with the newest edit winning,
     * playlists deleted on another device removed here. Entries carry title + artist for cross-device matching. */
    /** Takes away every favourite (each recorded as removed, so other devices follow); the paths come back for Undo. */
    fun clearFavorites(): List<String> {
        val was = favouritesNewestFirst(); val now = System.currentTimeMillis()
        for (p in was) { val m = meta[p]; favGone.add(0, FavoriteSync.Fav(p, m?.first ?: "", m?.second ?: "", now)); favStates[p]?.value = false }
        while (favGone.size > FavoriteSync.KEEP_REMOVALS) favGone.removeAt(favGone.size - 1)
        favorites.clear(); favAt.clear(); likes.changed()
        changed(); onFavoritesChanged?.invoke()
        return was
    }

    /** Undo for [clearFavorites]: the same songs favourited again, in the same order. */
    fun restoreFavorites(paths: List<String>) {
        val now = System.currentTimeMillis()
        // (a moment each, so every device shows them in that order)
        paths.forEachIndexed { i, p -> favorites.add(p); favAt[p] = now + paths.size - i; favStates[p]?.value = true }
        likes.changed()
        changed(); onFavoritesChanged?.invoke()
    }

    /** The likes and removals as text, for the copy kept before they first meet Jellyfin's hearts (4u8). */
    fun likesAsText(): org.json.JSONObject {
        fun list(l: List<FavoriteSync.Fav>) = org.json.JSONArray().also { a -> l.forEach { a.put(org.json.JSONObject().put("p", it.p).put("t", it.t).put("a", it.a).put("w", it.w)) } }
        return org.json.JSONObject().put("favorites", list(favorites.map { p -> val m = meta[p]; FavoriteSync.Fav(p, m?.first ?: "", m?.second ?: "", favAt[p] ?: 0L) })).put("favgone", list(favGone.toList()))
    }
    /** Hearts given ([add]) and taken away ([remove]) in Jellyfin itself (4u8). True when the likes changed; the caller saves the account. */
    fun takeHearts(add: List<FavoriteSync.Fav>, remove: List<FavoriteSync.Fav>): Boolean {
        if (add.isEmpty() && remove.isEmpty()) return false
        for (f in remove) { favorites.remove(f.p); favAt.remove(f.p); favGone.add(0, f.copy(w = maxOf(System.currentTimeMillis(), f.w + 1))) }
        while (favGone.size > FavoriteSync.KEEP_REMOVALS) favGone.removeAt(favGone.size - 1)
        for (f in add) { if (f.t.isNotEmpty() && f.p !in meta) meta[f.p] = f.t to f.a; favorites.add(f.p); if (f.w > 0) favAt[f.p] = f.w }
        refreshFavStates(); changed(sync = false); onFavoritesChanged?.invoke()
        return true
    }

    /** [favs] and [gone]: the account's favourites and removals; [info] gives a local favourite's title and artist (from the library). */
    fun mergeRemote(favs: List<FavoriteSync.Fav>, gone: List<FavoriteSync.Fav>, lists: List<AccountSync.RemotePlaylist>, deleted: List<String>, info: (String) -> Pair<String, String> = { meta[it] ?: ("" to "") }) {
        fun note(p: String, t: String, a: String) { if (t.isNotEmpty() && p !in meta) meta[p] = t to a }
        favs.forEach { note(it.p, it.t, it.a) }
        // favourites: per song the latest of favouriting and removing wins, here and on the account (FavoriteSync)
        val local = favorites.map { p -> val (t, a) = info(p); FavoriteSync.Fav(p, t, a, favAt[p] ?: 0L) }
        val (keep, removed) = FavoriteSync.merge(local, favGone.toList(), favs, gone)
        val now = keep.mapTo(LinkedHashSet()) { it.p }
        for (p in favorites) if (p !in now) favStates[p]?.value = false
        for (p in now) if (p !in favorites) favStates[p]?.value = true
        favorites.clear(); favorites.addAll(now); refreshFavStates()
        favAt.clear(); keep.forEach { if (it.w > 0) favAt[it.p] = it.w }
        favGone.clear(); favGone.addAll(removed)
        // a playlist deleted on another device (FLACie Web only drops it from the profile): its Jellyfin copy is deleted from here, or the server's list would bring it back
        for (id in deleted) if (id !in deletedPlaylists) {
            playlists.firstOrNull { it.id == id }?.let { backUp(it) }
            PlaylistMerge.jellyfinIdOfDeleted(id, playlists.firstOrNull { it.id == id })?.takeIf { jf -> playlists.none { it.jfId == jf && it.theirs } }?.let { deletedPlaylistJf.add(it) }
            deletedPlaylists.add(id); playlists.removeAll { it.id == id }
        }
        for (r in lists) {
            if (r.id in deletedPlaylists) continue
            r.tracks.forEach { (p, t, a) -> note(p, t, a) }
            val mine = playlists.firstOrNull { it.id == r.id }
            if (mine == null) playlists.add(UserPlaylist(r.id, r.name, r.tracks.mapTo(ArrayList()) { it.first }, r.mtime, r.jfId, r.pub, r.with))
            else if (r.mtime == mine.mtime) { if (mine.jfId == null) mine.jfId = r.jfId }
            else {
                // changed here and on another device: both sides' songs count (PlaylistSync); nobody looks at the titles unless both did
                val was = held.get(r.id)?.takeIf { !mine.theirs && r.mtime != mine.mtime }
                val both = was != null && was.m != mine.mtime && was.m != r.mtime
                val to = PlaylistSync.merge(PlaylistSync.Copy(mine.name, mine.mtime, mine.pub, mine.with, if (both) mine.paths.map { p -> val (t, a) = info(p); PlaylistSync.Song(p, t, a) } else emptyList()), r.copy(), was)
                if (to != null) { mine.name = to.name; mine.paths.clear(); mine.paths.addAll(to.songs.map { it.p }); mine.mtime = to.m; mine.pub = to.pub; mine.with = to.with }
                if (to != null && r.mtime >= mine.mtime || mine.jfId == null) mine.jfId = r.jfId ?: mine.jfId
            }
        }
        changed(sync = false)
    }


    /** The account's own Jellyfin playlists (see AccountSync.pullJellyfinPlaylists): new ones are added, and ones not edited here
     * since the last sync take the server's name and tracks; ones deleted on the server go, unless edited here since. */
    /** A playlist deleted here whose Jellyfin copy is still to delete is never brought back by it (owner, 2 Nov: the TEST-* playlists kept returning). */
    fun mergeJellyfin(server: List<ServerList>, syncedAt: Long, theirs: Set<String> = emptySet(), toMe: Set<String> = emptySet(), sharing: Map<String, Pair<Boolean, List<String>>> = emptyMap(), unread: Set<String> = emptySet()) {
        PlaylistMerge.fromJellyfin(playlists, server, syncedAt, deletedPlaylists, synchronized(deletedPlaylistJf) { deletedPlaylistJf.toSet() }, meta, theirs, toMe, sharing, unread)
        changed(sync = false)
    }
    /**
     * Forgets everything that belongs to the person signed in (favourites, playlists, history, play counts, ratings, the download log): at sign-out, and
     * when a different account signs in on this device. It is all kept in that person's account and comes back when they sign in again; without this the
     * next person's sign-in merged it into their own account.
     */
    fun clearPersonal() {
        // the files go now, not with the save that follows: that one can fail or never come, and a file that could not be read would have been joined to the
        // emptied lists (4k3). What was on its way in or out belongs to the person before ([person]).
        person++; kept.discard()
        favorites.clear(); favAt.clear(); favGone.clear(); playlists.clear(); recents.clear(); recentAt.clear(); downloads.clear(); plays.clear(); synchronized(playLog) { playLog.clear() }; meta.clear()
        likes.forget(); deletedPlaylists.clear(); deletedPlaylistJf.clear(); ratings.load(null); held.clear()
        favStates.values.forEach { it.value = false }
        changed(sync = false)
    }

    /** The phone's plays, with titles and when, for merging with the account's history. A play from before times were kept counts as just older than the oldest timed one. */
    fun history(): List<HistorySync.Entry> {
        val oldest = recentAt.values.minOrNull() ?: 0L
        return recents.toList().mapIndexed { i, p -> val m = meta[p]; HistorySync.Entry(p, m?.first.orEmpty(), m?.second.orEmpty(), recentAt[p] ?: (oldest - 1 - i)) }
    }

    /** Recently Played becomes the merged history (newest first); the titles are kept so a song from the web resolves here. */
    fun setHistory(merged: List<HistorySync.Entry>) {
        recents.clear(); recentAt.clear()
        for (e in merged.take(120)) { recents.add(e.p); recentAt[e.p] = e.w; if (e.t.isNotEmpty() && e.p !in meta) meta[e.p] = e.t to e.a }
        changed(sync = false)
    }

    private fun changed(sync: Boolean = true, heard: Boolean = false) { rev++; if (!heard) listsRev++; save(); if (sync) onChanged?.invoke() }

    private fun load() {
        try {
            // could not be read at the start and now it can (4k3): taken in on the main thread, where everything here is changed, then saved together with
            // what was changed meanwhile
            kept.late = { text -> val whose = person; val join = { if (whose == person) { take(text, late = true); kept.adopted(); refreshFavStates(); changed() } }; main?.post(join) ?: join() }
            kept.read()?.let { take(it, late = false) }
            kept.older()?.let { take(it, late = true) }   // (moved aside in an earlier run because it could not be read)
        } catch (_: Exception) {}
    }

    /** What was saved, put into the empty lists at the start, or ([late]) joined to what is there: what was changed or taken away meanwhile stays so. */
    private fun take(saved: String, late: Boolean) {
        try {
            val o = checked?.takeIf { it.first === saved }?.second ?: JSONObject(saved)
            checked = null
            if (late) ratings.merge(ratings.parse(o.optJSONArray("ratings"))) else ratings.load(o.optJSONArray("ratings"))
            val goneNow = favGone.mapTo(HashSet()) { it.p }; val listsNow = playlists.mapTo(HashSet(deletedPlaylists)) { it.id }; val downNow = downloads.mapTo(HashSet()) { it.path to it.time }
            o.optJSONArray("fav")?.let { a -> for (i in 0 until a.length()) a.getString(i).let { if (it !in goneNow) favorites.add(it) } }
            o.optJSONObject("favat")?.let { m -> m.keys().forEach { k -> if (k !in goneNow) favAt[k] = maxOf(m.optLong(k), favAt[k] ?: 0L) } }
            o.optJSONArray("favgone")?.let { a -> for (i in 0 until a.length()) a.optJSONObject(i)?.let { g -> favGone.add(FavoriteSync.Fav(g.optString("p"), g.optString("t"), g.optString("a"), g.optLong("w"))) } }
            o.optJSONObject("plays")?.let { p -> p.keys().forEach { k -> plays[k] = p.optInt(k) + (plays[k] ?: 0) } }
            o.optJSONArray("playlog")?.let { a -> synchronized(playLog) { playLog.addAll(0, List(a.length()) { a.optJSONArray(it) }.filterNotNull().map { r -> PlayRecord(r.optString(0), r.optDouble(1), r.optDouble(2), r.optLong(3)) }) } }
            o.optJSONArray("recent")?.let { a -> val have = recents.toHashSet(); for (i in 0 until a.length()) a.getString(i).let { if (it !in have) recents.add(it) } }
            o.optJSONObject("recentat")?.let { m -> m.keys().forEach { k -> recentAt[k] = maxOf(m.optLong(k), recentAt[k] ?: 0L) } }
            o.optJSONArray("dl")?.let { a -> for (i in 0 until a.length()) a.getJSONObject(i).let { d -> if (d.optString("p") to d.optLong("w") !in downNow) downloads.add(DownloadEntry(d.optString("a"), d.optString("t"), d.optString("al"), d.optString("p"), d.optLong("w"), d.optString("s"))) } }
            o.optJSONObject("meta")?.let { m -> m.keys().forEach { k -> m.optJSONArray(k)?.let { v -> if (k !in meta) meta[k] = v.optString(0) to v.optString(1) } } }
            o.optJSONArray("deleted")?.let { a -> for (i in 0 until a.length()) deletedPlaylists.add(a.getString(i)) }
            o.optJSONArray("deljf")?.let { a -> for (i in 0 until a.length()) deletedPlaylistJf.add(a.getString(i)) }
            o.optJSONArray("lists")?.let { a ->
                for (i in 0 until a.length()) {
                    val p = a.getJSONObject(i)
                    if (p.getString("id") in listsNow) {
                        // the same playlist came in from the account meanwhile: the newer of the two stays, or songs added without a signal were lost
                        val here = playlists.firstOrNull { it.id == p.getString("id") }
                        if (here == null || here.mtime >= p.optLong("m", 0L)) continue
                        playlists.remove(here)
                    }
                    val paths = ArrayList<String>()
                    p.getJSONArray("p").let { pa -> for (j in 0 until pa.length()) paths.add(pa.getString(j)) }
                    playlists.add(UserPlaylist(p.getString("id"), p.getString("n"), paths, p.optLong("m", 0L), p.optString("jf").ifBlank { null },
                        p.optBoolean("pub", true), p.optJSONArray("with")?.let { w -> List(w.length()) { w.getString(it) } } ?: emptyList(), p.optBoolean("theirs", false), p.optBoolean("tome", false)))
                }
            }
        } catch (_: Exception) {}
    }

    // Saving used to serialise and write the whole file on the main thread at every track start (a visible hitch).
    // Now: snapshot the data here (cheap), write it on a background thread, and coalesce bursts of changes.
    private val ioThread = java.util.concurrent.Executors.newSingleThreadExecutor()
    // (null in a JVM unit test, where there is no main thread: the save then runs straight away)
    private val main by lazy { try { android.os.Handler(android.os.Looper.getMainLooper()) } catch (_: RuntimeException) { null } }
    private var savePending = false
    /** Counts the people signed in here one after another: what was started for one is dropped for the next. */
    @Volatile private var person = 0
    private fun save() {
        if (savePending) return
        savePending = true
        val write = Runnable {
            savePending = false
            val whose = person
            val text = try { copied() } catch (_: Exception) { return@Runnable }
            ioThread.execute { try { val t = text(); if (whose == person) kept.write(t) } catch (_: Exception) {} }
        }
        main?.postDelayed(write, 800) ?: write.run()
    }

    /** Everything here copied now, on the thread that changes it; the text is made of the copies when it is asked for, on the writer's thread (4l1: made on
     *  the main thread, it held up a frame at every song start and every heart, the longer the bigger the library). */
    private fun copied(): () -> String {
        val fav = favorites.toList(); val favatNow = favAt.toMap(); val gone = favGone.toList(); val rated = ratings.copied()
        val recent = recents.toList(); val recentatNow = recentAt.toMap(); val dl = downloads.toList(); val playsNow = plays.toMap()
        val log = synchronized(playLog) { playLog.toList() }; val names = meta.toMap()
        val lists = playlists.map { UserPlaylist(it.id, it.name, it.paths.toMutableList(), it.mtime, it.jfId, it.pub, it.with, it.theirs, it.toMe) }
        val deleted = deletedPlaylists.toList(); val deljf = synchronized(deletedPlaylistJf) { deletedPlaylistJf.toList() }
        return {
            JSONObject().also { o ->
                o.put("fav", JSONArray(fav))
                o.put("favat", JSONObject().also { m -> favatNow.forEach { (k, v) -> m.put(k, v) } })
                o.put("favgone", JSONArray().also { a -> gone.forEach { g -> a.put(JSONObject().put("p", g.p).put("t", g.t).put("a", g.a).put("w", g.w)) } })
                o.put("ratings", rated.toJson())
                o.put("recent", JSONArray(recent))
                o.put("recentat", JSONObject().also { m -> recentatNow.forEach { (k, v) -> m.put(k, v) } })
                o.put("dl", JSONArray().also { a -> dl.forEach { d -> a.put(JSONObject().put("a", d.artist).put("t", d.title).put("al", d.album).put("p", d.path).put("w", d.time).put("s", d.source)) } })
                o.put("plays", JSONObject().also { p -> playsNow.forEach { (k, v) -> p.put(k, v) } })
                o.put("playlog", JSONArray().also { a -> log.forEach { r -> a.put(JSONArray().put(r.key).put(r.heard).put(r.length).put(r.at)) } })
                o.put("lists", JSONArray().also { a -> lists.forEach { a.put(JSONObject().put("id", it.id).put("n", it.name).put("p", JSONArray(it.paths)).put("m", it.mtime).put("jf", it.jfId ?: "").put("pub", it.pub).put("with", JSONArray(it.with)).put("theirs", it.theirs).put("tome", it.toMe)) } })
                o.put("meta", JSONObject().also { m -> names.forEach { (k, v) -> m.put(k, JSONArray().put(v.first).put(v.second)) } })
                o.put("deleted", JSONArray(deleted))
                o.put("deljf", JSONArray(deljf))
            }.toString()
        }
    }

    // the likes' keys, worked out before the first list asks for a heart (on the writer's thread: the start waits for this class, not for them)
    init { val named = favorites.mapNotNull { p -> meta[p]?.let { p to it } }; if (named.isNotEmpty()) ioThread.execute { likes.warm(named) } }
}

/** One finished download (see UserData.downloads); [path] is empty for a Lidarr grab, which arrives through Jellyfin later. */
data class DownloadEntry(val artist: String, val title: String, val album: String, val path: String, val time: Long, val source: String)

/**
 * The Library and Playlists pages' two groups (owner, 18 Dec, 2g2: "…"). Yours: your own, then the public ones, all counted in
 * "All N" (owner, 19-20 Dec, 3d2: "…"). Shared with you: only those someone shared with you by name, each with a "Shared" tag on its cover.
 */
object SharedWithYou {
    class Groups(val mine: List<UserPlaylist>, val shared: List<UserPlaylist>)
    fun split(all: List<UserPlaylist>): Groups = all.partition { !(it.theirs && it.toMe) }.let { (m, s) -> Groups(m.sortedBy { it.theirs }, s) }
    /** The ones whose songs and name can be changed here. Somebody else's are theirs to change: a song added to one was gone again at the next sync (1y5). */
    fun editable(all: List<UserPlaylist>): List<UserPlaylist> = all.filter { !it.theirs }
}
