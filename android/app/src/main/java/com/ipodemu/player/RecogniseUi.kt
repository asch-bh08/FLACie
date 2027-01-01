package com.ipodemu.player

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.media.MediaRecorder
import android.os.Build
import android.os.SystemClock
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.ui.draw.drawBehind
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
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
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.progressBarRangeInfo
import androidx.compose.ui.semantics.ProgressBarRangeInfo
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import com.ipodemu.library.Track
import com.ipodemu.library.songKey
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File

/**
 * "What's this song?" on the phone (owner, 6 Dec; mockups L2 and R3, https://claude.ai/artifact/5xENjf1ffVs61A5UHisBAi). One full screen that
 * listens and then answers. L2: bars that move with what the mic really hears and a mic meter under them, so "…" shows at
 * once; a "…" switch (humming isn't matched yet, so that side says so and doesn't record). R3: the answer full screen in the cover's
 * colours: the exact song in the library with "Carry on from 1:42", the best guesses when it isn't sure, or, big and clear, "Not in your library"
 * (owner: "…"). Opened from the wave beside the search box's mic, the DJ
 * panel, the app shortcut and the Quick Settings tile ([com.ipodemu.UiState.recogniseOpen]); the matching is FLACie Web's ([RecogniseWeb]).
 */
@Composable
fun RecogniseScreen(onClose: () -> Unit) {
    val app = LocalApp.current
    val ctx = LocalContext.current
    val scope = rememberCoroutineScope()
    var phase by remember { mutableStateOf(Phase.IDLE) }
    var hum by remember { mutableStateOf(false) }
    // "Hum it" only where the server has what it takes
    var canHum by remember { mutableStateOf(false) }
    LaunchedEffect(Unit) { canHum = kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO) { com.ipodemu.library.FlacieWebClient(app.prefs).humReady() } }
    val levels = remember { mutableStateListOf<Float>() }
    var elapsed by remember { mutableLongStateOf(0L) }
    var clipStart by remember { mutableLongStateOf(0L) }
    var reply by remember { mutableStateOf<Recognise.Reply?>(null) }
    var problem by remember { mutableStateOf("") }
    var explaining by remember { mutableStateOf(false) }
    var job by remember { mutableStateOf<Job?>(null) }
    // FLACie's own song is paused while the mic listens (it would only hear itself), and carries on when the screen closes with nothing chosen
    var pausedByUs by remember { mutableStateOf(false) }

    fun close(played: Boolean = false) {
        job?.cancel()
        if (pausedByUs && !played && !app.player.isPlaying) app.player.resume()
        pausedByUs = false
        onClose()
    }
    BackHandler { close() }

    var round by remember { mutableStateOf(0) }
    // hum to search (queue 1b5): the songs whose tune is closest, once the hum has been matched
    var hummed by remember { mutableStateOf<List<Hum.Hit>?>(null) }
    var humWhy by remember { mutableStateOf<String?>(null) }
    fun humNow() {
        job?.cancel()
        hummed = null; humWhy = null; problem = ""; levels.clear(); elapsed = 0; phase = Phase.LISTEN
        if (app.player.isPlaying) { app.player.pause(); pausedByUs = true }
        job = scope.launch {
            val (hits, why) = RecogniseListen.hum(app.prefs, onTick = { ms, level -> elapsed = ms; levels.add(level); if (levels.size > REC_BARS) levels.removeAt(0) },
                onChecking = { phase = Phase.CHECK })
            humWhy = why; hummed = hits; phase = Phase.RESULT
        }
    }
    fun listen() {
        if (hum) { humNow(); return }
        job?.cancel()
        reply = null; problem = ""; levels.clear(); elapsed = 0; round = 0; phase = Phase.LISTEN
        if (app.player.isPlaying) { app.player.pause(); pausedByUs = true }
        val byPath = app.library.byPath()
        job = scope.launch {
            // goes of ten seconds until it's sure (RecogniseListen): the next go records while the last is checked
            val res = RecogniseListen.run(ctx, app.prefs, have = { h -> byPath[h.path] != null || (h.title.isNotBlank() && app.library.findSong(h.title, h.artist) != null) },
                onTick = { r, ms, level ->
                    round = r
                    elapsed = ms; levels.add(level); if (levels.size > REC_BARS) levels.removeAt(0)
                },
                onChecking = { phase = Phase.CHECK })
            clipStart = res.clipStart
            if (res.reply == null) { problem = res.problem ?: "Couldn't check it. Try again."; phase = Phase.PROBLEM }
            else { reply = res.reply; phase = Phase.RESULT }
        }
    }

    val ask = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        if (granted) listen() else { problem = "FLACie needs the microphone to hear the song. You can allow it in the phone's settings for FLACie."; phase = Phase.PROBLEM }
    }
    // mic first, no prompt of our own after the first time (plan, 6 Dec): one mic permission, shared with the DJ's mic
    fun start() {
        if (!RecogniseWeb.available(app.prefs)) {
            problem = "What's this song? needs FLACie Web: it matches the recording against your library's songs. Sign in to your account in Settings."
            phase = Phase.PROBLEM; return
        }
        when {
            ContextCompat.checkSelfPermission(ctx, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED -> listen()
            !app.prefs.micAsked -> explaining = true
            else -> ask.launch(Manifest.permission.RECORD_AUDIO)
        }
    }
    // opening it is the tap that listens (the tile, the shortcut: one touch, as Google's music button); opened from the answer's notification, or
    // FLACie opened just after a background listen, it shows that answer instead (owner, 7 Dec: "…")
    LaunchedEffect(Unit) {
        val last = RecogniseListen.Last.reply
        if (app.ui.recogniseShowLast && last != null) {
            app.ui.recogniseShowLast = false; RecogniseListen.Last.seen = true
            reply = last; clipStart = RecogniseListen.Last.clipStart; phase = Phase.RESULT
        } else { app.ui.recogniseShowLast = false; start() }
    }
    DisposableEffect(Unit) { onDispose { job?.cancel() } }

    if (explaining) MicWhyDialog(
        onContinue = { explaining = false; app.prefs.micAsked = true; ask.launch(Manifest.permission.RECORD_AUDIO) },
        onDismiss = { explaining = false; phase = Phase.IDLE },
        title = "What's this song?",
        why = "FLACie listens only while the bars move, a few seconds at a time, and sends what it heard to your FLACie Web to find the song in your library. If your library doesn't have it, the clip is also checked with Shazam to name the song. Nothing is kept.",
    )

    val hs = hummed
    if (hum && phase == Phase.RESULT && hs != null) {
        HumResult(hs, humWhy, onAgain = { start() }, onClose = { played -> close(played) })
        return
    }
    val r = reply
    if (phase == Phase.RESULT && r != null) {
        RecogniseResult(r, clipStart, onAgain = { hum = false; start() }, onClose = { played -> close(played) })
        return
    }
    val snap = rememberSnap(app.player, app.prefs)
    CoverGround(snap.track?.artKey, { close() }) {
        ListenPanel(phase, hum, canHum, levels, elapsed, round, problem,
            onHum = { on ->
                hum = on
                // the switch stops whatever was listening; humming starts on its own button (you need a moment to think of the tune)
                job?.cancel(); job = null; hummed = null
                if (on) phase = Phase.IDLE else start()
            },
            onListen = { start() }, onClose = { close() },
            onBackground = {
                // the background listener takes over (it pauses and carries on FLACie's song itself) and FLACie gets out of the way
                job?.cancel(); val resume = pausedByUs; pausedByUs = false
                try { ctx.startForegroundService(android.content.Intent(ctx, com.ipodemu.ui.RecogniseListenService::class.java).putExtra("resume", resume)) } catch (_: Exception) { }
                onClose()
                (ctx as? android.app.Activity)?.moveTaskToBack(true)
            })
    }
}

