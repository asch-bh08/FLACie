package com.ipodemu.player

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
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
 * and its light move softly behind whichever one is open. The web's is the same (TrackInfoPanel.razor's .viz-cover, flacie.js #viz-behind).
 */
internal object VizCover {
    private var state by mutableStateOf<Boolean?>(null)
    fun on(p: Prefs): Boolean = state ?: p.vizCover
    fun set(p: Prefs, on: Boolean) { state = on; p.vizCover = on }
    /** Round bars has the cover in its middle and the bit rate is no picture: nothing behind those. */
    fun behind(mode: String, on: Boolean): Boolean = on && mode != "halo" && mode != "rate" && mode != "breathe"
    /** The graph a page kept from before opens on: the breathing cover was one of them then, and is the wall's switch now. */
    fun opened(graph: String?): String? = graph?.takeIf { it != "breathe" }
    /** How much of the cover shows behind a graph (the web's opacity): the graph stays the brighter one. */
    const val BEHIND = .42f
}

/** [LiveGraph], with the breathing cover behind it while that is switched on. */
@Composable
internal fun CoveredGraph(mode: String, analysis: LiveAnalysis, playing: Boolean, height: Dp, accent: Color, tone: Color, ground: Color) {
    Box {
        if (VizCover.behind(mode, VizCover.on(LocalApp.current.prefs)))
            Box(Modifier.alpha(VizCover.BEHIND)) { LiveGraph("breathe", analysis, playing, height, accent, tone, ground, drive = false) }
        LiveGraph(mode, analysis, playing, height, accent, tone, ground)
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
                KitTxt("Behind the open one", KitStyle.SMALL, ipod = 13f, color = ink.copy(alpha = .72f), maxLines = 2)
            }
            Switch(on, accent = accent)
        }
    }
}
