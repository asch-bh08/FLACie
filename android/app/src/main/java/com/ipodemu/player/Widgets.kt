package com.ipodemu.player

import androidx.compose.ui.graphics.luminance
import androidx.compose.foundation.clickable
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.heightIn
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.util.LruCache
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsFocusedAsState
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.async
import kotlinx.coroutines.sync.withPermit
import kotlinx.coroutines.withContext
import com.ipodemu.App

val LocalApp = staticCompositionLocalOf<App> { error("App not provided") }

// ---- glyphs -------------------------------------------------------------------------------------------------------

enum class Glyph {
    PLAY, PAUSE, NEXT, PREV, SHUFFLE, REPEAT, REPEAT_ONE, HEART, HEART_FILLED, SEARCH, QUEUE, CHEVRON, BACK, MORE, CLOSE,
    NOTE, GEAR, VOLUME, CHECK, PLUS, ALBUM, ARTIST, MIC, CLOCK, IPOD, LIST, STAR, DOWN, JELLYFIN, PLEX, NAS, LYRICS, DEVICES, JAM, INFO, CASSETTE, DJ, SHARE,
    /** The signal chip's marks (3n6): four rising bars, the two short ones lit for a weak signal; crossed out for none. */
    SIGNAL_WEAK, SIGNAL_OFF,
    /** The downloaded mark: a ring with an arrow down into it (Spotify's green arrow, drawn in the app's own line style). */
    DOWNLOADED,
    /** Car mode: a car from the front, its roof, body and two wheels. */
    CAR,
    /** The same marks as the web's icons (owner, 12 Nov: "…"): the equaliser (upright sliders), the sleep timer (a moon),
     *  server admin (a shield), signing out (an arrow out of a door). */
    EQ, MOON, SHIELD, LOGOUT,
    /** Edit (a playlist): a pencil, as the web's "pencil" icon (owner, 27 Nov); the ≡ lines read as "a list". Last, so stored ordinals keep their meaning. */
    PENCIL,
    /** Download (a tray with an arrow into it), the web's "download"; DOWN is the chevron that closes a page. Last, so stored ordinals keep their meaning. */
    DOWNLOAD,
    /** The audio test (headphones) and Import music, the web's "headphones" and "import" (one menu on every platform, 1 Dec). Last, so stored ordinals keep their meaning. */
    HEADPHONES, IMPORT,
    /** "What's this song?" (owner, 6 Dec, mockup L2): the web's "wave", the sound it listens to. Carry on (S2's first shortcut, R3's main
     *  button): the web's "refresh", round and back to where it was. Last, so stored ordinals keep their meaning. */
    WAVE, REFRESH,
    /** Radio (owner, 12 Dec): the web's "radio". Last, so stored ordinals keep their meaning. */
    RADIO,
    /** Home: a house, roof and walls with a door gap, as the web's tab (owner, 13 Dec, 1b7: "…"). */
    HOME,
}

@Composable
fun GlyphIcon(g: Glyph, modifier: Modifier = Modifier, tint: Color = LocalScheme.current.onBg) {
    // a heart has its own moment: liked, it pops and throws a small burst (HeartGlyph); every other icon is just drawn
    if (g == Glyph.HEART || g == Glyph.HEART_FILLED) HeartGlyph(g == Glyph.HEART_FILLED, modifier, tint)
    else Canvas(modifier) { drawGlyph(g, tint) }
}

/**
 * The heart, wherever it is drawn: turning solid in front of you it pops (squashed small, springing back past its size) and eight dots fly out
 * from it and fade (the overhaul, 10 Dec: "a pop plus a small burst on like"). A heart that is solid when it first shows does nothing; un-liking
 * just changes. Drawing only (the burst and the pop are read in the draw, so nothing recomposes); off with Animations off.
 * Until it is turned over it is a drawing and nothing else (24 Dec, 4i2): every row of a list has one, and hardly any is pressed.
 */
@Composable
private fun HeartGlyph(filled: Boolean, modifier: Modifier, tint: Color) {
    val first = remember { filled }
    val turned = remember { booleanArrayOf(false) }
    if (filled != first) turned[0] = true
    if (turned[0]) TurnedHeart(filled, modifier, tint)
    else { val g = if (filled) Glyph.HEART_FILLED else Glyph.HEART; Canvas(modifier) { drawGlyph(g, tint) } }
}

/** A heart that has been turned over at least once: it first shows as it turns, so solid now means it was just liked. */
@Composable
private fun TurnedHeart(filled: Boolean, modifier: Modifier, tint: Color) {
    val g = if (filled) Glyph.HEART_FILLED else Glyph.HEART
    val pop = remember { androidx.compose.animation.core.Animatable(1f) }
    val burst = remember { androidx.compose.animation.core.Animatable(1f) }
    LaunchedEffect(filled) {
        if (!filled || !Tweaks.motion) return@LaunchedEffect
        kotlinx.coroutines.coroutineScope {
            launch { burst.snapTo(0f); burst.animateTo(1f, tween(520, easing = MoveEase)) }
            pop.snapTo(.55f); pop.animateTo(1f, androidx.compose.animation.core.spring(.4f, 520f))
        }
    }
    Canvas(modifier) {
        val b = burst.value
        if (b < 1f) {
            val s = minOf(size.width, size.height)
            val c = center
            val r = s * LikeBurst.radius(b); val d = s * LikeBurst.dot(b)
            for (a in LikeBurst.angles()) drawCircle(tint.copy(alpha = tint.alpha * (1f - b)), d, Offset(c.x + (kotlin.math.cos(a) * r).toFloat(), c.y + (kotlin.math.sin(a) * r).toFloat()))
        }
        val k = pop.value
        if (k == 1f) drawGlyph(g, tint)
        else scale(k, k) { drawGlyph(g, tint) }
    }
}