internal enum class Phase { IDLE, LISTEN, CHECK, RESULT, PROBLEM }

/** How many bars L2 draws (the mockup's 38, plus a few so a wide screen's bars aren't fat). */
private const val REC_BARS = 44

/**
 * The phone's mic as AAC in an MP4, mono 44.1 kHz at 48 kbps (~60 KB for the ten seconds; the server reads anything ffmpeg does). VOICE_RECOGNITION
 * rather than MIC: phones may run noise suppression on MIC, which takes the music away with the noise. Null when the mic can't start.
 */
internal fun startRecorder(ctx: Context, file: File): MediaRecorder? {
    @Suppress("DEPRECATION")
    val r = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) MediaRecorder(ctx) else MediaRecorder()
    return try {
        r.setAudioSource(MediaRecorder.AudioSource.VOICE_RECOGNITION)
        r.setOutputFormat(MediaRecorder.OutputFormat.MPEG_4)
        r.setAudioEncoder(MediaRecorder.AudioEncoder.AAC)
        r.setAudioChannels(1); r.setAudioSamplingRate(44_100); r.setAudioEncodingBitRate(48_000)
        r.setOutputFile(file.path)
        r.prepare(); r.start()
        r
    } catch (e: Exception) {
        android.util.Log.w("FLACie", "recognise: mic didn't start: ${e.message}")
        try { r.release() } catch (_: Exception) { }
        null
    }
}

