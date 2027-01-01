package com.ipodemu.player

import androidx.lifecycle.repeatOnLifecycle
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.graphics.graphicsLayer
import android.graphics.Bitmap
import android.graphics.Paint
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.systemBarsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.clickable
import androidx.compose.foundation.border
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.graphics.drawscope.clipPath
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.layout.boundsInWindow
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.positionInParent
import androidx.compose.ui.layout.findRootCoordinates
import androidx.compose.ui.layout.positionInRoot
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.foundation.layout.heightIn
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import kotlin.math.PI
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.media3.common.C
import androidx.media3.common.util.UnstableApi
import com.ipodemu.library.AudioFacts
import com.ipodemu.library.Track
import com.ipodemu.playback.LiveAnalysis
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.sqrt

/** What the player knows about the file it is playing right now. */
internal data class AudioInfo(val codec: String, val lossless: Boolean, val sampleRate: Int, val channels: Int, val kbps: Int, val bits: Int) {
    /** Lossless and better than CD: more than 16 bits, or above 44.1 kHz (the one rule, [com.ipodemu.library.QualityRule]); unknown values never make a file Hi-Res. */
    val hiRes: Boolean get() = com.ipodemu.library.QualityRule.isHiRes(lossless, sampleRate, bits)
    val tier: String get() = when {
        hiRes -> "Hi-Res"
        lossless -> "Lossless"
        kbps >= 256 -> "High"
        kbps > 0 -> "Standard"
        else -> ""
    }
    val sampling: String get() = listOfNotNull(bits.takeIf { it > 0 }?.let { "$it-bit" }, sampleRate.takeIf { it > 0 }?.let { "%.1f kHz".format(it / 1000.0) }).joinToString(" / ")
}

/** What the player's audio renderer reports for the item it is playing right now (taken only when that item is the song asked about). */
internal class DecoderFormat(val mime: String, val pcmBits: Int, val sampleRate: Int, val channels: Int, val kbps: Int)

/**
 * The format of one song, from one place with one rule. Real metadata comes first: the facts FLACie Web (ffprobe / Jellyfin) or the tag reader found for
 * THIS file ([facts]). The renderer's format ([decoder]) is used only when the caller has checked it belongs to this very song (the current item, playing),
 * because between two songs the renderer still reports the previous song's rate and a Hi-Res song would lend its badge to the next one. What is not known
 * stays 0, and 0 never makes a file Hi-Res.
 */
internal fun buildAudioInfo(facts: AudioFacts.Fact?, ext: String, decoder: DecoderFormat?, liveRate: Int, liveChannels: Int, size: Long, durationMs: Long): AudioInfo {
    val mime = decoder?.mime ?: ""
    val factCodec = facts?.codec?.lowercase() ?: ""
    // the file's own facts name its codec; the renderer's mime type and the extension are only for when the facts are not known (never the other way round)
    val codec = if (factCodec.isNotEmpty()) when {
        factCodec == "flac" -> "FLAC"
        factCodec == "alac" -> "ALAC"
        factCodec in setOf("mp3", "mpeg", "mpegaudio") -> "MP3"
        factCodec == "aac" -> "AAC"
        // the same plain names as the web's MediaInfo.PlainFormat (owner, 12 Dec: no raw codec names, one name everywhere)
        factCodec == "opus" -> "OPUS"
        factCodec == "vorbis" -> "OGG"
        factCodec == "aiff" || (factCodec.startsWith("pcm") && factCodec.endsWith("be")) -> "AIFF"
        factCodec in setOf("wav", "pcm") || factCodec.startsWith("pcm_") -> "WAV"
        factCodec.startsWith("wma") -> "WMA"
        factCodec.startsWith("dsd") -> "DSD"
        else -> com.ipodemu.playback.CarLabel.plainCodec(factCodec)
    } else when {
        mime.contains("flac") || ext == "flac" -> "FLAC"
        mime.contains("alac") || ext == "alac" -> "ALAC"
        mime.contains("mpeg") || ext == "mp3" -> "MP3"
        mime.contains("mp4a") || mime.contains("aac") || ext in setOf("m4a", "aac") -> "AAC"
        mime.contains("opus") || ext == "opus" -> "Opus"
        mime.contains("vorbis") || ext == "ogg" -> "Vorbis"
        mime.contains("raw") || ext in setOf("wav", "aiff") -> "WAV"
        else -> ext.uppercase()
    }
    val lossless = codec in setOf("FLAC", "ALAC", "WAV") || (factCodec.isNotEmpty() && com.ipodemu.library.QualityRule.isLossless(factCodec))
    val rate = facts?.rate?.takeIf { it > 0 } ?: decoder?.sampleRate?.takeIf { it > 0 } ?: 0
    val bits = facts?.depth?.takeIf { it > 0 } ?: decoder?.pcmBits?.takeIf { it > 0 } ?: 0
    var kbps = facts?.kbps?.takeIf { it > 0 } ?: decoder?.kbps?.takeIf { it > 0 } ?: 0
    if (kbps == 0 && size > 0 && durationMs > 0) kbps = (size * 8 / durationMs).toInt()   // display only; never used for the Hi-Res decision
    val channels = decoder?.channels?.takeIf { it > 0 } ?: if (decoder != null) liveChannels else 0
    // the live analysis rate (the spectrum axis) belongs to what is playing now, so it too only counts for the playing song
    val axisRate = if (rate > 0) rate else if (decoder != null) liveRate else 0
    return AudioInfo(codec, lossless, axisRate, channels, kbps, bits)
}

@OptIn(UnstableApi::class)
@Suppress("DEPRECATION")
internal fun audioInfo(app: com.ipodemu.App, t: Track): AudioInfo {
    val exo = app.player.exo
    // the renderer's format counts only while THIS song is the current item and playing: during a skip it is still the previous song's
    val own = exo.playbackState == androidx.media3.common.Player.STATE_READY && (exo.currentMediaItem?.localConfiguration?.tag as? Track)?.path == t.path
    val f = if (own) exo.audioFormat else null
    val bits = when (f?.pcmEncoding) { C.ENCODING_PCM_16BIT -> 16; C.ENCODING_PCM_24BIT -> 24; C.ENCODING_PCM_32BIT, C.ENCODING_PCM_FLOAT -> 0; else -> 0 }   // 32-bit / float is the OUTPUT format of the audio pipeline, not the file's depth
    val kbps = ((f?.bitrate ?: -1).takeIf { it > 0 } ?: (f?.peakBitrate ?: -1).takeIf { it > 0 } ?: 0) / 1000
    val dec = if (f != null) DecoderFormat(f.sampleMimeType ?: "", bits, f.sampleRate.takeIf { it > 0 } ?: 0, f.channelCount.takeIf { it > 0 } ?: 0, kbps) else null
    val ext = t.filePath.substringAfterLast('.', "").lowercase().takeIf { it.length in 2..5 } ?: ""
    val live = app.player.live
    return buildAudioInfo(AudioFacts.of(t), ext, dec, live.sampleRate, live.channels, t.size, t.durationMs)
}

/** What is really being streamed of [t] ([com.ipodemu.library.TapToEar.facts]); "" while the player has not read the stream yet. The player's tracks belong to its current item, unlike
 *  the renderer's format, which is the next song's while that one is read ahead. */
@OptIn(UnstableApi::class)
internal fun streamed(app: com.ipodemu.App, t: Track): String {
    val exo = app.player.exo; val item = exo.currentMediaItem?.localConfiguration
    if ((item?.tag as? Track)?.path != t.path) return ""
    val group = exo.currentTracks.groups.firstOrNull { it.type == C.TRACK_TYPE_AUDIO && it.isSelected } ?: return ""
    val f = (0 until group.length).firstOrNull { group.isTrackSelected(it) }?.let(group::getTrackFormat) ?: return ""
    val uri = item!!.uri
    val bytes = try {
        if (uri.scheme == "file") java.io.File(uri.path ?: "").length()
        else if (!com.ipodemu.playback.StreamSupport.cacheable(uri)) 0
        else androidx.media3.datasource.cache.ContentMetadata.getContentLength(com.ipodemu.playback.StreamSupport.cache(app).getContentMetadata(item.customCacheKey ?: uri.toString()))
    } catch (_: Exception) { 0L }
    return com.ipodemu.library.TapToEar.facts(f.sampleMimeType, f.averageBitrate, bytes, exo.duration)
}

/** [streamed] while it is on the screen: it comes once the stream is being read, and its size a moment later. */
@androidx.compose.runtime.Composable
internal fun rememberStreamed(app: com.ipodemu.App, t: Track): String {
    var said by remember(t.path) { mutableStateOf(streamed(app, t)) }
    SeenEffect(t.path) { while (true) { streamed(app, t).let { if (it.isNotEmpty()) said = it }; kotlinx.coroutines.delay(if ("kbps" in said) 3000 else 400) } }
    return said
}

/** The song's tags from Jellyfin (null until they are in, or when it has none): asked once per song while Song info shows it. */
@Composable
internal fun rememberSongTags(t: Track): com.ipodemu.library.SongTags? {
    val app = LocalApp.current
    var tags by remember(t.path) { mutableStateOf(com.ipodemu.library.SongTagsStore.cached(t)) }
    androidx.compose.runtime.LaunchedEffect(t.path) { if (tags == null) tags = com.ipodemu.library.SongTagsStore.get(app, t) }
    return tags
}

/** The song's [AudioInfo], refreshed while it is on screen: the facts can arrive after the song starts and the renderer's format only once it is playing, and a skip must never leave the previous song's value behind. */
@androidx.compose.runtime.Composable
internal fun rememberAudioInfo(app: com.ipodemu.App, t: Track): AudioInfo {
    @Suppress("UNUSED_VARIABLE") val factsVersion = AudioFacts.version
    var info by remember(t.path) { mutableStateOf(audioInfo(app, t)) }
    SeenEffect(t.path, factsVersion) {
        var logged: AudioInfo? = null
        while (true) {
            val n = audioInfo(app, t)
            if (n != info) info = n
            if (n != logged) { logged = n; android.util.Log.d("FLACieBadge", "${t.title}: ${n.codec} ${n.bits}/${n.sampleRate} lossless=${n.lossless} hiRes=${n.hiRes}") }
            kotlinx.coroutines.delay(400)
        }
    }
    return info
}
/** Where an MP3 at this file's bitrate usually stops (0 = not an MP3, no marker); set by the panel, read by the spectrum drawing. */
private var cutHz = 0
private var cutLabel = ""

/** The graphs in the web's order (TrackInfoPanel.razor Picks), the same for every song. */
internal fun infoGraphs(kbps: Int, channels: Int): List<Pair<String, String>> = buildList {
    // the ones picked on 22 Dec first (3t1); the breathing cover is the switch at the wall's end (4j0, VizCover.kt)
    add("ribbons" to "Ribbons"); add("halo" to "Round bars"); add("hills" to "Landscape"); add("drops" to "Drops")
    add("curve" to "Spectrum"); add("leds" to "Visualizer"); add("wall" to "Spectrogram"); add("loud" to "Loudness"); add("ring" to "Circle"); add("scope" to "Waveform"); add("orbit" to "Orbit"); add("skyline" to "Skyline"); add("dust" to "Dust"); add("bars" to "Bars"); add("aura" to "Aura")
    add("stereo" to if (channels == 1) "Mono" else "Stereo")
    add("rate" to "Bit rate")
}

private fun graphTitle(mode: String) = when (mode) { "rate" -> "Bit rate"; "curve" -> "Spectrum"; "leds" -> "Visualizer"; "wall" -> "Spectrogram"; "loud" -> "Loudness"; "ring" -> "Circle"; "scope" -> "Waveform"; "orbit" -> "Orbit"; "skyline" -> "Skyline"; "dust" -> "Dust"; "bars" -> "Bars"; "aura" -> "Aura"; "ribbons" -> "Ribbons"; "halo" -> "Round bars"; "hills" -> "Landscape"; "drops" -> "Drops"; else -> "Stereo" }

private fun hint(mode: String, sampleRate: Int = 0) = when (mode) {
    "ribbons" -> "Three ribbons in the cover's colours: the bass, the middle and the highs. Each swells with its part of the song."
    "halo" -> "Fine bars in a ring round a glow that swells with the beat, the bass at the bottom and the highs at the top, tall where the song is loud."
    "hills" -> "The last few seconds as hills rolling away from you: the newest sound is nearest, the bass in the middle."
    "drops" -> "Each beat drops a ring on still water. A quiet song stays almost still."
    "rate" -> "How much data each second of the song uses, next to common formats."
    "curve" -> "How loud each pitch is right now: deep sounds on the left, high sounds on the right, up to ${if (sampleRate > 0) "%.1f".format(sampleRate / 2000.0) else "22"} kHz (half this file's sample rate). A lossless file usually has sound out to the right edge; an MP3 is cut off by its encoder (about 16 kHz at 128 kbps, about 20 kHz at 320 kbps: the dashed line marks it)."
    "leds" -> "The song as it plays, deep sounds on the left and high ones on the right."
    "wall" -> "Pitch runs up the side (deep at the bottom, high at the top) and brighter means louder. The newest sound is on the right and scrolls left."
    "loud" -> "How loud the song is right now, in dB (0 is the loudest a file can go), and the last ten seconds of it."
    "ring" -> "The song in a circle: deep sounds at the top, high ones round the bottom, and the ring swells with the bass."
    "scope" -> "The sound wave itself, live: tall swings are loud, tight wiggles are high notes."
    "orbit" -> "Three rings: the bass in the middle, the mids, the highs outside. Each swells and glows with its part of the song, and its dots circle faster the louder it is."
    "skyline" -> "The song as a city at night: the bass in the middle, the highs out to both sides, mirrored in the water below."
    "dust" -> "The last few seconds as a cloud of light in the cover's colours, newest on the right: thick and bright where the song is loud, thin mist where it is quiet."
    "bars" -> "The classic analyser: a bar for each pitch, deep on the left and high on the right, with a cap that falls slowly from the last peak."
    "aura" -> "The song as light: the bass glows up from the bottom, the mids drift on the left, the highs sparkle on the right."
    else -> "The dots show what left and right do together: a thin vertical line is the same sound in both, a wide cloud is a wide stereo picture. The bars are the level of each side."
}

