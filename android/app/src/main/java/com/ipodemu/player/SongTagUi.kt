package com.ipodemu.player

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.vector.PathParser
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.ipodemu.library.AudioFacts
import com.ipodemu.library.DownloadTag
import com.ipodemu.library.DownloadTags
import com.ipodemu.library.SongLabel
import com.ipodemu.library.SongLabels
import com.ipodemu.library.TapToEar
import com.ipodemu.library.Track
import com.ipodemu.library.TrackSource
import com.ipodemu.library.hiRes
import com.ipodemu.library.matchKey

/** The signs in front of a song's label (4u6), the web's drawings (kit.css .s-lb-i); Jellyfin's own mark is [JellyfinMark]. "phone": the song is on this phone, the one mark with a tick (4z4). */
private val signs by lazy {
    mapOf(
        "nas" to "M5.5 4h13a1.5 1.5 0 0 1 1.5 1.5v4a1.5 1.5 0 0 1-1.5 1.5h-13a1.5 1.5 0 0 1-1.5-1.5v-4a1.5 1.5 0 0 1 1.5-1.5zM5.5 13h13a1.5 1.5 0 0 1 1.5 1.5v4a1.5 1.5 0 0 1-1.5 1.5h-13a1.5 1.5 0 0 1-1.5-1.5v-4a1.5 1.5 0 0 1 1.5-1.5zM7.5 7.5h.01M7.5 16.5h.01",
        "phone" to "M7.5 2.5h9a2 2 0 0 1 2 2v15a2 2 0 0 1-2 2h-9a2 2 0 0 1-2-2v-15a2 2 0 0 1 2-2zM9 12.3l2.2 2.2 4-4.6",
        "cloud" to "M7 18.5a4.5 4.5 0 0 1-.4-9A6 6 0 0 1 18 11a3.8 3.8 0 0 1-.5 7.5z",
        "dl" to "M12 4v11M7 10.5l5 5 5-5M5 20h14",
    ).mapValues { PathParser().parsePathString(it.value).toPath() }
}

/** One sign, in one colour. */
@Composable
internal fun SourceSign(mark: String, color: Color, size: Dp) = Canvas(Modifier.size(size)) {
    if (mark == "jf") JellyfinMark.draw(this, color)
    else signs[mark]?.let { p -> scale(this.size.minDimension / 24f, Offset.Zero) { drawPath(p, color, style = Stroke(2f, cap = StrokeCap.Round, join = StrokeJoin.Round)) } }
}

/** A song's label, or null when it has none. Only a song that is not in the library follows its download: the thousands that are ask nothing. */
@Composable
internal fun rememberSongLabel(t: Track, album: Boolean = false, plain: Boolean = false, heard: TapToEar.Info? = null): SongLabel? {
    if (!Tweaks.badges || com.ipodemu.library.LiveRadio.isLive(t)) return null
    val quality = rememberRowLabel(t)?.removePrefix("✦ ") ?: ""
    val stream = TapToEar.byName(t)
    val running = if (plain || !stream && t.source != TrackSource.CLOUD) null else {
        val tags = LocalApp.current.library.tags
        tags.liveRev
        (tags.statusOf(t.matchKey, System.currentTimeMillis(), DownloadTags.cloudAdded(t), DownloadTags.isCloud(t)) as? DownloadTag.Downloading)?.stage
    }
    val m = LocalApp.current.offline
    val kept by remember(t.path, m) { derivedStateOf { m.stateRev; m.hasAny && m.stateOf(t.path) == com.ipodemu.library.offline.OfflineState.DONE } }
    return remember(t, quality, AudioFacts.version, running, heard, album, plain, kept) {
        SongLabels.of(t.source, quality, t.hiRes, AudioFacts.of(t)?.lossless ?: true, stream, TapToEar.known(t)?.let { TapToEar.quality(it) } ?: "",
            running, heard?.let { TapToEar.quality(it) }, album, plain, kept)
    }
}

/** The label (4u6, pick A): the sign in a coloured part of its own, the quality or the state beside it. [wide] adds what only a wide row has room for. */
@Composable
internal fun SongTag(label: SongLabel, modifier: Modifier = Modifier, wide: Boolean = false) {
    val q = when (label.kind) {
        "hires" -> KitTokens.fmtHiRes; "lossy" -> KitTokens.fmtLossy; "cloud" -> StreamingInk
        "dl" -> Color(KitTags.statusInk(StatusTone.ON, 0)); else -> LocalScheme.current.accent
    }
    Row(modifier.height(IntrinsicSize.Min).clip(RoundedCornerShape(9.dp)).background(q.copy(alpha = .18f)).clearAndSetSemantics { contentDescription = label.spoken }, verticalAlignment = Alignment.CenterVertically) {
        Box(Modifier.fillMaxHeight().width(22.dp).background(q), contentAlignment = Alignment.Center) { SourceSign(label.mark, Color(0xFF14181A), 14.dp) }
        val more = if (wide) label.more else ""
        // (an empty word keeps the height of the others)
        NoCutText(buildAnnotatedString { append(label.word.ifEmpty { " " }); if (more.isNotEmpty()) withStyle(SpanStyle(fontWeight = FontWeight.Medium)) { append(" $more") } },
            Modifier.padding(horizontal = if (label.word.isEmpty()) 0.dp else 6.dp, vertical = 3.dp), style = TextStyle(color = q, fontSize = 11.sp, fontFamily = DesignFonts.sans, fontWeight = FontWeight.Bold))
    }
}

/** The label of [t] where a list has nothing more to say about it. */
@Composable
internal fun SongTag(t: Track, modifier: Modifier = Modifier, wide: Boolean = false) { rememberSongLabel(t)?.let { SongTag(it, modifier, wide) } }

/** Where a row's label goes: at the right, or on a very narrow row (or with big text) before the artist, so the name keeps its room. */
internal object TagRoom {
    const val UNDER = 351f
    const val TIME = 421f
    private fun room(width: Int, fontScale: Float) = width / fontScale.coerceAtLeast(1f)
    fun under(width: Int, fontScale: Float) = room(width, fontScale) < UNDER
    /** The time steps aside for a label at the right on a phone, as on the web. */
    fun time(width: Int, fontScale: Float, label: Boolean) = !label || under(width, fontScale) || room(width, fontScale) >= TIME
}

/** The colour of the song that plays, from its own cover, whatever page is open (4u7); the page's until that is read. */
@Composable
internal fun rememberSongInk(t: Track): Color = rememberCoverRead(t.artKey).cols?.let { Color(it.main) } ?: LocalScheme.current.accent

/** Behind the song that plays only a breath of its colour, fading away to the right: no box, line or outline (4u7). */
internal fun Modifier.nowGlow(ink: Color?): Modifier = if (ink == null) this else drawBehind {
    drawRect(Brush.horizontalGradient(listOf(ink.copy(alpha = .15f), ink.copy(alpha = 0f)), endX = size.width * .6f))
}
