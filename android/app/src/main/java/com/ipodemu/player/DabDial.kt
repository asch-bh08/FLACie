package com.ipodemu.player

import android.graphics.Bitmap
import android.graphics.Paint
import android.graphics.Typeface
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawWithCache
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.ipodemu.library.LiveRadio

/** One station on the dial. */
internal data class DialStop(val id: String, val name: String, val kind: DialKind, val logo: String = "")

/** What is truly known of a DAB station: its pills and its facts, never a multiplex or a frequency (the web's DabDial.Known). */
internal object DabKnown {
    fun pills(st: LiveRadio.Station?): List<String> = if (st == null) emptyList() else listOfNotNull(st.codec.ifEmpty { null }?.uppercase(), st.bitrate.takeIf { it > 0 }?.let { "$it kbps" })
    fun facts(st: LiveRadio.Station?): List<Pair<String, String>> {
        if (st == null) return emptyList()
        fun cap(s: String) = s.replaceFirstChar(Char::uppercase)
        return buildList {
            st.tags.firstOrNull()?.takeIf { it.isNotEmpty() }?.let { add("Kind" to cap(it)) }
            if (st.country.isNotEmpty()) add("Country" to st.country)
            if (st.language.isNotEmpty()) add("Language" to st.language.split(',').map { it.trim() }.filter { it.isNotEmpty() }.joinToString(", ") { cap(it) })
            if (st.quality.isNotEmpty()) add("You hear" to "Internet stream, ${st.quality}")
        }
    }
    /** The station [by] places from [shown] (round the end), and the one a swipe of [dx] would change to: 0 while it is too short to change anything. */
    fun at(index: Int, by: Int, size: Int): Int = Math.floorMod(index + by, size)
    fun swipe(dx: Float, enough: Float): Int = if (kotlin.math.abs(dx) < enough) 0 else if (dx < 0) 1 else -1
}

private val Amber = Color(0xFFFFB35C)
private val AmberPale = Color(0xFFFFD6A3)

/** The dots lit for [text] in a grid [rows] high: (wide, lit). */
private fun dots(text: String, rows: Int, size: Float): Pair<Int, BooleanArray> {
    val p = Paint(Paint.ANTI_ALIAS_FLAG).apply { textSize = size; typeface = Typeface.DEFAULT_BOLD; color = android.graphics.Color.WHITE }
    val w = kotlin.math.ceil(p.measureText(text)).toInt() + 2
    val b = Bitmap.createBitmap(w, rows, Bitmap.Config.ARGB_8888)
    android.graphics.Canvas(b).drawText(text, 1f, rows / 2f + 1 - (p.ascent() + p.descent()) / 2, p)
    val px = IntArray(w * rows); b.getPixels(px, 0, w, 0, 0, w, rows); b.recycle()
    return w to BooleanArray(px.size) { (px[it] ushr 24) > 105 }
}

/** [text]'s dots, [cols] columns of them, [step] apart: made once for a size, then only drawn. */
private fun Modifier.dotGrid(wide: Int, lit: BooleanArray, rows: Int, step: Dp, cols: Int) = drawWithCache {
    val s = step.toPx(); val on = Path(); val off = Path()
    for (r in 0 until rows) for (q in 0 until cols) {
        val to = if (q < wide && lit[r * wide + q]) on else off
        to.addRect(androidx.compose.ui.geometry.Rect(Offset(q * s + s * .12f, r * s + s * .12f), Size(s * .76f, s * .76f)))
    }
    onDrawBehind { drawPath(off, Amber.copy(alpha = .08f)); drawPath(on, Amber) }
}

/** The name in letters of dots; too long for dots that can still be read, in words, on two lines if need be. */
@Composable
private fun DotName(name: String, modifier: Modifier = Modifier) = BoxWithConstraints(modifier.semantics { contentDescription = name }) {
    val step = 3.dp; val cols = (maxWidth / step).toInt()
    val made = remember(name, cols) { (19 downTo 12).asSequence().map { dots(name, 20, it.toFloat()) }.firstOrNull { it.first <= cols } }
    if (made == null) KitTxt(name, KitStyle.BODY, ipod = 22f, color = AmberPale, weight = FontWeight.Bold, maxLines = 4)
    else Box(Modifier.width(step * cols).height(step * 20).dotGrid(made.first, made.second, 20, step, cols))
}

