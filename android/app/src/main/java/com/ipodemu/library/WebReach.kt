package com.ipodemu.library

/** Whether FLACie Web is down while the internet is fine: two missed checks in a row (one slow answer is not "down"). */
class WebReach {
    private var misses = 0
    /** One check's outcome; returns whether to say FLACie can't be reached. */
    fun seen(answered: Boolean): Boolean { misses = if (answered) 0 else misses + 1; return misses >= 2 }
}
