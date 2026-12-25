package com.ipodemu.library

import kotlin.math.abs
import kotlin.math.ln
import kotlin.math.max
import kotlin.math.min

/** A For You mix: an id that stays the same for the day, its name, what it is, its songs. */
class Mix(val id: String, val title: String, val subtitle: String, val tracks: List<Track>) {
    val artKey: String? get() = tracks.firstNotNullOfOrNull { it.artKey }
}

/**
 * The For You mixes by the phone alone, for when there is no FLACie Web to ask ([DayMixes]): the rules of FLACie.Core/ForYouMixes.cs (4j9, 24 Dec: a Daily
 * Mix had been 14 songs by one artist, half of them versions of one song). For every mix: one version of a song, the one played, else the original; a few
 * songs an artist at most and never the same artist twice running while another waits; a full length, filled by music that goes together (the scene by every
 * tag of an artist and near ones, what this person plays together, the years, then what is played anyway). Steady for a day: what looks random is a hash of
 * the song and the day. What the server knows besides (what a song's listeners play, how songs sound) the phone does not.
 */
object ForYouMixes {
    const val LENGTH = 30; const val LONG_LENGTH = 40; const val PER_ARTIST = 2; const val PER_LEAD = 3; const val MOST_PER_ARTIST = 4; const val AHEAD = 8
    private val notAnArtist = setOf("", "various artists", "various", "unknown artist", "unknown", "va")

    private class Song(val read: SongVersions.Read, val key: String, val lead: String) {
        val t: Track get() = read.track
        var plays = 0; var fav = false; var recent = false
        val known: Double get() = ln(1.0 + plays) + if (fav) 1.5 else 0.0
        val isNew: Boolean get() = plays == 0 && !fav
    }
    private class Artist(val lead: String) { var name = ""; val songs = ArrayList<Song>(); var score = 0.0; var taste = 0.0; var year = 0.0; var tags: List<String> = emptyList() }

    /** 0..1, the same for the same song, day and mix, and unlike for any other: the web's number (FNV-1a). */
    internal fun noise(key: String, day: Long, mix: String): Double {
        var h = 2166136261L.toInt(); for (c in "$key|$day|$mix") h = (h xor c.code) * 16777619
        h = h xor (h ushr 15); h *= 2246822519L.toInt(); h = h xor (h ushr 13)
        return (h.toLong() and 0xffffffffL) / 4294967296.0
    }
    private fun leadOf(t: Track): String { val a = primaryArtist(t.artist); return if (a in notAnArtist) primaryArtist(t.albumArtist) else a }

