package com.ipodemu.player

import androidx.compose.foundation.layout.fillMaxWidth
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

/** The weak-signal and no-signal colours: a warm amber, and a soft red (readable on the dark themes, as the download tags' inks). */
private val WeakInk = Color(0xFFFFC46B)
private val OfflineInk = Color(0xFFFF9C9C)

/** Whether the signal line shows now (it takes the download tag's place in the mini bars, so their height never changes). */
@Composable
fun signalShown(snap: PlayerSnap): Boolean = snap.track != null && snap.signal != SignalState.ONLINE

/**
 * Why the music may stall, said where the song is (owner, 9 Dec: "some indication of why, when and where we're in offline mode"): "Weak signal ·
 * lower quality to keep playing", "No signal · playing songs on this phone". Nothing on a good line. One line; too long for the room, the short form
 * ("Weak signal"), never "…" (owner's rule).
 */
@Composable
fun SignalLine(snap: PlayerSnap, modifier: Modifier = Modifier, size: Float = 11.5f, align: TextAlign = TextAlign.Start) {
    if (!signalShown(snap)) return
    val app = LocalApp.current
    val long = SignalText.line(snap.signal, app.player.currentPlaysLocal(), app.player.currentLowQuality(), app.player.startingSlowly()) ?: return
    var short by remember(long) { mutableStateOf(false) }
    val text = if (short) SignalText.short(snap.signal) ?: long else long
    NoCutText(text, modifier.fillMaxWidth(),
        style = TextStyle(color = if (snap.signal == SignalState.OFFLINE) OfflineInk else WeakInk, fontSize = size.sp, fontWeight = FontWeight.SemiBold, fontFamily = LocalStyle.current.font, textAlign = align),
        onTooLong = if (short) null else ({ short = true }))
}
