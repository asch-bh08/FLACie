package com.ipodemu.player

import com.ipodemu.library.Track

/** The audio part of Explore's filters: what the Quality chips and Custom audio specs set. */
internal data class AudioSpec(val quality: String = "", val depth: String = "", val rate: String = "", val codec: String = "")

/** A one-tap Quality chip: whether it is on, what it sets, and how it comes off again. */
internal class QualityChip(val text: String, val on: (AudioSpec) -> Boolean, private val apply: (AudioSpec) -> AudioSpec, private val clear: (AudioSpec) -> AudioSpec) {
    /** Tap again takes it off, as on the web. */
    fun tap(s: AudioSpec): AudioSpec = if (on(s)) clear(s) else apply(s)
}

/** The web's one-tap filters (ExploreBar's "x-quick" rows), as plain functions so they can be tested. */
internal object ExploreChips {
    // the same six, in the same order and words, as the web's Quality row
    val QUALITY = listOf(
        QualityChip("Lossless", { it.quality == "lossless" }, { it.copy(quality = "lossless") }, { it.copy(quality = "") }),
        QualityChip("✦ Hi-Res", { it.quality == "hires" }, { it.copy(quality = "hires") }, { it.copy(quality = "") }),
        QualityChip("CD quality 16/44.1", { it.depth == "16" && it.rate == "44" }, { it.copy(depth = "16", rate = "44") }, { it.copy(depth = "", rate = "") }),
        QualityChip("Lossy", { it.quality == "lossy" }, { it.copy(quality = "lossy") }, { it.copy(quality = "") }),
        QualityChip("MP3", { it.codec == "mp3" }, { it.copy(codec = "mp3") }, { it.copy(codec = "") }),
        QualityChip("AAC", { it.codec == "aac" }, { it.copy(codec = "aac") }, { it.copy(codec = "") }),
    )

    // the biggest genres as chips; the rest are one tap away under More genres (the rows wrap now, so ten made the panel tall)
    const val TOP_GENRES = 6

    /** The [known] genres the library has most songs in, most first (ties A to Z, so the row does not shuffle between runs); the rest go in More genres. */
    fun topGenres(songs: List<Track>, known: List<String>, n: Int = TOP_GENRES): List<String> {
        val names = known.associateBy { it.lowercase() }
        val counts = HashMap<String, Int>()
        for (t in songs) { val k = t.genre.trim().lowercase(); if (k in names) counts[k] = (counts[k] ?: 0) + 1 }
        return counts.entries.sortedWith(compareByDescending<Map.Entry<String, Int>> { it.value }.thenBy { it.key }).take(n).map { names.getValue(it.key) }
    }

    /** How many of the exact specs are set: shown on Custom audio specs so a set one is not hidden behind it. */
    fun specCount(codec: String, kbps: String, depth: String, rate: String) = listOf(codec, kbps, depth, rate).count { it.isNotEmpty() }
}