    /** [plays]: how many times each song (by path) was started; [recents]: played songs' paths, newest first; [together]: 0..1, how much the second artist is
     *  played near the first ([PlayedTogether]); [newShare]: how much of what this person plays is new to them ([NewShare]). */
    fun build(library: List<Track>, plays: Map<String, Int>, favourites: Collection<String>, recents: List<String>, day: Long, together: ((String, String) -> Double)? = null, newShare: Double = NewShare.USUAL): List<Mix> {
        val favSet = favourites.toHashSet(); val recentSet = recents.take(60).toHashSet()
        // one entry a song, whatever its versions (in the order of their names, so the library's own order changes nothing)
        val music = library.filter { it.isMusic && it.durationMs !in 1 until 40_000 }; val byPath = HashMap<String, Song>()
        if (music.size < 8) return emptyList()
        val order = SongVersions.group(music).sortedBy { it.first }.map { (key, versions) ->
            val best = SongVersions.best(versions) { (plays[it.path] ?: 0).toDouble() }; val s = Song(best, key, leadOf(best.track))
            for (v in versions) { val p = v.track.path; s.plays += plays[p] ?: 0; if (p in favSet) s.fav = true; if (p in recentSet) s.recent = true; byPath.putIfAbsent(p, s) }
            s
        }

        val artists = LinkedHashMap<String, Artist>()
        for (s in order) { if (s.lead in notAnArtist) continue; val a = artists.getOrPut(s.lead) { Artist(s.lead) }; a.songs.add(s); a.score += s.plays * 2.0 + if (s.fav) 3 else 0 }
        recents.take(30).forEachIndexed { i, p -> byPath[p]?.let { artists[it.lead] }?.let { it.score += 2.0 - i * 0.05 } }
        val most = ln(1 + (artists.values.maxOfOrNull { it.score } ?: 0.0))
        for (a in artists.values) {
            // (the spelling most of the songs have, not "Star feat. Someone")
            a.name = a.songs.groupingBy { it.t.artist }.eachCount().entries.sortedWith(compareByDescending<Map.Entry<String, Int>> { it.value }.thenBy { it.key.length }.thenBy { it.key }).first().key
            a.taste = if (most > 0) ln(1 + a.score) / most else 0.0
            a.tags = a.songs.map { it.t.genre.trim().lowercase() }.filter { it.isNotEmpty() }.groupingBy { it }.eachCount().entries.sortedWith(compareByDescending<Map.Entry<String, Int>> { it.value }.thenBy { it.key }).take(3).map { it.key }
            val years = a.songs.map { it.t.year }.filter { it >= 1900 }; a.year = if (years.isEmpty()) 0.0 else years.average()
        }
        val byTaste = artists.values.filter { it.score > 0 }.sortedWith(compareByDescending<Artist> { it.score }.thenBy { it.lead })

        fun goes(a: Artist, b: Artist): Double {
            var scene = 0.0; for (x in a.tags) for (y in b.tags) scene = max(scene, GenreFamily.close(x, y))
            // (once side by side is chance, a third of the scale: only what comes back counts)
            val near = (((together?.invoke(a.lead, b.lead) ?: 0.0) - 0.34) / 0.66).coerceIn(0.0, 1.0)
            return max(near, 0.6 * scene) + 0.04 * (if (a.year > 0 && b.year > 0) max(0.0, 1 - abs(a.year - b.year) / 15) else 0.0)
        }
        // a mix's songs: artists best first, one round an artist before the next (wide before deep), more of each only when the artists run out.
        // [core]: the artists that go together for a real reason give their few songs each before any other comes in
        fun fill(from: List<Artist>, mix: String, take: Int, may: (Song) -> Boolean, cap: (Artist) -> Int, core: ((Artist) -> Boolean)? = null, lead: Artist? = null, worth: ((Song) -> Double)? = null): List<Song> {
            val per = from.map { a -> a to a.songs.filter(may).map { it to (worth?.invoke(it) ?: (min(2.0, it.known) * 0.35 - if (it.recent) 0.5 else 0.0)) + noise(it.key, day, mix) }
                .sortedWith(compareByDescending<Pair<Song, Double>> { it.second }.thenBy { it.first.key }).map { it.first } }.filter { it.second.isNotEmpty() }
            val got = ArrayList<Song>(); val taken = SongVersions(); val used = HashMap<String, Int>(); val wantNew = Math.rint(take * newShare.coerceIn(0.1, 0.6)).toInt()
            // the artist a mix is named after is really in it, however many others go with them
            if (lead != null) for (s in per.firstOrNull { it.first === lead }?.second.orEmpty()) { if (got.size >= cap(lead)) break; if (!taken.add(s.read.one)) continue; got.add(s); used[lead.lead] = got.size }
            for (step in (if (core == null) 0 else -1)..MOST_PER_ARTIST) { val extra = max(0, step); val asked = if (step < 0) per.filter { core!!(it.first) } else per
            for (pass in 0..1) for (round in 1..PER_LEAD + extra) for ((a, list) in asked) {
                if (got.size >= take) return got
                val have = used[a.lead] ?: 0; if (have >= round || have >= min(MOST_PER_ARTIST, cap(a) + extra)) continue
                val s = list.firstOrNull { it !in got && !taken.has(it.read.one) && (pass == 1 || worth != null || if (it.isNew) got.count { g -> g.isNew } < wantNew else got.count { g -> !g.isNew } < take - wantNew) } ?: continue
                taken.add(s.read.one); got.add(s); used[a.lead] = have + 1
            } }
            return got
        }
        fun lay(list: List<Song>, mix: String) = space(list.sortedWith(compareBy<Song> { noise(it.key, day, "$mix/order") }.thenBy { it.key }).map { it.t to it.lead }) { a, b -> val x = artists[a]; val y = artists[b]; if (x != null && y != null) goes(x, y) else 0.0 }
        fun wide(l: Collection<Song>, least: Int) = l.size >= least && l.mapTo(HashSet()) { it.lead }.size >= 3
        val out = ArrayList<Mix>()

        if (byTaste.isNotEmpty()) {
            val starts = ArrayList<Artist>()
            // (and from one of whom enough is known to say who goes with them, or "similar" would be a guess)
            val company = byTaste.take(12).associateWith { a -> artists.values.count { it !== a && goes(a, it) >= 0.25 } >= 6 }
            for ((alike, sure) in listOf(0.35 to true, 0.65 to true, 0.35 to false, 0.65 to false, Double.MAX_VALUE to false)) for (a in byTaste.take(12)) if (starts.size < 3 && (!sure || company.getValue(a)) && a !in starts && starts.all { max(goes(it, a), goes(a, it)) < alike }) starts.add(a)
            starts.sortWith(compareByDescending<Artist> { it.score }.thenBy { it.lead })
            val inDaily = HashSet<Song>()
            starts.forEachIndexed { i, start ->
                val mix = "daily$i"
                val near = artists.values.filter { it !== start }.map { a -> val g = goes(start, a); a to (if (g >= 0.25) 1 else 0) + g * (0.7 + 0.3 * a.taste) + 0.35 * a.taste + 0.15 * noise(a.lead, day, mix) }
                    .sortedWith(compareByDescending<Pair<Artist, Double>> { it.second }.thenBy { it.first.lead }).take(LENGTH).map { it.first }
                val list = fill(listOf(start) + near, mix, LENGTH, { it !in inDaily }, { if (it === start) PER_LEAD else PER_ARTIST }, core = { it === start || goes(start, it) >= 0.25 }, lead = start)
                if (wide(list, if (i == 0) 5 else 12)) { inDaily.addAll(list); out += Mix(mix, "Daily Mix ${out.size + 1}", "${start.name} and similar", lay(list, mix)) }
            }
            val tops = byTaste.take(8); val likely = artists.values.associateWith { a -> max(a.taste, tops.maxOf { t -> if (t === a) 0.0 else goes(t, a) * t.taste }) }
            fun near(mix: String, luck: Double) = artists.values.map { it to likely.getValue(it) + luck * noise(it.lead, day, mix) }.sortedWith(compareByDescending<Pair<Artist, Double>> { it.second }.thenBy { it.first.lead }).map { it.first }
            // (not in a Daily Mix either, unless the library is so small that they hold nearly all of it)
            var suggested = fill(near("suggested", 0.3), "suggested", LENGTH, { !it.recent && it !in inDaily }, { PER_ARTIST })
            if (!wide(suggested, 12)) suggested = fill(near("suggested", 0.3), "suggested", LENGTH, { !it.recent }, { PER_ARTIST })
            if (wide(suggested, 5)) out += Mix("suggested", "Suggested for You", "Based on what you play", lay(suggested, "suggested"))
            val once = SongVersions()
            val repeat = order.filter { it.plays >= 2 }.sortedWith(compareByDescending<Song> { it.plays }.thenBy { it.key }).filter { once.add(it.read.one) }.take(25).map { it.t }
            if (repeat.size >= 3) out += Mix("repeat", "On Repeat", "Your most played", repeat)
            val old = fill(near("rediscover", 0.5), "rediscover", 25, { !it.recent && (it.fav || it.plays >= 2) }, { PER_LEAD }) { min(2.0, it.known) * 0.3 }
            if (old.size >= 3) out += Mix("rediscover", "Rediscover", "Liked songs you haven't heard lately", lay(old, "rediscover"))
            val unplayed = fill(near("discover", 0.8), "discover", LENGTH, { it.isNew }, { PER_ARTIST }) { 0.0 }
            if (unplayed.size >= 5) out += Mix("discover", "Discover", "Songs you haven't played yet", lay(unplayed, "discover"))
        } else {
            val unplayed = fill(artists.values.sortedBy { noise(it.lead, day, "discover") }, "discover", LENGTH, { it.isNew }, { PER_ARTIST }) { 0.0 }
            if (unplayed.size >= 5) out += Mix("discover", "Discover", "Songs you haven't played yet", lay(unplayed, "discover"))
        }

        fun of(id: String, title: String, all: List<Song>, least: Int) {
            if (!wide(all, least)) return
            val from = all.mapTo(LinkedHashSet()) { it.lead }.mapNotNull { artists[it] }.map { it to 0.6 * it.taste + noise(it.lead, day, id) }.sortedWith(compareByDescending<Pair<Artist, Double>> { it.second }.thenBy { it.first.lead }).map { it.first }
            val mine = all.toHashSet(); val list = fill(from, id, LONG_LENGTH, { it in mine }, { PER_ARTIST })
            if (wide(list, least)) out += Mix(id, title, "${list.size} songs", lay(list, id))
        }
        // which ones: those this person plays, and with nothing played the biggest. A plain name ("Rock") takes its whole scene, once
        fun theirs(l: List<Song>) = l.sumOf { it.known + 0.02 }
        val scenes = HashSet<String>(); var genres = 0
        val tags = order.filter { it.t.genre.isNotBlank() }.groupBy { it.t.genre.trim().lowercase() }.map { (tag, own) ->
            val w = GenreFamily.whole(tag); val all = if (w == null) own else order.filter { w in GenreFamily.of(it.t.genre) }; Triple(tag, own, all) }
        for ((tag, own, all) in tags.map { it to theirs(it.third) }.sortedWith(compareByDescending<Pair<Triple<String, List<Song>, List<Song>>, Double>> { it.second }.thenByDescending { it.first.second.size }.thenBy { it.first.first }).map { it.first }) {
            if (genres == 4) break
            val w = GenreFamily.whole(tag); if (w != null && !scenes.add(w)) continue
            genres++; of("genre:$tag", own.first().t.genre.trim().replaceFirstChar { it.uppercase() } + " Mix", all, 6)
        }
        // (a classical piece has the year of its recording, which says nothing about its decade)
        order.filter { it.t.year in 1950..2100 && "classical" !in GenreFamily.of(it.t.genre) }.groupBy { it.t.year / 10 * 10 }.entries.map { it to theirs(it.value) }
            .sortedWith(compareByDescending<Pair<Map.Entry<Int, List<Song>>, Double>> { it.second }.thenByDescending { it.first.value.size }.thenBy { it.first.key }).take(3).forEach { (e, _) -> of("decade:${e.key}", "${e.key}s", e.value, 8) }
        return out
    }

