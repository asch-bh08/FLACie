package com.ipodemu.player

import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.customActions
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.interaction.collectIsFocusedAsState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.foundation.combinedClickable
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.animation.core.VectorConverter
import androidx.compose.animation.core.tween
import androidx.compose.ui.graphics.graphicsLayer
import kotlinx.coroutines.launch
import androidx.compose.foundation.gestures.detectVerticalDragGestures
import com.ipodemu.playback.PlayerController
import com.ipodemu.playback.RepeatCycle

/** Slim full-width bar at the bottom of every screen except Home (which leads with the Now Playing card). */
/** The bar dragged towards the chip (3c0): when a drag counts, and when letting go sends it there. Pure, so it is tested without a screen. */
internal object BarDrag {
    /** Clearly one way: 24 dp, mostly sideways or mostly up (a downward or slanting brush never starts it). */
    fun deliberate(dx: Float, dy: Float, density: Float): Boolean {
        val d = 24f * density
        return (kotlin.math.abs(dx) > d && kotlin.math.abs(dx) > kotlin.math.abs(dy) * 1.5f) || (-dy > d && -dy > kotlin.math.abs(dx) * 1.5f)
    }
    /** Far enough (a third of the bar sideways, 140 dp up) or flung that way: up needs a real pull, a short or slow lift springs back
     *  (owner, 20 Dec 3e0: "…"; it was 56 dp or any upward flick). */
    fun away(x: Float, y: Float, vx: Float, vy: Float, barW: Float, density: Float): Boolean =
        kotlin.math.abs(x) > barW / 3 || -y > 140f * density || (kotlin.math.abs(vx) > 1600f && kotlin.math.sign(vx) == kotlin.math.sign(x) && x != 0f) || (vy < -2600f && -y > 48f * density)

    /** How much of the chip the bar is by now, 0 to 1, from how far it has been carried (3f5): it starts to turn 24 dp from home and is the chip 224 dp away. */
    fun morph(x: Float, y: Float, density: Float): Float {
        val k = ((kotlin.math.hypot(x, y) / density - 24f) / 200f).coerceIn(0f, 1f)
        return k * k * (3f - 2f * k)
    }
    /** The bar's own words and buttons are gone before the chip's come ([k] of the way), as on the web: together they stood through each other (24 Dec).
     *  Close after each other: held a third of the way, the shape stood nearly empty. */
    fun barWords(k: Float): Float = (1f - k * 6.25f).coerceIn(0f, 1f)
    fun chipWords(k: Float): Float = ((k - .16f) / .14f).coerceIn(0f, 1f)
    /** The chip's own edge and colour: only as the shape has nearly its size, else a small chip hung inside a bigger one. */
    fun chipBody(k: Float): Float = ((k - .9f) / .1f).coerceIn(0f, 1f)
    /** The bar's shape on its way to the chip, inside the bar's own box: narrower and lower, and always under the finger ([grabX], where it was picked up). */
    fun box(k: Float, w: Float, h: Float, grabX: Float, chipW: Float, chipH: Float): androidx.compose.ui.geometry.Rect {
        val bw = w + (minOf(chipW, w) - w) * k; val bh = h + (minOf(chipH, h) - h) * k
        val left = (grabX - bw / 2).coerceIn(0f, w - bw); val top = (h - bh) / 2
        return androidx.compose.ui.geometry.Rect(left, top, left + bw, top + bh)
    }
    /** The bar flew to the chip's own place, so it only has to fade there; else it folds up to it by itself. */
    @Volatile var landed = false
}

/** A rounded box somewhere inside what is drawn: the bar while it turns into the chip. */
private class BoxShape(val at: androidx.compose.ui.geometry.Rect, val r: Float) : androidx.compose.ui.graphics.Shape {
    override fun createOutline(size: androidx.compose.ui.geometry.Size, layoutDirection: androidx.compose.ui.unit.LayoutDirection, density: androidx.compose.ui.unit.Density) =
        androidx.compose.ui.graphics.Outline.Rounded(androidx.compose.ui.geometry.RoundRect(at, androidx.compose.ui.geometry.CornerRadius(r)))
}

@Composable
fun MiniPlayer(snap: PlayerSnap, nav: PlayerNav) {
    val app = LocalApp.current
    val sc = LocalScheme.current
    val t = snap.track ?: return
    if (LocalStyle.current.modern) { ModernMiniPlayer(snap, nav, t); return }
    val pos by rememberPosition(app.player, snap.playing)
    val dur = app.player.durationMs
    val frac = if (dur > 0) (pos.toFloat() / dur).coerceIn(0f, 1f) else 0f
    // big text: the bar grows a little and the download line goes; a narrow phone keeps the title's room before the DJ and its mic (MiniFit)
    val cfg = androidx.compose.ui.platform.LocalConfiguration.current
    val fit = MiniFit.classic(cfg.screenWidthDp.toFloat(), cfg.fontScale, snap.dj != null)
    // Now Playing grows out of this bar (owner, 13 Dec, motion pick 1B)
    val here = rememberSpot()
    Box(
        Modifier.lively().fillMaxWidth().navigationBarsPadding().height(fit.height.dp).spot(here).spot(nav.npBar)
            .background(Brush.verticalGradient(listOf(Color(0x40FFFFFF), Color(0x1AFFFFFF))))
            .trackSwipe({ app.player.prev() }, { app.player.next() })
            .clickable(onClickLabel = "Open Now Playing") { nav.openNowPlayingFrom(here) }
            .pointerInput(Unit) {
                var up = 0f
                detectVerticalDragGestures(onDragStart = { up = 0f }, onDragEnd = { up = 0f }) { _, dy -> up += dy; if (up < -28f) { up = 0f; nav.openNowPlayingFrom(here) } }
            },
    ) {
        Box(Modifier.align(Alignment.TopStart).fillMaxWidth().height(1.dp).background(sc.onBg.copy(alpha = .16f)))
        Row(Modifier.fillMaxSize().padding(start = 8.dp, end = 8.dp, top = 2.dp), verticalAlignment = Alignment.CenterVertically) {
            ArtImage(t.artKey, Modifier.size(40.dp).popIn(t.path, 0.7f), thumb = true, corner = 7.dp)
            Column(Modifier.weight(1f).padding(horizontal = 12.dp)) {
                Txt(t.title, size = 14f, weight = FontWeight.SemiBold)
                DjCaptionOr(snap.djCaption) { Txt(t.artist.ifEmpty { t.album }, size = 12f, color = sc.onBgDim) }
                if (fit.tag) { if (signalShown(snap)) SignalLine(snap, size = 11f, says = false) else DownloadTagLine(t, size = 11f) }
            }
            // the round buttons stay small in the slim bar, but each takes a 48 dp touch
            snap.dj?.let { on ->
                if (fit.dj) GlossButton({ nav.sheet = djPanelSheet(app, nav) }, label = djLabel(on), size = 34.dp, primary = on, touch = 48.dp) { GlyphIcon(Glyph.DJ, Modifier.size(17.dp), Color.White) }
                if (fit.mic) DjMicButton(34.dp, glass = Color.Transparent, touch = 48.dp)
            }
            GlossButton({ app.player.toggle() }, label = if (snap.playing) "Pause" else "Play", size = 38.dp, primary = true, touch = 48.dp) { GlyphIcon(if (snap.playing) Glyph.PAUSE else Glyph.PLAY, Modifier.size(20.dp).bumpOnChange(snap.playing), Color.White) }
            GlossButton({ app.player.next() }, label = "Next", size = 34.dp, touch = 48.dp) { GlyphIcon(Glyph.NEXT, Modifier.size(17.dp), Color.White) }
        }
        Box(Modifier.align(Alignment.BottomStart).fillMaxWidth().height(2.dp).background(sc.onBg.copy(alpha = .14f))) {
            Box(Modifier.fillMaxWidth(frac).fillMaxHeight().background(sc.accent))
        }
    }
}

