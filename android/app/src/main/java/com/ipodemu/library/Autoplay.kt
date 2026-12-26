package com.ipodemu.library

import android.os.Handler
import android.os.Looper
import androidx.compose.runtime.getValue
import androidx.compose.runtime.setValue
import com.ipodemu.App
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/**
 * What plays when the queue runs out, like FLACie Web. When the queue is nearly over it adds songs that go with the last one: the artist's other
 * well-known songs and those of similar artists (looked up online) that the library has, then the library's own idea of what fits. It never
 * adds another release of a song already queued or played lately (same title and lead artist is the same song). Songs the library lacks are
 * requested in the background, a few ahead (the server does the downloading; the phone only asks), and join the queue as they arrive.
 */
class Autoplay(private val app: App) {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val main = Handler(Looper.getMainLooper())
    private val related = HashMap<String, Pair<Long, List<WebCatalog.Song>>>()
    private val waiting = LinkedHashMap<String, WebCatalog.Song>() // requested songs, by matchKey, to join the queue when they land
    private val waitGen = HashMap<String, Int>() // the queue (PlayerController.queueGen) each was asked for
    /** The queue (PlayerController.queueGen) Autoplay is choosing for now, -1 = none: a new queue starts its own choice instead of waiting. */
    @Volatile private var working = -1
    /** Paths of the songs Autoplay itself put in the queue (Up next draws a divider above the first of them). */
    private val added = LinkedHashSet<String>()
    /** Changes whenever the set of requested suggestions changes (Up next redraws). */
    var rev by androidx.compose.runtime.mutableIntStateOf(0); private set

    fun isAutoplay(t: Track): Boolean = synchronized(added) { t.path in added }
    private fun mark(list: List<Track>) { synchronized(added) { AutoplayMarks.add(added, list.map { it.path }) } }

    /** The suggestions asked for and not yet in the queue, in the order they were chosen (= the order they will play); Up next shows them, display only. */
    fun pending(): List<UpNextMerge.Pending> = if (!app.prefs.autoplay) emptyList() else synchronized(waiting) {
        // only those asked for this queue: a song fetched for the queue before stays in the library but is not "up next" here
        waiting.filter { (k, _) -> (waitGen[k] ?: app.player.queueGen) == app.player.queueGen }.map { (k, s) -> UpNextMerge.Pending(k, s.title, s.artist, s.album, s.durationMs, s.artUrl) }
    }

    /** The player calls this as a song starts when little is left after it. */
    fun queueLow() {
        if (!app.prefs.autoplay || working == app.player.queueGen || app.player.interceptor != null) return
        val cur = app.player.current ?: return
        // a station never ends, so nothing follows it, nor the song played over its adverts (25 Dec, 1d0): songs added after your last station
        // were what Next station played, instead of going round to your first
        if (LiveRadio.isLive(cur) || app.player.breakOn != null) return
        // what the person chose leads, not the Autoplay song playing (owner, 12 Nov: Voodoo People, then Party In The USA)
        val q = app.player.queueTracks(); val at = q.indexOfFirst { it.path == cur.path }
        val seed = AutoplaySpread.lead(q, at, ::isAutoplay) ?: cur
        val chosen = AutoplaySpread.seeds(q, at, ::isAutoplay).map { it.path }
        val gen = app.player.queueGen
        working = gen
        scope.launch {
            try { refill(seed, gen, chosen) } catch (e: Exception) { android.util.Log.w("FLACie", "autoplay failed: ${e.message}", e) } finally { if (working == gen) working = -1 }
        }
    }