fun DrawScope.drawGlyph(g: Glyph, c: Color) {
    // the one icon set first (design/icons.json): the same drawing as the web's; the drawings below are only for the glyphs the web has none of
    if (KitIconDraw.draw(this, g, c)) return
    val s = minOf(size.width, size.height)
    val ox = (size.width - s) / 2; val oy = (size.height - s) / 2
    fun x(v: Float) = ox + v * s
    fun y(v: Float) = oy + v * s
    fun path(build: Path.() -> Unit) = Path().apply(build)
    val w = s * 0.09f
    val line = Stroke(w, cap = StrokeCap.Round, join = StrokeJoin.Round)
    when (g) {
        Glyph.PLAY -> drawPath(path { moveTo(x(.3f), y(.16f)); lineTo(x(.84f), y(.5f)); lineTo(x(.3f), y(.84f)); close() }, c)
        Glyph.PAUSE -> {
            drawRoundRect(c, Offset(x(.24f), y(.17f)), Size(s * .19f, s * .66f), androidx.compose.ui.geometry.CornerRadius(s * .04f))
            drawRoundRect(c, Offset(x(.57f), y(.17f)), Size(s * .19f, s * .66f), androidx.compose.ui.geometry.CornerRadius(s * .04f))
        }
        Glyph.NEXT -> {
            drawPath(path { moveTo(x(.16f), y(.2f)); lineTo(x(.68f), y(.5f)); lineTo(x(.16f), y(.8f)); close() }, c)
            drawRoundRect(c, Offset(x(.72f), y(.2f)), Size(s * .12f, s * .6f), androidx.compose.ui.geometry.CornerRadius(s * .03f))
        }
        Glyph.PREV -> {
            drawPath(path { moveTo(x(.84f), y(.2f)); lineTo(x(.32f), y(.5f)); lineTo(x(.84f), y(.8f)); close() }, c)
            drawRoundRect(c, Offset(x(.16f), y(.2f)), Size(s * .12f, s * .6f), androidx.compose.ui.geometry.CornerRadius(s * .03f))
        }
        Glyph.SHUFFLE -> {
            drawPath(path { moveTo(x(.1f), y(.3f)); cubicTo(x(.5f), y(.3f), x(.5f), y(.7f), x(.76f), y(.7f)) }, c, style = line)
            drawPath(path { moveTo(x(.1f), y(.7f)); cubicTo(x(.5f), y(.7f), x(.5f), y(.3f), x(.76f), y(.3f)) }, c, style = line)
            drawPath(path { moveTo(x(.74f), y(.18f)); lineTo(x(.92f), y(.3f)); lineTo(x(.74f), y(.42f)); close() }, c)
            drawPath(path { moveTo(x(.74f), y(.58f)); lineTo(x(.92f), y(.7f)); lineTo(x(.74f), y(.82f)); close() }, c)
        }
        Glyph.REPEAT, Glyph.REPEAT_ONE -> {
            drawPath(path { moveTo(x(.16f), y(.56f)); lineTo(x(.16f), y(.44f)); quadraticBezierTo(x(.16f), y(.3f), x(.3f), y(.3f)); lineTo(x(.68f), y(.3f)) }, c, style = line)
            drawPath(path { moveTo(x(.84f), y(.44f)); lineTo(x(.84f), y(.56f)); quadraticBezierTo(x(.84f), y(.7f), x(.7f), y(.7f)); lineTo(x(.32f), y(.7f)) }, c, style = line)
            drawPath(path { moveTo(x(.66f), y(.18f)); lineTo(x(.86f), y(.3f)); lineTo(x(.66f), y(.42f)); close() }, c)
            drawPath(path { moveTo(x(.34f), y(.58f)); lineTo(x(.14f), y(.7f)); lineTo(x(.34f), y(.82f)); close() }, c)
            if (g == Glyph.REPEAT_ONE) drawPath(path { moveTo(x(.46f), y(.42f)); lineTo(x(.52f), y(.38f)); lineTo(x(.52f), y(.62f)) }, c, style = Stroke(w * .8f, cap = StrokeCap.Round, join = StrokeJoin.Round))
        }
        Glyph.HEART, Glyph.HEART_FILLED -> {
            val p = path {
                moveTo(x(.5f), y(.86f))
                cubicTo(x(.06f), y(.56f), x(.1f), y(.16f), x(.31f), y(.16f))
                cubicTo(x(.42f), y(.16f), x(.5f), y(.24f), x(.5f), y(.32f))
                cubicTo(x(.5f), y(.24f), x(.58f), y(.16f), x(.69f), y(.16f))
                cubicTo(x(.9f), y(.16f), x(.94f), y(.56f), x(.5f), y(.86f)); close()
            }
            if (g == Glyph.HEART_FILLED) drawPath(p, c) else drawPath(p, c, style = Stroke(w * 1.2f, cap = StrokeCap.Round, join = StrokeJoin.Round))
        }
        Glyph.SEARCH -> {
            drawCircle(c, s * .24f, Offset(x(.43f), y(.43f)), style = line)
            drawLine(c, Offset(x(.62f), y(.62f)), Offset(x(.86f), y(.86f)), w, StrokeCap.Round)
        }
        Glyph.QUEUE -> {
            for (i in 0..2) drawLine(c, Offset(x(.12f), y(.28f + i * .2f)), Offset(x(.56f), y(.28f + i * .2f)), w, StrokeCap.Round)
            drawPath(path { moveTo(x(.66f), y(.44f)); lineTo(x(.9f), y(.62f)); lineTo(x(.66f), y(.8f)); close() }, c)
        }
        Glyph.SIGNAL_WEAK, Glyph.SIGNAL_OFF -> {
            for (i in 0..3) {
                val bx = x(.2f + i * .2f); val top = y(.78f - (i + 1) * .14f)
                drawLine(if (g == Glyph.SIGNAL_WEAK && i > 1) c.copy(alpha = c.alpha * .35f) else c, Offset(bx, y(.8f)), Offset(bx, top), w, StrokeCap.Round)
            }
            if (g == Glyph.SIGNAL_OFF) drawLine(c, Offset(x(.12f), y(.14f)), Offset(x(.88f), y(.9f)), w, StrokeCap.Round)
        }
        Glyph.LIST -> for (i in 0..2) drawLine(c, Offset(x(.14f), y(.28f + i * .22f)), Offset(x(.86f), y(.28f + i * .22f)), w, StrokeCap.Round)
        Glyph.CHEVRON -> drawPath(path { moveTo(x(.36f), y(.2f)); lineTo(x(.66f), y(.5f)); lineTo(x(.36f), y(.8f)) }, c, style = line)
        Glyph.BACK -> drawPath(path { moveTo(x(.64f), y(.2f)); lineTo(x(.34f), y(.5f)); lineTo(x(.64f), y(.8f)) }, c, style = line)
        Glyph.DOWN -> drawPath(path { moveTo(x(.2f), y(.36f)); lineTo(x(.5f), y(.66f)); lineTo(x(.8f), y(.36f)) }, c, style = line)
        Glyph.DOWNLOADED -> {
            drawCircle(c, s * .4f, Offset(x(.5f), y(.5f)), style = line)
            drawLine(c, Offset(x(.5f), y(.28f)), Offset(x(.5f), y(.62f)), w, StrokeCap.Round)
            drawPath(path { moveTo(x(.35f), y(.5f)); lineTo(x(.5f), y(.65f)); lineTo(x(.65f), y(.5f)) }, c, style = line)
        }
        Glyph.MORE -> for (i in 0..2) drawCircle(c, s * .08f, Offset(x(.24f + i * .26f), y(.5f)))
        Glyph.CLOSE -> {
            drawLine(c, Offset(x(.24f), y(.24f)), Offset(x(.76f), y(.76f)), w, StrokeCap.Round)
            drawLine(c, Offset(x(.76f), y(.24f)), Offset(x(.24f), y(.76f)), w, StrokeCap.Round)
        }
        Glyph.HOME -> {
            // the roof's peak, down to the eaves, the walls and the floor, with the door's gap in the middle (the web's house, in the app's line)
            drawPath(path { moveTo(x(.14f), y(.46f)); lineTo(x(.5f), y(.16f)); lineTo(x(.86f), y(.46f)) }, c, style = line)
            drawPath(path { moveTo(x(.24f), y(.4f)); lineTo(x(.24f), y(.84f)); lineTo(x(.42f), y(.84f)); lineTo(x(.42f), y(.62f)); lineTo(x(.58f), y(.62f)); lineTo(x(.58f), y(.84f)); lineTo(x(.76f), y(.84f)); lineTo(x(.76f), y(.4f)) }, c, style = line)
        }
        Glyph.NOTE -> {
            drawCircle(c, s * .13f, Offset(x(.33f), y(.74f)))
            drawCircle(c, s * .13f, Offset(x(.7f), y(.66f)))
            drawRect(c, Offset(x(.4f), y(.22f)), Size(s * .07f, s * .52f))
            drawRect(c, Offset(x(.77f), y(.14f)), Size(s * .07f, s * .52f))
            drawPath(path { moveTo(x(.4f), y(.22f)); lineTo(x(.84f), y(.12f)); lineTo(x(.84f), y(.26f)); lineTo(x(.4f), y(.36f)); close() }, c)
        }
        Glyph.GEAR -> {
            // an outlined gear in the same line weight as the other icons (the filled sunburst read as a sun): eight flat-topped teeth round a hole
            val teeth = 8; val outer = s * .43f; val inner = s * .32f; val cx = x(.5f); val cy = y(.5f)
            fun pt(r: Float, deg: Double) = Offset(cx + Math.cos(Math.toRadians(deg)).toFloat() * r, cy + Math.sin(Math.toRadians(deg)).toFloat() * r)
            val step = 360.0 / teeth
            drawPath(path {
                for (i in 0 until teeth) {
                    val a = i * step - 90
                    val p0 = pt(inner, a - step * .5); val p1 = pt(inner, a - step * .25); val p2 = pt(outer, a - step * .16); val p3 = pt(outer, a + step * .16); val p4 = pt(inner, a + step * .25)
                    if (i == 0) moveTo(p0.x, p0.y) else lineTo(p0.x, p0.y)
                    lineTo(p1.x, p1.y); lineTo(p2.x, p2.y); lineTo(p3.x, p3.y); lineTo(p4.x, p4.y)
                }
                close()
            }, c, style = Stroke(w, cap = StrokeCap.Round, join = StrokeJoin.Round))
            drawCircle(c, s * .13f, Offset(cx, cy), style = Stroke(w))
        }
        Glyph.VOLUME -> {
            drawPath(path { moveTo(x(.14f), y(.4f)); lineTo(x(.3f), y(.4f)); lineTo(x(.5f), y(.22f)); lineTo(x(.5f), y(.78f)); lineTo(x(.3f), y(.6f)); lineTo(x(.14f), y(.6f)); close() }, c)
            drawArc(c, -45f, 90f, false, Offset(x(.4f), y(.32f)), Size(s * .3f, s * .36f), style = line)
            drawArc(c, -45f, 90f, false, Offset(x(.4f), y(.2f)), Size(s * .48f, s * .6f), style = line)
        }
        Glyph.CHECK -> drawPath(path { moveTo(x(.2f), y(.52f)); lineTo(x(.42f), y(.74f)); lineTo(x(.82f), y(.28f)) }, c, style = line)
        Glyph.PLUS -> {
            drawLine(c, Offset(x(.2f), y(.5f)), Offset(x(.8f), y(.5f)), w, StrokeCap.Round)
            drawLine(c, Offset(x(.5f), y(.2f)), Offset(x(.5f), y(.8f)), w, StrokeCap.Round)
        }
        Glyph.ALBUM -> {
            drawCircle(c, s * .38f, Offset(x(.5f), y(.5f)), style = line)
            drawCircle(c, s * .1f, Offset(x(.5f), y(.5f)))
        }
        Glyph.ARTIST -> {
            drawCircle(c, s * .18f, Offset(x(.5f), y(.32f)))
            drawArc(c, 180f, 180f, true, Offset(x(.18f), y(.56f)), Size(s * .64f, s * .5f))
        }
        Glyph.MIC -> {
            drawRoundRect(c, Offset(x(.38f), y(.14f)), Size(s * .24f, s * .42f), androidx.compose.ui.geometry.CornerRadius(s * .12f))
            drawArc(c, 0f, 180f, false, Offset(x(.26f), y(.3f)), Size(s * .48f, s * .4f), style = line)
            drawLine(c, Offset(x(.5f), y(.7f)), Offset(x(.5f), y(.86f)), w, StrokeCap.Round)
        }
        Glyph.CLOCK -> {
            drawCircle(c, s * .38f, Offset(x(.5f), y(.5f)), style = line)
            drawLine(c, Offset(x(.5f), y(.5f)), Offset(x(.5f), y(.28f)), w, StrokeCap.Round)
            drawLine(c, Offset(x(.5f), y(.5f)), Offset(x(.66f), y(.6f)), w, StrokeCap.Round)
        }
        Glyph.EQ -> {
            // three upright sliders, their knobs at different heights (the web's "eq")
            for ((cx, knob) in listOf(.2f to .62f, .5f to .36f, .8f to .68f)) {
                drawLine(c, Offset(x(cx), y(.12f)), Offset(x(cx), y(.88f)), w, StrokeCap.Round)
                drawLine(c, Offset(x(cx - .12f), y(knob)), Offset(x(cx + .12f), y(knob)), w * 1.3f, StrokeCap.Round)
            }
        }
        Glyph.MOON -> {
            val r = s * .36f; val cx = x(.5f); val cy = y(.5f)
            val moon = Path().apply { addOval(androidx.compose.ui.geometry.Rect(Offset(cx, cy), r)) }
            val cut = Path().apply { addOval(androidx.compose.ui.geometry.Rect(Offset(cx + r * .55f, cy - r * .45f), r * .85f)) }
            drawPath(Path().apply { op(moon, cut, androidx.compose.ui.graphics.PathOperation.Difference) }, c, style = line)
        }
        Glyph.SHIELD -> drawPath(path { moveTo(x(.5f), y(.1f)); lineTo(x(.84f), y(.24f)); lineTo(x(.84f), y(.48f)); cubicTo(x(.84f), y(.7f), x(.68f), y(.84f), x(.5f), y(.92f)); cubicTo(x(.32f), y(.84f), x(.16f), y(.7f), x(.16f), y(.48f)); lineTo(x(.16f), y(.24f)); close() }, c, style = line)
        Glyph.LOGOUT -> {
            drawPath(path { moveTo(x(.42f), y(.14f)); lineTo(x(.2f), y(.14f)); lineTo(x(.2f), y(.86f)); lineTo(x(.42f), y(.86f)) }, c, style = line)
            drawLine(c, Offset(x(.4f), y(.5f)), Offset(x(.86f), y(.5f)), w, StrokeCap.Round)
            drawPath(path { moveTo(x(.7f), y(.34f)); lineTo(x(.86f), y(.5f)); lineTo(x(.7f), y(.66f)) }, c, style = line)
        }
        Glyph.DOWNLOAD, Glyph.HEADPHONES, Glyph.IMPORT, Glyph.WAVE, Glyph.REFRESH, Glyph.RADIO -> {}   // (drawn from the shared set above, never here)
        Glyph.PENCIL -> {
            // the body from the tip (lower left) to the cap (upper right), a line across where the cap starts
            drawPath(path { moveTo(x(.18f), y(.82f)); lineTo(x(.24f), y(.6f)); lineTo(x(.66f), y(.18f)); cubicTo(x(.7f), y(.14f), x(.86f), y(.3f), x(.82f), y(.34f))
                lineTo(x(.4f), y(.76f)); close() }, c, style = line)
            drawLine(c, Offset(x(.58f), y(.26f)), Offset(x(.74f), y(.42f)), w, StrokeCap.Round)
        }
        Glyph.CAR -> {
            drawPath(path { moveTo(x(.22f), y(.48f)); lineTo(x(.3f), y(.26f)); lineTo(x(.7f), y(.26f)); lineTo(x(.78f), y(.48f)) }, c, style = line)
            drawRoundRect(c, Offset(x(.12f), y(.48f)), Size(s * .76f, s * .24f), androidx.compose.ui.geometry.CornerRadius(s * .08f), style = line)
            drawCircle(c, s * .05f, Offset(x(.3f), y(.6f)))
            drawCircle(c, s * .05f, Offset(x(.7f), y(.6f)))
            drawLine(c, Offset(x(.22f), y(.72f)), Offset(x(.22f), y(.82f)), w, StrokeCap.Round)
            drawLine(c, Offset(x(.78f), y(.72f)), Offset(x(.78f), y(.82f)), w, StrokeCap.Round)
        }
        Glyph.CASSETTE -> {
            // Retro's mark, as on the web: a cassette, its two reels and the window between them
            drawRoundRect(c, Offset(x(.1f), y(.24f)), Size(s * .8f, s * .54f), androidx.compose.ui.geometry.CornerRadius(s * .07f), style = line)
            drawCircle(c, s * .075f, Offset(x(.34f), y(.46f)), style = line)
            drawCircle(c, s * .075f, Offset(x(.66f), y(.46f)), style = line)
            drawPath(path { moveTo(x(.3f), y(.78f)); lineTo(x(.36f), y(.66f)); lineTo(x(.64f), y(.66f)); lineTo(x(.7f), y(.78f)) }, c, style = line)
        }
        Glyph.IPOD -> {
            drawRoundRect(c, Offset(x(.26f), y(.1f)), Size(s * .48f, s * .8f), androidx.compose.ui.geometry.CornerRadius(s * .08f), style = line)
            drawRect(c, Offset(x(.34f), y(.18f)), Size(s * .32f, s * .24f))
            drawCircle(c, s * .13f, Offset(x(.5f), y(.64f)), style = line)
        }
        Glyph.STAR -> {
            val p = path {
                for (i in 0 until 10) {
                    val r = if (i % 2 == 0) .42f else .18f
                    val a = Math.toRadians(-90.0 + i * 36.0)
                    val px = x(.5f) + Math.cos(a).toFloat() * r * s; val py = y(.52f) + Math.sin(a).toFloat() * r * s
                    if (i == 0) moveTo(px, py) else lineTo(px, py)
                }
                close()
            }
            drawPath(p, c)
        }
        Glyph.JELLYFIN -> JellyfinMark.draw(this, c)
        Glyph.PLEX -> {
            // Plex's own mark: an arc wrapped around a play triangle.
            drawArc(c, -50f, 280f, false, Offset(x(.14f), y(.14f)), Size(s * .72f, s * .72f), style = line)
            drawPath(path { moveTo(x(.42f), y(.36f)); lineTo(x(.68f), y(.5f)); lineTo(x(.42f), y(.64f)); close() }, c)
        }
        Glyph.LYRICS -> {
            // a speech bubble with text lines
            drawRoundRect(c, Offset(x(.12f), y(.16f)), Size(s * .76f, s * .56f), androidx.compose.ui.geometry.CornerRadius(s * .1f), style = line)
            drawPath(path { moveTo(x(.3f), y(.72f)); lineTo(x(.26f), y(.88f)); lineTo(x(.46f), y(.72f)) }, c, style = line)
            drawLine(c, Offset(x(.26f), y(.36f)), Offset(x(.74f), y(.36f)), w, StrokeCap.Round)
            drawLine(c, Offset(x(.26f), y(.52f)), Offset(x(.6f), y(.52f)), w, StrokeCap.Round)
        }
        Glyph.INFO -> {
            drawCircle(c, s * .38f, Offset(x(.5f), y(.5f)), style = line)
            drawLine(c, Offset(x(.5f), y(.46f)), Offset(x(.5f), y(.68f)), w, StrokeCap.Round)
            drawCircle(c, s * .035f, Offset(x(.5f), y(.32f)))
        }
        Glyph.NAS -> {
            // Two stacked drive bays, like a small network-attached-storage tower.
            drawRoundRect(c, Offset(x(.2f), y(.14f)), Size(s * .6f, s * .32f), androidx.compose.ui.geometry.CornerRadius(s * .06f), style = line)
            drawRoundRect(c, Offset(x(.2f), y(.54f)), Size(s * .6f, s * .32f), androidx.compose.ui.geometry.CornerRadius(s * .06f), style = line)
            drawCircle(c, s * .04f, Offset(x(.3f), y(.3f)))
            drawCircle(c, s * .04f, Offset(x(.3f), y(.7f)))
        }
        Glyph.DEVICES -> {
            // a speaker beside a phone: playback on another device
            drawRoundRect(c, Offset(x(.12f), y(.14f)), Size(s * .4f, s * .72f), androidx.compose.ui.geometry.CornerRadius(s * .07f), style = line)
            drawCircle(c, s * .1f, Offset(x(.32f), y(.6f)), style = line)
            drawCircle(c, s * .04f, Offset(x(.32f), y(.3f)))
            drawRoundRect(c, Offset(x(.62f), y(.3f)), Size(s * .26f, s * .48f), androidx.compose.ui.geometry.CornerRadius(s * .05f), style = line)
        }
        Glyph.DJ -> {
            // headphones with a microphone: the DJ who talks between songs
            drawArc(c, 180f, 180f, false, Offset(x(.16f), y(.14f)), Size(s * .68f, s * .68f), style = line)
            drawRoundRect(c, Offset(x(.12f), y(.46f)), Size(s * .18f, s * .28f), androidx.compose.ui.geometry.CornerRadius(s * .06f))
            drawRoundRect(c, Offset(x(.7f), y(.46f)), Size(s * .18f, s * .28f), androidx.compose.ui.geometry.CornerRadius(s * .06f))
            drawPath(path { moveTo(x(.79f), y(.74f)); quadraticBezierTo(x(.79f), y(.88f), x(.6f), y(.88f)) }, c, style = line)
            drawCircle(c, s * .06f, Offset(x(.55f), y(.88f)))
        }
        Glyph.SHARE -> {
            // the usual share mark: an arrow up out of an open box (the web's share icon)
            drawPath(path { moveTo(x(.5f), y(.12f)); lineTo(x(.5f), y(.62f)) }, c, style = line)
            drawPath(path { moveTo(x(.32f), y(.3f)); lineTo(x(.5f), y(.12f)); lineTo(x(.68f), y(.3f)) }, c, style = line)
            drawPath(path { moveTo(x(.3f), y(.44f)); lineTo(x(.18f), y(.44f)); lineTo(x(.18f), y(.88f)); lineTo(x(.82f), y(.88f)); lineTo(x(.82f), y(.44f)); lineTo(x(.7f), y(.44f)) }, c, style = line)
        }
        Glyph.JAM -> {
            // two people side by side: listening together
            drawCircle(c, s * .12f, Offset(x(.36f), y(.32f)), style = line)
            drawCircle(c, s * .12f, Offset(x(.66f), y(.36f)), style = line)
            drawPath(path { moveTo(x(.14f), y(.84f)); quadraticBezierTo(x(.36f), y(.5f), x(.58f), y(.84f)) }, c, style = line)
            drawPath(path { moveTo(x(.5f), y(.62f)); quadraticBezierTo(x(.7f), y(.52f), x(.88f), y(.84f)) }, c, style = line)
        }
    }
}

