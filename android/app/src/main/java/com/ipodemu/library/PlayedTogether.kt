package com.ipodemu.library

/**
 * Which artists this person plays near each other, from the phone's own listening history: where a genre tag is missing or rare, what is played together says
 * what goes together (4j9). The web's TasteProfile.ArtistsTogether, with the same numbers: plays cut into sittings (a gap of 30 minutes starts a new one),
 * each song tied to the three either side, the nearer the more, what led up to it a little less, halving every 60 days; a skip ties nothing.
 * Made for one job on one thread.
 */
class PlayedTogether(log: List<PlayRecord>, private val nowMs: Long) {
    private class Play(val at: Long, val artist: String)
    private val plays = log.filterNot { ListenRules.isSkip(it.heard) }.sortedBy { it.at }.map { Play(it.at, it.key.substringAfterLast('|')) }
    private val places = HashMap<String, MutableList<Int>>().also { m -> plays.forEachIndexed { i, p -> if (p.artist.isNotEmpty()) m.getOrPut(p.artist) { ArrayList() }.add(i) } }
    private val rows = HashMap<String, Map<String, Double>>()

    private fun row(artist: String): Map<String, Double> = rows.getOrPut(artist) {
        val row = HashMap<String, Double>()
        for (i in places[artist].orEmpty()) {
            val fade = Math.pow(0.5, maxOf(0.0, (nowMs - plays[i].at) / 86_400_000.0) / 60)
            var j = i + 1
            while (j < plays.size && j <= i + 3 && plays[j].at - plays[j - 1].at <= GAP_MS) { row.merge(plays[j].artist, fade / (j - i), Double::plus); j++ }
            j = i - 1
            while (j >= 0 && j >= i - 3 && plays[j + 1].at - plays[j].at <= GAP_MS) { row.merge(plays[j].artist, 0.6 * fade / (i - j), Double::plus); j-- }
        }
        row.remove(artist); row
    }

    /** 0..1: how much artist [b] is played near artist [a] (as [primaryArtist] spells them). */
    fun artists(a: String, b: String): Double = if (plays.isEmpty()) 0.0 else minOf(1.0, (row(a)[b] ?: 0.0) / 3)

    private companion object { const val GAP_MS = 30 * 60_000L }
}
