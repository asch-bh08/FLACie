package com.ipodemu.player

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp

/*
 * NEW LOOK "popups": the web's DJ pop-up (living-sleeve.css .dj-pop, owner 3 Dec: "the DJ pop on web is the best design ... the DJ page you made
 * for phone isn't the same") on the phone, for the DJ panel and every other menu and pop-up: one solid ground (the cover's ground with a tenth of
 * black, as color-mix(ground 90%, #000)), an accent rim, the title in the bold sans with its icon, the groups in bold sans capitals, the choices
 * as one segmented bar with the picked one filled in the accent (the web's .seg), and plain rows. Rollback: Settings > New looks.
 */

/** The DJ pop-up's ground: the cover's ground with a tenth of black (the web's color-mix(in srgb, var(--ground) 90%, #000)). */
fun popGround(ground: Color): Color = lerp(ground, Color.Black, .10f)

/** The pop-up's title: its icon and the name in the bold sans (the web's .dj-pop-title), not the serif. */
@Composable
fun PopTitle(text: String, glyph: Glyph?, ink: Color, modifier: Modifier = Modifier) {
    Row(modifier.heightIn(min = 44.dp).semantics(mergeDescendants = true) { heading() }, verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        if (glyph != null) GlyphIcon(glyph, Modifier.size(24.dp), ink)
        KitTxt(text, KitStyle.BODY, ipod = 20f, weight = FontWeight.Bold, color = ink, maxLines = 2)
    }
}

/** A group's heading: bold sans capitals, letter-spaced, dimmed (the web's .dj-pop h3). */
@Composable
fun PopGroup(text: String, color: Color, modifier: Modifier = Modifier) {
    KitTxt(text.uppercase(), KitStyle.SMALL, ipod = 12.5f, weight = FontWeight.Bold, color = color,
        modifier = modifier.semantics { heading() }, maxLines = 2)
}

/**
 * One choice of a few (the web's .seg): one rounded bar, each choice a segment sharing its width, the picked one filled in the accent with dark
 * words. More than four wrap onto a second line, as the web's do.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun PopSegmented(labels: List<String>, picked: Int, accent: Color, ink: Color, modifier: Modifier = Modifier, perRow: Int = 0, onPick: (Int) -> Unit) {
    FlowRow(
        modifier.fillMaxWidth().clip(RoundedCornerShape(18.dp)).background(ink.copy(alpha = .10f)).padding(4.dp),
        horizontalArrangement = Arrangement.spacedBy(4.dp), verticalArrangement = Arrangement.spacedBy(4.dp),
        maxItemsInEachRow = if (perRow > 0) perRow else if (labels.size <= 4) labels.size.coerceAtLeast(1) else 5,
    ) {
        labels.forEachIndexed { i, l ->
            val on = i == picked
            Box(
                Modifier.weight(1f).lively().heightIn(min = 44.dp).clip(RoundedCornerShape(14.dp)).background(if (on) accent else Color.Transparent)
                    .semantics { role = Role.RadioButton; selected = on; contentDescription = l }.clickable { onPick(i) }.padding(horizontal = 8.dp),
                contentAlignment = Alignment.Center,
            ) {
                KitTxt(l, KitStyle.BODY, ipod = 15f, weight = FontWeight.Bold, color = if (on) Color(0xFF1A120C) else ink, align = TextAlign.Center, maxLines = 1)
            }
        }
    }
}
