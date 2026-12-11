package com.ipodemu.player

import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.StartOffset
import androidx.compose.animation.core.TargetBasedAnimation
import androidx.compose.animation.core.VectorConverter
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.keyframes
import androidx.compose.animation.core.tween
import org.junit.Assert.assertEquals
import org.junit.Test

// Same look, cheaper (10 Dec): the shared clock's curves must be the ones the five infinite transitions drew. Each is checked against the very
// animation spec it replaced, across a few cycles.
class AliveCurvesTest {
    private fun spec(a: androidx.compose.animation.core.AnimationSpec<Float>, from: Float, to: Float): (Long) -> Float {
        val anim = TargetBasedAnimation(a, Float.VectorConverter, from, to)
        return { ms -> anim.getValueFromNanos(ms * 1_000_000) }
    }

    private fun same(old: (Long) -> Float, new: (Long) -> Float, untilMs: Long, eps: Float = 0.002f) {
        var ms = 0L
        while (ms <= untilMs) { assertEquals("at $ms ms", old(ms), new(ms), eps); ms += 97 }
    }

    @Test fun driftIsTheSame() =
        same(spec(infiniteRepeatable(tween(28000, easing = FastOutSlowInEasing), RepeatMode.Reverse), 0f, 1f), AliveCurves::drift, 120_000)

    @Test fun blobIsTheSame() {
        for (phase in 0..3)
            same(spec(infiniteRepeatable(tween(9000, easing = FastOutSlowInEasing), RepeatMode.Reverse, StartOffset(phase * 1300)), 0f, 1f), { AliveCurves.blob(it, phase) }, 40_000)
    }

    @Test fun sheenIsTheSame() {
        for (phase in 0..3)
            same(spec(infiniteRepeatable(keyframes { durationMillis = 7000; -0.6f at 0; -0.6f at 4900; 1.6f at 7000 using FastOutSlowInEasing }, initialStartOffset = StartOffset(1200 + phase * 700)), -0.6f, 1.6f),
                { AliveCurves.sheen(it, phase) }, 30_000)
    }

    @Test fun ringIsTheSame() =
        same(spec(infiniteRepeatable(tween(3200, easing = LinearEasing)), 0f, 360f), AliveCurves::ring, 12_000, eps = 0.05f)

    @Test fun panIsTheSame() =
        same(spec(infiniteRepeatable(tween(60000, easing = FastOutSlowInEasing), RepeatMode.Reverse), -1f, 1f), AliveCurves::pan, 200_000)
}