/** Home's lead card: what's playing right now, with play/pause and skip, or a prompt to start something. */
@Composable
fun NowPlayingCard(snap: PlayerSnap, nav: PlayerNav, onShuffleAll: () -> Unit) {
    val app = LocalApp.current
    val sc = LocalScheme.current
    val t = snap.track
    val shape = RoundedCornerShape(16.dp)
    val here = rememberSpot()
    val pos by rememberPosition(app.player, snap.playing && t != null)
    val dur = app.player.durationMs
    val frac = if (dur > 0) (pos.toFloat() / dur).coerceIn(0f, 1f) else 0f
    Box(
        Modifier.lively().fillMaxWidth().padding(horizontal = 12.dp, vertical = 12.dp).spot(here).clip(shape)
            .background(Brush.verticalGradient(listOf(Color(0x40FFFFFF), Color(0x1AFFFFFF))))
            .border(1.dp, sc.cardBorder, shape)
            // Now Playing grows out of this card (pick 1B)
            .clickable { if (t != null) nav.openNowPlayingFrom(here) else onShuffleAll() },
    ) {
        Row(Modifier.padding(12.dp), verticalAlignment = Alignment.CenterVertically) {
            ArtImage(t?.artKey, Modifier.size(64.dp), corner = 10.dp)
            Column(Modifier.weight(1f).padding(horizontal = 12.dp)) {
                if (t != null) {
                    Txt(if (snap.playing) "NOW PLAYING" else "PAUSED", size = 11f, weight = FontWeight.Bold, color = sc.accentLight)
                    Txt(t.title, size = 16f, weight = FontWeight.Bold)
                    Txt(t.artist.ifEmpty { t.album }, size = 13f, color = sc.onBgDim)
                    DownloadTagLine(t, size = 11f)
                } else {
                    Txt("Nothing playing", size = 16f, weight = FontWeight.Bold)
                    Txt("Tap to shuffle your library", size = 13f, color = sc.onBgDim)
                }
            }
            if (t != null) {
                GlossButton({ app.player.toggle() }, label = if (snap.playing) "Pause" else "Play", size = 44.dp, primary = true) { GlyphIcon(if (snap.playing) Glyph.PAUSE else Glyph.PLAY, Modifier.size(22.dp).bumpOnChange(snap.playing), Color.White) }
                Box(Modifier.size(6.dp))
                GlossButton({ app.player.next() }, label = "Next", size = 38.dp) { GlyphIcon(Glyph.NEXT, Modifier.size(18.dp), Color.White) }
            } else GlossButton({ onShuffleAll() }, label = "Shuffle all", size = 44.dp, primary = true) { GlyphIcon(Glyph.SHUFFLE, Modifier.size(22.dp), Color.White) }
        }
        if (t != null) Box(Modifier.align(Alignment.BottomStart).padding(horizontal = 12.dp).fillMaxWidth().height(3.dp).clip(RoundedCornerShape(2.dp)).background(sc.onBg.copy(alpha = .16f))) {
            Box(Modifier.fillMaxWidth(frac).fillMaxHeight().background(sc.accent))
        }
    }
}