private val InfoInk = Color(0xFFF4EFE6)
private val InfoDim = Color(0xA6F4EFE6)
private val InfoOnMain = Color(0xFF1A120C)

/** A soft card: a little of the cover's tone over the ground, rounded, no hard border (design I's .kv-sec and .graph-box). */
private fun Modifier.softCard(tone: Color): Modifier = this.fillMaxWidth().clip(RoundedCornerShape(20.dp)).background(tone.copy(alpha = .45f))

/**
 * The Info view of Now Playing, the same as the web's (TrackInfoPanel.razor): the GRAPH first (Spectrum, Visualizer, Spectrogram, Loudness, Stereo,
 * Bit rate, drawn in the cover's colours with DM Mono labels), then one card with the format badge, the quality tier and the sampling over number tiles
 * (kbps, kHz, bit, stereo), then the song's and the file's details on soft cards.
 */
@OptIn(ExperimentalLayoutApi::class, UnstableApi::class)
@Composable
fun TrackInfoPanel(t: Track, snap: PlayerSnap, modifier: Modifier, tint: Color? = null, tone: Color? = null, ground: Color? = null, nav: PlayerNav? = null, lyricsSource: String? = null,
                   part: String = "all", /* a piece of a page that scrolls as a whole (Simple on a phone, 5b3): every graph stands in it, with no scroll of its own to catch the finger */ inPage: Boolean = false) {
    // part: "details" (Song info: the song and its file), "viz" (the Visualisers button, owner 10 Dec: "…"), or "all" (both, the details first)
    val app = LocalApp.current
    val sc = LocalScheme.current
    val accent = tint ?: sc.accent
    val toneC = tone ?: Color(0xFF24525A)
    val groundC = ground ?: Color(0xFF101416)
    var mode by rememberSaveable { mutableStateOf("ribbons") }
    var full by rememberSaveable { mutableStateOf(false) }
    val info = rememberAudioInfo(app, t)
    val ctx = androidx.compose.ui.platform.LocalContext.current
    val analysis = remember {
        // the song itself, at full level whatever the volume (as the web's graphs read it; owner, 12 Nov: the values were wrong: they sank with the volume)
        LiveAnalysis(app.player.live)
    }
    cutHz = if (info.codec.equals("MP3", true) && info.kbps > 0) (if (info.kbps <= 96) 15000 else if (info.kbps <= 128) 16000 else if (info.kbps <= 160) 17500 else if (info.kbps <= 192) 19000 else if (info.kbps <= 256) 20000 else 20500) else 16000
    cutLabel = if (info.codec.equals("MP3", true) && info.kbps > 0) "${info.kbps} kbps MP3 usually ends here" else "MP3 usually ends here"
    val graphs = infoGraphs(info.kbps, info.channels)
    if (graphs.none { it.first == mode }) mode = "ribbons"
    if (part == "viz") {
        // the page of their own: the wall, then the chosen one (full screen opens on the same one, and the page follows where it is left)
        val own = remember { VizPick(null, false) }; val pick = LocalVizPick.current ?: own
        Box(if (inPage && pick.graph != null) modifier.height(380.dp) else modifier) { VizPage(graphs, pick, { mode = pick.graph ?: mode; full = true }, info, analysis, snap.playing, accent, toneC, groundC, inPage) }
        if (full) FullGraph(graphs.filter { it.first != "rate" }, mode, { mode = it; pick.graph = it }, { full = false }, analysis, snap.playing, accent, toneC, groundC, info.sampleRate, t, nav)
        return
    }
    androidx.compose.foundation.layout.BoxWithConstraints(modifier) {
        // a third of the panel (150-230 dp, 280 for Hi-Res) when the graph's card fits; in a short panel (the Info card on a small phone) shorter, not
        // under 96 dp, so the tabs, its name and the whole graph are on screen together (NowPlayingFit). The graph draws the same detail at any height
        val graphH = NowPlayingFit.infoGraphHeight(maxHeight.value, androidx.compose.ui.platform.LocalDensity.current.fontScale, info.hiRes).dp
        Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(bottom = 24.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            // live radio: what the station is and how it sounds, never "Quality unknown" or a file's wording (owner, 13 Dec: "…")
            if (com.ipodemu.library.LiveRadio.isLive(t)) LiveInfo(t, toneC, this@BoxWithConstraints.maxWidth.value, lyricsSource)
            else {
            // why Autoplay chose this song, on its own card at the top (the web's "Why this song?", NowPlaying.razor)
            app.autoplay.why(t)?.takeIf { it.isNotBlank() }?.let { why ->
                Column(Modifier.softCard(toneC).padding(16.dp).semantics(mergeDescendants = true) { }, verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    MonoLabel("Why this song?", size = 11f, color = InfoDim, modifier = Modifier.semantics { heading() })
                    KitTxt(why, KitStyle.BODY, ipod = 15f, color = InfoInk, maxLines = 6)
                }
            }
            FileGlance(info, toneC, this@BoxWithConstraints.maxWidth.value)
            SongFacts(t, toneC, lyricsSource)
            FileFacts(t, info, toneC)
            }
            // 4. the visualisers: their own button (owner, 10 Dec), or under the details when both are shown; picked from outlined tabs (the chosen one filled)
            if (part != "details") {
            MonoLabel("Visualisers", size = 11f, color = InfoDim, modifier = Modifier.padding(start = 4.dp, top = 8.dp).semantics { heading() })
            Column(Modifier.softCard(toneC).padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    for ((id, label) in graphs) {
                        val on = mode == id
                        val shape = RoundedCornerShape(12.dp)
                        Box(
                            Modifier.lively().height(48.dp).padding(vertical = 4.dp).clip(shape).background(if (on) InfoInk else Color.Transparent)
                                .border(1.dp, if (on) InfoInk else InfoInk.copy(alpha = .28f), shape)
                                .semantics { contentDescription = label; role = androidx.compose.ui.semantics.Role.Tab; selected = on }
                                .clickable { mode = id }.padding(horizontal = 16.dp),
                            contentAlignment = Alignment.Center,
                        ) { KitTxt(label, KitStyle.SMALL, ipod = 14f, color = if (on) InfoOnMain else InfoInk, weight = FontWeight.SemiBold) }
                    }
                }
                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                    SerifTitle(graphTitle(mode), Modifier.weight(1f), size = 28f, color = InfoInk)
                    Box(Modifier.clip(RoundedCornerShape(50)).background(if (mode == "rate") Color(0x1FFFFFFF) else accent.copy(alpha = .2f)).padding(horizontal = 12.dp, vertical = 4.dp)) {
                        MonoLabel(if (mode == "rate") "From the file" else "● Live", size = 11f, color = if (mode == "rate") InfoDim else accent)
                    }
                    // the graph on the whole screen (owner, 8 Nov): this button, or a tap on the graph
                    if (mode != "rate") {
                        Spacer(Modifier.width(8.dp))
                        // the same pill as the web's: the four arrows and the words (owner, 12 Nov: the button differed); the arrows alone on a narrow phone
                        val roomy = this@BoxWithConstraints.maxWidth > 360.dp
                        Row(Modifier.lively().height(44.dp).clip(RoundedCornerShape(22.dp)).background(InfoInk.copy(alpha = .14f)).semantics { contentDescription = "Full screen"; role = androidx.compose.ui.semantics.Role.Button }
                            .clickable { full = true }.padding(horizontal = if (roomy) 14.dp else 12.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            ExpandIcon(InfoInk)
                            if (roomy) KitTxt("Full screen", KitStyle.SMALL, ipod = 13f, color = InfoInk, weight = FontWeight.SemiBold)
                        }
                    }
                }
                Box(Modifier.lively().clickable(enabled = mode != "rate", onClickLabel = "Full screen") { full = true }.pointerInput(mode) {
                    // a sideways swipe on the graph moves to the next or previous graph (and keeps the player's own pages from moving)
                    var dx = 0f
                    detectHorizontalDragGestures(onDragStart = { dx = 0f }, onDragEnd = {
                        val i = graphs.indexOfFirst { it.first == mode }
                        if (dx < -60f && i < graphs.lastIndex) mode = graphs[i + 1].first else if (dx > 60f && i > 0) mode = graphs[i - 1].first
                    }) { c, d -> c.consume(); dx += d }
                }) {
                    if (mode == "rate") RateBars(info.kbps, accent)
                    else LiveGraph(mode, analysis, snap.playing, graphH, accent, toneC, groundC)
                }
                KitTxt(hint(mode, info.sampleRate), KitStyle.SMALL, ipod = 12.5f, color = InfoDim, maxLines = 8)
            }
            }
        }
    }
    if (full && part != "details") FullGraph(graphs.filter { it.first != "rate" }, mode, { mode = it }, { full = false }, analysis, snap.playing, accent, toneC, groundC, info.sampleRate, t, nav)
}

/**
 * Which graph the visualisers' page shows: null = the wall of them all, moving at once (owner's picks, 16 Dec, 1r5: "Live wall" to choose, and the
 * chosen one "Behind everything"). On an upright phone the player draws the chosen one itself, under the whole page ([GraphBehind]); elsewhere
 * (an open fold's panel) it fills the panel.
 */
internal class VizPick(graph: String?, val behind: Boolean) {
    var graph by mutableStateOf(VizCover.opened(graph))
    /** The foot of the room the graph has, from the top of the window, in pixels (0 = not laid out yet). */
    var foot by androidx.compose.runtime.mutableFloatStateOf(0f)
    /** To the graph after (1) or before (-1) the one showing; null on the wall of them all. */
    var step: ((Int) -> Unit)? = null
}
internal val LocalVizPick = androidx.compose.runtime.compositionLocalOf<VizPick?> { null }

/** Where Stereo's parts lie in [w] x [h] pixels, [u] pixels to a dp (4i8; the web's stereoFit has the same numbers): the disc in the middle with a meter on each side, or upright with both under it. */
internal class StereoFit(val foot: Float, val wide: Boolean, val lab: Float, val gap: Float, val under: Float, val s: Float, val cx: Float, val cy: Float, val mw: Float) {
    companion object {
        fun of(w: Float, h: Float, u: Float, small: Boolean): StereoFit {
            val foot = if (small) 0f else 24 * u; val wide = w >= h * 1.15f; val gap = (if (small) 6 else 14) * u; val under = (if (small) 26 else 68) * u
            val s = max(20f, if (wide) min(h - foot - 4 * u, w * .5f) else min(w - 8 * u, h - foot - under))
            val lab = if (small || (w - s) / 2 - gap < 56 * u) 0f else 30 * u   // (no numbers where they would leave the meters no room)
            return StereoFit(foot, wide, lab, gap, under, s, w / 2, if (wide) (h - foot) / 2 else s / 2 + 2 * u, max(6 * u, min(s * .8f, (w - s) / 2 - gap - lab - 2 * u)))
        }
    }
}

/** The graph [by] steps on from [mode], round from the last to the first. */
internal fun stepGraph(graphs: List<String>, mode: String, by: Int): String = if (graphs.isEmpty()) mode else graphs[Math.floorMod(graphs.indexOf(mode).coerceAtLeast(0) + by, graphs.size)]

/** Loudness's label beside its number: the whole words when they fit before the peak, else just "DB". */
internal object LoudLabel { fun pick(room: Float, full: Float): String = if (full <= room) "DB AVERAGE NOW" else "DB" }

/** Room at each side of a graph with numbers, behind the player and on its own page. */
internal const val GRAPH_SIDE = 16f

/** Goes out to nothing over the last 40 dp at both sides. */
private fun Modifier.sidesOut(): Modifier = graphicsLayer { compositingStrategy = androidx.compose.ui.graphics.CompositingStrategy.Offscreen }.drawWithContent {
    drawContent()
    val f = minOf(40.dp.toPx() / size.width, .25f)
    drawRect(Brush.horizontalGradient(0f to Color.Transparent, f to Color.Black, 1f - f to Color.Black, 1f to Color.Transparent), blendMode = androidx.compose.ui.graphics.BlendMode.DstIn)
}

/** The chosen graph under the whole player, edge to edge, from the top of the screen down to the song's name; it grows out of the wall as it opens. */
@Composable
internal fun GraphBehind(pick: VizPick, analysis: LiveAnalysis, playing: Boolean, accent: Color, tone: Color, ground: Color, modifier: Modifier) {
    val mode = pick.graph ?: return
    if (mode == "rate") return
    val grow = remember { androidx.compose.animation.core.Animatable(if (Tweaks.motion) .72f else 1f) }
    LaunchedEffect(Unit) { grow.animateTo(1f, androidx.compose.animation.core.spring(dampingRatio = .72f, stiffness = 260f)) }
    var top by remember { androidx.compose.runtime.mutableFloatStateOf(0f) }
    // beside the cover (a tablet) its sides are no screen edges: a glow cut straight there stood as a lighter box on the page, so it goes out
    var beside by remember { mutableStateOf(false) }
    Box(modifier.onGloballyPositioned { top = it.positionInRoot().y; beside = it.size.width < it.findRootCoordinates().size.width }) {
        val h = with(androidx.compose.ui.platform.LocalDensity.current) { (pick.foot - top).toDp() }
        val under = VizCover.top(mode).dp
        if (h > 80.dp) Box(Modifier.fillMaxWidth().height(h).graphicsLayer { scaleX = grow.value; scaleY = grow.value; alpha = ((grow.value - .72f) / .28f).coerceIn(0f, 1f) }
            .then(if (beside && mode in EDGE_GRAPHS) Modifier.sidesOut() else Modifier)
            // the graphs with numbers get room at both sides so none is cut by the screen's edge (owner, 18 Dec, 2h5: Loudness "…"); Dust and Aura are pictures and stay edge to edge
            .padding(top = under)
            .padding(horizontal = if (mode in EDGE_GRAPHS) 0.dp else GRAPH_SIDE.dp)) { LiveGraph(mode, analysis, playing, h - under, accent, tone, ground) }
    }
}