    private suspend fun refill(seed: Track, gen: Int, chosen: List<String> = emptyList()) {
        val lib = app.library
        val queued = withContext(Dispatchers.Main) { app.player.queueTracks() }
        val seen = HashSet<String>()
        // (tuneKey) another version of a song queued or heard is the same song (owner, 12 Nov: "Dreamer", its 7-inch Mix and its Janice Robinson Vocal in a row)
        queued.forEach { seen.add(it.tuneKey) }
        seen.add(seed.tuneKey)
        val by = lib.byPath()
        app.userData.recents.take(40).forEach { p -> by[p]?.let { seen.add(it.tuneKey) } }
        synchronized(disliked) { seen.addAll(disliked) }

        val signal = withContext(Dispatchers.Main) { app.player.signal() }
        fun local(t: Track) = t.source == TrackSource.LOCAL || app.offline.isDownloaded(t.path)
        // a queue of favourites goes on with favourites, never other songs (owner, 9 Dec: "…"); with no signal the downloaded ones, on a weak line those first
        val picked = queued.filter { !isAutoplay(it) }.associateBy { it.path }
        if (FavouritesFill.applies(picked.keys.toList()) { p -> picked[p]?.let { app.userData.isFavorite(it) } == true }) {
            val favs = app.userData.favorites.toList().mapNotNull { lib.resolve(it, app.userData.meta[it]) }.filter { it.isMusic }
            val played = app.userData.recents.take(40).mapNotNull { by[it]?.tuneKey }.toSet()
            val picks = FavouritesFill.pick(favs, { it.tuneKey }, seen, ::local, signal, 20, justPlayed = played + queued.takeLast(5).map { it.tuneKey })
            android.util.Log.d("FLACie", "autoplay: favourites queue, ${picks.size} more favourites (${signal.name.lowercase()} signal)")
            withContext(Dispatchers.Main) { if (picks.isNotEmpty() && gen == app.player.queueGen) { mark(picks); app.player.appendAutoplay(picks, gen) } }
            return
        }

        // the server's engine first (it knows this account's whole listening log); no signal or an error and the picks below are used, as before
        val web = FlacieWebClient(app.prefs)
        if (web.available) {
            // the songs the person chose, the lead one last (not what Autoplay itself played)
            val session = (chosen.ifEmpty { app.userData.recents.take(9).reversed() }.filter { it != seed.path } + seed.path)
            val plan = AutoplaySource.choose({ web.recommendNext(session, 10) }, { p -> lib.resolve(p.path ?: "", p.title to p.artist) }, seen)
            if (plan != null) {
                val tracks = spreadArtists(plan.tracks.filter { it.isMusic }, seed, queued).take(6)
                synchronized(reasons) { tracks.forEach { t -> plan.why[t.path]?.let { reasons[t.path] = it } } }
                val ahead = withContext(Dispatchers.Main) { val n = app.player.upNext(50).size; if (tracks.isNotEmpty() && gen == app.player.queueGen) { mark(tracks) }; if (tracks.isNotEmpty()) app.player.appendAutoplay(tracks, gen); n + tracks.size }
                if (app.prefs.autoplayFetch && lib.downloadsConfigured() && gen == app.player.queueGen) request(plan.fresh.take(5).map { it.song() }, ahead, gen)
                return
            }
        }

        val key = seed.matchKey
        val suggestions = synchronized(related) { related[key]?.takeIf { System.currentTimeMillis() - it.first < 30 * 60_000L }?.second }
            ?: try { WebCatalog.related(seed.artist, seed.title) } catch (e: Exception) { android.util.Log.w("FLACie", "related failed: $e", e); emptyList() }.also { synchronized(related) { related[key] = System.currentTimeMillis() to it } }

        android.util.Log.d("FLACie", "autoplay: ${suggestions.size} suggestions for ${seed.title}")
        val pick = ArrayList<Track>(); val taken = HashSet<String>()
        fun take(src: Sequence<Track>, max: Int) {
            var n = 0
            for (t in src) {
                if (n >= max || pick.size >= 6) return
                if (!t.isMusic || (t.durationMs in 1..40_000) || t.tuneKey in seen) continue
                // with no signal only what is on the phone can play (it added songs that then wouldn't load)
                if (signal == com.ipodemu.playback.SignalState.OFFLINE && !local(t)) continue
                if (!taken.add(t.tuneKey)) continue
                pick.add(t); n++
            }
        }
        take(suggestions.asSequence().mapNotNull { lib.findSong(it.title, it.artist) }, 4)
        val artist = primaryArtist(seed.artist)
        val songs = lib.songs()
        take(songs.asSequence().filter { primaryArtist(it.artist) == artist }.shuffled(), 2)
        // songs that share a playlist with the one that played, then the same genre, then anything
        val mates = app.userData.playlists.filter { pl -> pl.paths.any { by[it]?.matchKey == key } }.flatMap { pl -> pl.paths.mapNotNull { by[it] } }
        take(mates.shuffled().asSequence(), 3)
        if (seed.genre.isNotEmpty()) take(songs.asSequence().filter { it.genre.equals(seed.genre, true) }.shuffled(), 3)
        take(songs.asSequence().shuffled(), 6)
        val spread = spreadArtists(pick, seed, queued)
        val ahead = withContext(Dispatchers.Main) { val n = app.player.upNext(50).size; if (spread.isNotEmpty() && gen == app.player.queueGen) { mark(spread) }; if (spread.isNotEmpty()) app.player.appendAutoplay(spread, gen); n + spread.size }

        // songs the library lacks: ask for the next few now so they are there in time
        if (app.prefs.autoplayFetch && lib.downloadsConfigured() && gen == app.player.queueGen)
        {
            // one version of each song, at most two of the seed's own artist fetched
            val once = HashSet(seen)
            request(AutoplaySpread.spread(suggestions.filter { lib.findSong(it.title, it.artist) == null && once.add(tuneKey(it.title)) }, { it.artist }, seed.artist).take(5), ahead, gen)
        }
    }