@Composable
fun NowPlayingScreen(snap: PlayerSnap, nav: PlayerNav) {
    val app = LocalApp.current
    val sc = LocalScheme.current
    val t = snap.track
    val scope = androidx.compose.runtime.rememberCoroutineScope()
    val give = rememberGive()
    Box(
        Modifier.fillMaxSize()
            // pulled up it is at its end: it stretches a little from its foot, as a list does, and springs back (4z7)
            .graphicsLayer { transformOrigin = androidx.compose.ui.graphics.TransformOrigin(.5f, 1f); scaleY = 1f - give.px / size.height.coerceAtLeast(1f) }
            .drawBehind { if (!nav.grounds.playerCovers) drawRect(Brush.verticalGradient(listOf(sc.top, sc.bottom))) }   // (the Living Sleeve paints its own over it)
            .pointerInput(Unit) {
                // pulled down, it shrinks into the bar with the finger ([NpPull]; npReveal draws it), the bar already there under it
                var dragged = 0f; var over = 0f
                val speed = androidx.compose.ui.input.pointer.util.VelocityTracker()
                fun letGo(v: Float) {
                    val from = NpPull.at(dragged, size.height.toFloat()); dragged = 0f
                    val into = NpPull.goes(from, v)
                    // it lands as the bar, also when the bar was tucked away in the chip (owner, 16 Dec)
                    if (!Tweaks.motion) { if (into) { app.ui.tuckMini(false); nav.nowPlaying = false }; return }
                    if (!nav.npPulling) return
                    scope.launch {
                        androidx.compose.animation.core.animate(from, if (into) 1f else 0f, animationSpec = tween(NpPull.MS, easing = { NpPull.bounce(it) })) { p, _ -> nav.npPull = p.coerceAtLeast(0f) }
                        // (in the bar: the player goes without playing its own close again, and the pull is cleared once it has gone, AppRoot)
                        if (into) { app.ui.tuckMini(false); nav.nowPlaying = false } else { nav.npPull = 0f; nav.npPulling = false }
                    }
                }
                detectVerticalDragGestures(
                    onDragStart = { speed.resetTracking(); dragged = 0f; over = 0f },
                    onDragEnd = { give.home(); letGo(speed.calculateVelocity().y) },
                    onDragCancel = { give.home(); letGo(0f) },
                ) { c, dy ->
                    speed.addPosition(c.uptimeMillis, c.position)
                    if (dragged == 0f && (dy < 0f || over < 0f)) { c.consume(); over = (over + dy).coerceAtMost(0f); give.pull(over, 16f) }
                    else if (dy > 0f || dragged > 0f) {
                        c.consume(); dragged = (dragged + dy).coerceAtLeast(0f)
                        if (Tweaks.motion) { nav.npPulling = true; nav.npPull = NpPull.at(dragged, size.height.toFloat()) }
                    }
                }
            }
            .pointerInput(Unit) { detectTapGestures { } },
    ) {
        if (t == null) { EmptyState("Nothing playing"); return@Box }
        // the Modern theme's player is the Living Sleeve; it keeps clear of the system bars itself, so its colours can reach the screen's edges
        if (LocalStyle.current.modern) { androidx.compose.runtime.CompositionLocalProvider(LocalVizArt provides snap.track?.artKey) { LivingSleeveBody(snap, nav) }; return@Box }
        Box(Modifier.align(Alignment.TopCenter).statusBarsPadding().padding(top = 8.dp).size(width = 38.dp, height = 4.dp).clip(RoundedCornerShape(2.dp)).background(sc.onBg.copy(alpha = .3f)))
        BoxWithConstraints(Modifier.fillMaxSize().statusBarsPadding().navigationBarsPadding()) {
            // what fits this screen and this text size (ClassicFit, unit tested): upright the cover takes what the rest leaves, and the album line, the
            // download line, the title's size and the gaps step aside before it gets small; on its side the header moves over the cover when the
            // controls' column is short, and only a split-screen sliver scrolls
            val fontScale = androidx.compose.ui.platform.LocalDensity.current.fontScale
            val buttons = if (snap.dj != null) 6 else 4
            val fit = remember(maxWidth, maxHeight, fontScale, buttons) { ClassicFit.plan(maxWidth.value, maxHeight.value, fontScale, buttons) }
            if (fit.twoCol) {
                Row(Modifier.fillMaxSize().padding(horizontal = 16.dp, vertical = 8.dp), horizontalArrangement = Arrangement.spacedBy(16.dp), verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(0.52f).fillMaxHeight(), horizontalAlignment = Alignment.CenterHorizontally) {
                        if (fit.headerOverArt) NpHeader(nav)
                        Box(Modifier.weight(1f).fillMaxWidth(), contentAlignment = Alignment.Center) {
                            NpArt(t.artKey, Modifier.widthIn(max = fit.art.dp))
                        }
                    }
                    Column(Modifier.weight(0.48f).fillMaxHeight().then(if (fit.scroll) Modifier.verticalScroll(rememberScrollState()) else Modifier), verticalArrangement = Arrangement.SpaceEvenly) {
                        if (!fit.headerOverArt) NpHeader(nav)
                        NpInfo(snap, center = false, titleSp = fit.titleSp, album = fit.album, tag = fit.tag)
                        NpSeek(snap)
                        NpTransport(snap)
                        NpExtras(snap, nav, fit.extras)
                    }
                }
            } else {
                Column(Modifier.fillMaxSize().padding(horizontal = 24.dp, vertical = 12.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                    NpHeader(nav)
                    Box(Modifier.weight(1f).fillMaxWidth().padding(vertical = 12.dp), contentAlignment = Alignment.Center) {
                        NpArt(t.artKey, Modifier.widthIn(max = 420.dp))
                    }
                    NpInfo(snap, center = true, titleSp = fit.titleSp, album = fit.album, tag = fit.tag)
                    Box(Modifier.height(if (fit.tight) 2.dp else 6.dp))
                    NpSeek(snap)
                    NpTransport(snap)
                    Box(Modifier.height(if (fit.tight) 4.dp else 10.dp))
                    NpExtras(snap, nav, fit.extras)
                    Box(Modifier.height(if (fit.tight) 2.dp else 6.dp))
                }
            }
        }
    }
}

@Composable
private fun NpHeader(nav: PlayerNav) {
    val sc = LocalScheme.current
    Row(Modifier.fillMaxWidth().height(44.dp), verticalAlignment = Alignment.CenterVertically) {
        // 44 dp: the header's two buttons were 36 dp, small to hit with a thumb
        GlossButton({ nav.nowPlaying = false }, label = "Close", size = 44.dp) { GlyphIcon(Glyph.DOWN, Modifier.size(22.dp), Color.White) }
        Txt("Now Playing", Modifier.weight(1f), size = 16f, weight = FontWeight.Bold, align = TextAlign.Center)
        GlossButton({ nav.openQueueFromPlayer() }, label = "Up next", size = 44.dp) { GlyphIcon(Glyph.QUEUE, Modifier.size(22.dp), Color.White) }
    }
}

@Composable
private fun NpArt(key: String?, modifier: Modifier) {
    val app = LocalApp.current
    ArtImage(
        key, modifier.trackSwipe({ app.player.prev() }, { app.player.next() }).aspectRatio(1f).shadow(28.dp, RoundedCornerShape(20.dp), clip = false, ambientColor = Color.Black, spotColor = Color.Black),
        corner = 20.dp, full = true,
    )
}