/** The visualisers' page: the wall of every graph, live; a tapped one takes the page, with its name, a swipe to the next, and a tap (or Back) to the wall. */
@Composable
private fun VizPage(graphs: List<Pair<String, String>>, pick: VizPick, onFull: () -> Unit, info: AudioInfo, analysis: LiveAnalysis, playing: Boolean, accent: Color, toneC: Color, groundC: Color, inPage: Boolean = false) {
    val mode = pick.graph?.takeIf { g -> graphs.any { it.first == g } }
    androidx.activity.compose.BackHandler(enabled = mode != null) { pick.graph = null }
    if (mode == null) {
        DriveAnalysis(analysis, playing)
        androidx.compose.foundation.layout.BoxWithConstraints(if (inPage) Modifier.fillMaxWidth() else Modifier.fillMaxSize()) {
            // three rows on screen, the rest a scroll away; three across where there is room
            val across = if (maxWidth > 560.dp) 3 else 2
            val tileH = if (inPage) 112.dp else ((maxHeight - 24.dp) / 3).coerceIn(96.dp, 200.dp)
            val side = if (maxWidth < 320.dp) 5.dp else 12.dp   // ("Round bars" in the biggest letters was cut on the smallest phone, 5b3)
            val tile: @Composable (Int) -> Unit = { i ->
                val (id, label) = graphs[i]
                // (on a page that scrolls as a whole the tiles out of sight stand still)
                var seen by remember { mutableStateOf(!inPage) }
                if (id == "rate") Box(Modifier.vizIn(i)) { RateLine(info.kbps, label, accent, groundC) { pick.graph = id } }
                // they rise onto the wall one after another, as the web's cards (VizIn)
                else Box(Modifier.vizIn(i).lively().fillMaxWidth().height(tileH).then(if (inPage) Modifier.onGloballyPositioned { seen = !it.boundsInWindow().isEmpty } else Modifier).clip(RoundedCornerShape(18.dp)).background(VizTile)
                    .semantics(mergeDescendants = true) { contentDescription = label; role = androidx.compose.ui.semantics.Role.Button }.clickable { pick.graph = id }) {
                    Box(Modifier.padding(bottom = 22.dp)) { LiveGraph(id, analysis, playing && seen, tileH - 22.dp, accent, toneC, groundC, small = true) }
                    KitTxt(label, KitStyle.SMALL, ipod = 14f, color = InfoInk, weight = FontWeight.SemiBold, modifier = Modifier.align(Alignment.BottomStart).padding(start = side, end = side, bottom = 7.dp))
                }
            }
            if (inPage) Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                for (row in graphs.indices.filter { graphs[it].first != "rate" }.chunked(across)) Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    for (i in row) Box(Modifier.weight(1f)) { tile(i) }
                    repeat(across - row.size) { Box(Modifier.weight(1f)) }
                }
                graphs.indexOfFirst { it.first == "rate" }.let { if (it >= 0) tile(it) }
                VizCoverRow(accent, groundC, Modifier.vizIn(graphs.size))
            }
            else androidx.compose.foundation.lazy.grid.LazyVerticalGrid(androidx.compose.foundation.lazy.grid.GridCells.Fixed(across), Modifier.fillMaxSize(),
                contentPadding = androidx.compose.foundation.layout.PaddingValues(top = 8.dp, bottom = 28.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                // Bit rate is a line across the whole row, as on the web (owner, 18 Dec, 2h5: "…")
                items(graphs.size, key = { graphs[it].first }, span = { androidx.compose.foundation.lazy.grid.GridItemSpan(if (graphs[it].first == "rate") maxLineSpan else 1) }) { i ->
                    tile(i)
                }
                item(key = "cover", span = { androidx.compose.foundation.lazy.grid.GridItemSpan(maxLineSpan) }) { VizCoverRow(accent, groundC, Modifier.vizIn(graphs.size)) }
            }
        }
        return
    }
    val i = graphs.indexOfFirst { it.first == mode }
    val step = { by: Int -> pick.graph = stepGraph(graphs.map { it.first }, mode, by) }
    androidx.compose.runtime.DisposableEffect(mode, graphs.size) { pick.step = step; onDispose { pick.step = null } }
    val density = androidx.compose.ui.platform.LocalDensity.current.density
    Box(Modifier.fillMaxSize().onGloballyPositioned { c -> pick.foot = c.positionInRoot().y + c.size.height - 26 * density }
        .semantics { contentDescription = "${graphTitle(mode)}. ${hint(mode, info.sampleRate)} Tap for all the graphs"; role = androidx.compose.ui.semantics.Role.Button
            // (a swipe changes it; TalkBack has no swipe of its own here)
            customActions = listOf(androidx.compose.ui.semantics.CustomAccessibilityAction("Next graph") { step(1); true }, androidx.compose.ui.semantics.CustomAccessibilityAction("Previous graph") { step(-1); true }) }
        .clickable(interactionSource = remember { androidx.compose.foundation.interaction.MutableInteractionSource() }, indication = null) { pick.graph = null }
        .pointerInput(mode, graphs.size) {
            var dx = 0f
            detectHorizontalDragGestures(onDragStart = { dx = 0f }, onDragEnd = { if (kotlin.math.abs(dx) > 60f) pick.graph = stepGraph(graphs.map { it.first }, mode, if (dx < 0) 1 else -1) }) { ch, d -> ch.consume(); dx += d }
        }) {
        if (mode == "rate") Box(Modifier.align(Alignment.Center).padding(horizontal = 16.dp)) { RateBars(info.kbps, accent) }
        // a little room each side, so the numbers at the edges (Loudness's -inf and its peak) aren't cut off (owner, 18 Dec, 2h5)
        else if (!pick.behind) androidx.compose.foundation.layout.BoxWithConstraints(Modifier.fillMaxSize().padding(start = GRAPH_SIDE.dp, end = GRAPH_SIDE.dp, top = 52.dp, bottom = 28.dp)) { LiveGraph(mode, analysis, playing, maxHeight, accent, toneC, groundC) }
        Row(Modifier.fillMaxWidth().padding(start = 8.dp), verticalAlignment = Alignment.CenterVertically) {
            SerifTitle(graphTitle(mode), Modifier.weight(1f), size = 32f, color = InfoInk)
            if (mode != "rate") Box(Modifier.lively().size(48.dp).clip(RoundedCornerShape(14.dp)).background(InfoInk.copy(alpha = .12f)).semantics { contentDescription = "Full screen"; role = androidx.compose.ui.semantics.Role.Button }
                .clickable(onClick = onFull), contentAlignment = Alignment.Center) { ExpandIcon(InfoInk) }
        }
        // where this one is among them: the long one is it
        Row(Modifier.align(Alignment.BottomCenter).padding(bottom = 8.dp), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            for (k in graphs.indices) {
                val wide by androidx.compose.animation.core.animateDpAsState(if (k == i) 22.dp else 7.dp, label = "dot")
                Box(Modifier.size(wide, 7.dp).clip(RoundedCornerShape(4.dp)).background(if (k == i) accent else InfoInk.copy(alpha = .33f)))
            }
        }
    }
}

/** One live graph on the whole screen, any phone and either way round: its name and Live at the top, the other graphs as tabs (or swipe), ✕ or Back to close. */
@Composable
private fun FullGraph(graphs: List<Pair<String, String>>, mode: String, onMode: (String) -> Unit, onClose: () -> Unit, analysis: LiveAnalysis, playing: Boolean, accent: Color, tone: Color, ground: Color, sampleRate: Int, t: Track, nav: PlayerNav?) {
    val pop = rememberPopMove(onClose)
    @Suppress("NAME_SHADOWING") val onClose = pop.close
    androidx.compose.ui.window.Dialog(onClose, androidx.compose.ui.window.DialogProperties(usePlatformDefaultWidth = false, decorFitsSystemWindows = false)) {
        Column(Modifier.fillMaxSize().unfold("graph", pop.u).background(ground).systemBarsPadding().padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                SerifTitle(graphTitle(mode), Modifier.weight(1f), size = 32f, color = InfoInk)
                // ("Live" only where there is room beside the name)
                if (androidx.compose.ui.platform.LocalConfiguration.current.screenWidthDp >= 560) { Box(Modifier.clip(RoundedCornerShape(50)).background(accent.copy(alpha = .2f)).padding(horizontal = 12.dp, vertical = 4.dp)) { MonoLabel("● Live", size = 11f, color = accent) }; Spacer(Modifier.width(12.dp)) }
                Spacer(Modifier.width(12.dp))
                // the ✕ alone in a round button, as Car mode's and Song info's close (owner, 29 Nov: one close everywhere, no word on the obvious)
                Box(
                    Modifier.lively().size(48.dp).clip(RoundedCornerShape(50)).background(InfoInk.copy(alpha = .14f))
                        .semantics { contentDescription = "Close"; role = androidx.compose.ui.semantics.Role.Button }.clickable(onClick = onClose),
                    contentAlignment = Alignment.Center,
                ) { GlyphIcon(Glyph.CLOSE, Modifier.size(24.dp), InfoInk) }
            }
            Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                // the graphs as the kit's small buttons, the shown one in ink (1g-2)
                for ((id, label) in graphs) SmallButton(label, { onMode(id) }, selected = mode == id)
            }
            androidx.compose.foundation.layout.BoxWithConstraints(Modifier.weight(1f).fillMaxWidth().clip(RoundedCornerShape(20.dp)).background(tone.copy(alpha = .45f)).padding(12.dp).pointerInput(mode) {
                var dx = 0f
                detectHorizontalDragGestures(onDragStart = { dx = 0f }, onDragEnd = {
                    val i = graphs.indexOfFirst { it.first == mode }
                    if (dx < -60f && i < graphs.lastIndex) onMode(graphs[i + 1].first) else if (dx > 60f && i > 0) onMode(graphs[i - 1].first)
                }) { c, d -> c.consume(); dx += d }
            }) { LiveGraph(mode, analysis, playing, maxHeight, accent, tone, ground) }
            val app = LocalApp.current
            // one card along the bottom like the player bar (owner, 12 Nov: "…"): the song and previous / play / next,
            // then a full-width seek bar with the times; on its side all three in one line. The explanation stays in the Info card (it took the graph's room)
            val pos = rememberPosition(app.player, playing)
            var drag by remember { mutableFloatStateOf(-1f) }
            val dur = app.player.durationMs.coerceAtLeast(1)
            val frac = if (drag >= 0f) drag else (pos.value.toFloat() / dur).coerceIn(0f, 1f)
            val cfg = androidx.compose.ui.platform.LocalConfiguration.current
            val side = cfg.screenWidthDp > cfg.screenHeightDp
            val song: @Composable (Modifier) -> Unit = { m ->
                Column(m) {
                    KitTxt(t.title, KitStyle.BODY, ipod = 17f, color = InfoInk, weight = FontWeight.Bold, maxLines = 1)
                    KitTxt(t.artist, KitStyle.SMALL, ipod = 13f, color = InfoDim, maxLines = 1)
                }
            }
            // the player bar's buttons, as many as fit (owner, 12 Nov: "…"): shuffle, previous,
            // play, next and repeat in the middle; favourite, the DJ and the mic beside the song
            val snap = rememberSnap(app.player, app.prefs)
            val controls: @Composable () -> Unit = {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                    // the play row from design/tokens.json at its tight step, as the web's full-screen graph (owner, 29 Nov: Shuffle on was a big
                    // white circle here): shuffle and repeat the smallest, lit with the cover's colour when on, play the biggest
                    val ts = Kit.transport(true)
                    val toggle: @Composable (Glyph, String, Boolean, () -> Unit) -> Unit = { g, label, on, act ->
                        Box(Modifier.lively().size(ts.toggleW, ts.toggleH).clip(RoundedCornerShape(KitTokens.rToggle)).background(if (on) accent.copy(alpha = KitTokens.ON_TINT) else InfoInk.copy(alpha = .1f))
                            .semantics { contentDescription = label; role = androidx.compose.ui.semantics.Role.Button; stateDescription = if (on) "On" else "Off" }.clickable { act() }, contentAlignment = Alignment.Center) {
                            GlyphIcon(g, Modifier.size(ts.icon), if (on) accent else InfoInk)
                        }
                    }
                    toggle(Glyph.SHUFFLE, if (snap.shuffle) "Shuffle on" else "Shuffle off", snap.shuffle) { app.shuffleTap() }
                    for ((g, label, act) in listOf(Triple(Glyph.PREV, "Previous", { app.player.prev() }), Triple(if (playing) Glyph.PAUSE else Glyph.PLAY, if (playing) "Pause" else "Play", { app.player.toggle() }), Triple(Glyph.NEXT, "Next", { app.player.next() }))) {
                        val big = label == "Pause" || label == "Play"
                        Box(Modifier.lively().size(if (big) ts.playW else ts.skipW, if (big) ts.playH else ts.skipH).clip(RoundedCornerShape(if (big) KitTokens.rPlay else KitTokens.rSkip)).background(if (big) accent else InfoInk.copy(alpha = .12f))
                            .semantics { contentDescription = label; role = androidx.compose.ui.semantics.Role.Button }.clickable { act() }, contentAlignment = Alignment.Center) {
                            GlyphIcon(g, Modifier.size(if (big) ts.playIcon else ts.icon), if (big) Color(DesignColour.readableOn(accent.toArgb())) else InfoInk)
                        }
                    }
                    toggle(if (snap.repeat == com.ipodemu.playback.RepeatCycle.ONE) Glyph.REPEAT_ONE else Glyph.REPEAT, com.ipodemu.playback.RepeatCycle.label(snap.repeat), snap.repeat != com.ipodemu.playback.RepeatCycle.OFF) { repeatTap(app) }
                }
            }
            val extras: @Composable () -> Unit = {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                    app.userData.rev
                    val fav = app.userData.isFavorite(t)
                    FgPlain(if (fav) Glyph.HEART_FILLED else Glyph.HEART, if (fav) "Remove from liked songs" else "Add to liked songs", fav, accent) { app.userData.toggleFavorite(t) }
                    snap.dj?.let { dj ->
                        FgPlain(Glyph.DJ, djLabel(dj), dj, accent) { if (nav != null) nav.sheet = djPanelSheet(app, nav) else djTap(app) }
                        DjMicButton(44.dp, tint = InfoInk, glass = InfoInk.copy(alpha = .1f), lit = accent)
                    }
                }
            }
            val seek: @Composable (Modifier) -> Unit = { m ->
                Row(m, verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    MonoLabel(fmtTime((frac * dur).toLong()), size = 13f, color = InfoDim, upper = false)
                    Box(Modifier.weight(1f).height(40.dp)
                        .semantics { contentDescription = "Seek"; stateDescription = fmtTime((frac * dur).toLong()) + " of " + fmtTime(dur) }
                        .pointerInput(Unit) { detectTapGestures { o -> app.player.seekTo(((o.x / size.width).coerceIn(0f, 1f) * app.player.durationMs).toLong()) } }
                        .pointerInput(Unit) {
                            detectHorizontalDragGestures(onDragStart = { o -> drag = (o.x / size.width).coerceIn(0f, 1f) }, onDragEnd = { app.player.seekTo((drag * app.player.durationMs).toLong()); drag = -1f }, onDragCancel = { drag = -1f }) { c, _ -> c.consume(); drag = (c.position.x / size.width).coerceIn(0f, 1f) }
                        }
                        .drawBehind {
                            val y = size.height / 2; val hh = 8.dp.toPx()
                            drawRoundRect(InfoInk.copy(alpha = .2f), Offset(0f, y - hh / 2), Size(size.width, hh), CornerRadius(hh))
                            drawRoundRect(accent, Offset(0f, y - hh / 2), Size(size.width * frac, hh), CornerRadius(hh))
                            drawCircle(InfoInk, (if (drag >= 0f) 12 else 9).dp.toPx(), Offset(size.width * frac, y))
                        })
                    MonoLabel(fmtTime(dur), size = 13f, color = InfoDim, upper = false)
                }
            }
            Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(24.dp)).background(tone.copy(alpha = .55f)).padding(horizontal = 16.dp, vertical = 12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                if (side) {
                    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        song(Modifier.weight(1f)); controls(); extras()
                    }
                    seek(Modifier.fillMaxWidth())
                } else {
                    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) { song(Modifier.weight(1f)); extras() }
                    Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) { controls() }
                    seek(Modifier.fillMaxWidth())
                }
            }
        }
    }
}