    /** At most two more by the artist of the song asked for (loved ones aside), never an artist twice in a row (AutoplaySpread). */
    private fun spreadArtists(list: List<Track>, seed: Track, queued: List<Track>): List<Track> {
        // the song that plays before these: the queue's last, so a new song does not follow its own artist straight on
        val before = queued.lastOrNull()?.artist ?: seed.artist
        return AutoplaySpread.spread(list, { it.artist }, before, { app.userData.isFavorite(it.path) || app.userData.rating(it) >= 4 })
    }

    /** [songsAhead] = songs between the one playing and the first of [songs] in the queue: each one further back is asked of FLACie Web for Hi-Res from the third place on (see SmartDownload.modeFor). */
    private fun request(songs: List<WebCatalog.Song>, songsAhead: Int = 0, gen: Int = app.player.queueGen) {
        for ((i, s) in songs.withIndex()) {
            val k = matchKey(s.title, s.artist)
            val fresh = synchronized(waiting) { if (waiting.containsKey(k)) false else { waiting[k] = s; waitGen[k] = gen; true } }
            if (!fresh) continue
            // the tag (and the Up next row) is there at once, before the job's first status arrives
            app.library.requestDownload(s.artist, s.title, s.album, s.durationMs, placesAhead = songsAhead + i + 1)
            main.post { rev++ }
        }
    }

    /** A "New" song tapped on Home: asked for the same way as Autoplay's own new picks (it joins the queue when it lands). False when downloads are not set up. */
    fun fetch(t: Track): Boolean {
        if (!app.library.downloadsConfigured()) return false
        request(listOf(WebCatalog.Song(t.artist, t.title, t.album, null, t.durationMs, 0, 0)))
        return true
    }

    /** Why the engine chose a song Autoplay added (the Info panel shows it), or null. */
    fun why(t: Track): String? = synchronized(reasons) { reasons[t.path] }
    private val reasons = HashMap<String, String>()

    /** Thumbs down: the song leaves Autoplay's list of songs being fetched, and Autoplay does not pick it again this run. */
    fun dislike(t: Track) {
        synchronized(disliked) { disliked.add(t.tuneKey) }
        if (synchronized(waiting) { waiting.remove(t.matchKey) } != null) rev++
    }
    private val disliked = HashSet<String>()

    /**
     * A download finished: if Autoplay asked for it, it joins the end of the queue. Its suggestion row stays in Up next until the song is really in
     * the queue (the library needs a moment to list it), so there is never a gap or a duplicate at the switch.
     */
    fun downloaded(e: DownloadEntry) {
        val k = matchKey(e.title, e.artist)
        val was = synchronized(waiting) { waiting[k] } ?: return
        val gen = synchronized(waiting) { waitGen[k] } ?: app.player.queueGen
        if (!app.prefs.autoplay) { synchronized(waiting) { waiting.remove(k) }; rev++; return }
        fun attempt(left: Int) {
            val t = app.library.findSong(was.title, was.artist)
            if (t != null) {
                // fetched for a queue that has since been replaced: kept in the library, not put in this queue
                if (gen == app.player.queueGen && t.matchKey !in app.player.queueTracks().map { it.matchKey }) { mark(listOf(t)); app.player.appendAutoplay(listOf(t), gen) }
                synchronized(waiting) { waiting.remove(k) }
                rev++
            } else if (left > 0) main.postDelayed({ attempt(left - 1) }, 1500) else { synchronized(waiting) { waiting.remove(k) }; rev++ }
        }
        main.postDelayed({ attempt(6) }, 1500)
    }