/** Stops and lets go of the mic; false when nothing usable was written (stop() throws then). */
internal fun stopRecorder(r: MediaRecorder): Boolean {
    val ok = try { r.stop(); true } catch (_: Exception) { false }
    try { r.release() } catch (_: Exception) { }
    return ok
}

/** The ground of every other page (3t0): the plain dark with the glow at its top, in the found song's colours, else what the page behind it wears. */
@Composable
private fun CoverGround(artKey: String?, onClose: () -> Unit, content: @Composable () -> Unit) {
    val cols = rememberPageColours(artKey)
    val main = Color(cols.main)
    val scheme = remember(cols) { Scheme(Color(cols.ground), Palette.bg, main, Kit.ink, Kit.dim, Kit.surface, Kit.line, true) }
    CompositionLocalProvider(LocalScheme provides scheme) {
        // a panel under the search field (4v1, 29 Dec, pick B), the page dimmed behind it; a press beside it closes
        Box(Modifier.fillMaxSize().drawBehind { drawRect(Color(0x80000000)) }.pointerInput(onClose) { detectTapGestures { onClose() } }.safeArea(), contentAlignment = Alignment.TopCenter) {
            Box(Modifier.padding(start = 12.dp, end = 12.dp, top = 64.dp, bottom = 12.dp).widthIn(max = 520.dp).fillMaxWidth().clip(RoundedCornerShape(24.dp))
                .drawBehind { drawRect(Palette.bg); drawRect(Kit.surface); drawPageGlow(Color(cols.glow).copy(alpha = .75f), Offset.Zero, size.width) }
                .border(1.dp, Kit.line, RoundedCornerShape(24.dp)).pointerInput(Unit) { detectTapGestures { } }) { content() }
        }
    }
}

// ---- L2: listening ---------------------------------------------------------------------------------------------

@Composable
internal fun ListenPanel(phase: Phase, hum: Boolean, canHum: Boolean, levels: List<Float>, elapsed: Long, round: Int, problem: String,
                        onHum: (Boolean) -> Unit, onListen: () -> Unit, onClose: () -> Unit, onBackground: () -> Unit = {}) {
    val sc = LocalScheme.current
    Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(horizontal = 16.dp, vertical = 14.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        // the switch at the top (L2): a song playing nearby, or a tune hummed or sung
        // under each other where the letters are too big for two on a row: their words were cut (26 Dec)
        androidx.compose.foundation.layout.BoxWithConstraints(Modifier.weight(1f)) {
            val pair: @Composable (Modifier) -> Unit = { m ->
                SmallButton("Microphone", { if (hum) onHum(false) }, m, selected = !hum, icon = Glyph.MIC)
                if (canHum) SmallButton("Hum it", { if (!hum) onHum(true) }, m, selected = hum, icon = Glyph.NOTE)
            }
            val each = (96 * androidx.compose.ui.platform.LocalDensity.current.fontScale + 48).dp
            if (maxWidth >= each * 2 + 8.dp) Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) { pair(Modifier.weight(1f)) }
            else Column(verticalArrangement = Arrangement.spacedBy(8.dp)) { pair(Modifier.fillMaxWidth()) }
        }
        IconAction(Glyph.CLOSE, "Close", onClose, tint = sc.onBg)
        }
        if (hum && phase != Phase.LISTEN && phase != Phase.CHECK) HumStage() else WaveStage(levels, live = phase == Phase.LISTEN)
        val (big, small) = when {
            hum && phase == Phase.LISTEN -> "Hum or sing the tune…" to "About ${Hum.HUM_MS / 1000} seconds. The key and the speed don't matter."
            hum && phase == Phase.CHECK -> "Finding the tune…" to "This takes a few seconds"
            hum && phase == Phase.PROBLEM -> "Couldn't check" to ""
            hum -> "Ready" to "Hum or sing a bit of the tune: the chorus works best."
            phase == Phase.LISTEN -> Recognise.listenTitle(round) to Recognise.listenSub(round, elapsed)
            phase == Phase.CHECK -> "Checking your library…" to "This takes a few seconds"
            phase == Phase.PROBLEM -> "Couldn't check" to ""
            else -> "Ready" to "Hold it near the music. It stops by itself as soon as it's sure, often in a few seconds."
        }
        Column(Modifier.fillMaxWidth().semantics(mergeDescendants = true) { liveRegion = LiveRegionMode.Polite }, verticalArrangement = Arrangement.spacedBy(6.dp)) {
            SerifTitle(big, Modifier.fillMaxWidth(), size = 28f, maxLines = 2, align = TextAlign.Center)
            if (small.isNotEmpty()) KitTxt(small, KitStyle.BODY, ipod = 15f, modifier = Modifier.fillMaxWidth(), color = sc.onBgDim, maxLines = 4, align = TextAlign.Center)
        }
        if (phase == Phase.LISTEN || phase == Phase.CHECK) ProgressLine(if (phase == Phase.CHECK) 1f else elapsed / (if (hum) Hum.HUM_MS else Recognise.MAX_LISTEN_MS).toFloat(), "Listening")
        if (phase == Phase.PROBLEM) Note(Glyph.INFO, problem)
        when {
            hum && (phase == Phase.LISTEN || phase == Phase.CHECK) -> SmallButton("Stop", onClose, Modifier.fillMaxWidth(), icon = Glyph.CLOSE)
            hum -> MainButton(if (phase == Phase.PROBLEM) "Try again" else "Hum", onListen, Modifier.fillMaxWidth(), icon = Glyph.NOTE)
            // what you can do while it listens, in words (owner, 7 Dec: "…")
            phase == Phase.LISTEN || phase == Phase.CHECK -> Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                SmallButton("Stop listening", onClose, Modifier.weight(1f), icon = Glyph.CLOSE)
                SmallButton("In the background", onBackground, Modifier.weight(1f), icon = Glyph.WAVE)
            }
            phase == Phase.PROBLEM -> MainButton("Try again", onListen, Modifier.fillMaxWidth(), icon = Glyph.WAVE)
            else -> MainButton("Listen", onListen, Modifier.fillMaxWidth(), icon = Glyph.WAVE)
        }
    }
}