/** Four corner arrows, the full-screen icon. */
@Composable
private fun ExpandIcon(tint: Color) {
    Canvas(Modifier.size(20.dp)) {
        val w = size.width; val k = w * .34f; val st = androidx.compose.ui.graphics.drawscope.Stroke(width = 2.2f * density, cap = androidx.compose.ui.graphics.StrokeCap.Round)
        for ((x, y, sx, sy) in listOf(listOf(0f, 0f, 1f, 1f), listOf(w, 0f, -1f, 1f), listOf(0f, w, 1f, -1f), listOf(w, w, -1f, -1f)))
            drawPath(Path().apply { moveTo(x + sx * k, y); lineTo(x, y); lineTo(x, y + sy * k) }, tint, style = st)
    }
}

/** The path from file to speaker, as far as the phone says: the player hands the decoded sound over at the file's own rate and Android's mixer decides the rest. */
private fun playbackLine(ctx: android.content.Context, info: AudioInfo): String {
    if (info.sampleRate <= 0) return ""
    val am = ctx.getSystemService(android.content.Context.AUDIO_SERVICE) as android.media.AudioManager
    val mixer = am.getProperty(android.media.AudioManager.PROPERTY_OUTPUT_SAMPLE_RATE)?.toIntOrNull() ?: 0
    val usb = am.getDevices(android.media.AudioManager.GET_DEVICES_OUTPUTS).firstOrNull {
        it.type == android.media.AudioDeviceInfo.TYPE_USB_DEVICE || it.type == android.media.AudioDeviceInfo.TYPE_USB_HEADSET
    }
    val src = "${info.codec} ${info.sampling}".trim()
    val mixKhz = "%.1f kHz".format(mixer / 1000.0)
    return when {
        usb != null -> "$src → decoder (the app does not resample) → Android audio mixer → USB DAC ${usb.productName}. Android's mixer resamples to ${if (mixer > 0) mixKhz else "its own rate"} unless the phone and DAC run in Android 14's bit-perfect USB mode, which this app does not switch on yet."
        mixer > 0 && mixer != info.sampleRate -> "$src → decoder (the app does not resample) → Android audio mixer at $mixKhz: resampled by the device."
        mixer > 0 -> "$src → decoder (the app does not resample) → Android audio mixer at $mixKhz: native rate, but the mixer still processes it, so it is not bit-exact."
        else -> "$src → decoder (the app does not resample) → Android audio mixer. The phone does not say its mixer rate."
    }
}

/** The file in one card: what it is and how good, then its numbers. [width]: the panel's, in dp. */
@Composable
private fun FileGlance(info: AudioInfo, toneC: Color, width: Float) {
    // 1. the file at a glance, in one card: what it is and how good, then its numbers
    Column(Modifier.softCard(toneC).padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(16.dp)) {
            val badgeBg = if (info.hiRes) Brush.linearGradient(listOf(Color(0xFFFFD36E), Color(0xFFF59E0B))) else Brush.linearGradient(listOf(InfoInk, InfoInk))
            Box(Modifier.clip(RoundedCornerShape(12.dp)).background(badgeBg).padding(horizontal = 16.dp, vertical = 12.dp)) {
                MonoLabel(if (info.hiRes) "Hi-Res" else info.codec.ifEmpty { "Audio" }, size = 15f, color = if (info.hiRes) Color(0xFF2A1A00) else InfoOnMain)
            }
            // the rest of the row, so a long tier ends in … instead of pushing past the card
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                SerifTitle(info.tier.ifEmpty { "Quality unknown" }, size = 28f, color = InfoInk)
                MonoLabel(listOf(info.sampling, if (info.channels == 1) "Mono" else if (info.channels == 2) "Stereo" else if (info.channels > 2) "${info.channels} channels" else "").filter { it.isNotEmpty() }.joinToString(" · "), size = 11f, color = InfoDim, maxLines = 2)
            }
        }
        val tiles = buildList {
            if (info.kbps > 0) add(info.kbps.toString() to "kbps")
            add((if (info.sampleRate > 0) "%.1f".format(info.sampleRate / 1000.0).removeSuffix(".0") else "?") to "kHz")
            if (info.bits > 0) add(info.bits.toString() to "bit")
            add((if (info.channels > 0) info.channels.toString() else "2") to when { info.channels == 1 -> "mono"; info.channels > 2 -> "ch"; else -> "stereo" })   // (short words: four fit beside each other on a small phone; "KHZ RAT", 26 Dec)
        }
        // two to a row when four would cut the numbers ("1411" was "1…" on a small phone at big text; InfoFit)
        val perRow = InfoFit.tileColumns(width - 28f, androidx.compose.ui.platform.LocalDensity.current.fontScale)
        for (row in tiles.chunked(perRow)) Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            for ((v, k) in row) Column(
                Modifier.weight(1f).clip(RoundedCornerShape(14.dp)).border(1.dp, InfoInk.copy(alpha = .22f), RoundedCornerShape(14.dp)).padding(horizontal = 8.dp, vertical = 12.dp),
                verticalArrangement = Arrangement.spacedBy(2.dp),
            ) {
                MonoLabel(v, size = if (v.length > 4) 15f else 20f, color = InfoInk, upper = false)
                MonoLabel(k, size = 11f, color = InfoDim)
            }
            // a short last row keeps its tiles the same width as the row above
            repeat(perRow - row.size) { Spacer(Modifier.weight(1f)) }
        }
    }
}

/** Everything known of the song: the web's rows in the web's order. [onRadio]: it is the song on air, not the file playing; [facts]: the catalogue's, when you have no copy. */
@Composable
private fun SongFacts(t: Track, toneC: Color, lyricsSource: String?, onRadio: Boolean = false, facts: com.ipodemu.library.SongTags? = null) {
    val app = LocalApp.current; val cloud = onRadio && t.source == com.ipodemu.library.TrackSource.CLOUD
    // 2-3. the whole song: its details, then the file
    val played = remember(t.path) { SongListens.line(com.ipodemu.library.matchKey(t.title, t.artist), try { val l = app.userData.playLog; synchronized(l) { l.toList() } } catch (_: Exception) { emptyList() }, System.currentTimeMillis()) }
    // the song's own tags (when it came out, who wrote and produced it, the label) and what its title says (the version, who is featured)
    val tags = facts ?: if (cloud) null else rememberSongTags(t)
    val ver = remember(t.path) { SongVersion.of(t.origTitle.ifEmpty { t.title }, t.artist) }
    val own by androidx.compose.runtime.produceState<String?>(null, t.path, tags) { value = com.ipodemu.library.SongTagsStore.album(app, t) }
    // a file with no album, year, genre or track number shows them from the library's other copy of the song that has them (3b6, owner 19 Dec: "…"), as the web does
    val known = remember(t.path) { if (cloud) t else {
        val mb = try { app.mb.overlay.get(app.mb.keyOf(t)) } catch (_: Exception) { null }   // (the match chosen under Fix the match)
        com.ipodemu.library.InfoLines.known(t, try { app.library.copiesOf(t.title, t.artist) } catch (_: Exception) { emptyList() }, mb?.album.orEmpty(), mb?.year ?: 0)
    } }
    // the web's rows in the web's order (owner, 16 Dec, 1p3: "…")
    Detail(listOf(
        "Title" to t.title, "Artist" to (tags?.artists?.takeIf { it.size > 1 }?.joinToString(", ") ?: t.artist),
        "Featuring" to ver.featuring.takeIf { it.isNotEmpty() }, "Version" to ver.version.takeIf { it.isNotEmpty() },
        "Album" to (own ?: t.album.ifEmpty { known.album }),
        "Filed under" to t.album.takeIf { own != null && own != it }?.let { a -> a + (t.albumArtist.takeIf { it.isNotEmpty() && it != t.artist }?.let { " ($it)" } ?: "") },
        (if ((tags?.released?.length ?: 0) > 4) "Released" else "Year") to ((tags?.released?.takeIf { it.length > 4 }) ?: (t.year.takeIf { it > 0 } ?: known.year.takeIf { it > 0 })?.toString() ?: tags?.released?.takeIf { it.isNotEmpty() }),
        "Genre" to t.genre.ifEmpty { known.genre },
        "Track" to (if (t.trackNo > 0) t else known).let { n -> n.trackNo.takeIf { it > 0 }?.let { (if (n.discNo > 1) "${n.discNo}-" else "") + it } }, "Length" to t.durationMs.takeIf { it > 0 }?.let { fmtTime(it) },
        (if ((tags?.composers?.size ?: 0) > 1) "Written by" else "Writer") to tags?.composers?.takeIf { it.isNotEmpty() }?.joinToString(", "),
        "Lyrics by" to tags?.lyricists?.takeIf { it.isNotEmpty() && it != tags.composers }?.joinToString(", "),
        "Produced by" to tags?.producers?.takeIf { it.isNotEmpty() }?.joinToString(", "),
        "Label" to tags?.labels?.takeIf { it.isNotEmpty() }?.joinToString(", "),
        "Album artist" to t.albumArtist.takeIf { it != t.artist },
        "Tagged as" to t.origTitle.takeIf { it.isNotEmpty() && it != t.title },
        // (a file on the phone itself has the day it was last changed, not the day it was added)
        "Added" to (if (t.source == com.ipodemu.library.TrackSource.JELLYFIN) com.ipodemu.library.InfoLines.added(t.mtime) else null),
        "Played" to played,
        "Loudness" to com.ipodemu.library.InfoLines.loudness(AudioFacts.of(t)?.gainDb),
        "Lyrics" to lyricsSource,
    ), if (onRadio) "Song on air" else "Song", toneC)
}

@Composable
private fun FileFacts(t: Track, info: AudioInfo, toneC: Color, onRadio: Boolean = false) {
    val app = LocalApp.current; val ctx = androidx.compose.ui.platform.LocalContext.current
    // where the file came from, asked of FLACie Web (the web's "Came from"; parity list, 15 Dec)
    val cameFrom by androidx.compose.runtime.produceState<String?>(null, t.path) {
        // as last heard first, so it is there with no signal
        value = com.ipodemu.library.SongTagsStore.from(app, t)
        val web = com.ipodemu.library.FlacieWebClient(app.prefs)
        if (web.available) kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO) { web.origin(t.path) }?.let { value = it; com.ipodemu.library.SongTagsStore.keepFrom(app, t, it) }
    }
    Detail(listOf(
        "Source" to com.ipodemu.library.SourceLabel.line(t.source), "Came from" to cameFrom, "Codec" to info.codec.takeIf { it.isNotEmpty() },
        "Size" to t.size.takeIf { it > 0 }?.let { if (it >= 1L shl 30) "%.2f GB".format(it / 1073741824.0) else "%.1f MB".format(it / 1048576.0) },
        "Location" to t.filePath.takeIf { it.isNotEmpty() },
        "Playback" to if (onRadio) null else playbackLine(ctx, info),
    ), if (onRadio) "Your copy" else "File", toneC)
}

