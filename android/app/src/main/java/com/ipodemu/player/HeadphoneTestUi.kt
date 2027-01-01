package com.ipodemu.player

import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.EnterTransition
import androidx.compose.animation.ExitTransition
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.relocation.BringIntoViewRequester
import androidx.compose.foundation.relocation.bringIntoViewRequester
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableDoubleStateOf
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.graphics.vector.PathParser
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.ProgressBarRangeInfo
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.progressBarRangeInfo
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.setProgress
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.drawText
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import com.ipodemu.playback.ToneEngine
import com.ipodemu.playback.ToneEngine.Chan
import com.ipodemu.playback.ToneEngine.Mode
import com.ipodemu.playback.ToneEngine.Wave
import com.ipodemu.playback.ToneSpectrum
import com.ipodemu.player.AudioChecks.Check
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.roundToInt
import kotlinx.coroutines.delay

/** A plain drag slider (0..1): this app does not pull in a Material slider. */
@Composable
private fun TestSlider(label: String, value: Float, onChange: (Float) -> Unit, modifier: Modifier = Modifier) {
    val sc = LocalScheme.current
    var width by remember { mutableFloatStateOf(1f) }
    Box(
        modifier.fillMaxWidth().height(48.dp)
            .semantics { contentDescription = label; progressBarRangeInfo = ProgressBarRangeInfo(value, 0f..1f); setProgress { onChange(it.coerceIn(0f, 1f)); true } }
            .pointerInput(Unit) { detectTapGestures { o -> onChange((o.x / width).coerceIn(0f, 1f)) } }
            .pointerInput(Unit) { detectDragGestures { change, _ -> change.consume(); onChange((change.position.x / width).coerceIn(0f, 1f)) } },
        contentAlignment = Alignment.CenterStart,
    ) {
        Canvas(Modifier.fillMaxWidth().height(48.dp)) {
            width = size.width
            val y = size.height / 2
            drawLine(Color(0x33FFFFFF), Offset(0f, y), Offset(size.width, y), strokeWidth = 6.dp.toPx())
            drawLine(sc.accent, Offset(0f, y), Offset(size.width * value, y), strokeWidth = 6.dp.toPx())
            drawCircle(Color.White, 12.dp.toPx(), Offset((size.width * value).coerceIn(12.dp.toPx(), size.width - 12.dp.toPx()), y))
        }
    }
}

private val GROUPS = listOf("lr" to "Left / right", "tone" to "Tone generator", "bass" to "Bass", "treble" to "Treble & clarity", "space" to "3D & phase", "tunes" to "Test tunes", "speakers" to "Speakers", "amp" to "Amp tips")

/** The Audio test's foot (level and Stop) and the DJ helper's button share a corner: the button stands above the foot, and is away while a test talks to you. */
object AudioFoot {
    var lift by mutableStateOf(0.dp)
    var busy by mutableStateOf(false)
}

/** What the four checks found: kept while the app stays open, as the web's. */
private val report = mutableStateMapOf<Check, AudioChecks.Found>()

// the web page's own drawings (24 x 24, line 1.8)
private const val EARS = "M4 14v-2a8 8 0 0 1 16 0v2M4.5 14h1a1.5 1.5 0 0 1 1.5 1.5v3a1.5 1.5 0 0 1-1.5 1.5h-1a1.5 1.5 0 0 1-1.5-1.5v-3a1.5 1.5 0 0 1 1.5-1.5zM18.5 14h1a1.5 1.5 0 0 1 1.5 1.5v3a1.5 1.5 0 0 1-1.5 1.5h-1a1.5 1.5 0 0 1-1.5-1.5v-3a1.5 1.5 0 0 1 1.5-1.5z"
private const val CENTRE = "M9 12a3 3 0 1 0 6 0a3 3 0 1 0-6 0M3.5 12a8.5 8.5 0 1 0 17 0a8.5 8.5 0 1 0-17 0"
private const val LOW_WAVE = "M3 12c3-9 6-9 9 0s6 9 9 0"
private const val HIGH_WAVE = "M3 12c1-6 2-6 3 0s2 6 3 0 2-6 3 0 2 6 3 0 2-6 3 0 2 6 3 0"
private const val GO = "M9 5l7 7-7 7"
private const val TICK = "M5 12.5l4.5 4.5L19 7.5"
private const val WARN = "M12 4l9 16H3zM12 10v4M12 17v.2"
private const val UNFOLD = "M6 9l6 6 6-6"
private const val QUIET = "M4 10v4h3l5 4V6L7 10z"
private const val LOUD = "M4 10v4h3l5 4V6L7 10zM15.5 9a4 4 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11"