/** L2's stage: a bar per moment of what the mic heard, newest on the right, and the mic meter under them saying whether it hears anything. */
@Composable
private fun WaveStage(levels: List<Float>, live: Boolean) {
    val sc = LocalScheme.current
    val accent = sc.accent
    val hears = Recognise.hears(levels)
    Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(14.dp)) {
        Canvas(Modifier.fillMaxWidth().height(72.dp).semantics { contentDescription = if (!live) "Sound level" else if (hears) "Sound level: the mic hears it" else "Sound level: the mic hears nothing" }) {
            val gap = 3.dp.toPx()
            val w = (size.width - gap * (REC_BARS - 1)) / REC_BARS
            val brush = Brush.verticalGradient(listOf(accent, accent.mix(Kit.ink, .55f)))
            for (i in 0 until REC_BARS) {
                // the newest level at the right edge; before any sound, a low even row
                val v = levels.getOrNull(levels.size - REC_BARS + i) ?: 0f
                val h = size.height * (.06f + .94f * v)
                drawRoundRect(brush, Offset(i * (w + gap), (size.height - h) / 2), Size(w, h), CornerRadius(w / 2))
            }
        }
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            GlyphIcon(Glyph.MIC, Modifier.size(16.dp), sc.onBgDim)
            Label("Mic")
            val now = levels.takeLast(4).maxOrNull() ?: 0f
            Box(Modifier.weight(1f).height(8.dp).clip(RoundedCornerShape(8.dp)).background(Color(0x1AFFFFFF))) {
                Box(Modifier.fillMaxWidth(now.coerceIn(0f, 1f)).height(8.dp).clip(RoundedCornerShape(8.dp))
                    .background(Brush.horizontalGradient(listOf(Color(0xFF7FD68A), accent, Color(0xFFE8574F)))))
            }
            Label(if (!live) "ready" else if (hears) "hears it" else "hears nothing", color = if (live && !hears) Kit.amber else sc.onBgDim)
        }
    }
}

