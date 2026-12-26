package com.ipodemu.player

import androidx.compose.animation.animateColorAsState
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.graphics.vector.PathParser
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import com.ipodemu.App
import com.ipodemu.library.FlacieWebClient
import com.ipodemu.library.Track
import com.ipodemu.playback.SongVersionSound
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/**
 * "Make a version" (3r1, mockup A, picked 22 Dec), as the web's MakeVersionSheet: the song keeps playing and turns into a version the moment one is
 * tapped; tapping it again gives the song back. Nothing is made until Keep, which has the server's remix studio make the file, beside the original.
 */
internal object MakeVersion {
    /** The web's four marks: a moon, waves, two arrows on, the bars of a bass. */
    fun mark(id: String): String = when (id) {
        "slowed" -> "M20 14.5A8.5 8.5 0 1 1 10 4a7 7 0 0 0 10 10.5z"
        "deeper" -> "M3 9c3-4 6-4 9 0s6 4 9 0M3 16c3-4 6-4 9 0s6 4 9 0"
        "sped" -> "M4 6l7 6-7 6zM13 6l7 6-7 6z"
        else -> "M4 10v4M8 6v12M12 3v18M16 8v8M20 10v4"
    }

    /** A time in the song as the clock on the wall counts it: a slowed song takes longer. */
    fun clock(ms: Long, speed: Float): String {
        val s = (ms.coerceAtLeast(0) / speed / 1000).toLong()
        return if (s >= 3600) "%d:%02d:%02d".format(s / 3600, s / 60 % 60, s % 60) else "%d:%02d".format(s / 60, s % 60)
    }

    /** The cover's side on a screen this tall, in dp: what the name, the four buttons and Keep leave of it (about 530 dp with two-line names). */
    fun cover(screenDp: Int): Int = minOf(260, screenDp * 3 / 10, screenDp - 530).coerceAtLeast(110)

    /** Another song than the one playing comes on next in the same queue, so nothing of the queue is lost. */
    fun start(app: App, t: Track) {
        val p = app.player
        if (!p.hasQueue) { p.play(listOf(t), 0, shuffle = false); return }
        val next = p.queueIndex + 1; p.addNext(t); p.skipTo(next)
    }
}

internal fun makeVersionSheet(app: App, nav: PlayerNav, t: Track, item: String): SheetSpec {
    lateinit var spec: SheetSpec
    spec = SheetSpec(t.title, t.artist, emptyList(), body = { c -> MakeVersionBody(app, t, item, c) { if (nav.sheet === spec) nav.sheet = null } }, bare = true)
    spec.colourOf = t.artKey
    return spec
}

