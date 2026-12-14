package com.ipodemu.library

/**
 * How a list inside a page opens a bit at a time, the same as the web's FLACie.Core.ListSteps (owner, 8 Dec: "exponential, show more, even more,
 * all"; 14 Dec: "for all lists ... based on how long the list is make more steps"). Eight or fewer show whole. Longer ones start at five and double
 * each tap ("Show more", then "Show even more"), so a long list takes more steps and bigger ones; the last tap is "Show all N", and a step that
 * would leave two or fewer is that last one.
 */
object ListSteps {
    const val WHOLE = 8
    const val START = 5

    fun first(total: Int): Int = if (total <= WHOLE) total else START

    /** What the next tap shows and the button's words, from [shown] rows of [total]. */
    fun next(shown: Int, total: Int): Pair<Int, String> {
        val n = maxOf(shown * 2, START)
        if (n >= total - 2) return total to "Show all $total"
        return n to if (shown <= START) "Show more" else "Show even more"
    }

    /** The button's words, or null when everything shows. */
    fun label(shown: Int, total: Int): String? = if (shown >= total) null else next(shown, total).second
}