/** The line under the name, whole and in plain letters (5c0): what it is small above the song. */
@Composable
private fun DabWords(text: String) {
    val song = text.removePrefix(ON_AIR_NOW)
    Column(Modifier.fillMaxWidth().semantics(mergeDescendants = true) {}) {
        if (song != text) KitTxt("On air now", KitStyle.SMALL, ipod = 13f, color = Color(0xFFE0A765), weight = FontWeight.SemiBold)
        KitTxt(song, KitStyle.BODY, ipod = 17f, color = Color(0xFFFFE3BF), weight = FontWeight.SemiBold, maxLines = 4)
    }
}
private const val ON_AIR_NOW = "On air now: "

@Composable
private fun KeyName(name: String) = KitTxt(name, KitStyle.SMALL, ipod = 12f, color = Color.White, weight = FontWeight.SemiBold, maxLines = 4, align = androidx.compose.ui.text.style.TextAlign.Center)

/** A row of keys, all as tall as the one with the most lines needs and no taller: the names are measured first, unseen (asked beforehand, a text gave the height of all its four lines). */
@Composable
private fun KeyRow(per: Int, gap: Dp, names: List<String>, keys: @Composable () -> Unit) =
    androidx.compose.ui.layout.Layout(contents = listOf({ for (n in names) Box(Modifier.padding(horizontal = 4.dp)) { KeyName(n) } }, keys)) { (words, boxes), c ->
        val g = gap.roundToPx(); val w = (c.maxWidth - g * (per - 1)) / per
        // (8 over the picture, 34 of picture, 6 to the name, 8 under it)
        val h = maxOf(58.dp.roundToPx(), 56.dp.roundToPx() + (words.maxOfOrNull { it.measure(androidx.compose.ui.unit.Constraints(maxWidth = w)).height } ?: 0))
        val set = boxes.map { it.measure(androidx.compose.ui.unit.Constraints.fixed(w, h)) }
        layout(c.maxWidth, h) { set.forEachIndexed { i, k -> k.place(i * (w + g), 0) } }
    }

/** A moving meter while a station plays, twelve steps a second (not every frame); still and low when it does not. */
@Composable
internal fun DabMeter(playing: Boolean, modifier: Modifier = Modifier, color: Color = Amber, bars: Int = 24) {
    var ph by remember { mutableStateOf(0f) }
    if (playing && Tweaks.motion) SeenEffect(Unit) { val t0 = System.nanoTime(); while (true) { ph = (System.nanoTime() - t0) / 1e9f; kotlinx.coroutines.delay(83) } }
    Canvas(modifier) {
        val gap = 3.dp.toPx(); val w = minOf(5.dp.toPx(), (size.width - gap * (bars - 1)) / bars)
        for (i in 0 until bars) {
            val top = .3f + .7f * kotlin.math.abs(kotlin.math.sin(i * 1.7f + 1))
            val beat = .28f + .09f * (i * 7 % 6)
            val tri = (ph / beat % 2f).let { if (it > 1f) 2f - it else it }
            val h = size.height * if (!playing) .06f else .2f + (top - .2f) * tri
            drawRoundRect(color, Offset(i * (w + gap), (size.height - h) / 2), Size(w, h), CornerRadius(w / 2))
        }
    }
}

/**
 * The station dial (4l9, 4w1; the web's DabDial): a radio with a display and six keys, on the Radio page and, [mini], in Up next. A key or an arrow
 * changes station at once; a swipe over the display says which one it would be and changes on release only.
 */
