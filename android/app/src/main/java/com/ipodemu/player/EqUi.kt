package com.ipodemu.player

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.ipodemu.playback.SharedEq
import kotlin.math.roundToInt

/** The bands as they are set now: the shared ones, else Flat (an older named preset still plays until a band or preset is picked here). */
private fun currentBands(app: com.ipodemu.App): IntArray = SharedEq.read(app.prefs.eqBands) ?: IntArray(5)

/** The Equaliser (plan D5, 13 Dec): the web's preset words and a slider per band, -12 to +12 dB, as the web's EqMenu. */
fun eqSheet(app: com.ipodemu.App) = SheetSpec("Equaliser", null, emptyList(), icon = Glyph.EQ,
    classic = com.ipodemu.playback.SharedEq.PRESETS.map { (n, b) -> SheetItem(n, Glyph.VOLUME) { setBands(app, b) } },
    body = { cols -> EqPanel(app, cols) })

private fun setBands(app: com.ipodemu.App, b: IntArray) {
    app.prefs.eqBands = SharedEq.write(b); app.prefs.eq = SharedEq.nameOf(b); app.player.applyEq()
}

@OptIn(androidx.compose.foundation.layout.ExperimentalLayoutApi::class)
@Composable
internal fun EqPanel(app: com.ipodemu.App, cols: SheetColours, wrap: Boolean = false) {
    var bands by remember { mutableStateOf(currentBands(app)) }
    val picked = SharedEq.nameOf(bands)
    Column(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 4.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
        // the presets in one row that scrolls sideways, so all five bands fit under them (the Treble row was below the sheet's edge)
        // (on a page that scrolls, [wrap]: all of them in sight, as on the web, 5b3)
        val presets: @Composable () -> Unit = {
            for ((name, b) in SharedEq.PRESETS) {
                val on = picked == name
                Box(Modifier.lively().heightIn(min = 44.dp).clip(RoundedCornerShape(22.dp)).background(if (on) cols.accent() else cols.line)
                    .semantics { contentDescription = name; stateDescription = if (on) "On" else "Off" }
                    .clickable { bands = b.copyOf(); setBands(app, bands) }.padding(horizontal = 16.dp, vertical = 10.dp), contentAlignment = Alignment.Center) {
                    KitTxt(name, KitStyle.BODY, ipod = 14f, weight = FontWeight.SemiBold, color = if (on) Color(DesignColour.readableOn(cols.accent().toArgbInt())) else cols.ink, maxLines = 1)
                }
            }
        }
        if (wrap) androidx.compose.foundation.layout.FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) { presets() }
        else Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) { presets() }
        // big letters: a band's name and its dB on a line of their own over the slider ("Presence" was cut at the side of it, 3r5)
        val big = androidx.compose.ui.platform.LocalDensity.current.fontScale > 1.2f
        for (i in 0 until 5) {
            val slider = @Composable { EqSlider(bands[i], cols, SharedEq.BAND_NAMES[i]) { v -> if (v != bands[i]) { bands = bands.copyOf().also { it[i] = v }; setBands(app, bands) } } }
            val db = (if (bands[i] > 0) "+" else "") + "${bands[i]} dB"
            if (big) Column {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    KitTxt(SharedEq.BAND_NAMES[i], KitStyle.BODY, ipod = 14f, weight = FontWeight.SemiBold, color = cols.ink, maxLines = 1)
                    KitTxt(SharedEq.HZ_LABELS[i], KitStyle.SMALL, ipod = 11f, color = cols.dim, maxLines = 1, modifier = Modifier.weight(1f))
                    KitTxt(db, KitStyle.SMALL, ipod = 12f, weight = FontWeight.SemiBold, color = cols.ink, maxLines = 1)
                }
                slider()
            } else Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                Column(Modifier.width(92.dp)) {
                    KitTxt(SharedEq.BAND_NAMES[i], KitStyle.BODY, ipod = 14f, weight = FontWeight.SemiBold, color = cols.ink, maxLines = 1)
                    KitTxt(SharedEq.HZ_LABELS[i], KitStyle.SMALL, ipod = 11f, color = cols.dim, maxLines = 1)
                }
                Box(Modifier.weight(1f)) { slider() }
                KitTxt(db, KitStyle.SMALL, ipod = 12f, weight = FontWeight.SemiBold, color = cols.ink, maxLines = 1, modifier = Modifier.width(52.dp))
            }
        }
    }
}


/** One band, -12 to +12 dB: tap or drag; filled from the middle (0 dB) to the value. */
@Composable
private fun EqSlider(value: Int, cols: SheetColours, name: String, onChange: (Int) -> Unit) {
    var width by remember { mutableFloatStateOf(1f) }
    fun at(x: Float) = ((x / width).coerceIn(0f, 1f) * 24f - 12f).roundToInt()
    Box(Modifier.fillMaxWidth().height(40.dp).semantics { contentDescription = name; stateDescription = "$value dB" }
        .pointerInput(Unit) { detectTapGestures { o -> onChange(at(o.x)) } }
        .pointerInput(Unit) { detectHorizontalDragGestures { ch, _ -> ch.consume(); onChange(at(ch.position.x)) } }) {
        Canvas(Modifier.fillMaxWidth().height(40.dp)) {
            width = size.width
            val y = size.height / 2; val mid = size.width / 2; val x = size.width * (value + 12) / 24f
            drawLine(cols.line, Offset(0f, y), Offset(size.width, y), strokeWidth = 6.dp.toPx())
            drawLine(cols.accent(), Offset(mid, y), Offset(x, y), strokeWidth = 6.dp.toPx())
            drawCircle(Color.White, 11.dp.toPx(), Offset(x.coerceIn(11.dp.toPx(), size.width - 11.dp.toPx()), y))
        }
    }
}
