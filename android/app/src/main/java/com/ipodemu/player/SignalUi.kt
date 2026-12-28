package com.ipodemu.player

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.wrapContentHeight
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.ui.Alignment
import androidx.compose.ui.draw.clip
import androidx.compose.ui.layout.layout
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.sp
import com.ipodemu.playback.SignalState
import com.ipodemu.playback.SignalText
import com.ipodemu.library.Track

/** The weak-signal and no-signal colours: a warm amber, and a soft red (readable on the dark themes, as the download tags' inks). */
private val WeakInk = Color(0xFFFFC46B)
private val OfflineInk = Color(0xFFFF9C9C)

/** Whether the signal line shows now (it takes the download tag's place in the mini bars, so their height never changes). */
@Composable
fun signalShown(snap: PlayerSnap): Boolean = snap.track != null && snap.signal != SignalState.ONLINE

/**
 * Why the music may stall, said where the song is (owner, 9 Dec: "…"), as a chip, not a
 * line of plain words (owner, 21 Dec, 3n6 / 3n7): the signal bars and what plays now. A weak signal that dropped the stream to Opus says "OPUS 128K"
 * in amber; no signal, playing the copy on the phone, shows its full specs in red (3n8 / 3o0: "…"). A tap says why and at what
 * quality, under it; not in the bars ([says] false): there a tap opens Now Playing as everywhere on them, and the words had no room (28 Dec). Nothing on a good line. Never "…": too long for the room, the words drop and the bars stay.
 */
@Composable
fun SignalLine(snap: PlayerSnap, modifier: Modifier = Modifier, size: Float = 11f, align: TextAlign = TextAlign.Start, tall: Boolean = false, says: Boolean = true) {
    if (!signalShown(snap)) return
    val app = LocalApp.current
    val local = app.player.currentPlaysLocal(); val low = app.player.currentLowQuality()
    val words = SignalText.chip(snap.signal, local, low, app.player.startingSlowly(), SignalUi.specs(snap.track)) ?: return
    val ink = if (snap.signal == SignalState.OFFLINE) OfflineInk else WeakInk
    var open by remember(snap.signal, words) { mutableStateOf(false) }
    var bare by remember(words) { mutableStateOf(false) }
    Column(modifier, horizontalAlignment = if (align == TextAlign.Center) Alignment.CenterHorizontally else Alignment.Start) {
        Row((if (tall) Modifier.lively().fingerBelow().clickable(onClickLabel = "What this means") { open = !open }.wrapContentHeight(Alignment.Top).chipBottom() else Modifier.lively()).clip(RoundedCornerShape(6.dp)).background(ink.copy(alpha = .16f)).then(if (tall) Modifier else if (!says) Modifier else Modifier.clickable(onClickLabel = "What this means") { open = !open })
            .padding(horizontal = 6.dp, vertical = 2.dp).semantics(mergeDescendants = true) { contentDescription = (SignalText.short(snap.signal) ?: "") + ", " + words },
            verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(5.dp)) {
            if (!bare) NoCutText(words, Modifier,
                style = TextStyle(color = ink, fontSize = size.sp, fontWeight = FontWeight.Bold, fontFamily = LocalStyle.current.font, letterSpacing = .04.em),
                onTooLong = { bare = true })
            // (after the words: no sign stands left of the quality, 4k9)
            GlyphIcon(if (snap.signal == SignalState.OFFLINE) Glyph.SIGNAL_OFF else Glyph.SIGNAL_WEAK, Modifier.size((size + 2).dp), ink)
        }
        if (open) SignalText.note(snap.signal, local, low)?.let { n ->
            KitTxt(n, KitStyle.SMALL, ipod = size, color = ink, maxLines = 4, modifier = Modifier.padding(top = 4.dp))
        }
    }
}

/** The signal's chip under the song, with Jellyfin's mark in [mark]'s colour on the page's [tone] after it: the chip says the quality then, and the mark went with the quality's row
 *  on a weak signal (4j3, 25 Dec; the web's stays). [mark] null: no mark. */
@Composable
internal fun SignalWithSource(snap: PlayerSnap, mark: Color?, tone: Color, modifier: Modifier = Modifier, size: Float = 11f) {
    if (mark == null || !signalShown(snap)) { SignalLine(snap, modifier, size, tall = true); return }
    Row(modifier, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        SignalLine(snap, Modifier.weight(1f, fill = false), size, tall = true)
        JellyfinChip(mark, tone)
    }
}

private val ChipBottom = androidx.compose.ui.layout.HorizontalAlignmentLine { a, b -> maxOf(a, b) }
private fun Modifier.chipBottom(): Modifier = layout { m, c -> val p = m.measure(c); layout(p.width, p.height, mapOf(ChipBottom to p.height)) { p.place(0, 0) } }

/** A small chip right under another button: its taps reach down to a finger's height, away from the one above it; it is drawn, and takes room, as it is. */
private fun Modifier.fingerBelow(): Modifier = layout { m, c ->
    val p = m.measure(c.copy(minHeight = 44.dp.roundToPx(), maxHeight = maxOf(c.maxHeight, 44.dp.roundToPx())))
    layout(p.width, p[ChipBottom].takeIf { it != androidx.compose.ui.layout.AlignmentLine.Unspecified } ?: p.height) { p.place(0, 0) }
}

object SignalUi {
    /** The full specs of what plays, "FLAC 16-bit / 44.1 kHz" for a lossless file, else the short quality ("AAC 256"). */
    fun specs(t: Track?): String? {
        val f = t?.let { com.ipodemu.library.AudioFacts.of(it) } ?: return null
        val name = com.ipodemu.playback.CarLabel.plainCodec(f.codec)
        return if (f.lossless && f.depth > 0 && f.rate > 0) "$name ${f.depth}-bit / ${khz(f.rate)} kHz"
            else com.ipodemu.playback.CarLabel.quality(f.codec, f.rate, f.depth, f.kbps, f.lossless, f.hiRes)
    }
    private fun khz(rate: Int) = if (rate % 1000 == 0) (rate / 1000).toString() else String.format(java.util.Locale.ROOT, "%.1f", rate / 1000.0)
}
