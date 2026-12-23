package com.ipodemu.player

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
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
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.ipodemu.Prefs
import com.ipodemu.playback.LiveAnalysis

/**
 * The breathing cover (4d6, 23 Dec): no visualiser of its own any more but a small switch over the wall of them, on unless switched off. On, the cover
 * and its light move with whichever one is open, in a place of its own: a graph is never drawn over the album art. The web's is the same (TrackInfoPanel.razor's .viz-cover, flacie.js #viz-behind).
 */
internal object VizCover {
    private var state by mutableStateOf<Boolean?>(null)
    fun on(p: Prefs): Boolean = state ?: p.vizCover
    fun set(p: Prefs, on: Boolean) { state = on; p.vizCover = on }
    /** Round bars has the cover in its middle and the bit rate is no picture: nothing behind those. */
    fun behind(mode: String, on: Boolean): Boolean = on && mode != "halo" && mode != "rate" && mode != "breathe"
    /** The graph a page kept from before opens on: the breathing cover was one of them then, and is the wall's switch now. */
    fun opened(graph: String?): String? = graph?.takeIf { it != "breathe" }
    /** How far from the top the room of a graph behind the player begins, in dp: under its name; Dust and Aura without the cover fill it all. */
    fun top(mode: String, on: Boolean): Int = if ((mode == "dust" || mode == "aura") && !behind(mode, on)) 0 else 120
    /** Beside the graph where the room is wide, else over it (living-sleeve.css, the same numbers). */
    fun beside(w: Float, h: Float): Boolean = w >= h * 1.5f
    /** The cover's share of the room and the graph's; what is left is the gap between them. With little height (a small phone) the graph keeps most of it. */
    fun shares(beside: Boolean, h: Float = 1000f): Pair<Float, Float> = if (beside) .36f to .62f else if (h <= 460f) .36f to .63f else .44f to .54f
}

/** [LiveGraph], with the breathing cover over or beside it while that is switched on. */
@Composable
internal fun CoveredGraph(mode: String, analysis: LiveAnalysis, playing: Boolean, height: Dp, accent: Color, tone: Color, ground: Color) {
    if (!VizCover.behind(mode, VizCover.on(LocalApp.current.prefs))) { LiveGraph(mode, analysis, playing, height, accent, tone, ground); return }
    BoxWithConstraints(Modifier.fillMaxWidth().height(height)) {
        val beside = VizCover.beside(maxWidth.value, height.value); val (c, g) = VizCover.shares(beside, height.value)
        val ch = if (beside) height else height * c; val gh = if (beside) height else height * g
        Box(Modifier.align(Alignment.TopStart).fillMaxWidth(if (beside) c else 1f).height(ch)) { LiveGraph("breathe", analysis, playing, ch, accent, tone, ground, drive = false) }
        Box(Modifier.align(Alignment.BottomEnd).fillMaxWidth(if (beside) g else 1f).height(gh)) { LiveGraph(mode, analysis, playing, gh, accent, tone, ground) }
    }
}

/** The switch: the cover itself, small and breathing (still while it is off), the name and what it does. */
@Composable
internal fun VizCoverRow(analysis: LiveAnalysis, playing: Boolean, accent: Color, tone: Color, ground: Color, modifier: Modifier = Modifier) {
    val prefs = LocalApp.current.prefs; val on = VizCover.on(prefs); val ink = Color(0xFFF4EFE6); val shape = RoundedCornerShape(18.dp)
    Box(modifier.fillMaxWidth()) {
        Row(Modifier.lively().widthIn(max = 380.dp).fillMaxWidth().heightIn(min = 60.dp).clip(shape).background(ground.copy(alpha = .55f))
            .semantics(mergeDescendants = true) { contentDescription = "Breathing cover, ${if (on) "on" else "off"}"; role = Role.Switch }
            .clickable { VizCover.set(prefs, !on) }.padding(start = 8.dp, end = 14.dp, top = 8.dp, bottom = 8.dp),
            verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Box(Modifier.size(44.dp).clip(RoundedCornerShape(12.dp)).alpha(if (on) 1f else .45f)) { LiveGraph("breathe", analysis, playing && on, 44.dp, accent, tone, ground, small = true) }
            Column(Modifier.weight(1f).clearAndSetSemantics { }) {
                KitTxt("Breathing cover", KitStyle.SMALL, ipod = 14f, color = ink, weight = FontWeight.SemiBold, maxLines = 2)
                KitTxt("With the open one", KitStyle.SMALL, ipod = 13f, color = ink.copy(alpha = .72f), maxLines = 2)
            }
            Switch(on, accent = accent)
        }
    }
}