// ---- text ---------------------------------------------------------------------------------------------------------

@Composable
fun Txt(
    text: String, modifier: Modifier = Modifier, size: Float = 16f, weight: FontWeight = FontWeight.Normal,
    color: Color = LocalScheme.current.onBg, maxLines: Int = 1, align: TextAlign = TextAlign.Start, onTooLong: (() -> Unit)? = null,
) {
    // never cut with "…" (owner, 7 Dec): too long shrinks a little, then rolls (NoCut.kt)
    NoCutText(
        text, modifier,
        style = TextStyle(color = color, fontSize = size.sp, fontWeight = weight, fontFamily = LocalStyle.current.font, textAlign = align),
        maxLines = maxLines, onTooLong = onTooLong,
    )
}

// ---- iPod-styled buttons ------------------------------------------------------------------------------------------

/** Round Aqua-style button: gradient body, specular highlight, focus ring for the D-pad. */
@Composable
fun GlossButton(
    onClick: () -> Unit, modifier: Modifier = Modifier, size: Dp = 56.dp, primary: Boolean = false, enabled: Boolean = true, label: String? = null,
    onLongClick: (() -> Unit)? = null,
    /** a touch target bigger than the button drawn (48 dp for a small button in a slim bar); 0 = the button's own size */
    touch: Dp = 0.dp,
    content: @Composable BoxScope.() -> Unit,
) {
    val tick = rememberTick()
    val sc = LocalScheme.current
    val style = LocalStyle.current
    val src = remember { MutableInteractionSource() }
    val pressed by src.collectIsPressedAsState()
    val focused by src.collectIsFocusedAsState()
    val modern = style.modern
    val brush = if (modern) androidx.compose.ui.graphics.SolidColor(if (primary) sc.accent else if (pressed) Palette.surface3 else Palette.surface2)
    else if (primary) Brush.verticalGradient(listOf(sc.accentLight, sc.accent, sc.accentDark))
    else Brush.verticalGradient(listOf(Color(0x59FFFFFF), Color(0x1FFFFFFF)))
    val body = Modifier
        .size(size)
        .pressSpring(pressed, KitTokens.PRESS_ICON).graphicsLayer { alpha = if (enabled) 1f else KitTokens.DISABLED }
        .clip(CircleShape)
        .background(brush)
        .then(if (modern && !focused) (if (primary) Modifier else Modifier.border(1.dp, Palette.line, CircleShape)) else Modifier.border(if (focused) 2.5.dp else 1.dp, if (focused) Color.White else Color(0x40FFFFFF), CircleShape))
        .drawBehind {
            if (style.glossy) drawOval(
                Brush.verticalGradient(listOf(Color(0x66FFFFFF), Color.Transparent)),
                Offset(this.size.width * .1f, this.size.height * .03f), Size(this.size.width * .8f, this.size.height * .5f),
            )
        }
    val action = (if (label != null) Modifier.semantics { contentDescription = label; role = androidx.compose.ui.semantics.Role.Button } else Modifier)
        .combinedClickableNoRipple(src, enabled, tick(onClick), onLongClick)
    if (touch > size) Box(modifier.size(touch).then(action), contentAlignment = Alignment.Center) {
        Box(body, contentAlignment = Alignment.Center, content = content)
    }
    else Box(modifier.then(body).then(action), contentAlignment = Alignment.Center, content = content)
}

