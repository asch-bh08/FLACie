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
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.ipodemu.Prefs
import kotlin.math.PI
import kotlin.math.cos

/**
 * The breathing cover (4d6; 4j4, 24 Dec): the big cover of Now Playing itself moves softly with the music, on unless switched off by the last row under the visualisers (4j0).
 * No cover is in, behind or above a graph. The web's is the same (flacie.js npWave's breathe, TrackInfoPanel.razor's .viz-cover).
 */
internal object VizCover {
    private var state by mutableStateOf<Boolean?>(null)
    fun on(p: Prefs): Boolean = state ?: p.vizCover
    fun set(p: Prefs, on: Boolean) { state = on; p.vizCover = on }
    /** The graph a page kept from before opens on: the breathing cover was one of them then, and is the wall's switch now. */
    fun opened(graph: String?): String? = graph?.takeIf { it != "breathe" }
    /** How far from the top the room of a graph behind the player begins, in dp: under its name; Dust and Aura fill it all. */
    fun top(mode: String): Int = if (mode == "dust" || mode == "aura") 0 else 120

    /** What the switch does, under its name (4j0, 24 Dec): the cover stands above the graph now, so no word of "behind". */
    const val LINE = "Moves softly with the music"
    /** What a screen reader says of the switch: its name, whether it is on, and what it does. */
    fun says(on: Boolean): String = "Breathing cover, ${if (on) "on" else "off"}. $LINE"

    /** One breath, in seconds, and how often it is moved on: steps of under half a pixel, so more often would only cost battery. */
    const val BREATH = 3.6f
    const val STEP_MS = 66L
    /** How much bigger the cover is [t] seconds into the song's play: a slow swell, deeper where the song is loud ([level], 0 to 1, the bars' own). The web's numbers. */
    fun swell(t: Float, level: Float): Float = (.5f - .5f * cos(t * 2 * PI.toFloat() / BREATH)) * (.008f + .016f * level.coerceIn(0f, 1f))
}

/** The switch: the name and what it does. */
@Composable
internal fun VizCoverRow(accent: Color, ground: Color, modifier: Modifier = Modifier) {
    val prefs = LocalApp.current.prefs; val on = VizCover.on(prefs); val ink = Color(0xFFF4EFE6); val shape = RoundedCornerShape(18.dp)
    Box(modifier.fillMaxWidth()) {
        Row(Modifier.lively().widthIn(max = 380.dp).fillMaxWidth().heightIn(min = 60.dp).clip(shape).background(ground.copy(alpha = .55f))
            .semantics(mergeDescendants = true) { contentDescription = VizCover.says(on); role = Role.Switch }
            .clickable { VizCover.set(prefs, !on) }.padding(horizontal = 14.dp, vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Column(Modifier.weight(1f).clearAndSetSemantics { }) {
                KitTxt("Breathing cover", KitStyle.SMALL, ipod = 14f, color = ink, weight = FontWeight.SemiBold, maxLines = 2)
                KitTxt(VizCover.LINE, KitStyle.SMALL, ipod = 13f, color = ink.copy(alpha = .72f), maxLines = 2)
            }
            Switch(on, accent = accent)
        }
    }
}