@Composable
private fun LineIcon(d: String, tint: Color, modifier: Modifier = Modifier) {
    val path = remember(d) { PathParser().parsePathString(d).toPath() }
    Canvas(modifier.size(24.dp)) { scale(size.width / 24f, Offset.Zero) { drawPath(path, tint, style = Stroke(1.8f, cap = StrokeCap.Round, join = StrokeJoin.Round)) } }
}

/** The live spectrum of the sound playing, with a white line at the tone. */
@Composable
private fun Spectrum(engine: ToneEngine, accent: Color, modifier: Modifier) {
    val measure = rememberTextMeasurer(); val small = KitText.label(Color(0x77FFFFFF))
    Canvas(modifier.semantics { contentDescription = "Live spectrum of the test sound" }) {
        for ((hz, name) in listOf(50.0 to "50", 200.0 to "200", 1000.0 to "1k", 5000.0 to "5k", 20000.0 to "20k")) {
            val x = ToneSpectrum.xOf(hz) * size.width
            drawLine(Color(0x18FFFFFF), Offset(x, 0f), Offset(x, size.height), 1f)
            drawText(measure, name, Offset(x + 3.dp.toPx(), size.height - 16.dp.toPx()), small)
        }
        val b = engine.bars; if (b.isEmpty()) return@Canvas
        val line = Path().apply { b.forEachIndexed { i, v -> val x = size.width * i / (b.size - 1); val y = size.height - v * (size.height - 6.dp.toPx()); if (i == 0) moveTo(x, y) else lineTo(x, y) } }
        drawPath(Path().apply { addPath(line); lineTo(size.width, size.height); lineTo(0f, size.height); close() }, accent.copy(alpha = .33f))
        drawPath(line, accent, style = Stroke(1.5.dp.toPx()))
        val hz = engine.nowHz; if (hz > 0) { val x = ToneSpectrum.xOf(hz) * size.width; drawLine(Color.White, Offset(x, 0f), Offset(x, size.height), 2.dp.toPx()) }
    }
}

/** Five bars that breathe while a check's sound plays. */
@Composable
private fun SoundBars(accent: Color) {
    val t = if (Tweaks.motion) rememberInfiniteTransition(label = "bars").animateFloat(0f, 1f, infiniteRepeatable(tween(2000, easing = LinearEasing)), label = "bars") else null
    Canvas(Modifier.fillMaxWidth().height(130.dp)) {
        val w = 9.dp.toPx(); val gap = 9.dp.toPx(); val left = (size.width - 5 * w - 4 * gap) / 2
        for ((i, late) in floatArrayOf(0f, .2f, .4f, .1f, .3f).withIndex()) {
            val k = if (t == null) .5f else .5f - .5f * cos(2 * PI * (t.value + late)).toFloat()
            val h = 26.dp.toPx() * (1f + 2f * k)
            drawRoundRect(accent, Offset(left + i * (w + gap), (size.height - h) / 2), Size(w, h), CornerRadius(w / 2))
        }
    }
}

/**
 * The Audio test (3u0, pick D; the web's Headphones.razor): the page is a report of four checks, asked one question at a time in the sheet that rises
 * from behind the foot; the answer stays on its line. Every single test is in "All tests" under it. The level and Stop stay at the foot.
 */
