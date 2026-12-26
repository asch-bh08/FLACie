package com.ipodemu.player

import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.State
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.graphics.graphicsLayer
import androidx.lifecycle.Lifecycle
import kotlinx.coroutines.delay
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

/**
 * Home that moves on its own (owner, 12 Nov: "…"), as the web's design-j-motion.css "Alive": the cover behind
 * the greeting drifts and breathes, light sweeps across the mood tiles one after another, the artist playing now has a ring that turns. Only drawing
 * and graphics-layer changes (nothing is laid out again); all off with the app's Animations switch and resting on battery saver (Tweaks.ambient).
 *
 * Cheaper with the same look (Now Playing CPU, 10 Dec: Home's endless animations kept drawing under it): one shared clock ([AliveClock]) instead of
 * an infinite transition per tile; the slow drifts move 15 times a second and the glows and sheens 30 (the ring alone every frame); and the clock
 * rests while Now Playing covers Home, while the app is off screen (screen off, another app) and with Animations off. The curves ([AliveCurves])
 * are the ones the transitions drew.
 */

/** The positions of each animation at a time, in ms since it started (pure; the same curves the infinite transitions drew). */
object AliveCurves {
    const val DRIFT_MS = 28_000L
    const val SHEEN_MS = 7_000L
    const val SHEEN_IDLE_MS = 4_900L
    const val BLOB_MS = 9_000L
    const val RING_MS = 3_200L
    const val PAN_MS = 60_000L

    private fun ease(x: Float) = FastOutSlowInEasing.transform(x.coerceIn(0f, 1f))

    /** 0..1 there and back ([androidx.compose.animation.core.RepeatMode.Reverse]): eased forward, then the same way back. Before [delayMs], 0. */
    fun reverse(ms: Long, durationMs: Long, delayMs: Long = 0): Float {
        val e = ms - delayMs
        if (e <= 0) return 0f
        val leg = e / durationMs
        val u = (e % durationMs).toFloat() / durationMs
        return if (leg % 2 == 0L) ease(u) else ease(1f - u)
    }

    fun drift(ms: Long) = reverse(ms, DRIFT_MS)

    /** -0.6 (off the tile) for 4.9 s, then across to 1.6 in 2.1 s, every 7 s, starting after 1.2 s plus 0.7 s a tile. */
    fun sheen(ms: Long, phase: Int): Float {
        val e = ms - (1200L + phase * 700L)
        if (e <= 0) return -0.6f
        val u = e % SHEEN_MS
        return if (u < SHEEN_IDLE_MS) -0.6f else -0.6f + 2.2f * (u - SHEEN_IDLE_MS) / (SHEEN_MS - SHEEN_IDLE_MS)
    }

    fun blob(ms: Long, phase: Int) = reverse(ms, BLOB_MS, phase * 1300L)

    fun ring(ms: Long) = 360f * (ms.coerceAtLeast(0) % RING_MS) / RING_MS

    /** -1..1 there and back. */
    fun pan(ms: Long) = -1f + 2f * reverse(ms, PAN_MS)

    /** How often a clock moves: every frame for the ring, 30 a second for glows and sheens, 15 for the slow drifts. */
    const val SLOW_EVERY_MS = 66L
    const val MID_EVERY_MS = 33L
}

/**
 * The one clock all of Home's Alive animations read (in their drawing, so nothing is composed again). Driven by one loop at a time: the first
 * animation on screen runs it, the next takes over when that one leaves. It rests while [resting] says so.
 */
internal object AliveClock {
    /** Frame time in ms: [frame] every frame (only while a ring needs it), [mid] about 30 a second, [slow] about 15. */
    val frame = mutableLongStateOf(now())
    val mid = mutableLongStateOf(now())
    val slow = mutableLongStateOf(now())
    @Volatile var rings = 0
    private val driver = Mutex()

    fun now() = System.nanoTime() / 1_000_000

    suspend fun drive(resting: () -> Boolean) = driver.withLock {
        while (true) {
            if (!Tweaks.ambient || resting()) { delay(300); continue }
            val everyFrame = rings > 0
            androidx.compose.runtime.withFrameMillis { t ->
                if (everyFrame) frame.longValue = t
                if (t - mid.longValue >= AliveCurves.MID_EVERY_MS) mid.longValue = t
                if (t - slow.longValue >= AliveCurves.SLOW_EVERY_MS) slow.longValue = t
            }
            // with no ring, the loop wakes about 30 times a second instead of every frame
            if (!everyFrame) delay(AliveCurves.MID_EVERY_MS - 4)
        }
    }
}