/** The hum side's stage: L2 draws the tune as a glowing line; until humming is matched it is a still picture of one. */
@Composable
private fun HumStage() {
    val accent = LocalScheme.current.accent
    Canvas(Modifier.fillMaxWidth().height(72.dp).semantics { contentDescription = "A hummed tune drawn as a line" }) {
        val guide = PathEffect.dashPathEffect(floatArrayOf(2.dp.toPx(), 6.dp.toPx()))
        for (y in listOf(.23f, .5f, .77f)) drawLine(Color(0x1CFFFFFF), Offset(0f, size.height * y), Offset(size.width, size.height * y), 2.dp.toPx(), pathEffect = guide)
        val pts = listOf(.02f to .73f, .18f to .47f, .32f to .6f, .48f to .27f, .62f to .4f, .77f to .67f, .98f to .3f)
        val p = Path().apply {
            moveTo(size.width * pts[0].first, size.height * pts[0].second)
            for (k in 1 until pts.size) {
                val (x0, y0) = pts[k - 1]; val (x1, y1) = pts[k]
                val mx = (x0 + x1) / 2 * size.width
                cubicTo(mx, size.height * y0, mx, size.height * y1, size.width * x1, size.height * y1)
            }
        }
        drawPath(p, accent.copy(alpha = .25f), style = Stroke(12.dp.toPx(), cap = StrokeCap.Round))
        drawPath(p, accent.copy(alpha = .55f), style = Stroke(4.dp.toPx(), cap = StrokeCap.Round))
    }
}

@Composable
private fun ProgressLine(fraction: Float, what: String) {
    val sc = LocalScheme.current
    Box(Modifier.fillMaxWidth().height(6.dp).clip(RoundedCornerShape(6.dp)).background(Color(0x1FFFFFFF))
        .semantics { contentDescription = what; progressBarRangeInfo = ProgressBarRangeInfo(fraction.coerceIn(0f, 1f), 0f..1f) }) {
        Box(Modifier.fillMaxWidth(fraction.coerceIn(0f, 1f)).height(6.dp).clip(RoundedCornerShape(6.dp)).background(sc.accent))
    }
}

/** A hint on glass with its icon (the mockup's .hint). */
@Composable
private fun Note(icon: Glyph, text: String) {
    Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(Kit.rCard)).background(Color(0x14FFFFFF)).border(1.dp, Kit.glassRim, RoundedCornerShape(Kit.rCard)).padding(14.dp),
        horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
        GlyphIcon(icon, Modifier.size(22.dp), LocalScheme.current.onBgDim)
        Small(text, Modifier.weight(1f), maxLines = 8)
    }
}

// ---- R3: the answer --------------------------------------------------------------------------------------------