@OptIn(ExperimentalLayoutApi::class, ExperimentalFoundationApi::class)
@Composable
fun HeadphoneTestScreen() {
    val app = LocalApp.current
    val ui = app.ui
    val sc = LocalScheme.current
    val modern = LocalStyle.current.modern
    val ink = if (modern) sc.onBg else Color.White; val dim = if (modern) sc.onBgDim else Color(0xB3FFFFFF)
    val onAccent = Color(DesignColour.readableOn(sc.accent.toArgb()))
    val tick = rememberTick()
    val engine = remember { ToneEngine() }
    var level by remember { mutableFloatStateOf(0.12f) }
    var chan by remember { mutableStateOf(Chan.LR) }
    var wave by remember { mutableStateOf(Wave.SINE) }
    var pos by remember { mutableFloatStateOf(ToneEngine.posOf(1000.0)) }
    var open by rememberSaveable { mutableStateOf("") }
    var active by remember { mutableStateOf("") }
    val hz = ToneEngine.hzOf(pos)
    // the check being asked, and its answers so far (the two sides are asked one after the other)
    var checking by remember { mutableStateOf<Check?>(null) }
    var said by remember { mutableStateOf(emptyList<String>()) }
    var heard by remember { mutableDoubleStateOf(0.0) }

    engine.level = level
    engine.status   // read here, so a test that ends by itself is seen
    val running = engine.playing
    val single = active != "" && running && checking == null

    fun play(id: String, mode: Mode) { app.player.pause(); active = id; engine.start(mode) }
    fun toggle(id: String, mode: Mode) { if (active == id && engine.playing) { engine.stop(); active = "" } else play(id, mode) }
    fun setHz(f: Double) { pos = ToneEngine.posOf(f); if (active == "tone" && engine.playing) engine.retune(ToneEngine.hzOf(pos)) }
    fun stopAll() { engine.stop(); active = ""; checking = null; said = emptyList() }
    fun found(c: Check, f: AudioChecks.Found) { report[c] = f; stopAll() }
    fun answer(a: String) { val c = checking ?: return; val now = said + a; val f = AudioChecks.hear(c, now, heard); if (f != null) found(c, f) else said = now }

    // the music carries on while the page is open and pauses when a test starts (30 Nov); the tones stop when this screen goes or the app is left
    val life = androidx.compose.ui.platform.LocalLifecycleOwner.current.lifecycle
    DisposableEffect(life) {
        val away = androidx.lifecycle.LifecycleEventObserver { _, e -> if (e == androidx.lifecycle.Lifecycle.Event.ON_STOP) stopAll() }
        life.addObserver(away); onDispose { life.removeObserver(away); engine.stop(); AudioFoot.lift = 0.dp; AudioFoot.busy = false }
    }
    LaunchedEffect(checking, said.size) {
        val c = checking ?: return@LaunchedEffect
        val steps = AudioChecks.climb(c)
        play("", Mode.Tone(steps?.first() ?: if (c == Check.SIDES) 440.0 else 330.0, Wave.SINE, if (c != Check.SIDES) Chan.LR else if (said.isEmpty()) Chan.L else Chan.R))
        if (steps != null) { for (f in steps) { heard = f; engine.retune(f); delay(AudioChecks.STEP_MS) }; found(c, AudioChecks.ranOut(c)) }
    }
    SideEffect { AudioFoot.busy = checking != null || single }
    BackHandler { stopAll(); ui.headphonesOpen = false }

    /** One test: a round play button (a square while it plays), what it is, and what to listen for. */
    @Composable fun Test(id: String, title: String, listen: String, mode: Mode) {
        val on = active == id && running
        val here = remember { BringIntoViewRequester() }
        LaunchedEffect(on) { if (on) { delay(80); here.bringIntoView() } }   // the row just started never hides behind the taller foot
        Row(
            Modifier.bringIntoViewRequester(here).lively().fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(if (on) sc.accent.copy(alpha = 0.16f) else Color.Transparent)
                .semantics(mergeDescendants = true) { role = Role.Button; stateDescription = if (on) "Playing" else "" }.clickable { toggle(id, mode) }.padding(horizontal = 8.dp, vertical = 12.dp),
            horizontalArrangement = Arrangement.spacedBy(16.dp), verticalAlignment = Alignment.CenterVertically,
        ) {
            Box(Modifier.size(46.dp).clip(CircleShape).background(if (on) sc.accent else Color(0x22FFFFFF)), contentAlignment = Alignment.Center) {
                if (on) Box(Modifier.size(16.dp).clip(RoundedCornerShape(2.dp)).background(onAccent)) else GlyphIcon(Glyph.PLAY, Modifier.size(20.dp), ink)
            }
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                KitTxt(title, KitStyle.BODY, ipod = 16f, color = ink, weight = FontWeight.SemiBold, maxLines = 2)
                KitTxt(listen, KitStyle.SMALL, ipod = 13f, color = dim, maxLines = 5)
            }
        }
    }
    @Composable fun Tests(content: @Composable ColumnScope.() -> Unit) = Column(Modifier.fillMaxWidth().padding(bottom = 14.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) { content() }
    @Composable fun Hint(t: String) = KitTxt(t, KitStyle.SMALL, ipod = 13f, modifier = Modifier.padding(horizontal = 4.dp, vertical = 4.dp), color = dim, maxLines = 8)
    @Composable fun Group(id: String) {
        when (id) {
            "lr" -> Tests {
                Hint("Checks each side on its own. Each should be clear, equally loud, and silent in the other ear. If it comes from the wrong side, the cable or channel setting is swapped.")
                Test("L", "Left ear only", "A steady tone in the left ear, nothing in the right.", Mode.Tone(1000.0, Wave.SINE, Chan.L))
                Test("R", "Right ear only", "A steady tone in the right ear, nothing in the left.", Mode.Tone(1000.0, Wave.SINE, Chan.R))
                Test("LR", "Both ears", "The tone should sit in the middle of your head, not to one side.", Mode.Tone(1000.0, Wave.SINE, Chan.LR))
                Test("alt", "Alternate left / right", "Jumps between ears every second at the same loudness: a quick way to hear a volume imbalance.", Mode.Alternate)
            }
            "tone" -> Tests {
                Hint("One steady tone you control. Move the slider while it plays. 1 Hz to 44 kHz, spread evenly by pitch.")
                KitTxt(if (hz >= 1000) "%.2f kHz".format(hz / 1000).replace(Regex("\\.?0+ kHz"), " kHz") else if (hz < 100) "%.1f Hz".format(hz).replace(".0 Hz", " Hz") else "${hz.roundToInt()} Hz", KitStyle.TITLE, ipod = 36f, modifier = Modifier.padding(horizontal = 4.dp), color = ink, weight = FontWeight.Bold)
                KitTxt(ToneEngine.zoneOf(hz), KitStyle.SMALL, ipod = 13f, modifier = Modifier.padding(horizontal = 4.dp), color = dim, maxLines = 3)
                TestSlider("Frequency, 1 Hz to 44 kHz", pos, { pos = it; if (active == "tone" && engine.playing) engine.retune(ToneEngine.hzOf(it)) })
                Row(Modifier.fillMaxWidth().padding(horizontal = 4.dp), horizontalArrangement = Arrangement.SpaceBetween) {
                    for (l in listOf("1 Hz", "20", "100", "1 k", "10 k", "44 kHz")) KitTxt(l, KitStyle.SMALL, ipod = 11f, color = dim)
                }
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    GlossPill("−1 Hz", { setHz(hz - 1) }, height = 36.dp); GlossPill("+1 Hz", { setHz(hz + 1) }, height = 36.dp)
                    GlossPill("½× lower", { setHz(hz / 2) }, height = 36.dp); GlossPill("2× higher", { setHz(hz * 2) }, height = 36.dp)
                }
                KitTxt("Jump to (Hz)", KitStyle.SMALL, ipod = 12f, modifier = Modifier.padding(horizontal = 4.dp, vertical = 2.dp), color = dim)
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    for ((label, f) in listOf("5" to 5.0, "20" to 20.0, "40" to 40.0, "100" to 100.0, "440" to 440.0, "1k" to 1000.0, "4k" to 4000.0, "8k" to 8000.0, "12k" to 12000.0, "16k" to 16000.0, "20k" to 20000.0, "30k" to 30000.0))
                        GlossPill(label, { setHz(f) }, height = 36.dp)
                }
                KitTxt("Ear and shape", KitStyle.SMALL, ipod = 12f, modifier = Modifier.padding(horizontal = 4.dp, vertical = 2.dp), color = dim)
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    for ((label, c) in listOf("Left" to Chan.L, "Both" to Chan.LR, "Right" to Chan.R)) DesignChip(label, chan == c, { chan = c; if (active == "tone" && engine.playing) play("tone", Mode.Tone(hz, wave, chan)) })
                    for ((label, w) in listOf("Sine (pure)" to Wave.SINE, "Triangle" to Wave.TRIANGLE, "Square (harsh)" to Wave.SQUARE, "Saw (buzzy)" to Wave.SAW)) DesignChip(label, wave == w, { wave = w; if (active == "tone" && engine.playing) play("tone", Mode.Tone(hz, wave, chan)) })
                }
                Test("tone", "Play this tone", "Plays the frequency above until you stop it.", Mode.Tone(hz, wave, chan))
                Test("sweep", "Full sweep, 20 Hz → 20 kHz (30 s)", "Glides up through everything you can hear. Note where it appears, where it gets quiet, and where it vanishes. Listen for buzzing or dips.", Mode.Sweep(20.0, 20000.0, 30.0, chan))
                Test("sweepd", "Deep bass sweep, 1 → 100 Hz (25 s)", "Starts below hearing. You will feel it before you hear it; note where the tone first becomes audible.", Mode.Sweep(1.0, 100.0, 25.0, chan))
                Test("sweept", "Treble sweep, 2 kHz → 44 kHz (22 s)", "Note where it stops being audible (for most adults somewhere 14–20 kHz). The rest is above hearing and only shows what your device can output.", Mode.Sweep(2000.0, 44000.0, 22.0, chan))
            }
            "bass" -> Tests {
                Hint("How low and how clean the bass goes. A good pair plays 40 Hz clearly and 30 Hz faintly, steady and not rattling. Below 20 Hz is mostly felt, if at all.")
                Test("bsteps", "Bass steps, 5 → 125 Hz", "Twelve notes, two seconds each, climbing. The screen shows each one. Note the lowest one you hear.", Mode.Steps(listOf(5.0, 10.0, 15.0, 20.0, 25.0, 31.0, 40.0, 50.0, 63.0, 80.0, 100.0, 125.0), Chan.LR))
                Test("kick", "Kick drum loop", "Should thump deep, then stop cleanly. Boomy or lingering means loose bass; a thin click with no weight means weak bass.", Mode.Kick)
                Test("bsweep", "Bass sweep, 1 → 200 Hz (30 s)", "Watch the Hz on screen and note where it first becomes audible and whether the volume stays even or has dips and bumps.", Mode.Sweep(1.0, 200.0, 30.0, Chan.LR))
                Test("pink", "Pink noise", "Balanced across the range. It should sound smooth, like steady rain, with no part sticking out.", Mode.Noise(true, Chan.LR))
            }
            "treble" -> Tests {
                Hint("Top-end detail. Crisp and clean is good, dull means rolled-off treble, and painful or splashy means a harsh peak.")
                Test("tsteps", "Treble steps, 4 → 22 kHz", "Ten notes, two seconds each. The last ones are very high: note the highest you hear.", Mode.Steps(listOf(4000.0, 6000.0, 8000.0, 10000.0, 12000.0, 14000.0, 16000.0, 18000.0, 20000.0, 22000.0), Chan.LR))
                Test("clicks", "Clicks", "Each should be one crisp tick. Ringing or a smeared tail means poor transient response.", Mode.Clicks)
                Test("hat", "Hi-hat", "A short tick and a longer open hat, each with a clear edge, not a hiss.", Mode.HiHat)
                Test("sss", "“sss” sibilance", "Bright and clear is good. Piercing or painful means a harsh peak around 6–9 kHz.", Mode.Sibilance)
                Test("c4", "Two close tones (4 Hz apart)", "1000 Hz and 1004 Hz together: a slow wobble, four beats a second.", Mode.Close(4.0))
                Test("c12", "Two close tones (12 Hz apart)", "A faster flutter. If it is smooth in both, the tones are being kept apart cleanly.", Mode.Close(12.0))
                Test("white", "White noise", "Bright hiss. Gives a quick feel for how much high-frequency energy there is.", Mode.Noise(false, Chan.LR))
            }
            "space" -> Tests {
                Hint("With headphones on, a sound should move around you, not just between your ears. Front and behind are the hardest to tell apart and depend a lot on your own ears.")
                Box(Modifier.size(150.dp).align(Alignment.CenterHorizontally), contentAlignment = Alignment.Center) {
                    val spot = engine.spot
                    Canvas(Modifier.fillMaxSize()) {
                        val c = Offset(size.width / 2, size.height / 2); val r = size.width * 0.37f
                        drawCircle(Color(0x22FFFFFF), r, c, style = Stroke(1.dp.toPx())); drawCircle(Color(0x33FFFFFF), size.width * 0.13f, c)
                        if (spot != null) drawCircle(sc.accent, 7.dp.toPx(), Offset(c.x + spot.first * r, c.y - spot.second * r))
                    }
                    KitTxt("front", KitStyle.SMALL, ipod = 11f, modifier = Modifier.align(Alignment.TopCenter), color = Color(0x88FFFFFF))
                    KitTxt("behind", KitStyle.SMALL, ipod = 11f, modifier = Modifier.align(Alignment.BottomCenter), color = Color(0x88FFFFFF))
                }
                Test("circle", "Circle around me", "Goes round your head clockwise from the front. The dot shows where.", Mode.Spin("circle", 10.0))
                Test("lr", "Left ↔ right in front", "Sweeps across the front. It should stay out in front, not drop inside your head.", Mode.Spin("lr", 6.0))
                Test("fb", "Front ↔ back", "From in front, over the top, to behind you and back.", Mode.Spin("fb", 8.0))
                Test("ud", "Low ↔ high", "Rises and falls in front of you. The hardest one; many people only hear it get brighter.", Mode.Spin("ud", 8.0))
                Test("pin", "Phase: in phase", "Same noise in both ears. It should sit in the centre of your head.", Mode.Phase(true))
                Test("pout", "Phase: out of phase", "One ear flipped. It should sound wide and hollow, outside the centre. If both sound the same, check the wiring or any “mono” setting.", Mode.Phase(false))
            }
            "tunes" -> Tests {
                Hint("Short pieces made here, to hear how your headphones or speakers handle music rather than single tones.")
                Test("groove", "Bass groove", "A kick, a bass line and hi-hats. The kick should punch, the bass stay clear under it.", Mode.Groove)
                Test("chime", "Clarity chime", "Bells from middle to very high. Each should ring clean and separate, without hiss.", Mode.Chime)
                Test("pan", "Stereo sweep", "A note gliding left to right and back. It should move smoothly through the middle.", Mode.Pan)
            }
            "speakers" -> Tests {
                Hint("For speakers and a subwoofer: how low they go, whether they are wired the right way round, and where the middle is.")
                Test("subpulse", "Sub pulses (35 Hz)", "A subwoofer should push air steadily; nothing should rattle.", Mode.SubPulse)
                Test("polarity", "Wiring check (polarity)", "Swaps every 3 seconds. In phase sounds fuller than out of phase; if it is the other way round, one speaker is wired backwards.", Mode.Polarity)
                Test("centre", "Centre image", "Should seem to come from straight between the speakers.", Mode.Centre)
            }
            else -> Tests {
                KitTxt("Using an amp with 250 Ω headphones", KitStyle.BODY, ipod = 18f, modifier = Modifier.padding(4.dp), color = ink, weight = FontWeight.Bold)
                Hint("High-impedance headphones (250 Ω, like the DT 990 Pro) need more voltage than a phone or laptop gives, so they sound quiet and thin without an amp.")
                Hint("1. Set the amp's gain low, play “Both ears” under Left / right, and raise the amp until the test level here is comfortable, at about the loudness you like for music.")
                Hint("2. Leave the amp there and use the volume in the app from now on.")
                Hint("3. Run the bass steps and treble steps before and after the amp to hear what it changed.")
                Hint("4. Tones below 20 Hz are kept quieter on purpose: they move the driver a long way, so do not turn them up loud.")
            }
        }
    }

    /** A line of the report: what it asks, then what was found. */
    @Composable fun Line(c: Check, icon: String) {
        val f = report[c]
        Row(
            Modifier.lively().fillMaxWidth().heightIn(min = 84.dp).clip(RoundedCornerShape(20.dp)).background(Kit.glassFill)
                .semantics(mergeDescendants = true) { role = Role.Button; if (f != null) stateDescription = if (f.fine) "Fine" else "Look at this" }
                .clickable(onClick = tick { stopAll(); checking = c }).padding(horizontal = 14.dp, vertical = 12.dp),
            horizontalArrangement = Arrangement.spacedBy(14.dp), verticalAlignment = Alignment.CenterVertically,
        ) {
            LineIcon(icon, sc.accent)
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                KitTxt(c.title, KitStyle.BODY, ipod = 16f, color = ink, weight = FontWeight.SemiBold, maxLines = 2)
                KitTxt(f?.words ?: c.about, KitStyle.SMALL, ipod = 13f, color = dim, maxLines = 4)
            }
            LineIcon(if (f == null) GO else if (f.fine) TICK else WARN, if (f == null) dim else if (f.fine) Kit.green else Kit.amber)
        }
    }

    // ONE APP 1k: a Standard page of the frame (the shared top bar, the tab bar, the mini player); its own header only in the iPod theme's overlay
    val frameNav = LocalPlayerNav.current
    val density = LocalDensity.current
    val short = LocalConfiguration.current.screenHeightDp < 520
    var foot by remember { mutableStateOf(82.dp) }
    FramePage(frameNav, "Audio test") {
    Box(Modifier.fillMaxSize(), contentAlignment = Alignment.TopCenter) {
        Column(Modifier.widthIn(max = 760.dp).fillMaxSize().padding(horizontal = 16.dp)) {
            if (frameNav == null) Row(verticalAlignment = Alignment.CenterVertically) {
                IconAction(Glyph.BACK, "Back", { stopAll(); ui.headphonesOpen = false }, tint = Color.White)
                KitTxt("Audio test", KitStyle.SECTION, ipod = 22f, modifier = Modifier.padding(start = 4.dp), color = Color.White, weight = FontWeight.Bold)
            }
            Column(Modifier.weight(1f).verticalScroll(rememberScrollState()).padding(top = 8.dp)) {
                KitTxt("Four checks, about two minutes together.", KitStyle.BODY, ipod = 15f, modifier = Modifier.padding(bottom = 14.dp), color = dim, maxLines = 2)
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Line(Check.SIDES, EARS); Line(Check.MIDDLE, CENTRE); Line(Check.BASS, LOW_WAVE); Line(Check.TREBLE, HIGH_WAVE)
                }
                KitTxt(AudioChecks.say(report), KitStyle.BODY, ipod = 15f, modifier = Modifier.fillMaxWidth().padding(vertical = 14.dp).semantics { liveRegion = LiveRegionMode.Polite }, color = ink, align = TextAlign.Center, maxLines = 2)
                KitTxt("All tests", KitStyle.SECTION, ipod = 20f, modifier = Modifier.padding(top = 14.dp, bottom = 6.dp).semantics { heading() }, color = ink, weight = FontWeight.Bold)
                for ((i, g) in GROUPS.withIndex()) {
                    val (id, name) = g; val on = open == id
                    if (i > 0) Box(Modifier.fillMaxWidth().height(1.dp).background(Kit.line))
                    val turn by animateFloatAsState(if (on) 180f else 0f, tween(if (Tweaks.motion) KitTokens.MOTION_QUICK_MS else 0), label = "turn")
                    Row(
                        Modifier.lively().fillMaxWidth().heightIn(min = 60.dp).semantics(mergeDescendants = true) { role = Role.Button; stateDescription = if (on) "Open" else "Closed" }
                            .clickable(onClick = tick { open = if (on) "" else id }).padding(horizontal = 4.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        KitTxt(name, KitStyle.BODY, ipod = 16f, modifier = Modifier.weight(1f), color = ink, weight = FontWeight.SemiBold)
                        LineIcon(UNFOLD, dim, Modifier.graphicsLayer { rotationZ = turn })
                    }
                    if (on) Group(id)
                }
                Box(Modifier.height(20.dp))
            }
            Box(Modifier.height(foot))
        }
        // the dimmed page (over the top bar too): a tap beside the sheet ends the check without an answer
        val shade by animateFloatAsState(if (checking != null) 1f else 0f, tween(if (Tweaks.motion) KitTokens.MOTION_OPEN_MS else 0), label = "shade")
        val shaded by remember { androidx.compose.runtime.derivedStateOf { shade > 0f } }   // (the shade itself is read only where it is drawn, 4t4)
        if (shaded) Box(Modifier.fillMaxSize().drawBehind { drawRect(Color.Black.copy(alpha = .6f * shade), Offset(-size.width, -size.height), Size(size.width * 3, size.height * 2)) }
            .then(if (checking != null) Modifier.pointerInput(Unit) { detectTapGestures { stopAll() } } else Modifier))
        if (checking != null) BackHandler { stopAll() }
        Box(Modifier.align(Alignment.BottomCenter).widthIn(max = 776.dp).fillMaxWidth().padding(horizontal = 8.dp), contentAlignment = Alignment.BottomCenter) {
            var last by remember { mutableStateOf(Check.SIDES) }; checking?.let { last = it }
            AnimatedVisibility(
                checking != null,
                enter = if (Tweaks.motion) slideInVertically(tween(KitTokens.MOTION_OPEN_MS, easing = MoveEase)) { with(density) { 60.dp.roundToPx() } } + fadeIn(tween(KitTokens.MOTION_OPEN_MS)) else EnterTransition.None,
                exit = if (Tweaks.motion) fadeOut(tween(KitTokens.MOTION_QUICK_MS)) else ExitTransition.None,
            ) {
                Column(
                    Modifier.fillMaxWidth().clip(RoundedCornerShape(topStart = 26.dp, topEnd = 26.dp)).background(Kit.surface).border(1.dp, Kit.glassRim, RoundedCornerShape(topStart = 26.dp, topEnd = 26.dp))
                        .pointerInput(Unit) { detectTapGestures { } }.padding(start = 16.dp, end = 16.dp, top = 14.dp, bottom = foot + 14.dp).verticalScroll(rememberScrollState()),
                    horizontalAlignment = Alignment.CenterHorizontally,
                ) {
                    if (!short) SoundBars(sc.accent)
                    val m = Modifier.fillMaxWidth().padding(top = 6.dp).semantics { heading(); liveRegion = LiveRegionMode.Polite }
                    if (modern) NoCutText(last.question, m, KitText.title(Kit.ink, TextAlign.Center), 3)
                    else KitTxt(last.question, KitStyle.TITLE, ipod = 26f, modifier = m, color = Kit.ink, align = TextAlign.Center, maxLines = 3)
                    Box(Modifier.heightIn(min = if (short) 28.dp else 52.dp), contentAlignment = Alignment.Center) {
                        if (AudioChecks.climb(last) != null && heard > 0) KitTxt(AudioChecks.hzWords(heard), KitStyle.BODY, ipod = 18f, color = Kit.dim)
                    }
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        for (a in last.answers) Box(
                            Modifier.lively().weight(1f).heightIn(min = if (short) 48.dp else 64.dp).clip(RoundedCornerShape(18.dp)).background(Kit.glassFill).border(1.dp, Kit.glassRim, RoundedCornerShape(18.dp))
                                .semantics { role = Role.Button }.clickable(onClick = tick { answer(a) }), contentAlignment = Alignment.Center,
                        ) { KitTxt(a, KitStyle.BODY, ipod = 16f, color = Kit.ink, weight = FontWeight.SemiBold) }
                    }
                }
            }
            // the foot: the level and Stop, whichever sound is playing; one of "All tests" shows its spectrum and what to listen for here
            Column(Modifier.fillMaxWidth().onSizeChanged { foot = with(density) { it.height.toDp() }; AudioFoot.lift = foot }.padding(start = 8.dp, end = 8.dp, bottom = 14.dp)) {
                Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(22.dp)).background(Kit.surface2).border(1.dp, Kit.glassRim, RoundedCornerShape(22.dp)).pointerInput(Unit) { detectTapGestures { } }.padding(start = 16.dp, end = 10.dp)) {
                    if (single) Column(Modifier.padding(top = 12.dp, end = 6.dp)) {
                        if (!short) Spectrum(engine, sc.accent, Modifier.fillMaxWidth().height(64.dp))
                        KitTxt(engine.status, KitStyle.SMALL, ipod = 13f, modifier = Modifier.padding(top = 8.dp), color = Kit.ink, maxLines = 3)
                    }
                    Row(Modifier.fillMaxWidth().height(if (short) 56.dp else 68.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        LineIcon(QUIET, Kit.dim)
                        Box(Modifier.weight(1f)) { TestSlider("Test level", level, { level = it }) }
                        LineIcon(LOUD, Kit.dim)
                        Box(
                            Modifier.lively().size(48.dp).clip(RoundedCornerShape(15.dp)).background(if (running) sc.accent else Kit.glassFill)
                                .semantics { contentDescription = "Stop"; role = Role.Button }.clickable(onClick = tick { stopAll() }), contentAlignment = Alignment.Center,
                        ) { Box(Modifier.size(12.dp).clip(RoundedCornerShape(2.dp)).background(if (running) onAccent else Kit.dim)) }
                    }
                }
            }
        }
    }
    }
}
