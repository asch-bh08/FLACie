package com.ipodemu.player

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.State
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.snapshots.Snapshot
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.repeatOnLifecycle
import kotlinx.coroutines.CoroutineScope

/**
 * A LaunchedEffect that only runs while the app is on the screen (3u5: less battery). Compose stops drawing when the phone is locked, but a timer made with
 * delay() goes on: Now Playing left open read the sound 12 times a second and moved its glow 20 times a second all night, and an open Devices page asked the
 * server every 4 seconds. Off the screen [block] is cancelled; back on it, it starts again from the top, so the first thing it does must be a fresh look.
 * Every timer that only feeds a screen uses this (ScreenTimerLintTest); what must go on in the pocket belongs to the player or the library, not a screen.
 */
@Composable
fun SeenEffect(vararg keys: Any?, block: suspend CoroutineScope.() -> Unit) {
    val life = androidx.compose.ui.platform.LocalLifecycleOwner.current.lifecycle
    LaunchedEffect(*keys, life) { life.repeatOnLifecycle(Lifecycle.State.STARTED, block) }
}

/**
 * What [look] says, asked again every [everyMs] while the app is on the screen (a clock, a count): the same as a produceState with a loop, which went on in the
 * pocket (4i2, 25 Dec). Coming back on the screen it is asked at once. Whoever reads it is drawn again only when it says something else.
 */
@Composable
fun <T> seenEvery(everyMs: Long, look: () -> T): State<T> {
    val state = remember { mutableStateOf(Snapshot.withoutReadObservation(look)) }
    SeenEffect(everyMs) { while (true) { state.value = look(); kotlinx.coroutines.delay(everyMs) } }
    return state
}