/** Info for a live station (the web's TrackInfoPanel live branch): LIVE and the station's quality ("AAC 127 kbps"), the song on air, then the station. */
@Composable
private fun LiveInfo(t: Track, tone: Color, width: Float, lyricsSource: String?) {
    val st = com.ipodemu.library.LiveRadio.stationOf(t)
    val player = LocalApp.current.player
    // the song on air first, with what your own copy knows of it (owner, 16 Dec: "…"; as the web)
    val air = player.onAir?.takeIf { player.onAirPath == t.path && it.title.isNotBlank() }
    if (air != null) {
        val app = LocalApp.current
        val own = remember(air.title, air.artist) { player.ownCopy(air.title, air.artist) }
        // the same cards as any song's own Info (owner, 17 Dec, 1x1: "…"): your copy's with its file when you have
        // one, else what the catalogue knows of it
        androidx.compose.runtime.key(air.title, air.artist) {
            if (own != null) {
                val info = remember(own.path, AudioFacts.version) { buildAudioInfo(AudioFacts.of(own), own.filePath.substringAfterLast('.', "").lowercase().takeIf { it.length in 2..5 } ?: "", null, 0, 0, own.size, own.durationMs) }
                FileGlance(info, tone, width); SongFacts(own, tone, lyricsSource, onRadio = true); FileFacts(own, info, tone, onRadio = true)
            } else {
                val plain = remember { com.ipodemu.library.RadioSong.named(air.title, air.artist) }
                val found by androidx.compose.runtime.produceState<com.ipodemu.library.RadioSong?>(null) {
                    val web = com.ipodemu.library.FlacieWebClient(app.prefs)
                    if (web.available) value = kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO) { try { web.radioSong(air.title, air.artist) } catch (_: Exception) { null } }
                }
                SongFacts(found?.song ?: plain, tone, lyricsSource, onRadio = true, facts = found?.tags)
            }
        }
    }
    val viaServer = com.ipodemu.library.LiveRadio.idOf(t.path) != null
    Column(Modifier.softCard(tone).padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(16.dp)) {
            Box(Modifier.clip(RoundedCornerShape(12.dp)).background(LiveRed).padding(horizontal = 16.dp, vertical = 12.dp)) {
                MonoLabel("Live", size = 15f, color = Color.White)
            }
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                SerifTitle(st?.quality?.ifEmpty { null } ?: "Live stream", size = 28f, color = InfoInk, maxLines = 2)
                MonoLabel("On air now", size = 11f, color = InfoDim, maxLines = 2)
            }
        }
    }
    val station = com.ipodemu.library.LiveRadio.stationName(t)
    Detail(listOf(
        "Name" to station, "Country" to st?.country, "Plays" to st?.tags?.take(5)?.joinToString(", "), "Language" to st?.language,
        "Quality" to st?.quality, "Source" to if (viaServer) "Live internet radio through your server" else "Live internet radio, straight from the station",
    ), "Station", tone)
}

/** A soft card of facts: a DM Mono heading, then each label in DM Mono over its value (two to a line when short, the whole width when long). */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun Detail(rows: List<Pair<String, String?>>, title: String, tone: Color) {
    val theme = JellyfinMark.lit(LocalScheme.current.accent, tone)
    val shown = rows.filter { !it.second.isNullOrBlank() }
    if (shown.isEmpty()) return
    Column(Modifier.softCard(tone).padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        MonoLabel(title, size = 11f, color = InfoDim)
        FlowRow(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(12.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            for ((k, v) in shown) Column(if (v!!.length > 22) Modifier.fillMaxWidth() else Modifier.fillMaxWidth(0.47f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                MonoLabel(k, size = 11f, color = InfoDim)
                // where it is from: Jellyfin by its mark (4n2), no quality beside it, so in the theme colour (4p5)
                if ((k == "Source" || k == "Lyrics") && v == "Jellyfin") JellyfinWord(theme, with(androidx.compose.ui.platform.LocalDensity.current) { KitTokens.TYPE_BODY.sp.toDp() })
                else KitTxt(v, KitStyle.SMALL, ipod = 14.5f, color = InfoInk, maxLines = 4)
            }
        }
    }
}

@Composable
private fun RateBars(kbps: Int, accent: Color) {
    if (kbps <= 0) { KitTxt("This file hasn't said its bit rate yet.", KitStyle.SMALL, ipod = 14f, color = InfoDim); return }
    val max = max(1411, kbps).toFloat()
    val rows = listOf("MP3, low" to 128, "MP3, high" to 320, "CD, uncompressed" to 1411, "This file" to kbps).sortedBy { it.second }
    // three columns: the names as wide as the longest one, then a gap, so "CD, uncompressed" never runs into its bar (owner, 18 Dec, 2h5)
    val rowH = 22.dp
    Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        Column(Modifier.width(androidx.compose.foundation.layout.IntrinsicSize.Max), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            for ((name, _) in rows) { val me = name == "This file"
                Box(Modifier.height(rowH), contentAlignment = Alignment.CenterStart) { KitTxt(name, KitStyle.SMALL, ipod = 13f, color = if (me) InfoInk else InfoDim, weight = if (me) FontWeight.Bold else FontWeight.Normal, maxLines = 1) } }
        }
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            for ((name, v) in rows) { val me = name == "This file"
                Box(Modifier.height(rowH), contentAlignment = Alignment.CenterStart) {
                    Box(Modifier.fillMaxWidth().height(10.dp).clip(RoundedCornerShape(5.dp)).background(Color(0x14FFFFFF))) {
                        Box(Modifier.fillMaxWidth(v / max).height(10.dp).clip(RoundedCornerShape(5.dp)).background(if (me) accent else Color(0x55FFFFFF)))
                    }
                } }
        }
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            for ((name, v) in rows) { val me = name == "This file"
                Box(Modifier.height(rowH), contentAlignment = Alignment.CenterStart) { MonoLabel("$v kbps", size = 11f, color = if (me) InfoInk else InfoDim, upper = false) } }
        }
    }
}

/** What the wall's tiles stand on, the web's .viz-tile: a shade over whatever is behind. In the ground's own colour they were not to be seen on the dimmed ground (4d4). */
internal val VizTile = Color(0x42000000)

/** The Bit rate tile on the visualisers' wall: one line across the row, its name, how full against a CD, and the number (the web's .viz-tile.rate). */
@Composable
private fun RateLine(kbps: Int, label: String, accent: Color, groundC: Color, onClick: () -> Unit) {
    val frac = if (kbps > 0) (kbps / max(1411, kbps).toFloat()).coerceIn(0f, 1f) else 0f
    Row(Modifier.lively().fillMaxWidth().height(52.dp).clip(RoundedCornerShape(18.dp)).background(VizTile)
        .semantics(mergeDescendants = true) { contentDescription = "$label, ${if (kbps > 0) "$kbps kbps" else "not known yet"}"; role = androidx.compose.ui.semantics.Role.Button }
        .clickable(onClick = onClick).padding(horizontal = 14.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(14.dp)) {
        KitTxt(label, KitStyle.SMALL, ipod = 14f, color = InfoInk, weight = FontWeight.SemiBold, maxLines = 1)
        Box(Modifier.weight(1f).height(8.dp).clip(RoundedCornerShape(4.dp)).background(Color(0x14FFFFFF))) {
            Box(Modifier.fillMaxWidth(frac).height(8.dp).clip(RoundedCornerShape(4.dp)).background(accent))
        }
        MonoLabel(if (kbps > 0) "$kbps kbps" else "–", size = 13f, color = InfoInk.copy(alpha = .78f), upper = false)
    }
}


// ---- live graphs: the web's design I views (flacie.js drawCurve, drawLeds, drawWall, drawLoud, drawStereo) -----------------------------------------

// dust's colours come from the cover (Dust.palette, 2e6); the three rounds a speck is drawn with
private val DUST_WIDTH = floatArrayOf(.8f, .45f, .2f); private val DUST_ALPHA = floatArrayOf(.08f, .22f, .95f)

internal class GraphState {
    // how many sixtieths of a second since the last drawing (VizMotion), and what the five picked ones remember (VizMore.kt)
    private var stepNs = 0L; val more = VizMemory()
    fun step(ns: Long): Float { val k = if (stepNs == 0L) 1f else ((ns - stepNs) / 16_666_667f).coerceIn(0f, 6f); stepNs = ns; return k }

    // dust's colours for the cover's accent they were made from (worked out once per cover, not per frame)
    var dustFor = 0; var dustGlow = IntArray(4); var dustCore = IntArray(4)
    // the waveform's line, kept and refilled each frame (a new Path every frame, 120 a second on the Fold, was garbage mid-animation)
    val scopePath = Path()
    // dust: each column's level, newest last, and the specks by colour, size and age (kept, refilled every frame)
    val dust = Dust(); var dustLevel = FloatArray(0); var dustAcc = 0f; var dustNs = 0L; var dustId = 0
    val dustPts = Array(36) { FloatArray(64) }; val dustN = IntArray(36)
    val dustPaint = android.graphics.Paint().apply { isAntiAlias = true; strokeCap = android.graphics.Paint.Cap.ROUND; xfermode = android.graphics.PorterDuffXfermode(android.graphics.PorterDuff.Mode.ADD) }
    // spectrum / visualizer
    var peaks = FloatArray(0); var holds = FloatArray(0); var heights = FloatArray(0); var bass = 0f
    // orbit: each ring's level and where its dots are
    val bands = FloatArray(3); val angles = floatArrayOf(0f, 1f, 2f)
    // aura: how far its drift has gone
    var drift = 0f
    // spectrogram
    var pix = IntArray(0); var pw = 0; var ph = 0; var bmp: Bitmap? = null; var acc = 0f; var lastNs = 0L
    var lut = IntArray(0); var lutKey = 0L
    // loudness
    var avg = Float.NaN; var peakHold = -90f; val hist = FloatArray(300); var histN = 0; var lastHist = 0L
    // stereo
    val trail = ArrayList<FloatArray>(); val smoothLR = floatArrayOf(Float.NaN, Float.NaN); val holdLR = floatArrayOf(-90f, -90f); var alike = Float.NaN
}

/** The spectrogram's colours: the ground (darkened), through the tone and the cover's colour, to near white, as the web's lutFor. */
internal fun spectrogramLut(ground: Int, tone: Int, accent: Int): IntArray {
    fun ch(c: Int, s: Int) = ((c shr s) and 255).toFloat()
    val stops = arrayOf(
        floatArrayOf(0f, ch(ground, 16) * .5f, ch(ground, 8) * .5f, ch(ground, 0) * .5f),
        floatArrayOf(.3f, ch(tone, 16), ch(tone, 8), ch(tone, 0)),
        floatArrayOf(.65f, ch(accent, 16), ch(accent, 8), ch(accent, 0)),
        floatArrayOf(1f, ch(accent, 16) + (255 - ch(accent, 16)) * .8f, ch(accent, 8) + (255 - ch(accent, 8)) * .8f, ch(accent, 0) + (255 - ch(accent, 0)) * .8f),
    )
    return IntArray(256) { i ->
        val t = i / 255f; var k = 1; while (k < stops.size - 1 && stops[k][0] < t) k++
        val a = stops[k - 1]; val b = stops[k]; val u = (t - a[0]) / (b[0] - a[0])
        fun c(q: Int) = (a[q] + (b[q] - a[q]) * u).toInt().coerceIn(0, 255)
        (0xFF shl 24) or (c(1) shl 16) or (c(2) shl 8) or c(3)
    }
}

/** When Info's graphs move: while the song plays, and after a pause until the slowest of them (the peaks) has come to rest. */
internal object GraphClock {
    const val SETTLE_MS = 5_000L
    fun runs(playing: Boolean, sinceChangeMs: Long) = playing || sinceChangeMs < SETTLE_MS
}

/** A frequency label as the web writes it: "0", "5K", "20K". */
internal fun hzLabel(hz: Float): String = if (hz == 0f) "0" else "${(hz / 1000).toInt()}K"

/** Reads the sound for the graphs on screen: once, however many there are (each graph on its own, or the wall for all of its). */
@Composable
private fun DriveAnalysis(analysis: LiveAnalysis, playing: Boolean) {
    // the tap on the sound is only on while a graph is shown
    androidx.compose.runtime.DisposableEffect(analysis) { analysis.watch(true); onDispose { analysis.watch(false) } }
    // the analysis (a 2048-point transform and 1,024 logarithms) runs on a background thread: on the main thread, once per frame (120 a second on the Fold),
    // it took frames from the screen, and waiting for the audio thread's lock after each new song made it stutter. About 70 times a second (it was 40, so at
    // 60 frames a second every third frame showed the same picture again: owner, 25 Nov, "…")
    // paused, both go on until the bars and peaks have come down, then stop: a still graph cost as much as a moving one
    // (3f6, owner 20 Dec: "…") only while the app is on the screen: with the app in the background or the screen off the frames
    // stop, but this went on reading the sound 70 times a second for nobody; it starts again from where the song is when the app comes back
    val life = androidx.compose.ui.platform.LocalLifecycleOwner.current.lifecycle
    LaunchedEffect(analysis, playing, life) {
        life.repeatOnLifecycle(androidx.lifecycle.Lifecycle.State.STARTED) {
            kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.Default) {
                val from = android.os.SystemClock.elapsedRealtime()
                while (GraphClock.runs(playing, android.os.SystemClock.elapsedRealtime() - from)) { analysis.update(); kotlinx.coroutines.delay(14) }
            }
        }
    }
}

@OptIn(UnstableApi::class)
@Composable
internal fun LiveGraph(mode: String, analysis: LiveAnalysis, playing: Boolean, height: androidx.compose.ui.unit.Dp, accent: Color, tone: Color, ground: Color, small: Boolean = false, drive: Boolean = !small) {
    val state = remember(mode) { GraphState() }
    var frameNs by remember { mutableLongStateOf(0L) }
    if (drive) DriveAnalysis(analysis, playing)   // (one reader of the sound a page: not the cover behind another graph, nor each tile)
    LaunchedEffect(mode, playing) {
        // the five seconds after a pause go by the frames' own clock: by Android's, a screen drawn faster than time goes by (a test) never came to rest (30 Dec)
        var from = -1L; var on = true
        while (on) androidx.compose.runtime.withFrameNanos { ns -> if (from < 0) from = ns; if (!small || ns - frameNs > 30_000_000L) frameNs = ns; on = GraphClock.runs(playing, (ns - from) / 1_000_000) }   // (the wall's: 30 a second)
    }
    val ctx = androidx.compose.ui.platform.LocalContext.current
    val (art, pal) = rememberVizLook(accent, mode == "breathe" || mode == "halo", small)
    val paint = remember {
        Paint(Paint.ANTI_ALIAS_FLAG).apply { typeface = try { androidx.core.content.res.ResourcesCompat.getFont(ctx, com.ipodemu.R.font.dm_mono_medium) } catch (_: Exception) { android.graphics.Typeface.MONOSPACE } }
    }
    Canvas(Modifier.fillMaxWidth().height(height)) {
        @Suppress("UNUSED_EXPRESSION") frameNs
        val g = Gfx(this, paint, accent, tone, ground, analysis, state, frameNs, playing && analysis.active, small, pal, art)
        when (mode) {
            "curve" -> g.curve(); "leds" -> g.leds(); "wall" -> g.wall(); "loud" -> g.loud(); "ring" -> g.ring(); "scope" -> g.scope(); "orbit" -> g.orbit(); "skyline" -> g.skyline(); "dust" -> g.dust(); "bars" -> g.bars(); "aura" -> g.aura()
            "breathe" -> g.breathe(); "ribbons" -> g.ribbons(); "halo" -> g.halo(); "hills" -> g.hills(); "drops" -> g.drops(); else -> g.stereo()
        }
    }
}