    /** The same songs in the same order, but never one artist twice running while another can go between, and of the next few the one that goes best with
     *  the song before it, so a mix flows instead of jumping about. */
    internal fun space(songs: List<Pair<Track, String>>, goes: ((String, String) -> Double)? = null): List<Track> {
        val left = ArrayList(songs); val per = HashMap(left.groupingBy { it.second }.eachCount()); val res = ArrayList<Track>(left.size); var last = "\n"
        while (left.isNotEmpty()) {
            // an artist with more than half of what is left goes now, or their songs would end up side by side at the end
            var i = left.indexOfFirst { it.second != last && per.getValue(it.second) * 2 > left.size }; if (i < 0) { i = left.indexOfFirst { it.second != last }; if (i < 0) i = 0
                else if (goes != null && res.isNotEmpty() && per.getValue(left[i].second) * 2 <= left.size) {
                    var best = goes(last, left[i].second); var k = i + 1; var seen = 1
                    while (k < left.size && seen < AHEAD) { if (left[k].second != last) { seen++; val g = goes(last, left[k].second); if (g > best + 1e-9) { best = g; i = k } }; k++ }
                } }
            last = left[i].second; per[last] = per.getValue(last) - 1; res.add(left[i].first); left.removeAt(i)
        }
        return res
    }
}
