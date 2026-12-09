package com.ipodemu.playback

import com.ipodemu.library.PlayCounts
import com.ipodemu.library.PlayRecord

/**
 * Shuffle that leans on what the person plays through and what they skip (owner, 9 Dec: shuffle should learn, "no hard caps"). Every song still plays once;
 * one played to the end often tends to come sooner and one skipped often tends to come later, never left out. Same rules as FLACie.Core's ShuffleLean.
 */
object ShuffleLean {
    private const val HALF_LIFE_MS = 30.0 * 86_400_000.0

    /** 1 for a song with no history, doubling per point of its listening score (real plays up, skips down, newer weighing more), between a quarter and four. */
    fun weight(score: Double?): Double = if (score == null) 1.0 else Math.pow(2.0, score).coerceIn(.25, 4.0)

    /** Each song's listening score by match key (the same counting as PlayCounts). */
    fun scores(plays: List<PlayRecord>, nowMs: Long): Map<String, Double> {
        val score = HashMap<String, Double>()
        for (p in plays) {
            val w = Math.pow(0.5, (nowMs - p.at).coerceAtLeast(0L) / HALF_LIFE_MS)
            when {
                PlayCounts.isReal(p.heard, p.length) -> score.merge(p.key, w, Double::plus)
                PlayCounts.isSkip(p.heard, p.length) -> score.merge(p.key, -w, Double::plus)
            }
        }
        return score
    }

    /** [items] in a random order where each one's chance of coming early follows its weight (each draws ln(u)/w, highest first). Equal weights: a plain shuffle. */
    fun order(items: List<Int>, weight: (Int) -> Double, random: kotlin.random.Random = kotlin.random.Random.Default): List<Int> =
        items.map { it to Math.log(1 - random.nextDouble()) / weight(it).coerceAtLeast(1e-6) }.sortedByDescending { it.second }.map { it.first }
}