@OptIn(UnstableApi::class)
internal class Gfx(
    val d: DrawScope, val paint: Paint, val accent: Color, val tone: Color, val ground: Color, val a: LiveAnalysis, val st: GraphState, val ns: Long, val playing: Boolean, val small: Boolean = false,
    val pal: List<Color>, val art: androidx.compose.ui.graphics.ImageBitmap?,
) {
    val k = st.step(ns)
    /** The cover's colours along the graph, deep sounds to high ones. */
    fun hues(x0: Float, x1: Float) = Brush.horizontalGradient(pal, startX = x0, endX = x1)
    val ink = InfoInk; val dim = InfoDim
    val w = d.size.width; val h = d.size.height
    val dp = d.density
    val nyq get() = a.sampleRate / 2f

    fun text(s: String, x: Float, y: Float, color: Color = dim, size: Float = KitTokens.TYPE_LABEL, align: Paint.Align = Paint.Align.LEFT) {
        if (small) return
        paint.color = color.toArgb(); paint.textSize = size * dp; paint.textAlign = align; paint.isFakeBoldText = false; paint.letterSpacing = .04f
        d.drawContext.canvas.nativeCanvas.drawText(s, x, y, paint)
    }

    private fun smoothPath(xs: FloatArray, ys: FloatArray, n: Int): Path = Path().apply {
        moveTo(xs[0], ys[0])
        for (i in 1 until n - 1) quadraticBezierTo(xs[i], ys[i], (xs[i] + xs[i + 1]) / 2, (ys[i] + ys[i + 1]) / 2)
    }

    /** A dotted line, the web's guides (2 px dots every 6 px). */
    private fun dottedV(x: Float, top: Float, bottom: Float, color: Color, dash: Float = 2f) {
        var y = top; while (y < bottom) { d.drawRect(color, Offset(x, y), Size(1f * dp, dash * dp)); y += 6 * dp }
    }
    private fun dottedH(y: Float, x0: Float, x1: Float, color: Color) {
        var x = x0; while (x < x1) { d.drawRect(color, Offset(x, y), Size(2 * dp, 1f * dp)); x += 6 * dp }
    }

    /** A line with a soft glow under it (the web's shadowBlur), drawn as wider faint strokes beneath the line itself. */
    private fun glow(path: Path, width: Float) {
        d.drawPath(path, accent.copy(alpha = .12f), style = Stroke(width * 4f, cap = StrokeCap.Round, join = androidx.compose.ui.graphics.StrokeJoin.Round))
        d.drawPath(path, accent.copy(alpha = .25f), style = Stroke(width * 2.2f, cap = StrokeCap.Round, join = androidx.compose.ui.graphics.StrokeJoin.Round))
        d.drawPath(path, hues(0f, w), style = Stroke(width, cap = StrokeCap.Round, join = androidx.compose.ui.graphics.StrokeJoin.Round))
    }

    // spectrum: how loud each pitch is, 0 Hz on the left to the file's top on the right: a glowing line over a soft fill, the slowly falling peaks as dots
    fun curve() {
        val maxHz = nyq; val use = (a.bins * maxHz / nyq).toInt().coerceAtLeast(2)
        val stepHz = if (maxHz > 48000f) 20000f else if (maxHz > 26000f) 10000f else 5000f
        val bottom = h - 20 * dp; val top = 10 * dp; val span = bottom - top
        if (st.peaks.size != use) st.peaks = FloatArray(use)
        var k = 0f
        while (k <= maxHz) {
            val x = min(w - 1, k / maxHz * w)
            dottedV(x, top, bottom, ink.copy(alpha = .14f))
            text(hzLabel(k), if (k == 0f) 2f else min(x, w - 14 * dp), h - 4 * dp, align = if (k == 0f) Paint.Align.LEFT else Paint.Align.CENTER)
            k += stepHz
        }
        if (cutHz > 0 && maxHz > cutHz) {
            val x = cutHz.toFloat() / maxHz * w
            dottedV(x, top, bottom, ink.copy(alpha = .45f), 3f)
            val label = cutLabel.uppercase()
            paint.textSize = KitTokens.TYPE_LABEL * dp
            // the label sits left of the line; near the left edge (a Hi-Res file's wide axis) it would run off: then it goes right of the line
            if (x - 6 * dp - paint.measureText(label) < 0f) text(label, x + 6 * dp, top + 8 * dp, ink, align = Paint.Align.LEFT)
            else text(label, x - 6 * dp, top + 8 * dp, ink, align = Paint.Align.RIGHT)
        }
        val xs = FloatArray(use); val ys = FloatArray(use)
        for (i in 0 until use) {
            val v = a.freq[i] / 255f; st.peaks[i] = max(v, st.peaks[i] - 0.004f * this.k)
            xs[i] = i / (use - 1f) * w; ys[i] = bottom - v.pow(1.15f) * span
        }
        val fill = smoothPath(xs, ys, use).apply { lineTo(w, bottom); lineTo(0f, bottom); close() }
        d.drawPath(fill, Brush.verticalGradient(listOf(accent.copy(alpha = .55f), accent.copy(alpha = 0f)), startY = top, endY = bottom))
        glow(smoothPath(xs, ys, use), 2.5f * dp)
        // peaks: a dot every few pixels
        val every = max(1, (use / (w / (5 * dp))).toInt())
        var i = 0
        while (i < use) {
            val y = bottom - st.peaks[i].pow(1.15f) * span
            if (y < bottom - 2 * dp) d.drawCircle(ink.copy(alpha = .75f), 1.3f * dp, Offset(i / (use - 1f) * w, y))
            i += every
        }
        d.drawRect(ink.copy(alpha = .18f), Offset(0f, bottom), Size(w, 1f * dp))
    }

    // visualizer: rounded bars mirrored about a centre line, deep sounds left, high right, each with a floating peak dot
    fun leds() {
        val n = max(20, min(64, (w / (10 * dp)).toInt())); val lo = 35f; val hi = min(nyq, 18000f)
        if (st.heights.size != n) { st.heights = FloatArray(n); st.holds = FloatArray(n) }
        val slot = w / n; val bw = max(3 * dp, slot * 0.62f); val mid = (h - 16 * dp) / 2; val half = mid - 6 * dp
        val grad = Brush.verticalGradient(0f to ink.copy(alpha = .9f), .38f to ink.copy(alpha = 0f), .62f to ink.copy(alpha = 0f), 1f to ink.copy(alpha = .9f), startY = mid - half, endY = mid + half); val hue = hues(0f, w)
        for (i in 0 until n) {
            val f0 = lo * (hi / lo).pow(i / n.toFloat()); val f1 = lo * (hi / lo).pow((i + 1) / n.toFloat())
            val b0 = (f0 / nyq * a.bins).toInt(); val b1 = max(b0 + 1, kotlin.math.ceil(f1 / nyq * a.bins).toInt())
            var m = 0; for (q in b0 until min(b1, a.bins)) m = max(m, a.freq[q])
            // the highs carry less energy in real music, so they are lifted a little
            val v = min(1f, (m / 255f).pow(1.5f) * (1 + 0.7f * i / n))
            st.heights[i] = VizMotion.ease(st.heights[i], v, 0.035f, k); st.holds[i] = max(st.heights[i], st.holds[i] - 0.008f * k)
            val x = i * slot + (slot - bw) / 2; val bh = max(bw, st.heights[i] * half)
            d.drawRoundRect(ink.copy(alpha = .06f), Offset(x, mid - half), Size(bw, half * 2), CornerRadius(bw / 2))
            d.drawRoundRect(hue, Offset(x, mid - bh), Size(bw, bh * 2), CornerRadius(bw / 2)); d.drawRoundRect(grad, Offset(x, mid - bh), Size(bw, bh * 2), CornerRadius(bw / 2))
            if (st.holds[i] > .03f) {
                val py = st.holds[i] * half + 4 * dp
                d.drawCircle(ink, bw / 2.4f, Offset(x + bw / 2, mid - py)); d.drawCircle(ink, bw / 2.4f, Offset(x + bw / 2, mid + py))
            }
        }
        text("BASS", 7 * dp, h - 3 * dp); text("MID", w / 2, h - 3 * dp, align = Paint.Align.CENTER); text("TREBLE", w - 7 * dp, h - 3 * dp, align = Paint.Align.RIGHT)
    }

    /** The average loudness (0-1) of the pitches from [f0] to [f1] Hz. */
    fun band(f0: Float, f1: Float): Float {
        val b0 = (f0 / nyq * a.bins).toInt(); val b1 = max(b0 + 1, kotlin.math.ceil(f1 / nyq * a.bins).toInt())
        var sum = 0f; var n = 0; for (k in b0 until min(b1, a.bins)) { sum += a.freq[k]; n++ }
        return if (n > 0) sum / n / 255f else 0f
    }

    // orbit (owner, 12 Nov: "…"): three rings, bass inside, mids, highs outside, each swelling and glowing with its part of the sound,
    // with dots circling them faster the louder it is (the middle ones the other way); as on the web
    fun orbit() {
        val cx = w / 2; val cy = (h - 14 * dp) / 2; val base = min(w, h - 14 * dp) / 2 - 10 * dp
        val ranges = arrayOf(30f to 160f, 160f to 2000f, 2000f to 12000f); val lift = floatArrayOf(1f, 1.5f, 2.6f)
        for (i in 0..2) {
            val e = min(1f, band(ranges[i].first, ranges[i].second).pow(1.2f) * lift[i])
            st.bands[i] = VizMotion.ease(st.bands[i], e, 0.025f, k); val v = st.bands[i]
            val r = base * (0.34f + 0.3f * i) * (1 + 0.1f * v)
            d.drawCircle(accent.copy(alpha = .08f + .12f * v), r, Offset(cx, cy), style = Stroke((6 + 14 * v) * dp))
            d.drawCircle(if (i == 1) ink.copy(alpha = .35f + .6f * v) else accent.copy(alpha = .35f + .65f * v), r, Offset(cx, cy), style = Stroke((1.5f + 3 * v) * dp))
            if (playing) st.angles[i] += k * (0.004f + 0.06f * v) * (if (i == 1) -1 else 1)
            for (k in 0..2) {
                val an = st.angles[i] + k * 2.0944f
                d.drawCircle(if (i == 1) accent else ink, (2.5f + 4 * v) * dp, Offset(cx + kotlin.math.cos(an) * r, cy + kotlin.math.sin(an) * r))
            }
        }
        val cr = base * .3f
        d.drawCircle(Brush.radialGradient(listOf(accent.copy(alpha = .25f + .5f * st.bands[0]), Color.Transparent), Offset(cx, cy), cr), cr, Offset(cx, cy))
        text("BASS IN THE MIDDLE, HIGHS OUTSIDE", 7 * dp, h - 3 * dp)
    }

    // bars (owner, 12 Nov: "…"): the classic analyser, bars standing up from the floor, bass on the left, a cap that falls slowly; as on the web
    fun bars() {
        val n = max(16, min(72, (w / (12 * dp)).toInt())); val lo = 35f; val hi = min(nyq, 18000f)
        if (st.heights.size != n) { st.heights = FloatArray(n); st.holds = FloatArray(n) }
        val slot = w / n; val bw = max(3 * dp, slot * 0.72f); val floor = h - 16 * dp; val top = floor - 6 * dp
        val grad = Brush.verticalGradient(0f to ink.copy(alpha = .9f), .45f to ink.copy(alpha = 0f), startY = floor - top, endY = floor); val hue = hues(0f, w)
        for (i in 0 until n) {
            val f0 = lo * (hi / lo).pow(i / n.toFloat()); val f1 = lo * (hi / lo).pow((i + 1) / n.toFloat())
            val b0 = (f0 / nyq * a.bins).toInt(); val b1 = max(b0 + 1, kotlin.math.ceil(f1 / nyq * a.bins).toInt())
            var m = 0; for (q in b0 until min(b1, a.bins)) m = max(m, a.freq[q])
            val v = min(1f, (m / 255f).pow(1.5f) * (1 + 0.7f * i / n))
            st.heights[i] = VizMotion.ease(st.heights[i], v, 0.03f, k); st.holds[i] = max(st.heights[i], st.holds[i] - 0.005f * k)
            val x = i * slot + (slot - bw) / 2; val bh = max(2 * dp, st.heights[i] * top)
            d.drawRoundRect(ink.copy(alpha = .05f), Offset(x, floor - top), Size(bw, top), CornerRadius(bw / 3))
            d.drawRoundRect(hue, Offset(x, floor - bh), Size(bw, bh), CornerRadius(bw / 3)); d.drawRoundRect(grad, Offset(x, floor - bh), Size(bw, bh), CornerRadius(bw / 3))
            if (st.holds[i] > .02f) d.drawRect(ink, Offset(x, floor - st.holds[i] * top - 5 * dp), Size(bw, 2.5f * dp))
        }
        text("BASS", 7 * dp, h - 3 * dp); text("TREBLE", w - 7 * dp, h - 3 * dp, align = Paint.Align.RIGHT)
    }

    // aura: the song as light; the bass a big glow rising from the bottom, the mids on the left, the highs on the right, in the cover's colours; as on the web
    fun aura() {
        val ranges = arrayOf(30f to 160f, 160f to 2000f, 2000f to 12000f); val lift = floatArrayOf(1f, 1.5f, 2.6f)
        for (i in 0..2) { val e = min(1f, band(ranges[i].first, ranges[i].second).pow(1.2f) * lift[i]); st.bands[i] = VizMotion.ease(st.bands[i], e, 0.02f, k) }
        if (playing) st.drift += k * (0.006f + 0.02f * st.bands[1])
        val t = st.drift; val m = max(w, h)
        fun blob(x: Float, y: Float, r: Float, c: Color, al: Float) =
            d.drawCircle(Brush.radialGradient(listOf(c.copy(alpha = al.coerceIn(0f, 1f)), Color.Transparent), Offset(x, y), r), r, Offset(x, y), blendMode = androidx.compose.ui.graphics.BlendMode.Plus)
        blob(w / 2, h * 1.05f, m * (0.35f + 0.35f * st.bands[0]), accent, 0.35f + 0.5f * st.bands[0])
        blob(w * (0.25f + 0.06f * kotlin.math.sin(t * 1.3f)), h * (0.45f + 0.1f * kotlin.math.cos(t)), m * (0.18f + 0.22f * st.bands[1]), accent, 0.18f + 0.4f * st.bands[1])
        blob(w * (0.75f + 0.06f * kotlin.math.cos(t * 1.7f)), h * (0.35f + 0.1f * kotlin.math.sin(t * 1.1f)), m * (0.12f + 0.2f * st.bands[2]), ink, 0.12f + 0.35f * st.bands[2])
        val path = Path(); var x = 0f
        while (x <= w) {
            val y = h * 0.72f + kotlin.math.sin(x / w * 12 + t * 6) * (4 + 26 * st.bands[0]) * dp * kotlin.math.sin(x / w * Math.PI.toFloat())
            if (x == 0f) path.moveTo(x, y) else path.lineTo(x, y); x += 6 * dp
        }
        d.drawPath(path, ink.copy(alpha = .35f + .4f * st.bands[0]), style = Stroke(2 * dp))
        text("BASS BELOW, MIDS LEFT, HIGHS RIGHT", 7 * dp, h - 3 * dp)
    }

    // skyline: the spectrum as a city at night, bass in the middle and the highs out to both sides, mirrored in the water below; as on the web
    fun skyline() {
        val half = max(12, min(48, (w / (16 * dp)).toInt())); val n = half * 2; val lo = 35f; val hi = min(nyq, 16000f)
        if (st.heights.size != n) { st.heights = FloatArray(n); st.holds = FloatArray(n) }
        val slot = w / n; val bw = max(2 * dp, slot * 0.7f); val base = (h - 14 * dp) * 0.7f; val top = base - 8 * dp
        val grad = Brush.verticalGradient(0f to ink.copy(alpha = .9f), .5f to ink.copy(alpha = 0f), startY = base - top, endY = base); val hue = Brush.horizontalGradient(pal.reversed() + pal.drop(1), startX = 0f, endX = w)
        for (j in 0 until half) {
            val f0 = lo * (hi / lo).pow(j / half.toFloat()); val f1 = lo * (hi / lo).pow((j + 1) / half.toFloat())
            val b0 = (f0 / nyq * a.bins).toInt(); val b1 = max(b0 + 1, kotlin.math.ceil(f1 / nyq * a.bins).toInt())
            var m = 0; for (q in b0 until min(b1, a.bins)) m = max(m, a.freq[q])
            val v = min(1f, (m / 255f).pow(1.6f) * (1 + 0.8f * j / half))
            for (i in intArrayOf(half - 1 - j, half + j)) {
                st.heights[i] = VizMotion.ease(st.heights[i], v, 0.03f, k); st.holds[i] = max(st.heights[i], st.holds[i] - 0.006f * k)
                val x = i * slot + (slot - bw) / 2; val bh = max(2 * dp, st.heights[i] * top)
                d.drawRoundRect(hue, Offset(x, base - bh), Size(bw, bh), CornerRadius(bw / 2)); d.drawRoundRect(grad, Offset(x, base - bh), Size(bw, bh), CornerRadius(bw / 2))
                d.drawRect(accent.copy(alpha = .18f), Offset(x, base + 2 * dp), Size(bw, bh * 0.35f))
                if (st.holds[i] > .03f) d.drawRect(ink, Offset(x, base - st.holds[i] * top - 4 * dp), Size(bw, 2 * dp))
            }
        }
        d.drawRect(ink.copy(alpha = .12f), Offset(0f, base), Size(w, dp))
        text("HIGHS", 7 * dp, h - 3 * dp); text("BASS", w / 2, h - 3 * dp, align = Paint.Align.CENTER); text("HIGHS", w - 7 * dp, h - 3 * dp, align = Paint.Align.RIGHT)
    }

    // circle (owner, 11 Nov: "…"): bars radiating from a ring that swells with the bass, mirrored left and right; as on the web
    fun ring() {
        val n = 72; val lo = 35f; val hi = min(nyq, 16000f)
        if (st.heights.size != n) { st.heights = FloatArray(n); st.holds = FloatArray(n) }
        val cx = w / 2; val cy = h / 2; val r = min(w, h) * .24f; val room = min(w, h) * .24f
        var bass = 0; for (k in 0 until max(2, (150f / nyq * a.bins).toInt())) bass = max(bass, a.freq[k])
        st.bass = VizMotion.ease(st.bass, bass / 255f, .03f, k)
        val r0 = r * (1 + .12f * st.bass * st.bass)
        d.drawCircle(Brush.radialGradient(listOf(accent.copy(alpha = .28f + .3f * st.bass), accent.copy(alpha = 0f)), Offset(cx, cy), r0 * 1.15f), r0 * 1.15f, Offset(cx, cy))
        d.drawCircle(ink.copy(alpha = .18f), r0, Offset(cx, cy), style = androidx.compose.ui.graphics.drawscope.Stroke(2 * dp))
        val lw = max(2 * dp, (2 * PI.toFloat() * r0 / (n * 2)) * .55f)
        for (i in 0 until n) {
            val f0 = lo * (hi / lo).pow(i / n.toFloat()); val f1 = lo * (hi / lo).pow((i + 1) / n.toFloat())
            val b0 = (f0 / nyq * a.bins).toInt(); val b1 = max(b0 + 1, kotlin.math.ceil(f1 / nyq * a.bins).toInt())
            var m = 0; for (q in b0 until min(b1, a.bins)) m = max(m, a.freq[q])
            val v = min(1f, (m / 255f).pow(1.6f) * (1 + .8f * i / n))
            st.heights[i] = VizMotion.ease(st.heights[i], v, .04f, k); st.holds[i] = max(st.heights[i], st.holds[i] - .01f * k)
            val len = 3 * dp + st.heights[i] * room
            for (side in intArrayOf(1, -1)) {
                val ang = -PI.toFloat() / 2 + side * (i + .5f) / n * PI.toFloat(); val ca = kotlin.math.cos(ang); val sa = kotlin.math.sin(ang)
                val from = r0 + 4 * dp
                d.drawLine(hueAt(pal, i / (n - 1f)), Offset(cx + ca * from, cy + sa * from), Offset(cx + ca * (from + len), cy + sa * (from + len)), lw, StrokeCap.Round)
                if (st.holds[i] > .05f) { val pr = r0 + 8 * dp + st.holds[i] * room; d.drawCircle(ink.copy(alpha = .7f), 1.6f * dp, Offset(cx + ca * pr, cy + sa * pr)) }
            }
        }
    }

    // dust (owner's pick A "Glowing cloud", 16 Dec, 1r4; after a TikTok's particle waveform): the last few seconds as a cloud of light flowing left, thick
    // and bright where the song is loud, thin soft mist where it is quiet, in the cover's colours (2e6); a speck keeps its place and drifts as it ages. As the web's drawDust. Every
    // speck of one colour, size and age goes in one batch, drawn three times (a wide faint round, a closer one, the bright middle): that is the glow
    fun dust() {
        val wide = w / dp > 600; val cols = (w / dp / 3.2f).toInt().coerceIn(60, 280); val per = if (wide) 15 else 13
        val big = (w / dp / cols / 3.2f).coerceIn(1f, 1.8f)
        val argb = accent.toArgb(); if (st.dustFor != argb) { st.dustFor = argb; st.dustGlow = Dust.palette(argb); st.dustCore = Dust.cores(st.dustGlow) }
        val dustGlow = st.dustGlow; val dustCore = st.dustCore
        if (st.dustLevel.size != cols) { st.dustLevel = FloatArray(cols); st.dustNs = ns }
        var sq = 0f; for (x in a.left) sq += x * x
        val dt = min(100f, (ns - st.dustNs) / 1_000_000f); st.dustNs = ns
        val level = if (playing) st.dust.level(kotlin.math.sqrt(sq / max(1, a.left.size)), dt) else 0f
        if (playing) st.dustAcc += dt / (if (wide) 7000f else 4000f) * cols
        while (st.dustAcc >= 1f) {
            st.dustAcc -= 1f; st.dustId++
            System.arraycopy(st.dustLevel, 1, st.dustLevel, 0, cols - 1); st.dustLevel[cols - 1] = level
        }
        val mid = h / 2; val t = (ns / 1_000_000L % 10_000_000L) / 1000f
        fun rnd(n: Int, j: Int): Float { var x = n * 73856093 xor j * 19349663; x = x xor (x ushr 13); x *= 1274126177; x = x xor (x ushr 16); return ((x ushr 8) and 0xFFFF) / 65535f }
        st.dustN.fill(0)
        for (c in 0 until cols) {
            val l = st.dustLevel[c]; if (l < .02f) continue
            val back = cols - 1 - c; val age = back / cols.toFloat(); val id = Math.floorMod(st.dustId - back, 997)
            val x = (c + 1 - st.dustAcc) / cols * w
            for (k in 0 until per) {
                val q = id * 31 + k; val s = q.toFloat()
                val u = Dust.spread((rnd(q, 1) + rnd(q, 2) + rnd(q, 3) - 1.5f) / 1.5f); val far = kotlin.math.abs(u); val gold = far < (.42f * l + .12f).pow(.62f)
                val size = rnd(q, 4)
                val b = (if (gold) (if (k % 3 == 0) 1 else 0) else (if (k % 2 == 0) 3 else 2)) * 9 + (size * 2.99f).toInt() * 3 + (age * 2.99f).toInt()
                val at = st.dustN[b]; val pts = st.dustPts[b].let { if (at + 2 > it.size) it.copyOf(it.size * 2).also { n -> st.dustPts[b] = n } else it }
                pts[at] = x + kotlin.math.sin(t * .6f + s * 2) * 4 * dp * age
                pts[at + 1] = mid + u * l * h * (if (wide) .5f else .58f) + kotlin.math.sin(t * .9f + s) * 3 * dp * (1 + age * 4) * l
                st.dustN[b] = at + 2
            }
        }
        val paint = st.dustPaint; val canvas = d.drawContext.canvas.nativeCanvas
        for (b in st.dustPts.indices) {
            val n = st.dustN[b]; if (n == 0) continue
            val col = b / 9; val r = (2.2f + (b / 3 % 3) * 1.2f) * (if (col < 2) 1.5f else 1.05f) * big * dp; val fade = .8f - (b % 3) * .17f
            for (layer in 0..2) {
                paint.color = if (layer == 2) dustCore[col] else dustGlow[col]
                paint.alpha = (255 * fade * DUST_ALPHA[layer]).toInt(); paint.strokeWidth = 2 * r * DUST_WIDTH[layer]
                canvas.drawPoints(st.dustPts[b], 0, n, paint)
            }
        }
    }

    // waveform: the sound itself, an oscilloscope trace that holds still on the beat (each frame starts where the wave crosses upwards); as on the web
    fun scope() {
        val s = a.left; val n = s.size
        val mid = (h - 16 * dp) / 2; val amp = mid - 8 * dp
        d.drawLine(ink.copy(alpha = .1f), Offset(0f, mid), Offset(w, mid), dp)
        var start = 0; for (i in 1 until n / 2) if (s[i - 1] < 0f && s[i] >= 0f) { start = i; break }
        val span = min(n - start, n / 2)
        // at most a point every 2 dp, each the biggest swing in its stretch (1,024 points in two wide round-jointed strokes every frame was the lag; a sharp
        // peak is never smoothed away); the path is kept and refilled
        val pts = max(2, min(span, (w / (2 * dp)).toInt())); val per = span.toFloat() / pts
        val path = st.scopePath.apply {
            reset()
            for (p in 0 until pts) {
                var v = 0f; var i = (p * per).toInt(); val e = max(i + 1, ((p + 1) * per).toInt())
                while (i < e && start + i < n) { val x = s[start + i]; if (kotlin.math.abs(x) > kotlin.math.abs(v)) v = x; i++ }
                val x = p / (pts - 1f) * w; val y = mid - v.coerceIn(-1f, 1f) * amp; if (p == 0) moveTo(x, y) else lineTo(x, y)
            }
        }
        d.drawPath(path, accent.copy(alpha = .25f), style = androidx.compose.ui.graphics.drawscope.Stroke(8 * dp, cap = StrokeCap.Round, join = androidx.compose.ui.graphics.StrokeJoin.Round))
        d.drawPath(path, accent, style = androidx.compose.ui.graphics.drawscope.Stroke(2.5f * dp, cap = StrokeCap.Round, join = androidx.compose.ui.graphics.StrokeJoin.Round))
        text("THE SOUND, LIVE", 7 * dp, h - 3 * dp)
    }

    // spectrogram: a waterfall in the cover's colours. Pitch up the side, newest sound at the right edge, scrolling left as the song plays
    fun wall() {
        val key = (accent.toArgb().toLong() shl 32) xor (tone.toArgb().toLong() * 31) xor ground.toArgb().toLong()
        if (st.lutKey != key || st.lut.isEmpty()) { st.lut = spectrogramLut(ground.toArgb(), tone.toArgb(), accent.toArgb()); st.lutKey = key }
        val lut = st.lut
        val x0 = if (small) 0f else 40 * dp; val x1 = w; val y0 = 2 * dp; val y1 = if (small) h - 6 * dp else h - 20 * dp
        val pw = (x1 - x0).toInt().coerceAtLeast(2); val ph = (y1 - y0).toInt().coerceAtLeast(2); val speed = 60 * dp
        if (st.pw != pw || st.ph != ph) { st.pw = pw; st.ph = ph; st.pix = IntArray(pw * ph) { lut[0] }; st.bmp = Bitmap.createBitmap(pw, ph, Bitmap.Config.ARGB_8888); st.lastNs = ns; st.acc = 0f }
        val maxHz = nyq; val use = (a.bins * maxHz / nyq).toInt().coerceAtLeast(2)
        val stepHz = if (maxHz > 48000f) 16000f else if (maxHz > 26000f) 8000f else 4000f
        val dt = min(100f, (ns - st.lastNs) / 1_000_000f); st.lastNs = ns
        if (playing) st.acc += dt / 1000f * speed
        val step = st.acc.toInt()
        if (step >= 1) {
            st.acc -= step
            val s = min(step, pw - 1)
            for (y in 0 until ph) {
                val row = y * pw
                System.arraycopy(st.pix, row + s, st.pix, row, pw - s)
                val k0 = ((ph - 1 - y) * use / ph); val k1 = max(k0 + 1, (ph - y) * use / ph)
                var m = 0; for (k in k0 until min(k1, use)) m = max(m, a.freq[k])
                val c = lut[((m / 255f).pow(1.25f) * 255).toInt().coerceIn(0, 255)]
                for (x in pw - s until pw) st.pix[row + x] = c
            }
        }
        val bmp = st.bmp ?: return
        bmp.setPixels(st.pix, 0, pw, 0, 0, pw, ph)
        val clip = Path().apply { addRoundRect(androidx.compose.ui.geometry.RoundRect(x0, y0, x0 + pw, y0 + ph, CornerRadius(12 * dp))) }
        d.clipPath(clip) {
            drawImage(bmp.asImageBitmap(), Offset(x0, y0))
            var k = stepHz
            while (k <= maxHz) { val y = y1 - k / maxHz * ph; dottedH(y, x0, x1, ink.copy(alpha = if (k == 16000f || k == 20000f) .4f else .14f)); k += stepHz }
        }
        var k = 0f
        while (k <= maxHz) {
            val y = y1 - k / maxHz * ph; val key2 = k == 16000f || k == 20000f
            text(hzLabel(k), x0 - 8 * dp, min(y1 - 1 * dp, max(y0 + 10 * dp, y + 4 * dp)), color = if (key2) ink else dim, align = Paint.Align.RIGHT)
            k += stepHz
        }
        text("${(pw / speed).toInt()} S AGO", x0, h - 4 * dp); text("NOW", x1 - 4 * dp, h - 4 * dp, align = Paint.Align.RIGHT)
    }

    private fun X(db: Float) = ((db + 60f) / 60f).coerceIn(0f, 1f)

    // loudness: the level right now as a big number and a row of lit capsules with a peak tick, then the last ten seconds as a soft hill
    fun loud() {
        val (rdb, pdb) = a.levels()
        st.avg = if (st.avg.isNaN()) rdb else st.avg + (rdb - st.avg) * VizMotion.share(.75f, k)
        st.peakHold = max(pdb, st.peakHold - 0.4f * k)
        if (playing && ns / 1_000_000 - st.lastHist > 33) {
            st.lastHist = ns / 1_000_000
            if (st.histN < st.hist.size) st.hist[st.histN++] = rdb else { System.arraycopy(st.hist, 1, st.hist, 0, st.hist.size - 1); st.hist[st.hist.size - 1] = rdb }
        }
        val num = if (st.avg <= -59) "−∞" else "%.1f".format(st.avg)
        text(num, 0f, 34 * dp, ink, 34f)
        paint.textSize = 34 * dp; val tw = paint.measureText(num)
        val peak = "PEAK ${if (st.peakHold <= -89) "−∞" else "%.1f".format(st.peakHold)} DB"
        paint.textSize = 11f * dp; paint.letterSpacing = .04f
        // on a narrow phone "DB AVERAGE NOW" ran into the peak (owner's 320 px rule): then only "DB", whole words dropped, never cut
        val room = w - 4 * dp - paint.measureText(peak) - 12 * dp - (tw + 10 * dp)
        text(LoudLabel.pick(room, paint.measureText("DB AVERAGE NOW")), tw + 10 * dp, 32 * dp, dim, 11f)
        text(peak, w - 4 * dp, 32 * dp, ink, 11f, Paint.Align.RIGHT)
        // the meter: capsules that light up to the level; the last few turn warm near 0 dB
        val my = 48 * dp; val mh = 14 * dp; val n = max(20, (w / (9 * dp)).toInt()); val cw = w / n
        val lit = X(st.avg) * n; val pki = min(n - 1, (X(st.peakHold) * n).toInt())
        for (i in 0 until n) {
            val hot = i >= n * .88f
            val col = if (i == pki) ink else if (i < lit) (if (hot) Color(0xFFFF7A5C) else accent) else ink.copy(alpha = .08f)
            d.drawRoundRect(col, Offset(i * cw + dp, my), Size(cw - 2.5f * dp, mh), CornerRadius(3 * dp))
        }
        val hy0 = my + mh + 18 * dp; val hy1 = h - 20 * dp; val hh = hy1 - hy0
        for (db in intArrayOf(-12, -24, -36, -48)) {
            val y = hy1 - X(db.toFloat()) * hh
            dottedH(y, 0f, w, ink.copy(alpha = .12f)); text("$db", 2f, y - 4 * dp)
        }
        if (st.histN > 1) {
            val n2 = st.histN; val xs = FloatArray(n2) { w - (n2 - 1 - it) / 299f * w }; val ys = FloatArray(n2) { hy1 - X(st.hist[it]) * hh }
            val fill = Path().apply { moveTo(xs[0], hy1); for (i in 0 until n2) lineTo(xs[i], ys[i]); lineTo(xs[n2 - 1], hy1); close() }
            d.drawPath(fill, Brush.verticalGradient(listOf(accent.copy(alpha = .6f), accent.copy(alpha = 0f)), startY = hy0, endY = hy1))
            glow(Path().apply { moveTo(xs[0], ys[0]); for (i in 1 until n2) lineTo(xs[i], ys[i]) }, 2.5f * dp)
        }
        text("10 S AGO", 7 * dp, h - 4 * dp); text("NOW", w - 7 * dp, h - 4 * dp, align = Paint.Align.RIGHT)
    }

    // stereo: a phase scope (what left and right do together) in a soft disc, beside a capsule meter for each side
    fun stereo() {
        val n = a.fftSize; var sl = 0f; var sr = 0f; var pl = 0f; var pr = 0f
        for (i in 0 until n) { val l = a.left[i]; val r = a.right[i]; sl += l * l; sr += r * r; pl = max(pl, kotlin.math.abs(l)); pr = max(pr, kotlin.math.abs(r)) }
        val rl = a.db(sqrt(sl / n)); val rr = a.db(sqrt(sr / n))
        // how alike left and right are: 1 = the same sound, 0 = nothing in common
        var both = 0f; for (i in 0 until n) both += a.left[i] * a.right[i]
        val alike = if (sl + sr > 1e-9f) both / sqrt(max(1e-12f, sl * sr)) else 0f; st.alike = if (st.alike.isNaN()) alike else st.alike + (alike - st.alike) * VizMotion.share(.9f, k)
        for (i in 0..1) { val v = if (i == 0) rl else rr; st.smoothLR[i] = if (st.smoothLR[i].isNaN()) v else st.smoothLR[i] + (v - st.smoothLR[i]) * VizMotion.share(.75f, k); st.holdLR[i] = max(a.db(if (i == 0) pl else pr), st.holdLR[i] - 0.4f * k) }
        val fit = StereoFit.of(w, h, dp, small); val s = fit.s; val cx = fit.cx; val cy = fit.cy; val rad = s / 2 - 6 * dp
        if (playing) {
            // the tapped sound is after the player's and the phone's volume (so the meters read what the speaker plays); at a low volume the dots all
            // sat in one pixel at the centre and the scope looked empty. The scope shows the stereo SHAPE, so it is scaled to its own peak (up to 40x)
            val zoom = (0.85f / max(pl, pr).coerceAtLeast(1e-4f)).coerceIn(1f, 40f)
            val pts = FloatArray((n / 2) * 2); var k = 0
            for (i in 0 until n step 2) { val l = a.left[i] * zoom; val r = a.right[i] * zoom; pts[k++] = cx + (r - l) * 0.7071f * rad; pts[k++] = cy - (l + r) * 0.7071f * rad }
            st.trail.add(0, pts); while (st.trail.size > 5) st.trail.removeAt(st.trail.size - 1)
        } else if (st.trail.isNotEmpty()) st.trail.removeAt(st.trail.size - 1)
        d.drawCircle(Brush.radialGradient(listOf(tone.copy(alpha = .9f), tone.copy(alpha = .25f)), Offset(cx, cy), rad), rad, Offset(cx, cy))
        val grid = ink.copy(alpha = .14f); val dash = PathEffect.dashPathEffect(floatArrayOf(3 * dp, 4 * dp))
        d.drawLine(grid, Offset(cx, cy - rad), Offset(cx, cy + rad), dp, pathEffect = dash); d.drawLine(grid, Offset(cx - rad, cy), Offset(cx + rad, cy), dp, pathEffect = dash)
        d.drawLine(grid, Offset(cx - rad * .7071f, cy - rad * .7071f), Offset(cx + rad * .7071f, cy + rad * .7071f), dp, pathEffect = dash)
        d.drawLine(grid, Offset(cx + rad * .7071f, cy - rad * .7071f), Offset(cx - rad * .7071f, cy + rad * .7071f), dp, pathEffect = dash)
        val alphas = floatArrayOf(.75f, .45f, .28f, .16f, .08f)
        st.trail.forEachIndexed { ti, pts -> var i = 0; while (i < pts.size) { d.drawCircle(accent.copy(alpha = alphas[ti]), dp, Offset(pts[i], pts[i + 1])); i += 2 } }
        if (fit.wide) text("L", cx - rad * .7071f - 8 * dp, cy - rad * .7071f - 2 * dp, ink, align = Paint.Align.CENTER); if (fit.wide) text("R", cx + rad * .7071f + 8 * dp, cy - rad * .7071f - 2 * dp, ink, align = Paint.Align.CENTER)
        // the two level meters: capsules, stacked on either side of the disc, or in two rows under it (4i8, the web's drawStereo)
        val len = if (fit.wide) h - fit.foot - 22 * dp else w - 30 * dp; val rows = max(10, (len / (7 * dp)).toInt()); val step = len / rows; val mb = 4 * dp + len; val rowH = (fit.under - 14 * dp) / 2
        for (i in 0..1) {
            val x = if (i == 1) cx + s / 2 + fit.gap + fit.lab else cx - s / 2 - fit.gap - fit.lab - fit.mw; val y0 = s + 10 * dp + i * (rowH + 4 * dp); val col = if (i == 0) accent else ink
            val lit = X(st.smoothLR[i]) * rows; val pk = min(rows - 1, (X(st.holdLR[i]) * rows).toInt())
            for (r in 0 until rows) {
                val c = if (r == pk) ink else if (r < lit) col else ink.copy(alpha = .07f)
                if (fit.wide) d.drawRoundRect(c, Offset(x, mb - (r + 1) * step + dp), Size(fit.mw, step - 2.5f * dp), CornerRadius(3 * dp)) else d.drawRoundRect(c, Offset(22 * dp + r * step + dp, y0), Size(step - 2.5f * dp, rowH), CornerRadius(3 * dp))
            }
            if (fit.wide) text(if (i == 0) "L" else "R", x + fit.mw / 2, mb + 14 * dp, ink, align = Paint.Align.CENTER) else text(if (i == 0) "L" else "R", 10 * dp, y0 + rowH / 2 + 4 * dp, ink, align = Paint.Align.CENTER)
            if (fit.wide) for (db in intArrayOf(0, -12, -24, -36, -48)) text("$db", if (i == 1) x - 6 * dp else x + fit.mw + 6 * dp, max(12 * dp, mb - X(db.toFloat()) * len + 4 * dp), align = if (i == 1) Paint.Align.RIGHT else Paint.Align.LEFT)
        }
        // how wide: the same sound in both is mono, two different ones are wide
        if (!small) {
            val y = h - 9 * dp; val half = min(w * .28f, 170 * dp)
            d.drawLine(ink.copy(alpha = .16f), Offset(cx - half, y), Offset(cx + half, y), 3 * dp, androidx.compose.ui.graphics.StrokeCap.Round)
            d.drawCircle(accent, 5.5f * dp, Offset(cx - half + (1 - st.alike).coerceIn(0f, 1f) * 2 * half, y))
            text("MONO", cx - half - 12 * dp, y + 4 * dp, align = Paint.Align.RIGHT); text("WIDE", cx + half + 12 * dp, y + 4 * dp)
        }
    }
}