@OptIn(ExperimentalFoundationApi::class)
private fun Modifier.combinedClickableNoRipple(src: MutableInteractionSource, enabled: Boolean, onClick: () -> Unit, onLong: (() -> Unit)? = null) =
    this.wheelTracked().combinedClickable(interactionSource = src, indication = null, enabled = enabled, onClick = onClick, onLongClick = onLong)

/** Pill button with optional icon: primary (filled with the accent) or glass. */
@Composable
fun GlossPill(
    text: String, onClick: () -> Unit, modifier: Modifier = Modifier, icon: Glyph? = null, primary: Boolean = false,
    height: Dp = 46.dp,
) {
    val tick = rememberTick()
    val style = LocalStyle.current
    // design I draws the kit's buttons: the main action as MainButton, the rest as SmallButton (the kit sets the sizes, so [height] is for the iPod skins)
    if (style.modern) {
        if (primary) MainButton(text, onClick, modifier, icon) else SmallButton(text, onClick, modifier, icon = icon)
        return
    }
    val sc = LocalScheme.current
    val src = remember { MutableInteractionSource() }
    val pressed by src.collectIsPressedAsState()
    val focused by src.collectIsFocusedAsState()
    val shape = RoundedCornerShape(50)
    val modern = false
    // design I: a plain pill is outlined on the ground (no grey fill), the chosen or main one is filled
    val brush = if (modern) androidx.compose.ui.graphics.SolidColor(if (primary) sc.accent else Color.Transparent)
    else if (primary) Brush.verticalGradient(listOf(sc.accentLight, sc.accent, sc.accentDark))
    else Brush.verticalGradient(listOf(Color(0x52FFFFFF), Color(0x1AFFFFFF)))
    Row(
        modifier
            .height(maxOf(height, 44.dp))   // a touch target of at least 44 dp
            .pressSpring(pressed)
            .clip(shape).background(brush)
            .then(if (modern && !focused) (if (primary) Modifier else Modifier.border(1.dp, sc.onBg.copy(alpha = .28f), shape)) else Modifier.border(if (focused) 2.5.dp else 1.dp, if (focused) Color.White else Color(0x40FFFFFF), shape))
            .drawBehind {
                if (style.glossy) drawRoundRect(
                    Brush.verticalGradient(listOf(Color(0x55FFFFFF), Color.Transparent)),
                    Offset(size.width * .04f, size.height * .04f), Size(size.width * .92f, size.height * .5f),
                    androidx.compose.ui.geometry.CornerRadius(size.height / 2),
                )
            }
            .combinedClickableNoRipple(src, true, tick(onClick))
            .padding(horizontal = 16.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.Center,
    ) {
        // a pale accent (a yellow or white cover) needs dark text to stay readable
        val ink = if (primary && modern) sc.accent.readableInk() else Color.White
        if (icon != null) { GlyphIcon(icon, Modifier.size(20.dp), ink); if (text.isNotEmpty()) Box(Modifier.width(8.dp)) }
        if (text.isNotEmpty()) KitTxt(text, KitStyle.BODY, ipod = 15f, color = ink, weight = FontWeight.SemiBold)
    }
}

/** Rounded-square icon tile, like the glossy blue icons in the iPod's main menu. */
@Composable
fun IconTile(g: Glyph, modifier: Modifier = Modifier, size: Dp = 44.dp, tint: Color? = null) {
    val sc = LocalScheme.current
    val style = LocalStyle.current
    val base = tint ?: sc.accent
    val shape = RoundedCornerShape((size.value * .24f).dp)
    Box(
        modifier.size(size).clip(shape)
            .background(Brush.verticalGradient(listOf(base.copy(alpha = 1f), base.copy(alpha = .78f))))
            .drawBehind {
                if (style.glossy) drawRect(Brush.verticalGradient(listOf(Color(0x66FFFFFF), Color.Transparent)), size = Size(this.size.width, this.size.height * .5f))
            },
        contentAlignment = Alignment.Center,
    ) { GlyphIcon(g, Modifier.size(size * .58f), Color.White) }
}

// ---- rows ---------------------------------------------------------------------------------------------------------
val LocalRowHi = androidx.compose.runtime.compositionLocalOf { false }

/** Secondary text colour that stays readable on the highlighted (focused/pressed) row. */
@Composable
fun rowDim(): Color = if (LocalRowHi.current) Color(0xDDFFFFFF) else LocalScheme.current.onBgDim

/** iPod-style list row: hairline divider, and the classic glossy accent selection when focused or pressed. */
@OptIn(ExperimentalFoundationApi::class)
@Composable
fun IpodRow(
    onClick: () -> Unit, modifier: Modifier = Modifier, onLong: (() -> Unit)? = null, height: Dp = 64.dp,
    focusRequester: FocusRequester? = null,
    leading: (@Composable () -> Unit)? = null, trailing: (@Composable () -> Unit)? = null,
    content: @Composable (highlighted: Boolean) -> Unit,
) {
    val sc = LocalScheme.current
    val style = LocalStyle.current
    val src = remember { MutableInteractionSource() }
    // pressed or focused, from ONE collector (the two collectIs...AsState calls were two coroutines per row, and a list builds dozens of rows while it scrolls)
    val hiState = remember { androidx.compose.runtime.mutableStateOf(false) }
    val ringState = remember { androidx.compose.runtime.mutableStateOf(false) }
    LaunchedEffect(src) {
        val presses = ArrayList<androidx.compose.foundation.interaction.PressInteraction.Press>()
        var focused = false
        src.interactions.collect { i ->
            when (i) {
                is androidx.compose.foundation.interaction.PressInteraction.Press -> presses.add(i)
                is androidx.compose.foundation.interaction.PressInteraction.Release -> presses.remove(i.press)
                is androidx.compose.foundation.interaction.PressInteraction.Cancel -> presses.remove(i.press)
                is androidx.compose.foundation.interaction.FocusInteraction.Focus -> focused = true
                is androidx.compose.foundation.interaction.FocusInteraction.Unfocus -> focused = false
            }
            hiState.value = presses.isNotEmpty() || focused
            ringState.value = focused
        }
    }
    val hi = hiState.value
    val ring = ringState.value
    // what wheelTracked() does, without the composed{} modifier (its remember + node chain per row was measurable on a 10 000-song list)
    val wheelFr = remember { androidx.compose.ui.focus.FocusRequester() }
    Row(
        // at least this tall, taller when big text needs it: a fixed height cut the second line of a row in half at font scale 1.5
        modifier.lively().fillMaxWidth().heightIn(min = if (Tweaks.compact) height * 0.84f else height)
            .then(if (focusRequester != null) Modifier.focusRequester(focusRequester) else Modifier)
            // nothing is painted behind an idle row (it used to draw a transparent gradient shader per row, every frame)
            .then(if (hi && style.modern) Modifier.background(Palette.surface2) else if (hi) Modifier.background(Brush.verticalGradient(listOf(sc.accentLight, sc.accentDark))) else Modifier)
            .then(if (!style.modern || (hi && style.glossy)) Modifier.drawBehind {
                if (!hi && !style.modern) drawLine(sc.onBg.copy(alpha = .1f), Offset(size.height, size.height - 1f), Offset(size.width, size.height - 1f), 1f)
                if (hi && style.glossy) drawRect(Brush.verticalGradient(listOf(Color(0x40FFFFFF), Color.Transparent)), size = Size(size.width, size.height * .5f))
            } else Modifier)
            .focusRequester(wheelFr).onFocusChanged { if (it.isFocused) WheelFocus.last = wheelFr }
            .then(if (ring) Modifier.border(FocusRingWidth, Color.White, RoundedCornerShape(10.dp)) else Modifier)
            .combinedClickable(interactionSource = src, indication = null, onClick = onClick, onLongClick = onLong)
            .padding(horizontal = 16.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        androidx.compose.runtime.CompositionLocalProvider(LocalRowHi provides hi) {
        if (leading != null) { leading(); Box(Modifier.width(14.dp)) }
        // (air over and under: a name of three lines filled the row to its edges and stood on the next song's, 23 Dec)
        Box(Modifier.weight(1f).padding(vertical = 3.dp)) { content(hi) }
        if (trailing != null) { Box(Modifier.width(10.dp)); trailing() }
        }
    }
}

// ---- artwork ------------------------------------------------------------------------------------------------------

/**
 * The cover as a bitmap: from memory at once, else loaded by a coroutine that lives and dies with the composable (a row that scrolls away
 * cancels its request in the gate). [full] = the Now Playing size (Jellyfin covers: one 960 px picture per song, the row-size one shows while it loads).
 */
@Composable
fun rememberArt(key: String?, thumb: Boolean, full: Boolean = false): Bitmap? {
    val art = LocalApp.current.art
    // keyed state: produceState kept the previous song's cover on screen while the next one loaded (or for good when it had none)
    // just after start a row cover the disk has is decoded on the spot: Home's first frame shows covers, not placeholders that then pop in (9 Nov)
    val exact = remember(key, thumb, full) { art.peek(key, thumb, full) ?: if (!full && art.firstFrame.decodeNow(android.os.SystemClock.elapsedRealtime())) art.decodeDisk(key, thumb) else null }
    // the big cover starts from any smaller copy already in memory (the list's or the mini player's), so it never shows the placeholder while one exists
    val state = remember(key, thumb, full) { mutableStateOf(exact ?: if (full) art.peek(key, thumb = false) ?: art.peek(key, thumb = true) else null) }
    if (full && exact == null && key != null && state.value == null) LaunchedEffect(key) {
        // nothing in memory: the row-size copy usually sits on disk and decodes in a few milliseconds, long before the big one arrives
        val small = art.load(key, thumb = true, full = false, priority = com.ipodemu.library.Priority.PLAYING)
        if (small != null && state.value == null) state.value = small
    }
    val token = remember { Any() }
    if (key != null && !full) {
        androidx.compose.runtime.DisposableEffect(token, key, thumb) { com.ipodemu.CoverProbe.enter(token, key, state.value != null); onDispose { com.ipodemu.CoverProbe.exit(token) } }
    }
    // no coroutine at all for a cover that is already in memory (most rows of a list you scroll back through)
    if (full && key != null) {
        // how long the big cover takes to show anything, in the log (FLACieCover), so the time to the first cover pixel can be measured on a device
        val t0 = remember(key) { android.os.SystemClock.elapsedRealtime() }
        val logged = remember(key) { booleanArrayOf(false) }
        if (state.value != null && !logged[0]) { logged[0] = true; android.util.Log.i("FLACieCover", "first pixel ${key.take(12)} after ${android.os.SystemClock.elapsedRealtime() - t0} ms") }
    }
    if (exact == null && key != null) LaunchedEffect(key, thumb, full) {
        val b = art.load(key, thumb, full, if (full) com.ipodemu.library.Priority.PLAYING else com.ipodemu.library.Priority.VISIBLE)
        if (b == null) android.util.Log.i("FLACieCover", "no bitmap for ${key.take(10)} (thumb=$thumb)")
        b?.let { state.value = it; com.ipodemu.CoverProbe.loaded(token); com.ipodemu.Boot.once("first cover loaded") }
    }
    // the server sent another picture for this cover: the one on screen follows, the old one stays until the new one is there (3g4)
    val newer = if (key == null) 0 else art.newPictures[key] ?: 0
    val drawn = remember(key, thumb, full) { newer }
    if (key != null && newer != drawn) LaunchedEffect(key, thumb, full, newer) { art.load(key, thumb, full)?.let { state.value = it } }
    return state.value
}

@Composable
fun ArtImage(key: String?, modifier: Modifier = Modifier, thumb: Boolean = false, corner: Dp = 8.dp, circle: Boolean = false, full: Boolean = false) {
    val bmp = rememberArt(key, thumb, full)
    val sc = LocalScheme.current
    val shape = remember(circle, corner) { if (circle) CircleShape else RoundedCornerShape(corner) }
    val img = remember(bmp) { bmp?.asImageBitmap() }
    // the placeholder gradient is only drawn while there is no cover: a gradient shader behind every loaded cover was wasted work per row per frame
    Box(modifier.clip(shape), contentAlignment = Alignment.Center) {
        // the big cover crossfades from the small copy to the sharp one, and from one song to the next, instead of jumping
        if (img != null && full) androidx.compose.animation.Crossfade(img, label = "cover", animationSpec = androidx.compose.animation.core.tween(if (Tweaks.motion) 260 else 0)) {
            Image(it, null, Modifier.fillMaxSize(), contentScale = ContentScale.Crop)
        }
        else if (img != null) Image(img, null, Modifier.fillMaxSize(), contentScale = ContentScale.Crop)
        else com.ipodemu.library.LiveRadio.standIn(key)?.let { StationFace(it) } ?: run {
            Box(Modifier.fillMaxSize().background(Brush.linearGradient(listOf(sc.onBg.copy(alpha = .16f), sc.onBg.copy(alpha = .05f)))))
            GlyphIcon(Glyph.NOTE, Modifier.fillMaxSize(0.42f), sc.onBg.copy(alpha = .35f))
        }
    }
}

/** A live station where a cover would be: its letter on its colour, its logo over that when it has one that loads (the Radio page's card). */
@Composable
private fun StationFace(s: com.ipodemu.library.LiveRadio.StandIn) {
    val ctx = androidx.compose.ui.platform.LocalContext.current
    var logo by remember(s.logo) { mutableStateOf(remoteArtCache.get(s.logo)) }
    LaunchedEffect(s.logo) { if (s.logo.startsWith("http") && logo == null) logo = RemoteArt.load(ctx, s.logo) }
    androidx.compose.foundation.layout.BoxWithConstraints(Modifier.fillMaxSize()
        .background(Brush.radialGradient(listOf(Color.hsl(radioHue(s.name), .7f, .5f), Color.hsl(radioHue(s.name), .5f, .14f)))), contentAlignment = Alignment.Center) {
        val b = logo
        if (b != null) Image(b.asImageBitmap(), null, Modifier.fillMaxSize(.72f).clip(RoundedCornerShape(12)), contentScale = ContentScale.Fit)
        else Txt(s.name.firstOrNull { it.isLetterOrDigit() }?.uppercase() ?: "", size = maxWidth.value * .4f / androidx.compose.ui.platform.LocalDensity.current.fontScale, weight = FontWeight.ExtraBold,
            color = Color.White.copy(alpha = .8f), maxLines = 1)
    }
}

private val remoteArtCache = object : LruCache<String, Bitmap>(24 * 1024 * 1024) {
    override fun sizeOf(k: String, v: Bitmap) = v.byteCount
}

/**
 * Catalogue covers for search (owner, 6 Nov: they came slowly): from memory, else from disk ([RemoteArtFiles]), else fetched once however many rows
 * want the same picture. [prefetch] starts the first ones as soon as results arrive, before their rows are drawn.
 */
object RemoteArt {
    private val scope = kotlinx.coroutines.CoroutineScope(kotlinx.coroutines.SupervisorJob() + Dispatchers.IO)
    private val inflight = OneFlight<String, Bitmap?>(scope)
    private val slots = kotlinx.coroutines.sync.Semaphore(8)
    @Volatile private var files: com.ipodemu.library.RemoteArtFiles? = null
    private fun files(ctx: android.content.Context) = files ?: synchronized(this) { files ?: com.ipodemu.library.RemoteArtFiles(java.io.File(ctx.cacheDir, "remote-art")).also { files = it } }

    suspend fun load(ctx: android.content.Context, url: String): Bitmap? {
        remoteArtCache.get(url)?.let { return it }
        val app = ctx.applicationContext
        // one fetch per picture: it carries on when the row that asked scrolls away, and leaves the table when it ends (a failure is tried again later)
        return inflight.get(url) { fetch(app, url) }
    }

    fun prefetch(ctx: android.content.Context, urls: List<String>) { for (u in urls.distinct()) if (remoteArtCache.get(u) == null) scope.launch { load(ctx, u) } }

    private suspend fun fetch(ctx: android.content.Context, url: String): Bitmap? {
        val disk = files(ctx)
        // timed in logcat (adb logcat -s FLACieSearch) so a slow search cover says where its time went: waiting for a slot, the network, or the decode
        val t0 = android.os.SystemClock.elapsedRealtime()
        var tSlot = t0; var tNet = t0
        val cached = disk.get(url)
        val bytes = cached ?: slots.withPermit {
            tSlot = android.os.SystemClock.elapsedRealtime()
            try {
                val conn = java.net.URL(com.ipodemu.library.CoverLookup.small(url)).openConnection() as java.net.HttpURLConnection
                conn.connectTimeout = 5000; conn.readTimeout = 8000
                conn.inputStream.use { it.readBytes() }.also { disk.put(url, it) }
            } catch (x: Exception) { android.util.Log.i("FLACieSearch", "cover failed after ${android.os.SystemClock.elapsedRealtime() - tSlot} ms: ${x.javaClass.simpleName}"); null }
                .also { tNet = android.os.SystemClock.elapsedRealtime() }
        } ?: return null
        val bmp = try { BitmapFactory.decodeByteArray(bytes, 0, bytes.size) } catch (_: Exception) { null }?.also { remoteArtCache.put(url, it) }
        val t1 = android.os.SystemClock.elapsedRealtime()
        android.util.Log.i("FLACieSearch", if (cached != null) "cover disk ${bytes.size / 1024} KB decode ${t1 - t0} ms" else "cover wait ${tSlot - t0} ms net ${tNet - tSlot} ms ${bytes.size / 1024} KB decode ${t1 - tNet} ms ${bmp?.width}px")
        return bmp
    }
}

/** Cover art for a catalog search result (Lidarr's own image cache) -- not yet in the library, so
 * there's no local artKey for it. Fetches and decodes the URL directly with a small in-memory cache,
 * separate from ArtCache (which is keyed to this app's own library items, not arbitrary URLs). */
@Composable
fun RemoteArtImage(url: String?, modifier: Modifier = Modifier, corner: Dp = 8.dp) {
    val sc = LocalScheme.current
    val ctx = androidx.compose.ui.platform.LocalContext.current
    var bmp by remember(url) { mutableStateOf(url?.let { remoteArtCache.get(it) }) }
    LaunchedEffect(url) {
        if (url == null || bmp != null) return@LaunchedEffect
        RemoteArt.load(ctx, url)?.let { bmp = it }
    }
    Box(modifier.clip(RoundedCornerShape(corner)).background(Brush.linearGradient(listOf(sc.onBg.copy(alpha = .16f), sc.onBg.copy(alpha = .05f)))), contentAlignment = Alignment.Center) {
        val b = bmp
        if (b != null) Image(b.asImageBitmap(), null, Modifier.fillMaxSize(), contentScale = ContentScale.Crop)
        else GlyphIcon(Glyph.NOTE, Modifier.fillMaxSize(0.42f), sc.onBg.copy(alpha = .35f))
    }
}

// ---- misc ---------------------------------------------------------------------------------------------------------

@Composable
fun EqualizerBars(modifier: Modifier = Modifier, playing: Boolean, color: Color) {
    // the bars only tick while the song plays: paused, they are drawn once and ask for no frames
    if (!playing) {
        Canvas(modifier) {
            val bw = size.width / 5f
            for (i in 0 until 3) { val bh = size.height * .3f; drawRoundRect(color, Offset(i * bw * 2f, size.height - bh), Size(bw, bh), androidx.compose.ui.geometry.CornerRadius(bw / 2)) }
        }
        return
    }
    // 12 steps a second by a timer (an infinite transition asked for 60 frames a second while playing: owner, 16 Dec, "heavy cpu")
    var ph by remember { mutableStateOf(0f) }
    SeenEffect(Unit) { val t0 = System.nanoTime(); while (true) { ph = (System.nanoTime() - t0) / 1e9f; kotlinx.coroutines.delay(83) } }
    fun tri(p: Float, ms: Float) = (p * 1000f / ms % 2f).let { if (it > 1f) 2f - it else it }
    val a = .25f + .75f * tri(ph, 520f)
    val b = 1f - .7f * tri(ph, 430f)
    val c = .4f + .55f * tri(ph, 610f)
    Canvas(modifier) {
        val bw = size.width / 5f
        val hs = if (playing) listOf(a, b, c) else listOf(.3f, .3f, .3f)
        hs.forEachIndexed { i, h ->
            val bh = size.height * h
            drawRoundRect(color, Offset(i * bw * 2f, size.height - bh), Size(bw, bh), androidx.compose.ui.geometry.CornerRadius(bw / 2))
        }
    }
}

/**
 * Progress track with a knob; drag or tap to seek, left/right keys nudge. [thick] is the Now Playing look (modern style): an 8 dp track that grows to 10 dp
 * under the finger, a bigger knob, a lighter [buffered] stretch behind the played part, and a haptic tick each tenth of the bar while dragging.
 */
@Composable
fun SeekBar(fraction: Float, onSeek: (Float) -> Unit, onNudge: (Float) -> Unit, modifier: Modifier = Modifier, onScrub: (Float?) -> Unit = {}, thick: Boolean = false, buffered: Float = 0f) {
    val sc = LocalScheme.current
    val style = LocalStyle.current
    val big = thick && style.modern
    var drag by remember { mutableStateOf<Float?>(null) }
    val src = remember { MutableInteractionSource() }
    val focused by src.collectIsFocusedAsState()
    val haptic = androidx.compose.ui.platform.LocalHapticFeedback.current
    // after the finger lifts the knob stays where it was let go until playback reports that position (it used to jump back to the old place for up to a quarter of a second, then forward)
    var pending by remember { mutableStateOf<Float?>(null) }
    val shown = SeekHold.shown(drag, pending, fraction)
    androidx.compose.runtime.LaunchedEffect(pending, fraction) { if (SeekHold.settled(pending, fraction)) pending = null }
    androidx.compose.runtime.LaunchedEffect(pending) { if (pending != null) { kotlinx.coroutines.delay(SeekHold.GIVE_UP_MS); pending = null } }
    val scrub by androidx.compose.runtime.rememberUpdatedState(onScrub)
    androidx.compose.runtime.LaunchedEffect(drag, pending) { scrub(drag ?: pending) }
    // pointerInput(Unit) outlives recompositions: call the latest onSeek, not the one captured before the track had a duration.
    val seek by androidx.compose.runtime.rememberUpdatedState(onSeek)
    // the track and the knob grow under the finger (settle at once when animations are off)
    val dragging = drag != null
    val trackTarget = if (big) (if (dragging) 10f else 8f) else if (style.modern) 4f else 8f
    val knobTarget = if (big) (if (dragging) 12f else 8f) else if (dragging || focused) 11f else if (style.modern) 7f else 8f
    val trackDp by androidx.compose.animation.core.animateFloatAsState(trackTarget, if (Tweaks.motion) androidx.compose.animation.core.tween(120) else androidx.compose.animation.core.snap(), label = "track")
    val knobDp by androidx.compose.animation.core.animateFloatAsState(knobTarget, if (Tweaks.motion) androidx.compose.animation.core.spring(stiffness = androidx.compose.animation.core.Spring.StiffnessMedium) else androidx.compose.animation.core.snap(), label = "knob")
    Box(
        modifier.height(if (big) 48.dp else 44.dp)
            .onKeyEvent {
                if (it.type == KeyEventType.KeyDown && it.key == Key.DirectionLeft) { onNudge(-1f); true }
                else if (it.type == KeyEventType.KeyDown && it.key == Key.DirectionRight) { onNudge(1f); true } else false
            }
            .combinedClickableNoRipple(src, true, {})
            // one gesture from touch-down: the bar owns the finger (consumed at once, so Now Playing's swipe-down, track
            // swipes and swipe-back never take it), follows it, and seeks where it lifts -- a tap is just a zero-length drag
            .pointerInput(Unit) {
                awaitEachGesture {
                    val down = awaitFirstDown(requireUnconsumed = false)
                    down.consume()
                    drag = ((down.position.x - 12.dp.toPx()) / (size.width - 24.dp.toPx()).coerceAtLeast(1f)).coerceIn(0f, 1f)
                    var lifted = false
                    while (true) {
                        val ev = awaitPointerEvent()
                        val c = ev.changes.firstOrNull { it.id == down.id } ?: break
                        val prev = drag ?: 0f
                        drag = ((c.position.x - 12.dp.toPx()) / (size.width - 24.dp.toPx()).coerceAtLeast(1f)).coerceIn(0f, 1f)
                        if (ScrubModel.tickCrossed(prev, drag ?: prev)) haptic.performHapticFeedback(androidx.compose.ui.hapticfeedback.HapticFeedbackType.TextHandleMove)
                        c.consume()
                        if (!c.pressed) { lifted = true; break }
                    }
                    if (lifted) drag?.let { pending = it; seek(it) }
                    drag = null
                }
            },
        contentAlignment = Alignment.CenterStart,
    ) {
        Canvas(Modifier.fillMaxWidth().height(if (big) 40.dp else 36.dp)) {
            val modern = style.modern
            val th = trackDp.dp.toPx(); val cy = size.height / 2
            val pad = 12.dp.toPx(); val tw = size.width - 2 * pad   // the knob's radius of room at each end: it is never cut off at the start or the end
            val round = androidx.compose.ui.geometry.CornerRadius(th / 2)
            drawRoundRect(sc.onBg.copy(alpha = .22f), Offset(pad, cy - th / 2), Size(tw, th), round)
            // what is already loaded, ahead of the playing position
            if (big && buffered > shown) drawRoundRect(sc.onBg.copy(alpha = .38f), Offset(pad, cy - th / 2), Size(tw * buffered.coerceIn(0f, 1f), th), round)
            val fx = pad + tw * shown
            if (fx > pad && modern) drawRoundRect(sc.onBg, Offset(pad, cy - th / 2), Size(fx - pad, th), round)
            else if (fx > pad) drawRoundRect(Brush.verticalGradient(listOf(sc.accentLight, sc.accentDark), cy - th / 2, cy + th / 2), Offset(pad, cy - th / 2), Size(fx - pad, th), round)
            drawCircle(Color.White, knobDp.dp.toPx(), Offset(fx, cy))
            if (!modern) drawCircle(sc.accent, 4.dp.toPx(), Offset(fx, cy))
        }
    }
}

/** Dark scrim + bottom sheet of actions. The first row takes focus so gamepads work. */
/** [selected] marks the chosen value (the design I sheet draws it in the accent with a check); [group] puts the row under a DM Mono label there.
 *  [tile] draws the kit sheet's row as a list row (SongRow's size): [art]'s cover, or the glyph on a glass square, with [detail] under the label. */
class SheetItem(
    val label: String, val glyph: Glyph, val selected: Boolean = false, val group: String? = null,
    val tile: Boolean = false, val art: String? = null, val detail: String? = null, val onClick: () -> Unit,
) {
    /** It opens a next step: a › at the row's end (4d7). */
    var opens: Boolean = false
    /** Not possible just now: drawn dim and not tappable, so the buttons beside it keep their places (a playlist's first song has no Up, 4d7). */
    var enabled: Boolean = true
    /** Only to read: [label] and beside it [detail], not a button (Song info, 4d7). */
    var fact: Boolean = false
    /** The row is the song's stars, tapped where they are; how many now, -1: an ordinary row (4d7). */
    var stars: Int = -1; var onStars: (Int) -> Unit = {}
}

@Composable
fun ActionSheet(title: String, subtitle: String?, items: List<SheetItem>, spec: SheetSpec? = null, onDismiss: () -> Unit) {
    // design I has one sheet, the kit's; the iPod skins keep this one
    if (LocalStyle.current.modern) {
        // a new menu is a new sheet: keyed, so a closing one's delayed dismiss dies with it instead of closing its successor
        androidx.compose.runtime.key(items) {
            var open by remember { androidx.compose.runtime.mutableStateOf(true) }
            val kit = remember { spec ?: SheetSpec(title, subtitle, items) }
            val nav = LocalPlayerNav.current
            val scope = androidx.compose.runtime.rememberCoroutineScope()
            // a close slides down first; a row closes at once, as before, so a sheet it opens is not closed after it
            Sheet(if (open) kit else null, { if (open) { open = false; scope.launch { kotlinx.coroutines.delay(230L); onDismiss() } } }, focusFirst = true,
                onPick = { onDismiss(); it.onClick(); nav?.sheet?.let { next -> if (next.colourOf == null) next.colourOf = kit.colourOf } }, colours = popupColours(kit.colourOf))
        }
        return
    }
    val sc = LocalScheme.current
    val first = remember { FocusRequester() }
    LaunchedEffect(Unit) { try { first.requestFocus() } catch (_: Exception) {} }
    // the scrim fades in and the sheet slides up; tapping outside slides it down again before it is removed
    val shown = remember { androidx.compose.animation.core.MutableTransitionState(false).apply { targetState = true } }
    val scrim = androidx.compose.animation.core.animateFloatAsState(if (shown.targetState) 1f else 0f, androidx.compose.animation.core.tween(220), label = "scrim")
    val scope = androidx.compose.runtime.rememberCoroutineScope()
    fun closeAnimated() { if (!shown.targetState) return; shown.targetState = false; scope.launch { kotlinx.coroutines.delay(230L); onDismiss() } }
    Box(Modifier.fillMaxSize().drawBehind { drawRect(Color.Black.copy(alpha = .6f * scrim.value)) }.pointerInput(Unit) { detectTapGestures { closeAnimated() } }) {
      androidx.compose.foundation.layout.BoxWithConstraints(Modifier.fillMaxSize().safeArea()) {
        androidx.compose.animation.AnimatedVisibility(
            shown, Modifier.align(Alignment.BottomCenter),
            // unfolds from the button that was tapped and folds back there (owner, 13 Dec, motion pick 3B: it slid up from the bottom); it ends up
            // where it always was; with Animations off it is simply there
            enter = androidx.compose.animation.EnterTransition.None,
            exit = androidx.compose.animation.ExitTransition.None,
        ) {
        val unfolded = transition.animateFloat({
            if (!Tweaks.motion) androidx.compose.animation.core.snap()
            else if (targetState == androidx.compose.animation.EnterExitState.Visible) unfoldOpen() else unfoldClose()
        }, label = "unfold") { if (it == androidx.compose.animation.EnterExitState.Visible) 1f else 0f }
        // capped to the screen and scrollable, so long lists (EQ presets, landscape phones) never run off the bottom
        Column(
            Modifier.fillMaxWidth().widthIn(max = 640.dp)
                .heightIn(max = maxHeight * 0.9f)
                .unfold(items, unfolded)
                .clip(RoundedCornerShape(topStart = 22.dp, topEnd = 22.dp))
                .background(Brush.verticalGradient(listOf(sc.top.copy(alpha = 1f).mix(Color.Black, .35f), sc.bottom.mix(Color.Black, .25f))))
                .pointerInput(Unit) { detectTapGestures { } }
                .padding(bottom = 12.dp),
        ) {
            // the title and the subtitle scroll with the rows: a long subtitle (the Hi-Res warning) was cut to one line, and on a phone on its side at
            // big text a fixed header left no room for the rows
            Column(Modifier.weight(1f, fill = false).verticalScroll(androidx.compose.foundation.rememberScrollState())) {
                Column(Modifier.padding(horizontal = 16.dp, vertical = 16.dp)) {
                    KitTxt(title, KitStyle.BODY, ipod = 18f, weight = FontWeight.Bold, maxLines = 3)
                    if (subtitle != null) KitTxt(subtitle, KitStyle.SMALL, ipod = 13f, color = sc.onBgDim, maxLines = 8)
                }
                items.forEachIndexed { i, item ->
                    // the rows cascade in after the sheet (the overhaul, 10 Dec)
                    Box(Modifier.fillMaxWidth().cascadeIn(i + 1, items)) {
                    IpodRow(onClick = { onDismiss(); item.onClick() }, height = 54.dp, focusRequester = if (i == 0) first else null,
                        leading = { GlyphIcon(if (item.selected) Glyph.CHECK else item.glyph, Modifier.size(24.dp), if (LocalRowHi.current) Color.White else sc.onBg) }) { hi -> KitTxt(item.label, KitStyle.BODY, ipod = 16f, color = if (hi) Color.White else sc.onBg, maxLines = 3) }
                    }
                }
            }
        }
        }
      }
    }
}

fun Color.mix(other: Color, t: Float) = Color(
    red + (other.red - red) * t, green + (other.green - green) * t, blue + (other.blue - blue) * t, alpha,
)

/** Text field for the service setup forms: no autocorrect (URLs and keys), Next moves to the following field, Done closes
 * the keyboard on the last one, and [secret] masks passwords. */
@Composable
fun SetupTextField(
    value: String, onValueChange: (String) -> Unit, modifier: Modifier = Modifier, singleLine: Boolean = true,
    cursorBrush: Brush = SolidColor(Color.White), textStyle: TextStyle = TextStyle(fontFamily = LocalStyle.current.font, color = Color.White, fontSize = 16.sp),
    secret: Boolean = false, last: Boolean = false,
) {
    val focus = androidx.compose.ui.platform.LocalFocusManager.current
    BasicTextField(
        value, onValueChange, modifier, singleLine = singleLine, cursorBrush = cursorBrush, textStyle = textStyle,
        keyboardOptions = androidx.compose.foundation.text.KeyboardOptions(
            keyboardType = if (secret) androidx.compose.ui.text.input.KeyboardType.Password else androidx.compose.ui.text.input.KeyboardType.Uri,
            autoCorrect = false,
            imeAction = if (last) androidx.compose.ui.text.input.ImeAction.Done else androidx.compose.ui.text.input.ImeAction.Next,
        ),
        keyboardActions = androidx.compose.foundation.text.KeyboardActions(
            onNext = { focus.moveFocus(androidx.compose.ui.focus.FocusDirection.Down) },
            onDone = { focus.clearFocus() },
        ),
        visualTransformation = if (secret) androidx.compose.ui.text.input.PasswordVisualTransformation() else androidx.compose.ui.text.input.VisualTransformation.None,
    )
}

/** White or near-black, whichever reads better on this colour (WCAG relative luminance). */
fun Color.readableInk(): Color = if (luminance() > 0.4f) Color(0xFF111114) else Color.White

/** The badge for a Hi-Res file: filled amber, so it stands out from the quiet source badges. */
@Composable
fun HiResBadge(compact: Boolean = false) {
    Box(Modifier.clip(RoundedCornerShape(50)).background(Color(0xFFFFC857)).padding(horizontal = if (compact) 6.dp else 8.dp, vertical = if (compact) 1.dp else 3.dp)) {
        Txt("✦ Hi-Res", size = if (compact) 10f else 11f, weight = FontWeight.ExtraBold, color = Color(0xFF2A1D00))
    }
}


/** Opens Retro (the iPods, the desk and the listening scenes, as on the web): ui/RetroActivity.kt. Back comes back here. */
fun openRetro(ctx: android.content.Context) {
    ctx.startActivity(android.content.Intent(ctx, com.ipodemu.ui.RetroActivity::class.java))
}