    private val WebCatalog.Song.matchKey get() = matchKey(title, artist)
}

/** A song the server's engine suggests: [path] is the server's own (null for a song the library does not have yet, [isNew]); [why] is the reason shown in the Info panel. */
class RecPick(val path: String?, val title: String, val artist: String, val album: String, val durationMs: Long, val isNew: Boolean, val why: String?) {
    val matchKey: String get() = matchKey(title, artist)
    fun song() = WebCatalog.Song(artist, title, album, null, durationMs, 0, 0)

    /** A Home shelf as the server builds it (`/api/recommend/home`). */
    class Shelf(val id: String, val title: String, val subtitle: String, val tracks: List<RecPick>, val albums: List<Album> = emptyList())
    /** An album on a server shelf: its name, artist and the server's paths of its songs. */
    class Album(val name: String, val artist: String, val songs: List<String>)

    companion object {
        private fun str(o: org.json.JSONObject, k: String) = if (o.isNull(k)) null else o.optString(k).takeIf { it.isNotEmpty() }
        private fun pick(o: org.json.JSONObject) = RecPick(str(o, "path"), o.optString("title"), o.optString("artist"), o.optString("album"), o.optLong("durationMs"), o.optBoolean("isNew"), str(o, "why"))
        private fun picks(a: org.json.JSONArray?) = if (a == null) emptyList() else List(a.length()) { pick(a.getJSONObject(it)) }
        fun parseNext(json: String): List<RecPick> = picks(org.json.JSONObject(json).optJSONArray("picks"))
        fun parseHome(json: String): List<Shelf> = org.json.JSONObject(json).optJSONArray("shelves")?.let { a ->
            List(a.length()) { a.getJSONObject(it).let { o -> Shelf(o.optString("id"), o.optString("title"), o.optString("subtitle"), picks(o.optJSONArray("tracks")),
                o.optJSONArray("albums")?.let { al -> List(al.length()) { j -> al.getJSONObject(j).let { x -> Album(x.optString("name"), x.optString("artist"),
                    x.optJSONArray("songs")?.let { sa -> List(sa.length()) { k -> sa.getString(k) } } ?: emptyList()) } } } ?: emptyList()) } }
        } ?: emptyList()
    }
}

/**
 * Autoplay's first choice: the server's engine. [choose] returns null (and Autoplay picks the way it always has) when the server cannot be
 * reached or has nothing this phone can play or fetch. Picks are found on the phone by their server path when it is the same, else by title and artist.
 */
object AutoplaySource {
    class Plan(val tracks: List<Track>, val fresh: List<RecPick>, val why: Map<String, String>)

    fun choose(fetch: () -> List<RecPick>, resolve: (RecPick) -> Track?, seen: Set<String>): Plan? {
        val picks = try { fetch() } catch (e: Exception) { if (e is kotlinx.coroutines.CancellationException) throw e; return null }
        val tracks = ArrayList<Track>(); val fresh = ArrayList<RecPick>(); val why = HashMap<String, String>(); val taken = HashSet<String>(seen)
        for (p in picks) {
            if (p.isNew) { if (taken.add(tuneKey(p.title))) fresh.add(p); continue }
            val t = resolve(p) ?: continue
            if (!taken.add(t.tuneKey)) continue
            tracks.add(t); p.why?.let { why[t.path] = it }
        }
        return if (tracks.isEmpty() && fresh.isEmpty()) null else Plan(tracks, fresh, why)
    }
}

/** Which songs Autoplay chose itself, the newest kept: a set without an order forgot any of them, and those then counted as the listener's own choice (26 Dec). Pure, unit-tested. */
internal object AutoplayMarks {
    const val MOST = 400
    const val KEPT = 200

    fun add(marks: LinkedHashSet<String>, paths: List<String>) {
        for (p in paths) { marks.remove(p); marks.add(p) }   // (chosen again: it is new again)
        if (marks.size > MOST) { val keep = marks.toList().takeLast(KEPT); marks.clear(); marks.addAll(keep) }
    }
}
