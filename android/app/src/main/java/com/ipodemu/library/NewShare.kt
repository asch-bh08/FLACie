package com.ipodemu.library

/**
 * How much of what a person listens to is new to them (4j9): of the songs really heard in the last sixty days, the share heard for the first time. Someone who
 * plays the same songs gets few new ones among theirs, someone who keeps finding gets more. Pulled towards three in ten while little is known, never under one
 * in ten or over six in ten. The web's FLACie.Core/NewShare.cs, from the phone's own listening history.
 */
object NewShare {
    const val USUAL = 0.3; const val LEAST = 0.1; const val MOST = 0.6
    /** The part of Quick picks that is new to a usual listener. */
    const val USUAL_PICKS = 0.4
    private const val WINDOW_MS = 60L * 86_400_000L; private const val DOUBT = 40

    fun of(log: List<PlayRecord>): Double {
        if (log.isEmpty()) return USUAL
        val last = log.maxOf { it.at }; val seen = HashSet<String>(); var all = 0; var first = 0
        for (p in log.filterNot { ListenRules.isSkip(it.heard) }.sortedBy { it.at }) {
            val isFirst = seen.add(p.key); if (p.at < last - WINDOW_MS) continue
            all++; if (isFirst) first++
        }
        return ((first + USUAL * DOUBT) / (all + DOUBT)).coerceIn(LEAST, MOST)
    }
    /** The same for Quick picks: four in ten as before for a usual listener, from two to six. */
    fun picks(log: List<PlayRecord>): Double = (of(log) / USUAL * USUAL_PICKS).coerceIn(0.2, 0.6)
}