@Composable
private fun RecogniseResult(r: Recognise.Reply, clipStart: Long, onAgain: () -> Unit, onClose: (played: Boolean) -> Unit) {
    val app = LocalApp.current
    // the server's path is the library's key; a song the phone's library spells differently is found by its title and artist
    val byPath = remember(r) { app.library.byPath() }
    fun track(h: Recognise.Hit): Track? = byPath[h.path] ?: h.title.takeIf { it.isNotBlank() }?.let { app.library.findSong(it, h.artist)
        ?: com.ipodemu.library.HeardMatch.best(it, h.artist, app.library.tracks) }
    val view = remember(r) { Recognise.view(r) { track(it) != null } }
    // the time since the clip began, ticking, so "Carry on from" is where the song is in the room now
    val now by seenEvery(1000L) { SystemClock.elapsedRealtime() }
    fun carryOn(h: Recognise.Hit, t: Track) {
        val at = Recognise.carryOnMs(h.atSec, SystemClock.elapsedRealtime() - clipStart, t.durationMs)
        app.player.carriedOn = t.path to at
        android.util.Log.i("FLACie", "recognise: carry on with ${t.title} from $at ms")
        app.player.playFrom(listOf(t), 0, at)
        app.ui.requestNowPlaying(); onClose(true)
    }
    val found = r.found?.let { h -> track(h)?.let { h to it } }
    // found: it plays straight away, from where it is in the room; not in the library: fetched and played the moment it lands, no asking and no
    // Search (owner, 14 Dec: "…")
    LaunchedEffect(r) {
        if (view == Recognise.View.FOUND && found != null) carryOn(found.first, found.second)
        // nothing at all: it just closes, with a word on why (owner, 15 Dec, 1q3: "…")
        else if (view == Recognise.View.NOT_FOUND && r.found?.title.isNullOrBlank()) { app.ui.say("No song found: not one of yours, or too quiet to hear."); onClose(false) }
        else if (view == Recognise.View.NOT_FOUND) r.found?.takeIf { it.title.isNotBlank() }?.let { h ->
            app.library.requestDownload(h.artist, h.title, "", 0L) { t -> app.player.play(listOf(t), 0); app.ui.requestNowPlaying() }
            onClose(false)
        }
    }
    val guesses = remember(r) { r.guesses.mapNotNull { h -> track(h)?.let { h to it } } }
    val art = when (view) { Recognise.View.FOUND -> found?.second?.artKey; Recognise.View.GUESSES -> guesses.firstOrNull()?.second?.artKey; else -> null }
    CoverGround(art, { onClose(false) }) {
        Column(Modifier.fillMaxWidth()) {
            val top = when (view) {
                Recognise.View.FOUND -> Recognise.foundLine(r.found?.sure ?: 0)
                Recognise.View.GUESSES -> "Not sure which"
                Recognise.View.LEARNING -> "Getting ready"
                Recognise.View.NOT_FOUND -> "Not found"
            }
            Row(Modifier.fillMaxWidth().padding(horizontal = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                IconAction(Glyph.BACK, "Listen again", onAgain)
                Label(top, Modifier.weight(1f), maxLines = 2, align = TextAlign.Center, color = LocalScheme.current.onBg.copy(alpha = .8f))
                IconAction(Glyph.CLOSE, "Close", { onClose(false) })
            }
            Column(Modifier.fillMaxWidth().weight(1f, fill = false).verticalScroll(rememberScrollState()).padding(horizontal = 20.dp, vertical = 8.dp),
                verticalArrangement = Arrangement.spacedBy(16.dp)) {
                when (view) {
                    Recognise.View.FOUND -> found?.let { (h, t) -> Found(h, t, now - clipStart, { carryOn(h, t) }, onClose) }
                    Recognise.View.GUESSES -> Guesses(guesses.map { it.first.sure to it.second }, { i -> carryOn(guesses[i].first, guesses[i].second) }, onAgain)
                    Recognise.View.LEARNING -> Learning(r, onAgain)
                    Recognise.View.NOT_FOUND -> NotInLibrary(r.found, onAgain) { query ->
                        app.ui.searchQuery = query
                        app.ui.openRequest = com.ipodemu.UiState.OPEN_SEARCH
                        onClose(false)
                    }
                }
            }
        }
    }
}

/** R3, found: the huge cover, the serif title, when it was heard, Carry on as the main button, and the other versions you have. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun Found(h: Recognise.Hit, t: Track, sinceClipMs: Long, onCarryOn: () -> Unit, onClose: (Boolean) -> Unit) {
    val app = LocalApp.current
    val sc = LocalScheme.current
    var note by remember { mutableStateOf<String?>(null) }
    BoxWithConstraints(Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) {
        val side: Dp = minOf(maxWidth - 24.dp, 320.dp)
        ArtImage(t.artKey, Modifier.size(side).coverShadow(14.dp, 20.dp).semantics { contentDescription = "Cover of ${t.title}" }, corner = 14.dp, full = true)
    }
    Column(Modifier.fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(4.dp)) {
        SerifTitle(t.title, Modifier.semantics { heading() }, size = 34f, maxLines = 3, align = TextAlign.Center)
        Body(t.artist, color = sc.onBgDim, maxLines = 2, align = TextAlign.Center)
    }
    FlowRow(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.CenterHorizontally), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        RecChip("Heard at ${Recognise.clock(h.atSec)}")
    }
    val from = Recognise.clock(Recognise.carryOnMs(h.atSec, sinceClipMs, t.durationMs) / 1000.0)
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
        IconMain(Glyph.QUEUE, "Add to queue", Kit.glassFill, sc.onBg, { app.player.addToQueue(t); note = "Added to the queue" }, Modifier.width(kitSizes().main))
        MainButton("Carry on from $from", onCarryOn, Modifier.weight(1f), icon = Glyph.REFRESH)
        IconMain(Glyph.PLAY, "Play from the start", Kit.glassFill, sc.onBg, {
            app.player.play(listOf(t), 0, null, from = "recognise"); app.ui.requestNowPlaying(); onClose(true)
        }, Modifier.width(kitSizes().main))
    }
    note?.let { Small(it, Modifier.fillMaxWidth().semantics { liveRegion = LiveRegionMode.Polite }, align = TextAlign.Center) }
    OtherVersions(t, onClose)
}

/** The library's other recordings of the same song (the remix and the original: the same songKey that Search groups by), a tap plays one. */
@Composable
private fun OtherVersions(t: Track, onClose: (Boolean) -> Unit) {
    val app = LocalApp.current
    val versions by produceState(emptyList<Track>(), t.path) {
        value = withContext(Dispatchers.Default) {
            val key = t.songKey
            app.library.songs().filter { it.path != t.path && it.songKey == key }.distinctBy { it.title.lowercase() + "|" + it.album.lowercase() }.take(12)
        }
    }
    if (versions.isEmpty()) return
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Label("Other versions you have")
        Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            for (v in versions) Column(
                Modifier.lively().width(112.dp).clip(RoundedCornerShape(12.dp)).semantics(mergeDescendants = true) { role = Role.Button; contentDescription = "Play ${v.title}, ${v.album}" }
                    .clickable { app.player.play(listOf(v), 0, null, from = "recognise"); app.ui.requestNowPlaying(); onClose(true) }.padding(bottom = 4.dp),
                verticalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                ArtImage(v.artKey, Modifier.size(112.dp), thumb = true, corner = 10.dp)
                Small(v.title, color = LocalScheme.current.onBg, maxLines = 2)
                if (v.album.isNotBlank()) Label(v.album, maxLines = 1)
            }
        }
    }
}