@Composable
private fun NpInfo(snap: PlayerSnap, center: Boolean, titleSp: Float = 24f, album: Boolean = true, tag: Boolean = true) {
    val sc = LocalScheme.current
    val t = snap.track ?: return
    val a = if (center) TextAlign.Center else TextAlign.Start
    val app = LocalApp.current
    val live = com.ipodemu.library.LiveRadio.isLive(t)
    Column(Modifier.fillMaxWidth().trackSwipe({ app.player.prev() }, { app.player.next() }), horizontalAlignment = if (center) Alignment.CenterHorizontally else Alignment.Start) {
        // live radio: the red LIVE RADIO line with the station, the song on air as the title (owner, 13 Dec)
        if (live) LiveRadioLine(t, Modifier.padding(bottom = 4.dp))
        Txt(t.title, Modifier.fillMaxWidth(), size = titleSp, weight = FontWeight.Bold, align = a)
        Txt(t.artist.ifEmpty { "Unknown Artist" }, Modifier.fillMaxWidth().padding(top = 2.dp), size = 17f, color = sc.accentLight, align = a)
        if (tag && !live) DownloadTagLine(t, Modifier.padding(top = 2.dp), size = 13f, align = a, showNew = false)
        SignalLine(snap, Modifier.padding(top = 2.dp), size = 13f, align = a)
        if (album && t.album.isNotEmpty()) Txt(t.album, Modifier.fillMaxWidth(), size = 14f, color = sc.onBgDim, align = a)
    }
}

@Composable
private fun NpSeek(snap: PlayerSnap) {
    val app = LocalApp.current
    val sc = LocalScheme.current
    val pos by rememberPosition(app.player, snap.playing)
    val dur = app.player.durationMs
    // a station has no length and nothing to seek to (owner, 13 Dec: "always live")
    if (snap.track?.let(com.ipodemu.library.LiveRadio::isLive) == true) { Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) { OnAirTags(snap.track!!, snap.playing, sc.onBg.copy(alpha = .12f), sc.onBg, Modifier.padding(vertical = 10.dp)) }; return }
    Column(Modifier.fillMaxWidth()) {
        SeekBar(if (dur > 0) pos.toFloat() / dur else 0f,
            onSeek = { f -> if (dur > 0) app.player.seekTo((f * dur).toLong()) },
            onNudge = { d -> app.player.seekBy((d * 5000).toLong()) }, Modifier.fillMaxWidth())
        Row(Modifier.fillMaxWidth()) {
            Txt(fmtTime(pos), Modifier.weight(1f), size = 13f, color = sc.onBgDim)
            Txt("-" + fmtTime((dur - pos).coerceAtLeast(0)), size = 13f, color = sc.onBgDim)
        }
    }
}

@Composable
private fun NpTransport(snap: PlayerSnap) {
    val app = LocalApp.current
    val playFocus = remember { FocusRequester() }
    LaunchedEffect(Unit) { try { playFocus.requestFocus() } catch (_: Exception) {} }
    var bump by remember { mutableFloatStateOf(0f) }
    androidx.compose.foundation.layout.BoxWithConstraints(Modifier.fillMaxWidth()) {
        // shrink the row on narrow columns so all five buttons always fit
        val k = (maxWidth / 320.dp).coerceIn(0.62f, 1f)
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceEvenly, verticalAlignment = Alignment.CenterVertically) {
            GlossButton({ app.shuffleTap(); bump += 1f }, label = "Shuffle", size = 44.dp * k, primary = snap.shuffle) {
                GlyphIcon(Glyph.SHUFFLE, Modifier.size(22.dp * k), Color.White)
            }
            GlossButton({ app.player.prev() }, label = "Previous", size = 56.dp * k) { GlyphIcon(Glyph.PREV, Modifier.size(26.dp * k), Color.White) }
            GlossButton({ app.player.toggle() }, Modifier.focusRequester(playFocus), label = if (snap.playing) "Pause" else "Play", size = 74.dp * k, primary = true) {
                GlyphIcon(if (snap.playing) Glyph.PAUSE else Glyph.PLAY, Modifier.size(38.dp * k), Color.White)
            }
            GlossButton({ app.player.next() }, label = "Next", size = 56.dp * k) { GlyphIcon(Glyph.NEXT, Modifier.size(26.dp * k), Color.White) }
            GlossButton({ repeatTap(app); bump += 1f }, label = RepeatCycle.label(snap.repeat), size = 44.dp * k, primary = snap.repeat != RepeatCycle.OFF) {
                GlyphIcon(if (snap.repeat == RepeatCycle.ONE) Glyph.REPEAT_ONE else Glyph.REPEAT, Modifier.size(22.dp * k), Color.White)
            }
        }
    }
}

@Composable
private fun NpExtras(snap: PlayerSnap, nav: PlayerNav, size: Float = 44f) {
    val app = LocalApp.current
    val sc = LocalScheme.current
    val t = snap.track ?: return
    app.userData.rev
    val fav = app.userData.isFavorite(t)
    Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceEvenly, verticalAlignment = Alignment.CenterVertically) {
            // one size for the row (ClassicFit.extrasSize): six of them fit a phone on its side; the favourite was 40 dp, now as big as the rest
            val b = size.dp; val ic = (size * .5f).dp
            GlossButton({ app.userData.toggleFavorite(t) }, label = if (fav) "Remove from liked songs" else "Add to liked songs", size = b, primary = fav) { GlyphIcon(if (fav) Glyph.HEART_FILLED else Glyph.HEART, Modifier.size(ic), Color.White) }
            GlossButton({ nav.sheet = eqSheet(app) }, label = "Equaliser", size = b) { GlyphIcon(Glyph.EQ, Modifier.size(ic), Color.White) }
            GlossButton({ nav.sheet = sleepSheet(app) }, label = "Sleep timer", size = b, primary = app.player.sleepMode != com.ipodemu.playback.SleepMode.OFF) { GlyphIcon(Glyph.MOON, Modifier.size(ic), Color.White) }
            // the AI DJ for this queue (lit when on); a long press opens its settings. Not there without FLACie Web
            snap.dj?.let { on ->
                GlossButton({ nav.sheet = djPanelSheet(app, nav) }, label = djLabel(on), size = b, primary = on, onLongClick = { openDjSettings(nav) }) { GlyphIcon(Glyph.DJ, Modifier.size(ic), Color.White) }
                DjMicButton(b)
            }
            GlossButton({ openTrackSheet(app, nav, t) }, label = "More", size = b) { GlyphIcon(Glyph.MORE, Modifier.size(ic), Color.White) }
        }
    }
}

