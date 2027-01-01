package com.ipodemu.player

import android.content.Context
import android.media.AudioDeviceInfo
import android.media.AudioManager
import android.view.HapticFeedbackConstants
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.progressBarRangeInfo
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.setProgress
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import com.ipodemu.App
import com.ipodemu.playback.VolumeFeel
import com.ipodemu.playback.VolumeMax
import kotlinx.coroutines.delay
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.roundToInt
import kotlin.math.sin

/**
 * The volume dial (owner, 3 Dec: "…"), the web's VolumeDial on the phone. It turns the phone's own media volume, which moves in
 * steps (15 on most phones): drag round the dial (a fast turn goes further, VolumeFeel), and each step it crosses clicks under the thumb, harder at
 * silent and at full. The volume keys move it too while it is open.
 */
fun volumeDialSheet(app: App) = SheetSpec("Volume", null, emptyList(), icon = Glyph.VOLUME, body = { c -> VolumeDialBody(app, c) })

@Composable
private fun ColumnScope.VolumeDialBody(app: App, c: SheetColours) {
    val ctx = LocalContext.current
    val view = LocalView.current
    val am = remember { ctx.getSystemService(Context.AUDIO_SERVICE) as AudioManager }
    val steps = remember { am.getStreamMaxVolume(AudioManager.STREAM_MUSIC).coerceAtLeast(1) }
    var step by remember { mutableIntStateOf(am.getStreamVolume(AudioManager.STREAM_MUSIC)) }
    // the dial's own level while a finger is on it (between the phone's steps); else the phone's step
    var level by remember { mutableFloatStateOf(step / steps.toFloat()) }
    var held by remember { mutableStateOf(false) }
    var beforeMin by remember { mutableStateOf<Int?>(null) }
    var press by remember { mutableIntStateOf(0) }
    val accent = c.accent()

    fun apply(to: Int) {
        val s = to.coerceIn(0, steps)
        if (s == step) return
        am.setStreamVolume(AudioManager.STREAM_MUSIC, s, 0)
        step = s
        view.performHapticFeedback(if (s == 0 || s == steps) HapticFeedbackConstants.LONG_PRESS else HapticFeedbackConstants.CLOCK_TICK)
        press++
    }
    // the volume keys (or another app) move it while it is open
    SeenEffect(Unit) {
        while (true) {
            delay(300)
            if (!held) { val now = am.getStreamVolume(AudioManager.STREAM_MUSIC); if (now != step) { step = now }; level = step / steps.toFloat() }
        }
    }
    // the knob dips a little with each click
    val dip = remember { androidx.compose.animation.core.Animatable(1f) }
    LaunchedEffect(press) { if (press > 0) { dip.snapTo(.97f); dip.animateTo(1f, androidx.compose.animation.core.tween(120)) } }

    val pct = (level * 100).roundToInt()
    Box(Modifier.align(Alignment.CenterHorizontally).padding(top = 4.dp, bottom = 12.dp).size(250.dp)
        .semantics {
            contentDescription = "Volume dial"; stateDescription = "$pct%"
            progressBarRangeInfo = androidx.compose.ui.semantics.ProgressBarRangeInfo(level, 0f..1f, steps - 1)
            setProgress { v -> apply((v * steps).roundToInt()); level = step / steps.toFloat(); true }
        }
        .pointerInput(steps) {
            var lastA = 0f; var lastT = 0L
            detectDragGestures(
                onDragStart = { o -> held = true; lastA = Math.toDegrees(atan2((o.y - size.height / 2f).toDouble(), (o.x - size.width / 2f).toDouble())).toFloat(); lastT = System.currentTimeMillis() },
                onDragEnd = { held = false; level = step / steps.toFloat() },
                onDragCancel = { held = false; level = step / steps.toFloat() },
            ) { ch, _ ->
                ch.consume()
                val p = ch.position
                val a = Math.toDegrees(atan2((p.y - size.height / 2f).toDouble(), (p.x - size.width / 2f).toDouble())).toFloat()
                var da = a - lastA; if (da > 180f) da -= 360f; if (da < -180f) da += 360f
                val now = System.currentTimeMillis(); val dt = (now - lastT).coerceAtLeast(1L)
                val rDp = size.width / 2f / density
                val speed = Math.toRadians(kotlin.math.abs(da).toDouble()).toFloat() * rDp / dt
                level = VolumeFeel.move(level, da / VolumeFeel.SWEEP, speed)
                lastA = a; lastT = now
                apply((level * steps).roundToInt())
            }
        }
        .pointerInput(steps) { detectTapGestures { } },
        contentAlignment = Alignment.Center,
    ) {
        Canvas(Modifier.matchParentSize()) {
            val stroke = 10.dp.toPx()
            val r = size.minDimension / 2f - 18.dp.toPx()
            val tl = Offset(center.x - r, center.y - r)
            drawArc(c.ink.copy(alpha = .12f), VolumeFeel.START, VolumeFeel.SWEEP, false, tl, Size(r * 2, r * 2), style = Stroke(stroke, cap = StrokeCap.Round))
            if (level > 0f) {
                drawArc(accent.copy(alpha = .28f), VolumeFeel.START, VolumeFeel.SWEEP * level, false, tl, Size(r * 2, r * 2), style = Stroke(stroke * 2.2f, cap = StrokeCap.Round))
                drawArc(accent, VolumeFeel.START, VolumeFeel.SWEEP * level, false, tl, Size(r * 2, r * 2), style = Stroke(stroke, cap = StrokeCap.Round))
            }
            // a tick for each of the phone's steps, lit up to the level
            for (i in 0..steps) {
                val f = i / steps.toFloat()
                val ang = Math.toRadians(VolumeFeel.angle(f).toDouble())
                val big = i == 0 || i == steps || i * 2 == steps
                val r1 = r + stroke + 4.dp.toPx(); val r2 = r1 + (if (big) 9.dp else 5.dp).toPx()
                drawLine(if (f <= level + 1e-4f) accent else c.ink.copy(alpha = .28f),
                    Offset(center.x + r1 * cos(ang).toFloat(), center.y + r1 * sin(ang).toFloat()),
                    Offset(center.x + r2 * cos(ang).toFloat(), center.y + r2 * sin(ang).toFloat()), strokeWidth = 2.dp.toPx(), cap = StrokeCap.Round)
            }
        }
        // the knob: a raised face with a glowing pointer at the level
        Box(Modifier.size(170.dp).graphicsLayer { val s = dip.value * (if (held) .985f else 1f); scaleX = s; scaleY = s }, contentAlignment = Alignment.Center) {
            Canvas(Modifier.matchParentSize()) {
                val r = size.minDimension / 2f
                drawCircle(Color.Black.copy(alpha = .45f), r, center + Offset(0f, 6.dp.toPx()))
                drawCircle(Brush.radialGradient(listOf(androidx.compose.ui.graphics.lerp(c.top(), Color.White, .18f), androidx.compose.ui.graphics.lerp(c.bottom(), Color.Black, .35f)),
                    center = Offset(size.width * .35f, size.height * .28f), radius = r * 1.4f), r)
                drawCircle(accent.copy(alpha = if (held) .55f else .25f), r, style = Stroke(1.5.dp.toPx()))
                val ang = Math.toRadians(VolumeFeel.angle(level).toDouble())
                val pr = r * .78f
                val pc = Offset(center.x + pr * cos(ang).toFloat(), center.y + pr * sin(ang).toFloat())
                drawCircle(accent.copy(alpha = .35f), 10.dp.toPx(), pc)
                drawCircle(accent, 6.dp.toPx(), pc)
            }
            Column(horizontalAlignment = Alignment.CenterHorizontally) {
                KitTxt("$pct%", KitStyle.BODY, ipod = 40f, weight = FontWeight.Bold, color = c.ink, align = TextAlign.Center)
                MonoLabel(VolumeFeel.db(level), color = c.dim)
            }
        }
    }
    // Min (silent, and again back) and Max (full, and again back): the web's buttons
    Row(Modifier.fillMaxWidth().padding(horizontal = 24.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        val atMin = step == 0; val atMax = step >= steps
        DialEnd(if (atMin) "Back up" else "Min", atMin, accent, c, Modifier.weight(1f)) {
            if (atMin) { apply(beforeMin ?: (steps * .4f).roundToInt()); beforeMin = null } else { beforeMin = step; apply(0) }
            level = step / steps.toFloat()
        }
        DialEnd(if (atMax) "Back down" else "Max", atMax, accent, c, Modifier.weight(1f)) {
            VolumeMax.toggle(ctx); step = am.getStreamVolume(AudioManager.STREAM_MUSIC); level = step / steps.toFloat()
            view.performHapticFeedback(HapticFeedbackConstants.LONG_PRESS); press++
        }
    }
    // the numbers
    val output = remember(step) { outputName(am) }
    val stats = listOf(
        "Level" to "$pct%", "Loudness" to VolumeFeel.db(level), "Step" to "$step of $steps",
        "Output" to output, "Even out" to (if (app.prefs.levelVolume) "On" else "Off"), "Before max" to (VolumeMax.beforeMax?.let { "${(it * 100).roundToInt()}%" } ?: "—"),
    )
    // three to a row, fewer where big letters would cut "BEFORE MAX" (3r5)
    androidx.compose.foundation.layout.BoxWithConstraints(Modifier.fillMaxWidth().padding(horizontal = 24.dp, vertical = 14.dp)) {
    val word = 80f * androidx.compose.ui.platform.LocalDensity.current.fontScale
    val perRow = (3 downTo 2).firstOrNull { n -> (maxWidth.value - 8f * (n - 1)) / n - 20f >= word } ?: 1
    Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        stats.chunked(perRow).forEach { row ->
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                row.forEach { (k, v) ->
                    Column(Modifier.weight(1f).clip(RoundedCornerShape(14.dp)).background(c.ink.copy(alpha = .07f)).padding(horizontal = 10.dp, vertical = 9.dp)) {
                        MonoLabel(k, color = c.dim)
                        KitTxt(v, KitStyle.BODY, ipod = 14f, weight = FontWeight.Bold, color = c.ink, maxLines = 1)
                    }
                }
            }
        }
    }
    }
}