/** Joins the shared clock: runs it while this is the first animation on screen; Now Playing over Home or the app off screen rests it. */
@Composable
private fun aliveClock(clock: State<Long>, ring: Boolean = false): State<Long> {
    val nav = LocalPlayerNav.current
    val lifecycle = androidx.compose.ui.platform.LocalLifecycleOwner.current.lifecycle
    LaunchedEffect(Unit) { AliveClock.drive { nav?.nowPlaying == true || !lifecycle.currentState.isAtLeast(Lifecycle.State.STARTED) } }
    if (ring) DisposableEffect(Unit) { AliveClock.rings++; onDispose { AliveClock.rings-- } }
    return clock
}

/** When this animation started (its curves count from here), in the clock's time. */
@Composable
private fun startedAt(): Long = remember { AliveClock.now() }

/** A slow drift and zoom, for a big picture behind text (28 s each way, as the web). */
@Composable
fun Modifier.drift(): Modifier {
    if (!Tweaks.ambient || Ab.off(16)) return this
    val t = aliveClock(AliveClock.slow); val t0 = startedAt()
    return this.graphicsLayer {
        val k = AliveCurves.drift(t.value - t0)
        val s = 1.08f + .08f * k; scaleX = s; scaleY = s
        translationX = -size.width * .025f * k; translationY = size.height * .015f * k
    }
}

/** A band of light that sweeps across now and then (every 7 s; [phase] staggers tiles side by side), over what is drawn. */
@Composable
fun Modifier.sheen(phase: Int): Modifier {
    if (!Tweaks.ambient || Ab.off(16)) return this
    val t = aliveClock(AliveClock.mid); val t0 = startedAt()
    return this.drawWithContent {
        drawContent()
        val x = AliveCurves.sheen(t.value - t0, phase)
        if (x > -0.5f && x < 1.5f) {
            val cx = size.width * x; val band = size.width * .35f
            rotate(-18f, Offset(cx, size.height / 2)) {
                drawRect(Brush.horizontalGradient(listOf(Color.Transparent, Color.White.copy(alpha = .22f), Color.Transparent), startX = cx - band / 2, endX = cx + band / 2),
                    Offset(cx - band / 2, -size.height), androidx.compose.ui.geometry.Size(band, size.height * 3))
            }
        }
    }
}

/** A soft round glow that wanders inside the thing (9 s each way; [phase] makes neighbours differ). */
@Composable
fun Modifier.blob(color: Color, phase: Int): Modifier {
    if (!Tweaks.ambient || Ab.off(16)) return this
    val t = aliveClock(AliveClock.mid); val t0 = startedAt()
    return this.drawWithContent {
        val k = AliveCurves.blob(t.value - t0, phase)
        val r = size.width * .35f * (1f + .35f * k)
        val c = Offset(size.width * (.2f + .5f * k), size.height * (.7f - .6f * k))
        drawCircle(Brush.radialGradient(listOf(color.copy(alpha = .45f), Color.Transparent), c, r), r, c)
        drawContent()
    }
}

/** A ring in [color] that turns (one turn in 3.2 s): the artist playing now. Off, nothing is drawn. */
@Composable
fun Modifier.turningRing(color: Color, on: Boolean, width: Float = 3f): Modifier {
    if (!on) return this
    // the angle is read while drawing, not while composing: read here it rebuilt the whole row it sits in every frame
    val t = if (Tweaks.ambient) aliveClock(AliveClock.frame, ring = true) else null
    val t0 = startedAt()
    return this.drawWithContent {
        drawContent()
        rotate(t?.let { AliveCurves.ring(it.value - t0) } ?: 0f) {
            drawCircle(Brush.sweepGradient(listOf(color, Color.Transparent, color, Color.Transparent, color)), size.minDimension / 2 - width * density / 2, style = Stroke(width * density))
        }
    }
}

/** A slow pan from side to side, breathing a little (a minute each way): the song playing now behind Home's greeting (owner, 12 Nov). */
@Composable
fun Modifier.pan(): Modifier {
    if (!Tweaks.ambient || Ab.off(16)) return this.graphicsLayer { scaleX = 1.1f; scaleY = 1.1f }
    val t = aliveClock(AliveClock.slow); val t0 = startedAt()
    return this.graphicsLayer {
        val k = AliveCurves.pan(t.value - t0)
        val s = 1.14f + .04f * (1f - k * k); scaleX = s; scaleY = s
        translationX = size.width * .035f * k
    }
}