/** Now Playing's DJ button: the AI DJ on or off for this queue only (until something else is started), confirmed in a snack. */
fun djTap(app: com.ipodemu.App) { val on = app.player.flipDj(); app.ui.say(if (on) "DJ on for this queue" else "DJ off for this queue") }
fun djLabel(on: Boolean) = if (on) "DJ on for this queue" else "DJ off for this queue"
/** The DJ button's long press: its settings (Settings opens at the DJ section). */
fun openDjSettings(nav: PlayerNav) { nav.nowPlaying = false; nav.settingsSection = "dj"; nav.push(Screen.Settings) }


fun sleepSheet(app: com.ipodemu.App): SheetSpec {
    val p = app.player
    val armed = p.sleepMode != com.ipodemu.playback.SleepMode.OFF
    val items = ArrayList<SheetItem>()
    if (armed) items += SheetItem("Add ${com.ipodemu.playback.SleepPlan.EXTEND_MIN} minutes", Glyph.PLUS) { p.extendSleep() }
    items += SheetItem("End of this song", Glyph.CLOCK, selected = p.sleepMode == com.ipodemu.playback.SleepMode.END_OF_TRACK) { p.setSleepEndOfTrack() }
    items += SheetItem("End of this album", Glyph.CLOCK, selected = p.sleepMode == com.ipodemu.playback.SleepMode.END_OF_ALBUM) { p.setSleepEndOfAlbum() }
    for (m in listOf(15, 30, 60, 90, 120)) items += SheetItem("$m minutes", Glyph.CLOCK) { p.setSleepTimer(m) }
    if (armed) items += SheetItem("Off", Glyph.CLOSE) { p.setSleepTimer(0) }
    return SheetSpec("Sleep timer", if (armed) sleepStatus(app) else "Off", items)
}

/** What the timer is waiting for and how long is left, for the sheet and the chip. */
fun sleepStatus(app: com.ipodemu.App): String {
    val p = app.player
    val left = p.sleepRemainingOrNull?.let { formatSleepLeft(it) }
    return when (p.sleepMode) {
        com.ipodemu.playback.SleepMode.OFF -> "Off"
        com.ipodemu.playback.SleepMode.MINUTES -> left ?: "Timer"
        else -> com.ipodemu.playback.SleepPlan.label(p.sleepMode) + (left?.let { " ($it)" } ?: "")
    }
}

/** The sound, as the web ⋯ menu's Sound (owner, 12 Dec: one menu, the same options on both): even out volume and the fade between songs. */
fun soundLabel(app: com.ipodemu.App): String {
    val p = app.prefs
    return if (p.levelVolume && p.fadeSecs > 0) "even out, fade ${p.fadeSecs} s" else if (p.levelVolume) "even out" else if (p.fadeSecs > 0) "fade ${p.fadeSecs} s" else "default"
}

fun soundSheet(app: com.ipodemu.App): SheetSpec {
    val p = app.prefs
    return SheetSpec("Sound", soundLabel(app), listOf(
        SheetItem(if (p.levelVolume) "Even out volume  (on)" else "Even out volume", if (p.levelVolume) Glyph.CHECK else Glyph.VOLUME, selected = p.levelVolume) {
            p.levelVolume = !p.levelVolume; app.player.applyLeveling()
        },
    ) + com.ipodemu.playback.FadeBetween.CHOICES.map { n ->
        SheetItem(if (n == 0) "No fade between songs" else "Fade $n s between songs", Glyph.WAVE, selected = p.fadeSecs == n) { p.fadeSecs = n; app.player.applyFade() }
    }, icon = Glyph.WAVE)   // the DJ pop-up's head: its icon beside the name, as the EQ's and the DJ's (owner, 21 Dec, 3o6 / 3o7)
}

fun speedSheet(app: com.ipodemu.App): SheetSpec {
    val cur = app.player.speed
    return SheetSpec("Playback speed", com.ipodemu.playback.SpeedPolicy.label(cur) + (if (cur != 1f) " (kept for this item)" else ""), com.ipodemu.playback.SpeedPolicy.STEPS.map { s ->
        val on = Math.abs(s - cur) < 0.001f
        SheetItem(com.ipodemu.playback.SpeedPolicy.label(s) + (if (s == 1f) "  (normal)" else ""), Glyph.CLOCK, selected = on) { app.player.setSpeed(s) }
    })
}