@Composable
private fun DialEnd(label: String, on: Boolean, accent: Color, c: SheetColours, modifier: Modifier, onClick: () -> Unit) {
    Box(modifier.lively().height(48.dp).clip(RoundedCornerShape(14.dp)).background(if (on) accent else c.ink.copy(alpha = .10f))
        .clickable(onClick = onClick).semantics { role = Role.Button; contentDescription = label }, contentAlignment = Alignment.Center) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            GlyphIcon(Glyph.VOLUME, Modifier.size(18.dp), if (on) Color(0xFF1A120C) else c.ink)
            KitTxt(label, KitStyle.BODY, ipod = 14f, weight = FontWeight.Bold, color = if (on) Color(0xFF1A120C) else c.ink)
        }
    }
}

/** Where the sound goes: a Bluetooth device's name, wired headphones, else the phone's speaker. */
private fun outputName(am: AudioManager): String {
    val outs = am.getDevices(AudioManager.GET_DEVICES_OUTPUTS)
    outs.firstOrNull { it.type == AudioDeviceInfo.TYPE_BLUETOOTH_A2DP || (android.os.Build.VERSION.SDK_INT >= 31 && (it.type == 26 || it.type == 27)) /* BLE headset, BLE speaker */ }?.let { return it.productName?.toString()?.ifBlank { null } ?: "Bluetooth" }
    if (outs.any { it.type == AudioDeviceInfo.TYPE_WIRED_HEADPHONES || it.type == AudioDeviceInfo.TYPE_WIRED_HEADSET || it.type == AudioDeviceInfo.TYPE_USB_HEADSET }) return "Headphones"
    return "Phone speaker"
}

/** The phone's media volume as a percentage, for the More sheet's Volume row. */
internal fun volumeNow(ctx: Context): String {
    val am = ctx.getSystemService(Context.AUDIO_SERVICE) as AudioManager
    val max = am.getStreamMaxVolume(AudioManager.STREAM_MUSIC).coerceAtLeast(1)
    return "${(am.getStreamVolume(AudioManager.STREAM_MUSIC) * 100f / max).roundToInt()}%"
}