@Composable
private fun MakeVersionBody(app: App, t: Track, item: String, c: SheetColours, close: () -> Unit) {
    val p = app.player
    val snap = rememberSnap(p, app.prefs)
    val onIt = p.current?.path == t.path
    val sounding = onIt && snap.playing
    val pos by rememberPosition(p, sounding)
    var style by remember { mutableStateOf<String?>(null) }
    var note by remember { mutableStateOf<String?>(null) }
    // the styles asked for since the sheet opened: what is being done now, or null once it is in the library
    val kept = remember { mutableStateMapOf<String, String?>() }
    val scope = rememberCoroutineScope()
    val accent = c.accent(); val onAccent = Color(DesignColour.readableOn(accent.toArgb()))
    val v = SongVersionSound.of(style); val speed = v?.speed ?: 1f

    DisposableEffect(Unit) {
        onDispose {
            p.setVersion(null, null)
            kept.filterValues { it != null }.keys.firstOrNull()?.let { app.ui.say("${SongVersionSound.of(it)?.name} is being made: it's in Downloads") }
        }
    }
    // the next song is never heard as a version: once this one has played, the sheet goes with it
    var sounded by remember { mutableStateOf(false) }
    LaunchedEffect(onIt) { if (onIt) sounded = true else if (sounded) close() }

    fun play() { if (onIt) p.toggle() else MakeVersion.start(app, t) }
    fun pick(id: String) {
        style = if (style == id) null else id
        // the sound comes out of another device, or is everyone's in a Jam: it can't be changed here
        if (p.interceptor != null) { note = "The music plays somewhere else: you hear the change once it's kept."; return }
        note = null
        p.setVersion(t, style)
        if (style != null) { if (!onIt) MakeVersion.start(app, t) else if (!p.wantsToPlay) p.resume() }
    }
    fun keep() {
        val id = style ?: return
        if (id in kept) return
        kept[id] = "Keeping it"; note = null
        scope.launch {
            val web = FlacieWebClient(app.prefs)
            suspend fun <T> ask(f: () -> T): T? = withContext(Dispatchers.IO) { try { f() } catch (e: CancellationException) { throw e } catch (e: Exception) { null } }
            val job = ask { web.remixStart(item, id, preview = false) }
            if (job == null) {
                kept.remove(id)
                note = if (ask { web.remixStyles() }?.isEmpty() == true) "Making versions isn't set up on this server." else "Couldn't start it. Try again."
                return@launch
            }
            // it goes on in Downloads whatever happens here; while the sheet is open it says how it is getting on
            while (true) {
                val s = ask { web.remixStatus(job) }
                if (s?.done == true) { kept[id] = null
                    // (Keep says it when this style is the one picked: a pop-up would only cover the buttons)
                    if (style != id) app.ui.say("${SongVersionSound.of(id)!!.name} is in your library")
                    break }
                if (s?.failed == true) { kept.remove(id); note = "Couldn't make this version. Try again."; break }
                if (!s?.words.isNullOrBlank()) kept[id] = s!!.words
                delay(1500)
            }
        }
    }

    Column(Modifier.fillMaxWidth().padding(horizontal = 22.dp).padding(bottom = 6.dp), horizontalAlignment = Alignment.CenterHorizontally) {
        ArtImage(t.artKey, Modifier.size(MakeVersion.cover(LocalConfiguration.current.screenHeightDp).dp), corner = 18.dp, full = true)
        Row(Modifier.fillMaxWidth().padding(top = 16.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Column(Modifier.weight(1f)) {
                SerifTitle(t.title, Modifier.semantics { heading() }, size = 30f, color = c.ink, maxLines = 2, italicWords = 0)
                KitTxt(t.artist, KitStyle.SMALL, ipod = 15f, color = c.dim, maxLines = 2)
            }
            Box(Modifier.lively().size(56.dp).clip(CircleShape).background(c.ink.copy(alpha = .11f)).semantics { role = Role.Button; contentDescription = if (sounding) "Pause" else "Play" }.clickable { play() },
                contentAlignment = Alignment.Center) { GlyphIcon(if (sounding) Glyph.PAUSE else Glyph.PLAY, Modifier.size(24.dp), c.ink) }
        }
        val whole = if (onIt && p.durationMs > 0) p.durationMs else t.durationMs
        val now = if (onIt) pos else 0L
        Box(Modifier.fillMaxWidth().padding(top = 16.dp, bottom = 7.dp).height(5.dp).drawBehind {
            val r = CornerRadius(size.height / 2)
            drawRoundRect(c.ink.copy(alpha = .15f), cornerRadius = r)
            val share = if (whole > 0) (now.toFloat() / whole).coerceIn(0f, 1f) else 0f
            if (share > 0f) drawRoundRect(accent, size = Size(size.width * share, size.height), cornerRadius = r)
        })
        Row(Modifier.fillMaxWidth().padding(bottom = 14.dp), horizontalArrangement = Arrangement.SpaceBetween) {
            KitTxt(MakeVersion.clock(now, speed), KitStyle.SMALL, ipod = 14f, color = c.dim)
            KitTxt(MakeVersion.clock(whole, speed), KitStyle.SMALL, ipod = 14f, color = c.dim)
        }
        Column(Modifier.padding(bottom = 16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            // (big letters on a phone: one under the other, side by side "Slowed" and "boosted" broke in two, 3r5)
            val each = if (androidx.compose.ui.platform.LocalDensity.current.fontScale > 1.2f && androidx.compose.ui.platform.LocalConfiguration.current.screenWidthDp < 480) 1 else 2
            for (pair in SongVersionSound.ALL.chunked(each)) Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                for (s in pair) {
                    val on = style == s.id
                    val ground by animateColorAsState(if (on) accent else c.ink.copy(alpha = .08f), label = "version")
                    val ink = if (on) onAccent else c.ink
                    Row(Modifier.weight(1f).lively().heightIn(min = 60.dp).clip(RoundedCornerShape(18.dp)).background(ground)
                        .semantics(mergeDescendants = true) { role = Role.Button; selected = on }.clickable { pick(s.id) }.padding(horizontal = 12.dp, vertical = 6.dp),
                        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        VersionMark(s.id, ink)
                        KitTxt(s.name, KitStyle.BODY, ipod = 16f, modifier = Modifier.weight(1f), color = ink, weight = FontWeight.Medium, maxLines = 2)
                    }
                }
            }
        }
        note?.let { KitTxt(it, KitStyle.SMALL, ipod = 15f, modifier = Modifier.fillMaxWidth().padding(bottom = 12.dp), color = c.dim, maxLines = 3) }
        val id = style; val ready = id != null && id !in kept
        Row(Modifier.lively().fillMaxWidth().heightIn(min = 54.dp).clip(RoundedCornerShape(18.dp)).background(if (ready) accent else c.ink.copy(alpha = .07f))
            .semantics(mergeDescendants = true) { role = Role.Button }.clickable(enabled = ready) { keep() }.padding(horizontal = 16.dp, vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp, Alignment.CenterHorizontally)) {
            val ink = if (ready) onAccent else c.dim
            val doing = id?.let { kept[it] }
            when {
                id == null -> {}
                ready -> GlyphIcon(Glyph.DOWNLOAD, Modifier.size(20.dp), ink)
                doing == null -> GlyphIcon(Glyph.CHECK, Modifier.size(20.dp), ink)
                else -> TinySpin(Modifier.size(18.dp), ink)
            }
            KitTxt(when { id == null -> "Pick a version"; ready -> "Keep ${v!!.name.lowercase()}"; doing == null -> "In your library"; else -> doing },
                KitStyle.BODY, ipod = 17f, color = ink, weight = FontWeight.Bold, maxLines = 2, align = TextAlign.Center)
        }
    }
}

@Composable
private fun VersionMark(id: String, tint: Color) {
    val path = remember(id) { PathParser().parsePathString(MakeVersion.mark(id)).toPath() }
    Canvas(Modifier.size(22.dp)) { scale(size.width / 24f, Offset.Zero) { drawPath(path, tint, style = Stroke(2f, cap = StrokeCap.Round, join = StrokeJoin.Round)) } }
}
