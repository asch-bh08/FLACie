package com.ipodemu.fit

import androidx.compose.ui.geometry.Rect
import kotlin.math.abs
import kotlin.math.roundToInt

/**
 * Buttons and covers of the wrong size, and gaps that differ, on the phone (4t2, 27 Dec): the same sums as the website's (ipodsync/tools/fit/sizes.mjs).
 *   uneven-gap  of four or more of a kind side by side, one gap is more than 4 dp off what the others have
 *   unequal     of three or more of a kind side by side, one is more than 2 dp higher or lower than the others
 */
object PhoneSizes {
    const val GAP_DP = 4f
    const val SIZE_DP = 2f
    class Unit(val name: String, val parent: Int, val kind: String, val at: Rect)

    /** What most of them have (within half a dp); null when there is no such size: then none of them is the odd one. */
    fun usual(a: List<Float>): Float? {
        val n = a.map { x -> a.count { abs(it - x) <= .5f } }; val m = n.maxOrNull() ?: return null
        return if (m * 2 > a.size) a[n.indexOf(m)] else null
    }

    /** Boxes in dp in, one line per fault out. */
    fun faults(units: List<Unit>): List<String> {
        val out = ArrayList<String>()
        for ((_, all) in units.groupBy { it.parent to it.kind }) for (row in rows(all)) {
            if (row.size < 3) continue
            val gaps = row.zipWithNext { a, b -> b.at.left - a.at.right }
            if (row.size >= 4) usual(gaps)?.let { want ->
                val i = gaps.indexOfFirst { abs(it - want) > GAP_DP }
                if (i >= 0) out += "uneven-gap | ${row[i].name} and ${row[i + 1].name} are ${gaps[i].roundToInt()} dp apart, the others in the row ${want.roundToInt()} dp"
            }
            usual(row.map { it.at.height })?.let { want ->
                val odd = row.firstOrNull { abs(it.at.height - want) > SIZE_DP }
                if (odd != null) out += "unequal | ${odd.name} is ${odd.at.height.roundToInt()} dp high, the others in the row ${want.roundToInt()} dp"
            }
        }
        return out
    }

    /** Words drawn over words: two texts of one parent that share more than 4 x 4 dp (as the web's text-overlap, judge.mjs). Boxes in dp. */
    fun overWords(words: List<Unit>): List<String> {
        val out = ArrayList<String>()
        for ((_, all) in words.groupBy { it.parent }) for (i in all.indices) for (j in i + 1 until all.size) {
            val a = all[i].at; val b = all[j].at
            if (minOf(a.right, b.right) - maxOf(a.left, b.left) > 4f && minOf(a.bottom, b.bottom) - maxOf(a.top, b.top) > 4f) out += "${all[i].name} and ${all[j].name} are drawn over one another"
        }
        return out
    }

    /** The lines they stand in, left to right. */
    fun rows(units: List<Unit>): List<List<Unit>> {
        val rows = ArrayList<MutableList<Unit>>()
        for (u in units.sortedBy { it.at.left }) {
            val r = rows.firstOrNull { val p = it.last().at; u.at.left >= p.right - 1f && minOf(u.at.bottom, p.bottom) - maxOf(u.at.top, p.top) > .5f * minOf(u.at.height, p.height) }
            if (r != null) r += u else rows += mutableListOf(u)
        }
        return rows
    }
}