/** Modern mini player: a floating rounded bar above the navigation, cover + title + play/next, thin progress line. */
@Composable
@OptIn(androidx.compose.foundation.ExperimentalFoundationApi::class)
private fun ModernMiniPlayer(snap: PlayerSnap, nav: PlayerNav, t: com.ipodemu.library.Track) {
    val app = LocalApp.current
    val ctx = androidx.compose.ui.platform.LocalContext.current
    val haptic = androidx.compose.ui.platform.LocalHapticFeedback.current
    val sc = LocalScheme.current
    // read only where the ring is drawn: read here, the whole bar was composed again four times a second while a song played, also under a finger (3f5)
    val pos = rememberPosition(app.player, snap.playing)
    // on a short screen the bar is slimmer and sits closer to the bottom: it took a fifth of the 360 dp RG Rotate
    val short = androidx.compose.ui.platform.LocalConfiguration.current.screenHeightDp < 500
    // design I (the web's bar-phone): the bar is tinted with the cover's tone, the title is serif with its last word in italics, a mono
    // format chip under the artist, play in the cover's colour; it stays where the mini player always was, just above the navigation
    val cols = rememberCoverColours(t.artKey)
    val tone = Color(cols.tone); val main = Color(cols.main)
    val shape = RoundedCornerShape(18.dp); val whole = shape
    // instant way to the Devices screen (hand this song to another device, or take over theirs) while other devices are signed in
    val hasOthers by remember { androidx.compose.runtime.derivedStateOf { app.connect.sessions.any { !it.isSelf } } }
    // what fits (MiniFit, unit tested): at big text the download line goes and the title is smaller before the bar grows a little; on a narrow
    // phone the title keeps its room before the mic, then Devices, then the DJ (all three are on Now Playing too). The rail takes 80 dp on its side
    val cfg = androidx.compose.ui.platform.LocalConfiguration.current
    val rowW = cfg.screenWidthDp - (if (cfg.screenWidthDp >= 600 || cfg.screenWidthDp >= cfg.screenHeightDp) 80 else 0)
    val fit = MiniFit.modern(rowW.toFloat(), cfg.fontScale, short, snap.dj != null, !app.ui.guest && hasOthers)
    // picked up, it goes wherever the finger goes and turns into the song's chip on the way (owner, 20 Dec, 3f5); let go far enough, or flung, it flies to
    // the chip's place at the top; else it springs home. Only its layer is drawn again: nothing is laid out while it moves
    val at = remember { androidx.compose.runtime.mutableStateOf(androidx.compose.ui.geometry.Offset.Zero) }
    val grab = remember { androidx.compose.runtime.mutableFloatStateOf(0f) }
    var carried by remember { androidx.compose.runtime.mutableStateOf(false) }   // read by the chip alone (CarriedChip), never here
    val full = remember { floatArrayOf(1f, 1f) }   // the bar's own size, for the chip drawn in it
    val flight = remember { arrayOf<kotlinx.coroutines.Job?>(null) }
    val scope = rememberCoroutineScope()
    val density = androidx.compose.ui.platform.LocalDensity.current.density
    val barW = cfg.screenWidthDp * density
    val statusTop = androidx.compose.foundation.layout.WindowInsets.statusBars.getTop(androidx.compose.ui.platform.LocalDensity.current)
    val chipW = ChipFit.MAX * density; val chipH = 40f * density
    fun shapeNow(w: Float, h: Float) = BarDrag.box(BarDrag.morph(at.value.x, at.value.y, density), w, h, grab.floatValue, chipW, chipH)
    // a new song brings the bar back, perhaps while it was still flying off: it comes back in place, whole (review, 8 Dec)
    LaunchedEffect(app.ui.miniTucked) { if (!app.ui.miniTucked) { flight[0]?.cancel(); at.value = androidx.compose.ui.geometry.Offset.Zero; carried = false; BarDrag.landed = false } }
    // the first time the bar shows, a word on how to put it away (once ever)
    LaunchedEffect(Unit) { if (!app.prefs.miniSwipeHinted) { app.prefs.miniSwipeHinted = true; kotlinx.coroutines.delay(1500); app.ui.say("Swipe the bar left or right to tuck it away at the top") } }
    // Now Playing grows out of this bar (owner, 13 Dec, motion pick 1B)
    val here = rememberSpot()
    var held by remember { androidx.compose.runtime.mutableStateOf(false) }
    Box(
        Modifier.lively().fillMaxWidth().padding(start = 12.dp, end = 12.dp, top = if (short) 4.dp else 6.dp, bottom = if (short) 4.dp else 10.dp).height(fit.height.dp).spot(here).spot(nav.npBar)
            .graphicsLayer { translationX = at.value.x; translationY = at.value.y }
            .pointerInput(barW) {   // keyed on the width: the app handles a turn or a fold itself, so the old width would stay
                // it only starts to move once the finger has clearly gone one way, up or sideways (BarDrag; owner, 19 Dec, 3c0: "only delivbrety"),
                // so a brush or a scroll never catches it; from then on it goes anywhere
                val vt = androidx.compose.ui.input.pointer.util.VelocityTracker()
                val zero = androidx.compose.ui.geometry.Offset.Zero
                var total = zero; var live = false; var where = zero; var far = false
                fun home() { flight[0] = scope.launch {
                    if (Tweaks.motion) androidx.compose.animation.core.animate(androidx.compose.ui.geometry.Offset.VectorConverter, at.value, zero, animationSpec = androidx.compose.animation.core.spring(.72f, 420f)) { v, _ -> at.value = v }
                    at.value = zero; carried = false
                } }
                detectDragGestures(
                    onDragStart = { flight[0]?.cancel(); vt.resetTracking(); total = zero; where = zero; live = false; far = false; if (!carried) grab.floatValue = it.x
                        // the chip is built now, while the bar still stands still: built as it began to move, the first frame under the finger came late (3f5)
                        carried = true },
                    onDragEnd = {
                        val v = vt.calculateVelocity(); val o = at.value
                        if (live && BarDrag.away(o.x, o.y, v.x, v.y, barW, density)) {
                            haptic.performHapticFeedback(androidx.compose.ui.hapticfeedback.HapticFeedbackType.LongPress)
                            val bar = here.rect()
                            flight[0] = scope.launch {
                                if (Tweaks.motion && bar != null) {
                                    // the middle of the chip at the top right, beside the account or the page's menu, from the middle of what the finger let go of
                                    val end = BarDrag.box(1f, size.width.toFloat(), size.height.toFloat(), grab.floatValue, chipW, chipH).center
                                    val to = androidx.compose.ui.geometry.Offset(barW - 64f * density - chipW / 2 - bar.left - end.x, statusTop + 34f * density - bar.top - end.y)
                                    androidx.compose.animation.core.animate(androidx.compose.ui.geometry.Offset.VectorConverter, o, to, animationSpec = androidx.compose.animation.core.spring(.9f, 420f, androidx.compose.ui.geometry.Offset(6f, 6f))) { p, _ -> at.value = p }
                                    BarDrag.landed = true
                                }
                                app.ui.tuckMini(true)
                                // back in place once the bar has gone, so a bar that comes back is where it belongs
                                kotlinx.coroutines.delay(300); at.value = zero; carried = false
                            }
                        } else home()
                    },
                    onDragCancel = { home() },
                ) { ch, d ->
                    total += d
                    if (!live && BarDrag.deliberate(total.x, total.y, density)) live = true
                    if (!live) return@detectDragGestures
                    // (its own place moves with the finger, so the speed is measured from how far it has come, not from where the finger is on it)
                    ch.consume(); where += d; vt.addPosition(ch.uptimeMillis, where)
                    at.value += d
                    // a light tick where letting go starts to put it away, and where it stops to: felt, so the eyes can stay on the page
                    if (BarDrag.away(at.value.x, at.value.y, 0f, 0f, barW, density) != far) { far = !far; haptic.performHapticFeedback(androidx.compose.ui.hapticfeedback.HapticFeedbackType.TextHandleMove) }
                }
            }
            // one layer for its shadow and its shape: the bar, or what it is on the way to the chip
            .graphicsLayer {
                shadowElevation = 8.dp.toPx(); ambientShadowColor = Color.Black; spotShadowColor = Color.Black; clip = true
                val k = BarDrag.morph(at.value.x, at.value.y, density)
                full[0] = size.width; full[1] = size.height
                this.shape = if (k == 0f) whole else BoxShape(shapeNow(size.width, size.height), (18f + 2f * k) * density)
            }
            .background(Brush.horizontalGradient(listOf(tone, Palette.surface)))
            // the progress goes all the way round the bar's edge, from the top middle clockwise, as the frame round Now Playing's cover (owner, 29 Nov);
            // the unplayed part is the bar's old rim
            .drawWithContent {
                drawContent()
                val on = shapeNow(size.width, size.height)
                val ring = MiniRing.path(on.width, on.height, 1.5.dp.toPx(), 18.dp.toPx() - 1.5.dp.toPx())
                if (on.left != 0f || on.top != 0f) ring.translate(on.topLeft)
                drawPath(ring, Color(cols.toneFg).copy(alpha = .16f), style = androidx.compose.ui.graphics.drawscope.Stroke(1.5.dp.toPx()))
                val dur = app.player.durationMs; val frac = if (dur > 0) (pos.value.toFloat() / dur).coerceIn(0f, 1f) else 0f
                // (the chip has its own, round its cover: this one goes as that comes, or there were two; gone, it is not worked out either)
                val left = 1f - BarDrag.chipWords(BarDrag.morph(at.value.x, at.value.y, density))
                if (frac > 0f && left > 0f) {
                    val m = androidx.compose.ui.graphics.PathMeasure().apply { setPath(ring, false) }
                    val played = androidx.compose.ui.graphics.Path().also { m.getSegment(0f, m.length * frac, it, true) }
                    drawPath(played, main, alpha = left, style = androidx.compose.ui.graphics.drawscope.Stroke(3.dp.toPx(), cap = androidx.compose.ui.graphics.StrokeCap.Round))
                }
            }
            .focusRing(shape)
            // what TalkBack says for the bar, as the chip says it: the song, then that a tap opens Now Playing
            .semantics { contentDescription = "${snap.track?.title ?: "Nothing playing"}. Open Now Playing"; this.customActions = listOf(androidx.compose.ui.semantics.CustomAccessibilityAction("Tuck the bar away") { app.ui.tuckMini(true); true }) }
            // a tap opens Now Playing; a hold unrolls Shuffle, Repeat and Mini player out of the bar (owner, 17 Dec, 1z1, mockup pick A)
            .combinedClickable(onClickLabel = "Open Now Playing", onClick = { nav.openNowPlayingFrom(here) }, onLongClickLabel = "Shuffle, repeat and mini player",
                onLongClick = { haptic.performHapticFeedback(androidx.compose.ui.hapticfeedback.HapticFeedbackType.LongPress); held = true })
    ) {
        Row(Modifier.fillMaxSize().graphicsLayer { alpha = BarDrag.barWords(BarDrag.morph(at.value.x, at.value.y, density)) }.padding(start = 8.dp, end = 6.dp), verticalAlignment = Alignment.CenterVertically) {
            // (no ✕: owner, 7 Dec and again 14 Dec "…"; TalkBack gets "…" as an action of the bar instead)
            ArtImage(t.artKey, Modifier.size(if (fit.compact) 40.dp else if (short) 44.dp else 50.dp).sharedCoverFrom(null, nav, 10.dp).popIn(t.path, 0.7f), thumb = true, corner = 10.dp)
            // a short message is said here, on the second line; a longer one has the title's line too (3s5 A). Not under Now Playing: its own chip says it there
            val said = app.ui.snack?.takeIf { it.fitsBar }; val long = said != null && said.text.length > 30
            SayingSpot(!nav.nowPlaying, Snack.BAR)
            Column(Modifier.weight(1f).padding(horizontal = 12.dp)) {
                if (said != null && long) SaysLine(said.text, said.glyph, if (said.warn) Kit.amber else main, lines = 3)
                else {
                SerifTitle(t.title, size = fit.titleSp)
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = androidx.compose.foundation.layout.Arrangement.spacedBy(8.dp)) {
                    val away = snap.breakOn
                    if (said != null) SaysLine(said.text, said.glyph, if (said.warn) Kit.amber else main, Modifier.weight(1f))
                    // (a station on a weak line: its name is above and the chip has the room; "ON AIR" beside it was squeezed to "● … ON", 4l0)
                    else if (away == null && snap.djCaption == null && (fit.chip || fit.tag) && signalShown(snap) && com.ipodemu.library.LiveRadio.isLive(t)) {}
                    else DjCaptionOr(snap.djCaption, Modifier.weight(1f, fill = false)) {
                        if (away != null) SaysLine((if (snap.breakEnding) "Music’s back · " else "Ad break · ") + com.ipodemu.library.LiveRadio.shortName(away), Glyph.RADIO, main)
                        else Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = androidx.compose.foundation.layout.Arrangement.spacedBy(8.dp)) {
                            val live = com.ipodemu.library.LiveRadio.isLive(t)
                            if (live) AirWord(if (snap.playing) "ON AIR" else "STOPPED", dot = snap.playing, size = 11f)
                            Txt((if (live) com.ipodemu.library.LiveRadio.underSong(t.title, app.player.onAir?.takeIf { app.player.onAirPath == t.path }, com.ipodemu.library.LiveRadio.shortName(t)).ifEmpty { airLine(app) } else "").ifEmpty { t.artist.ifEmpty { t.album } }, size = KitTokens.TYPE_META, weight = FontWeight.SemiBold, color = sc.onBgDim)
                        }
                    }
                    // a weak line's chip takes the format's place: on a line of its own it hung over the bar's edge (22 Dec)
                    if (said == null && away == null) { if (signalShown(snap)) { if (fit.chip || fit.tag) SignalLine(snap, size = 11f, says = false) } else if (fit.chip && !com.ipodemu.library.LiveRadio.isLive(t)) FormatChip(remember(t.path) { trackExt(t) }) }
                }
                if (fit.tag && !signalShown(snap)) DownloadTagLine(t, size = 11f)
                }
            }
            if (fit.devices) IconAction(Glyph.DEVICES, "Devices", { app.ui.devicesOpen = true }, tint = sc.accent)
            // talk to the DJ from anywhere, as the web's player bar (not there without FLACie Web)
            // the DJ for this queue and the mic to talk to it, together before play (the web's bar has them together beside the heart). On a narrow
            // phone only the DJ (or neither), so the title keeps its room: the mic is on Now Playing
            snap.dj?.let { on ->
                if (fit.dj) IconAction(Glyph.DJ, djLabel(on), { nav.sheet = djPanelSheet(app, nav) }, tint = if (on) main else sc.onBg, size = 40.dp, iconScale = .5f)
                if (fit.mic) DjMicButton(40.dp, tint = sc.onBg, glass = Color.Transparent)
            }
            // previous, play and next together at the right, each a full touch target, play the biggest (owner, 7 Dec: "…")
            if (fit.prev) IconAction(Glyph.PREV, "Previous", { app.player.prev() }, size = 44.dp, iconScale = .5f)
            Box(Modifier.size(if (fit.compact) 50.dp else 56.dp), contentAlignment = Alignment.Center) {
                Box(Modifier.size(if (fit.compact) 46.dp else 50.dp).clip(CircleShape).background(main)) {
                    // a long press is volume to max and back (owner, 30 Nov: max "…"), with a tick
                    IconAction(if (snap.playing) Glyph.PAUSE else Glyph.PLAY, if (snap.playing) "Pause" else "Play", { app.player.toggle() }, tint = Color(DesignColour.readableOn(main.toArgb())), size = if (fit.compact) 46.dp else 50.dp, iconScale = .46f,
                        onLongClick = { haptic.performHapticFeedback(androidx.compose.ui.hapticfeedback.HapticFeedbackType.LongPress); app.ui.say(if (com.ipodemu.playback.VolumeMax.toggle(ctx)) "Volume at max" else "Volume back down") })
                }
            }
            IconAction(Glyph.NEXT, "Next", { app.player.next() }, size = 44.dp, iconScale = .5f)
        }
        // the chip it is turning into, in the middle of the shape, coming up as the bar's own words go
        CarriedChip({ carried }, snap, Modifier.align(Alignment.Center).size(ChipFit.MAX.dp, 40.dp).graphicsLayer {
            translationX = shapeNow(full[0], full[1]).center.x - full[0] / 2
            alpha = BarDrag.chipWords(BarDrag.morph(at.value.x, at.value.y, density))
        }) { BarDrag.chipBody(BarDrag.morph(at.value.x, at.value.y, density)) }
        HoldBarPanel(held, snap, main, tone) { held = false }
    }
}

