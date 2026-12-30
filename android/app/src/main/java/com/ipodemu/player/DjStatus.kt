package com.ipodemu.player

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.ipodemu.playback.MicTurn

/**
 * What the DJ is doing after a press of the mic, for the bar above the mini player (as the web's DJ bar, 6 Nov): listening (with a level), then what it
 * heard and that it is thinking. Its words come after that as the mini bar's caption.
 */
class DjStatus {
    enum class Stage { NONE, LISTENING, THINKING, RESULT }

    var stage by mutableStateOf(Stage.NONE); private set
    var heard by mutableStateOf(""); private set
    /** The voice level, 0 to 1 (the recogniser's dB: about 0 is quiet, 8 is loud). */
    var level by mutableFloatStateOf(0f); private set

    fun listening() { stage = Stage.LISTENING; heard = ""; level = 0f; reply = "" }

    // the talk bar (4w8, docs/mockups/bar-words/k.html): the player's quality label opens into the words, yours and then the DJ's
    /** The DJ's answer while the player shows it; [replyUntil] on the elapsed clock is when it has been up long enough. */
    var reply by mutableStateOf(""); private set
    var replyUntil = 0L; private set
    /** How many talk boxes are on screen: with none, an answer is shown as a message as before. */
    var places by androidx.compose.runtime.mutableIntStateOf(0)
    /** The words so far, while the person is still talking. */
    fun hearing(text: String) { if (stage == Stage.LISTENING && text.isNotBlank()) heard = text }
    fun reply(text: String, now: Long) { reply = text.trim(); replyUntil = now + replyMs(reply) }
    fun replyDone() { reply = "" }
    /** What the DJ's voice is saying this moment (its captions), straight from the voice: a line between songs shows in the talk box too, as it is said (4z3). */
    var spoken by mutableStateOf(""); private set
    fun speaks(words: String?) { spoken = words?.trim().orEmpty() }
    /** Whose words the player shows: "you", "dj" or "" (nobody is talking). */
    val talkWho: String get() = if (reply.isNotEmpty()) "dj" else if ((stage == Stage.LISTENING || stage == Stage.THINKING) && heard.isNotBlank()) "you" else if (spoken.isNotEmpty()) "dj" else ""   // (there while words are written, not while the mic only waits, 4y3)
    val talkText: String get() = if (reply.isNotEmpty()) reply else if (talkWho == "you") heard else spoken
    fun level(rmsDb: Float) { level = (rmsDb / 8f).coerceIn(0f, 1f) }
    fun heard(text: String) { stage = Stage.THINKING; heard = text; level = 0f }
    /** The turn is over: the listening and working lines go; a result line stays until [clearResult] (it is shown for [MicTurn.RESULT_SHOW_MS]). */
    fun done() { if (stage != Stage.RESULT) clear() }
    /** What the request did, or why it did nothing (owner, 25 Nov: "…"). */
    fun result(text: String) { stage = Stage.RESULT; heard = text; level = 0f }
    /** The result line [text] has been shown long enough (a newer line is left alone). */
    fun clearResult(text: String) { if (stage == Stage.RESULT && heard == text) clear() }
    private fun clear() { stage = Stage.NONE; heard = ""; level = 0f }

    fun text(): String? = when (stage) {
        Stage.NONE -> null
        Stage.LISTENING -> MicTurn.LISTENING
        Stage.THINKING -> MicTurn.heard(heard)
        Stage.RESULT -> heard
    }

    companion object {
        /** How long an answer is up: about the time it takes to say, and a moment more. */
        fun replyMs(text: String): Long = text.split(' ').count { it.isNotBlank() } * 380L + 2500L
        /** The wait between two of the DJ's words as they appear. */
        fun wordMs(words: Int, total: Long): Long = (total / words.coerceAtLeast(1)).coerceIn(60L, 320L)
        /** The one the phone's mic buttons report to. */
        val now = DjStatus()
    }
}

@Composable
fun DjStatusBar(modifier: Modifier = Modifier) {
    val s = DjStatus.now
    val text = s.text()
    // a result line goes after a while
    androidx.compose.runtime.LaunchedEffect(s.stage, s.heard) { if (s.stage == DjStatus.Stage.RESULT) { val t = s.heard; kotlinx.coroutines.delay(MicTurn.RESULT_SHOW_MS); s.clearResult(t) } }
    AnimatedVisibility(text != null, modifier) {
        val sc = LocalScheme.current
        Row(Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 4.dp).clip(RoundedCornerShape(12.dp)).background(sc.accent.copy(alpha = 0.16f))
            .padding(horizontal = 12.dp, vertical = 8.dp).semantics { liveRegion = LiveRegionMode.Polite }, verticalAlignment = Alignment.CenterVertically) {
            if (s.stage == DjStatus.Stage.LISTENING) {
                // the level as a small bar, so it is clear the mic hears you
                val lv by animateFloatAsState(s.level, label = "dj-level")
                Box(Modifier.width(36.dp).height(6.dp).clip(RoundedCornerShape(3.dp)).background(sc.onBgDim.copy(alpha = 0.3f))) {
                    Box(Modifier.fillMaxWidth(0.08f + 0.92f * lv).height(6.dp).clip(RoundedCornerShape(3.dp)).background(sc.accent))
                }
                Box(Modifier.width(10.dp))
            }
            KitTxt(text ?: "", KitStyle.SMALL, ipod = 13f, color = sc.onBg, weight = FontWeight.SemiBold, maxLines = 2)
        }
    }
}