/** R3, not sure: the best three from the library with how sure each is (owner, 6 Dec: "…"; the same layout as humming will use). A tap plays it from where the room is. */
@Composable
private fun HumResult(hits: List<Hum.Hit>, why: String?, onAgain: () -> Unit, onClose: (played: Boolean) -> Unit) {
    val app = LocalApp.current
    val byPath = remember(hits) { app.library.byPath() }
    val rows = remember(hits) { hits.mapNotNull { h -> (byPath[h.path] ?: h.title.takeIf { it.isNotBlank() }?.let { app.library.findSong(it, h.artist) })?.let { h.sure to it } } }
    CoverGround(rows.firstOrNull()?.second?.artKey, { onClose(false) }) {
        Column(Modifier.fillMaxWidth()) {
            Row(Modifier.fillMaxWidth().padding(horizontal = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                IconAction(Glyph.BACK, "Hum again", onAgain)
                Label("Hum or sing it", Modifier.weight(1f), align = TextAlign.Center, color = LocalScheme.current.onBg.copy(alpha = .8f))
                IconAction(Glyph.CLOSE, "Close", { onClose(false) })
            }
            Column(Modifier.fillMaxWidth().weight(1f, fill = false).verticalScroll(rememberScrollState()).padding(horizontal = 20.dp, vertical = 8.dp),
                verticalArrangement = Arrangement.spacedBy(16.dp)) {
                if (rows.isNotEmpty()) Guesses(rows, { i -> app.player.play(listOf(rows[i].second), 0); app.ui.requestNowPlaying(); onClose(true) }, onAgain,
                    title = "That tune", sub = "The songs in your library whose tune is closest.", again = "Hum again")
                else {
                    SerifTitle("No tune matched", Modifier.semantics { heading() }, size = 38f, maxLines = 2)
                    Body(why ?: "Try a longer bit, or the chorus.", color = LocalScheme.current.onBgDim, maxLines = 4)
                    MainButton("Hum again", onAgain, Modifier.fillMaxWidth(), icon = Glyph.NOTE)
                }
            }
        }
    }
}

@Composable
private fun Guesses(guesses: List<Pair<Int, Track>>, onPick: (Int) -> Unit, onAgain: () -> Unit,
                    title: String = "Best guesses", sub: String = "Not sure which. Is it one of these?", again: String = "Listen again") {
    val sc = LocalScheme.current
    SerifTitle(title, Modifier.semantics { heading() }, size = 38f, maxLines = 2)
    Body(sub, color = sc.onBgDim, maxLines = 2)
    guesses.forEachIndexed { i, g ->
        val (sure, t) = g
        val cover = if (i == 0) 88.dp else 56.dp
        Row(
            Modifier.lively().fillMaxWidth().heightIn(min = 64.dp).clip(RoundedCornerShape(Kit.rCard)).background(if (i == 0) Color(0x1CFFFFFF) else Color(0x0DFFFFFF))
                .semantics(mergeDescendants = true) { role = Role.Button; contentDescription = "Play ${t.title} by ${t.artist}, $sure% sure" }
                .clickable { onPick(i) }.padding(10.dp),
            horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically,
        ) {
            ArtImage(t.artKey, Modifier.size(cover), thumb = i != 0, corner = 10.dp)
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Body(t.title, weight = FontWeight.SemiBold, maxLines = 2)
                Small(t.artist, maxLines = 1)
                Box(Modifier.fillMaxWidth().height(5.dp).clip(RoundedCornerShape(5.dp)).background(Color(0x1FFFFFFF))) {
                    Box(Modifier.fillMaxWidth(sure / 100f).height(5.dp).clip(RoundedCornerShape(5.dp)).background(sc.accent))
                }
            }
            Label("$sure%", color = if (i == 0) sc.accent else sc.onBgDim)
        }
    }
    if (guesses.isNotEmpty()) MainButton("Play the top one", { onPick(0) }, Modifier.fillMaxWidth(), icon = Glyph.PLAY)
    SmallButton(again, onAgain, Modifier.fillMaxWidth(), icon = Glyph.WAVE)
}