@OptIn(androidx.compose.foundation.layout.ExperimentalLayoutApi::class)
@Composable
internal fun DabDial(stops: List<DialStop>, on: String?, start: String?, playing: Boolean, air: String, words: String, pills: List<String>, facts: List<Pair<String, String>>,
    busy: String?, modifier: Modifier = Modifier, mini: Boolean = false, /** what a station plays now, by its stop's id (4l9) */ now: (String) -> com.ipodemu.library.StationSong? = { null }, onTuned: (String) -> Unit) {
    if (stops.isEmpty()) return
    val index = stops.indexOfFirst { it.id == (on ?: start) }.coerceAtLeast(0); val s = stops[index]
    val down = stops[DabKnown.at(index, -1, stops.size)]; val up = stops[DabKnown.at(index, 1, stops.size)]
    var info by remember { mutableStateOf(false) }
    var dx by remember { mutableStateOf(0f) }; var held by remember { mutableStateOf(false) }
    fun song(x: DialStop) = if (x.id == on) null else now(x.id)
    fun said(x: DialStop) = song(x)?.let { "${x.name}, now ${it.words}" } ?: x.name
    val prev by rememberUpdatedState(down); val next by rememberUpdatedState(up)
    val tune by rememberUpdatedState { id: String -> if (id != on) onTuned(id) }
    val enough = with(LocalDensity.current) { 56.dp.toPx() }; val give = rememberGive(); val free = enough * .75f
    BoxWithConstraints(modifier.fillMaxWidth().clip(RoundedCornerShape(if (mini) 22.dp else 26.dp)).background(Brush.verticalGradient(listOf(Color(0xFF2A2F32), Color(0xFF181C1E)))).padding(if (mini) 12.dp else 16.dp)) {
        val narrow = maxWidth < 460.dp; val per = if (maxWidth < 760.dp) 3 else 6   // (room for the stations' whole names, 5c1)
        Column(verticalArrangement = Arrangement.spacedBy(14.dp)) {
            Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(Color(0xFF0B0806)).border(1.dp, Color(0x1AFFFFFF), RoundedCornerShape(16.dp))
                .pointerInput(stops.size) {
                    detectHorizontalDragGestures(onDragStart = { held = true; dx = 0f }, onDragCancel = { held = false; dx = 0f; give.home() },
                        onDragEnd = { val by = DabKnown.swipe(dx, enough); held = false; dx = 0f; give.home(); if (stops.size > 1) { if (by > 0) tune(next.id) else if (by < 0) tune(prev.id) } }) { change, d -> change.consume(); dx += d; val go = dx * .35f; give.hold(go.coerceIn(-free, free), GiveCurve.past(go, -free, free), 24f) }   // (it stood dead once it was far enough)
                }
                .padding(if (narrow) 13.dp else 16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Column(Modifier.graphicsLayer { translationX = give.px }, verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(if (narrow) 12.dp else 16.dp)) {
                        StationPictureBox(s.name, Modifier.width(if (narrow) 62.dp else 92.dp), logo = s.logo, corner = 10.dp)
                        DotName(com.ipodemu.playback.CarText.station(s.name), Modifier.weight(1f))
                    }
                    if (info && facts.isNotEmpty()) Column(verticalArrangement = Arrangement.spacedBy(5.dp)) {
                        for ((k, v) in facts) Row(horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                            KitTxt(k, KitStyle.SMALL, ipod = 13f, color = Color(0xFFE0A765), modifier = Modifier.width(76.dp))
                            KitTxt(v, KitStyle.SMALL, ipod = 13f, color = AmberPale, weight = FontWeight.SemiBold, maxLines = 4, modifier = Modifier.weight(1f))
                        }
                    } else DabWords(words)
                }
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(7.dp)) {
                        val red = if (playing) Color(0xFFFF6259) else Color(0xFFC4BDB3)
                        Box(Modifier.size(9.dp).clip(CircleShape).background(red))
                        KitTxt(air, KitStyle.SMALL, ipod = 12f, color = red, weight = FontWeight.ExtraBold)
                    }
                    DabMeter(playing, Modifier.weight(1f).height(26.dp))
                }
                if (pills.isNotEmpty() || facts.isNotEmpty()) Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    // (INFO keeps its whole width; with big text on a narrow phone the marks take a second line, "IN" stood there, 31 Dec)
                    androidx.compose.foundation.layout.FlowRow(Modifier.weight(1f), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) { pills.forEachIndexed { i, p -> QuietWord(p, AmberPale, if (i == 0) FontWeight.Bold else FontWeight.Medium) } }   // (words without a box, as every quality label: 5b0)
                    if (facts.isNotEmpty()) Box(Modifier.lively().widthIn(min = 60.dp).heightIn(min = 44.dp).clip(RoundedCornerShape(12.dp)).background(if (info) Amber else Color.Transparent)
                        .border(1.5.dp, Amber.copy(alpha = .5f), RoundedCornerShape(12.dp)).semantics { contentDescription = "Info"; role = Role.Button; selected = info }.clickable { info = !info }.padding(horizontal = 13.dp), contentAlignment = Alignment.Center) {
                        KitTxt("INFO", KitStyle.SMALL, ipod = 13f, color = if (info) Color(0xFF17100A) else AmberPale, weight = FontWeight.ExtraBold)
                    }
                }
                val will = if (held) DabKnown.swipe(dx, enough).let { if (stops.size < 2 || it == 0) "Slide further to change" else "Let go for ${if (it > 0) up.name else down.name}" }
                    else busy?.takeIf { it.isNotEmpty() && !(it == s.name && playing) }?.let { "Changing to $it" }
                // held far enough: also what that station plays now, where it is known
                val would = if (held && stops.size > 1) DabKnown.swipe(dx, enough).let { if (it == 0) null else song(if (it > 0) up else down) } else null
                if (will != null) Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(Amber).padding(horizontal = 12.dp, vertical = 8.dp).semantics { liveRegion = LiveRegionMode.Polite },
                    verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    if (would != null) AirCover(would)
                    Column(Modifier.weight(1f)) {
                        KitTxt(will, KitStyle.SMALL, ipod = 14f, color = Color(0xFF17100A), weight = FontWeight.Bold, maxLines = 4)
                        if (would != null) KitTxt(would.words, KitStyle.SMALL, ipod = 13f, color = Color(0xFF17100A), maxLines = 4)
                    }
                }
            }
            val step: @Composable (Boolean, Modifier) -> Unit = { isUp, m ->
                val to = if (isUp) up else down
                Box(m.lively().heightIn(min = if (narrow) 48.dp else 58.dp).clip(RoundedCornerShape(14.dp)).background(Color(0x14FFFFFF))
                    .semantics { contentDescription = (if (isUp) "Station up: " else "Station down: ") + said(to); role = Role.Button }.clickable(enabled = stops.size > 1) { tune(to.id) }, contentAlignment = Alignment.Center) {
                    GlyphIcon(if (isUp) Glyph.CHEVRON else Glyph.BACK, Modifier.size(24.dp), Color.White)
                }
            }
            val keys: @Composable (Modifier) -> Unit = { m ->
                Column(m, verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    for (row in stops.take(6).withIndex().chunked(per)) KeyRow(per, if (narrow) 6.dp else 8.dp, row.map { com.ipodemu.playback.CarText.station(it.value.name) }) {
                        for ((i, p) in row) Box(Modifier.lively().clip(RoundedCornerShape(14.dp)).background(Color(0x14FFFFFF))
                            .then(if (p.id == on) Modifier.border(2.dp, Color(0xFFFF6259), RoundedCornerShape(14.dp)) else Modifier)
                            .semantics(mergeDescendants = true) { contentDescription = "Preset ${i + 1}: ${said(p)}"; role = Role.Button; selected = p.id == on }.clickable { tune(p.id) }) {
                            KitTxt("${i + 1}", KitStyle.SMALL, ipod = 12f, color = Color.White.copy(alpha = .7f), weight = FontWeight.Bold, modifier = Modifier.padding(start = 8.dp, top = 6.dp))
                            Column(Modifier.fillMaxWidth().padding(horizontal = 4.dp, vertical = 8.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                StationPictureBox(p.name, Modifier.width(34.dp), logo = p.logo, corner = 6.dp)
                                KeyName(com.ipodemu.playback.CarText.station(p.name))
                            }
                        }
                    }
                }
            }
            if (narrow) Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                keys(Modifier.fillMaxWidth())
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) { step(false, Modifier.weight(1f)); step(true, Modifier.weight(1f)) }
            } else Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) { step(false, Modifier.width(52.dp)); keys(Modifier.weight(1f)); step(true, Modifier.width(52.dp)) }
        }
    }
}