/** The chip a carried bar turns into. It alone asks whether the bar is [carried]: asked in the bar, all of the bar was composed again in the frame it was picked up and
 *  in the one it came home (3f5). */
@Composable
private fun CarriedChip(carried: () -> Boolean, snap: PlayerSnap, modifier: Modifier, body: () -> Float) {
    if (carried()) Box(modifier) { NowChip(snap, null, Modifier.fillMaxSize(), body) }
}

/** Whether the navigation rail replaces the tab bar on this screen ([NavRailRule], as AppRoot decides it). */
@Composable
private fun railShown(): Boolean {
    val cfg = androidx.compose.ui.platform.LocalConfiguration.current
    return NavRailRule.useRail(cfg.screenWidthDp.toFloat(), cfg.screenHeightDp.toFloat())
}

/** The mini player's edge as one line from the top middle, clockwise round the rounded corners and back: the progress ring is drawn along it. */
internal object MiniRing {
    fun path(w: Float, h: Float, inset: Float, r: Float): androidx.compose.ui.graphics.Path {
        val p = androidx.compose.ui.graphics.Path()
        val l = inset; val t = inset; val rt = w - inset; val b = h - inset; val c = r.coerceAtMost(minOf(rt - l, b - t) / 2); val d = c * 2
        p.moveTo(w / 2, t); p.lineTo(rt - c, t)
        p.arcTo(androidx.compose.ui.geometry.Rect(rt - d, t, rt, t + d), -90f, 90f, false); p.lineTo(rt, b - c)
        p.arcTo(androidx.compose.ui.geometry.Rect(rt - d, b - d, rt, b), 0f, 90f, false); p.lineTo(l + c, b)
        p.arcTo(androidx.compose.ui.geometry.Rect(l, b - d, l + d, b), 90f, 90f, false); p.lineTo(l, t + c)
        p.arcTo(androidx.compose.ui.geometry.Rect(l, t, l + d, t + d), 180f, 90f, false); p.lineTo(w / 2, t)
        return p
    }
}

/** The Repeat button (Now Playing, the sleeve): the next of off, all, one, and a short note of what that means, as the glyph alone did not say it
 *  (the owner heard Autoplay's picks after a playlist in the car and asked for a repeat all, 30 Oct). */
internal fun repeatTap(app: com.ipodemu.App) {
    if (app.stationOrder) { app.ui.say("The station picks the order"); return }
    val r = RepeatCycle.next(app.prefs.repeat)
    // no pop-up any more: the icon (lit, with a 1 for repeat one) says it, as in other players (owner, 26 Nov)
    app.prefs.repeat = r; app.player.applyModes()
}