/**
 * R3, nothing: big and clear (owner, 6 Dec: "…"): a large banner, then Search.
 * [heard]: a song FLACie Web found that this phone's library doesn't have (yet): named, and Search opens with it typed.
 */
@Composable
private fun NotInLibrary(heard: Recognise.Hit?, onAgain: () -> Unit, onSearch: (String) -> Unit) {
    Column(
        Modifier.fillMaxWidth().padding(top = 24.dp).clip(RoundedCornerShape(24.dp)).background(Color(0x24FFFFFF))
            .border(2.dp, LocalScheme.current.accent, RoundedCornerShape(24.dp)).padding(24.dp)
            .semantics(mergeDescendants = true) { liveRegion = LiveRegionMode.Polite },
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        SerifTitle(heard?.title?.ifBlank { null } ?: "Didn't catch that", Modifier.semantics { heading() }, size = 46f, maxLines = 3, italicWords = 2)
        // named by Shazam (the web's chip, parity list): it is already being fetched (RecogniseListen.fetch), and a notification says when it is here
        if (heard != null && heard.outside && heard.title.isNotBlank()) KitTxt("Named by Shazam", KitStyle.LABEL, ipod = 12f, color = LocalScheme.current.accent)
        Body(if (heard != null && heard.outside && heard.title.isNotBlank()) "By ${heard.artist}." + (if (com.ipodemu.App.of(androidx.compose.ui.platform.LocalContext.current).library.downloadsConfigured()) " It's on its way: a notification says when it's here." else "")
            else if (heard != null && heard.title.isNotBlank()) "By ${heard.artist}."
            else "It was too quiet to hear, or it's a song nobody has named yet.", maxLines = 6)
    }
    // TODO(recognise stage 2, plan §1.2): songs that aren't in the library need an online recogniser (AudD or ACRCloud, once the owner OKs the price);
    //  then the song is downloaded straight away (owner's answer, 6 Dec) and this banner shows its progress and Play. Until then: Search.
    MainButton("Search for it", { onSearch(heard?.let { "${it.title} ${it.artist}".trim() } ?: "") }, Modifier.fillMaxWidth(), icon = Glyph.SEARCH)
    SmallButton("Listen again", onAgain, Modifier.fillMaxWidth(), icon = Glyph.WAVE)
}

/** R3 while FLACie Web still fingerprints the library for the first time (a few hours for ~14,000 songs): how far it has got. */
@Composable
private fun Learning(r: Recognise.Reply, onAgain: () -> Unit) {
    SerifTitle("Still learning your library", Modifier.semantics { heading() }, size = 38f, maxLines = 3)
    Body(if (r.total > 0) "${r.done} of ${r.total} songs so far. It does this once, in the background; songs it has learnt are found already."
        else "It does this once, in the background. Try again in a while.", color = LocalScheme.current.onBgDim, maxLines = 5)
    if (r.total > 0) ProgressLine(r.done / r.total.toFloat(), Recognise.learning(r.done, r.total))
    MainButton("Listen again", onAgain, Modifier.fillMaxWidth(), icon = Glyph.WAVE)
}

/** A tag on glass. (No lit one for songs that are files here: one catalog, 4l0.) */
@Composable
private fun RecChip(text: String) {
    val sc = LocalScheme.current
    Row(Modifier.heightIn(min = 32.dp).clip(RoundedCornerShape(50)).background(Color(0x1FFFFFFF)).padding(horizontal = 12.dp, vertical = 6.dp),
        horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
        Small(text, color = sc.onBg, weight = FontWeight.SemiBold)
    }
}

/** The wave beside the search box's mic and in the DJ panel: opens "What's this song?". Only with FLACie Web (it does the matching). */
@Composable
fun RecogniseButton(tint: Color = LocalScheme.current.onBg, size: Dp = 48.dp) {
    val app = LocalApp.current
    if (!RecogniseWeb.available(app.prefs)) return
    Box(Modifier.helpSpot("listen")) { IconAction(Glyph.WAVE, "What's this song?", { app.ui.recogniseOpen = true }, tint = tint, size = size, iconScale = .46f) }
}