/** A round plain button of the full-screen graph's bar (shuffle, repeat, favourite, the DJ): lit with the cover's colour when on (no dot), as in the player bar. */
@Composable
private fun FgPlain(g: Glyph, label: String, on: Boolean, accent: Color, onClick: () -> Unit) {
    Box(
        Modifier.lively().size(48.dp).clip(RoundedCornerShape(Kit.rButtonSmall)).background(if (on) accent.copy(alpha = .18f) else InfoInk.copy(alpha = .1f))
            .semantics { contentDescription = label; role = androidx.compose.ui.semantics.Role.Button; stateDescription = if (on) "On" else "Off" }.clickable(onClick = onClick),
        contentAlignment = Alignment.Center,
    ) { GlyphIcon(g, Modifier.size(20.dp), if (on) accent else InfoInk) }
}

/** "Played" on Song info: real plays, skips and when last, from the phone's play log (PlayCounts' rules), or null when never played. */
internal object SongListens {
    fun line(key: String, log: List<com.ipodemu.library.PlayRecord>, now: Long): String? {
        var plays = 0; var skips = 0; var last = 0L
        for (p in log) {
            if (p.key != key) continue
            if (com.ipodemu.library.PlayCounts.isSkip(p.heard, p.length)) skips++ else plays++
            if (p.at > last) last = p.at
        }
        if (plays + skips == 0) return null
        fun times(n: Int) = when (n) { 1 -> "once"; 2 -> "twice"; else -> "$n times" }
        val parts = buildList { if (plays > 0) add(times(plays)); if (skips > 0) add((if (plays == 0) "skipped " else "skipped ") + times(skips)) }
        val line = parts.joinToString(", ").replaceFirstChar { it.uppercase() }
        return if (last > 0) "$line · last ${ago(now - last)}" else line
    }
    fun ago(ms: Long): String {
        val min = ms / 60_000
        return when { min < 2 -> "just now"; min < 60 -> "$min min ago"; min < 24 * 60 -> "${min / 60} h ago"; min < 48 * 60 -> "yesterday"; else -> "${min / (24 * 60)} days ago" }
    }
}
