package com.ipodemu.player

import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import kotlinx.coroutines.delay

/**
 * Says in the log (tag FLACieColour) which colours a page stands in, so a picture or a walk waits for the cover's own instead of for a fixed time, and how
 * long anything else showed can be measured on a device (4d4, 23 Dec). One line per change: "now-playing cover after 34 ms a1b2".
 */
internal object ColourSignal {
    const val TAG = "FLACieColour"

    /** [read]: this cover's own colours are on the page. [any]: some cover's have been read before (those stay on until then), else it stands in greys. A song without a cover is "none". */
    fun from(key: String?, read: Boolean, any: Boolean): String = when { key == null -> "none"; read -> "cover"; any -> "last"; else -> "waiting" }

    fun say(place: String, from: String, ms: Long, key: String?) { android.util.Log.i(TAG, "$place $from after $ms ms ${key?.take(24) ?: "-"}") }

    /** [place]'s colours for the cover [key]; "cover" is said once the fade to them ([fadeMs]) is over, with the time it took to read them. */
    @Composable
    fun Of(place: String, key: String?, read: Boolean, fadeMs: Int) {
        val since = remember(place, key) { android.os.SystemClock.elapsedRealtime() }
        LaunchedEffect(place, key, read) {
            val ms = android.os.SystemClock.elapsedRealtime() - since; val from = from(key, read, CoverColourMemo.shared.anyRead)
            if (from == "cover") delay(fadeMs + 50L)
            say(place, from, ms, key)
        }
        DisposableEffect(place) { onDispose { say(place, "gone", 0, null) } }
    }
}
