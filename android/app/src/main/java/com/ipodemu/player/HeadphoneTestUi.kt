package com.ipodemu.player

import android.os.Handler
import android.os.Looper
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
import androidx.compose.animation.slideInVertically
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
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
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.graphics.vector.PathParser
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import com.ipodemu.playback.ToneEngine
import com.ipodemu.playback.ToneEngine.Chan
import com.ipodemu.playback.ToneEngine.Mode
import com.ipodemu.playback.ToneEngine.Wave
import kotlin.math.roundToInt

/** A plain drag slider (0..1): this app does not pull in a Material slider. */
@Composable
private fun TestSlider(value: Float, onChange: (Float) -> Unit, modifier: Modifier = Modifier) {
    val sc = LocalScheme.current
    var width by remember { mutableFloatStateOf(1f) }
    Box(
        modifier.fillMaxWidth().height(44.dp)
            .pointerInput(Unit) { detectTapGestures { o -> onChange((o.x / width).coerceIn(0f, 1f)) } }
            .pointerInput(Unit) { detectDragGestures { change, _ -> change.consume(); onChange((change.position.x / width).coerceIn(0f, 1f)) } },
        contentAlignment = Alignment.CenterStart,
    ) {
        Canvas(Modifier.fillMaxWidth().height(44.dp)) {
            width = size.width
            val y = size.height / 2
            drawLine(Color(0x33FFFFFF), Offset(0f, y), Offset(size.width, y), strokeWidth = 6.dp.toPx())
            drawLine(sc.accent, Offset(0f, y), Offset(size.width * value, y), strokeWidth = 6.dp.toPx())
            drawCircle(Color.White, 12.dp.toPx(), Offset((size.width * value).coerceIn(12.dp.toPx(), size.width - 12.dp.toPx()), y))
        }
    }
}

private val GROUPS = listOf("lr" to "Left / right", "tone" to "Tone generator", "bass" to "Bass", "treble" to "Treble & clarity", "space" to "3D & phase", "tunes" to "Test tunes", "speakers" to "Speakers", "amp" to "Amp tips")

// the marks only this page has, the web's own shapes (Headphones.razor)
private const val I_SIDES = "M4 14v-2a8 8 0 0 1 16 0v2M4.5 14h1a1.5 1.5 0 0 1 1.5 1.5v3a1.5 1.5 0 0 1-1.5 1.5h-1A1.5 1.5 0 0 1 3 18.5v-3A1.5 1.5 0 0 1 4.5 14zM18.5 14h1a1.5 1.5 0 0 1 1.5 1.5v3a1.5 1.5 0 0 1-1.5 1.5h-1a1.5 1.5 0 0 1-1.5-1.5v-3a1.5 1.5 0 0 1 1.5-1.5z"
private const val I_MID = "M9 12a3 3 0 1 0 6 0a3 3 0 1 0-6 0M3.5 12a8.5 8.5 0 1 0 17 0a8.5 8.5 0 1 0-17 0"
private const val I_BASS = "M3 12c3-9 6-9 9 0s6 9 9 0"
private const val I_TREBLE = "M3 12c1-6 2-6 3 0s2 6 3 0 2-6 3 0 2 6 3 0 2-6 3 0 2 6 3 0"
private const val I_LOOK = "M12 4l9 16H3zM12 10v4M12 17v.2"

@Composable
private fun LineMark(d: String, tint: Color) {
    val path = remember(d) { PathParser().parsePathString(d).toPath() }
    Canvas(Modifier.size(24.dp)) { scale(size.width / 24f, size.height / 24f, Offset.Zero) { drawPath(path, tint, style = Stroke(1.8f, cap = StrokeCap.Round, join = StrokeJoin.Round)) } }
}

/** The sound playing now, low to high, at the foot while one of "All tests" plays (the web's spectrum). */
@Composable
private fun SoundBars(engine: ToneEngine) {
    val ink = LocalScheme.current.accent
    Canvas(Modifier.fillMaxWidth().height(48.dp)) {
        val b = engine.bars; if (b.isEmpty()) return@Canvas
        val step = size.width / b.size; val w = step * .62f
        for (i in b.indices) { val h = maxOf(2.dp.toPx(), b[i] * size.height); drawRoundRect(ink, Offset(i * step + (step - w) / 2, size.height - h), Size(w, h), CornerRadius(w / 2)) }
    }
}

/** Five bars that breathe while a check plays; still with Animations off. */
@Composable
private fun CheckWave() {
    val ink = LocalScheme.current.accent
    val t = if (Tweaks.motion) rememberInfiniteTransition(label = "wave").animateFloat(0f, 1f, infiniteRepeatable(tween(2000, easing = LinearEasing)), label = "wave") else null
    Canvas(Modifier.fillMaxWidth().height(110.dp)) {
        val w = 9.dp.toPx(); val gap = 9.dp.toPx(); val x0 = (size.width - 5 * w - 4 * gap) / 2
        for (i in 0 until 5) {
            val k = t?.let { (1 - kotlin.math.cos(2 * Math.PI * (it.value + floatArrayOf(0f, .2f, .4f, .1f, .3f)[i]))).toFloat() / 2 } ?: 0f
            val h = 26.dp.toPx() * (1 + 2 * k); drawRoundRect(ink, Offset(x0 + i * (w + gap), (size.height - h) / 2), Size(w, h), CornerRadius(w / 2))
        }
    }
}

/**
 * Audio test (3u0, pick D, 22 Dec), the web's page: the page is the report. Four checks, each line says what it asks and then keeps the answer; every
 * single test is still here, in "All tests" under it; the level and Stop stay at the foot, whichever is playing.
 */
@OptIn(ExperimentalLayoutApi::class, androidx.compose.foundation.ExperimentalFoundationApi::class)
@Composable
fun HeadphoneTestScreen() {
    val app = LocalApp.current
    val ui = app.ui
    val sc = LocalScheme.current
    val engine = remember { ToneEngine() }
    var level by remember { mutableFloatStateOf(0.12f) }
    var chan by remember { mutableStateOf(Chan.LR) }
    var wave by remember { mutableStateOf(Wave.SINE) }
    var pos by remember { mutableFloatStateOf(ToneEngine.posOf(1000.0)) }
    var tab by remember { mutableStateOf("") }   // the open line of "All tests"
    var active by remember { mutableStateOf("") }
    val hz = ToneEngine.hzOf(pos)
    // the check being asked, the answers to it so far, and which asking this is (a sound that ends late can't answer the next question)
    var checking by remember { mutableStateOf<AudioReport.Check?>(null) }
    var said by remember { mutableStateOf(emptyList<String>()) }
    var turn by remember { mutableIntStateOf(0) }
    val main = remember { Handler(Looper.getMainLooper()) }

    // the music carries on while the page is open and pauses when a test starts (owner, 30 Nov: "…");
    // the tones stop when this screen goes
    DisposableEffect(Unit) { onDispose { turn++; engine.stop(); DjSpot.lift = 0.dp; DjSpot.away = false } }
    engine.level = level
    engine.status   // (read, so the page is drawn again when a sound starts, changes or ends)
    val running = engine.playing
    val single = active != "" && running
    SideEffect { DjSpot.away = checking != null || single }
    BackHandler { engine.stop(); ui.headphonesOpen = false }
    BackHandler(checking != null) { turn++; engine.stop(); checking = null }

    fun halt() { turn++; engine.stop(); active = ""; checking = null }
    fun finish(c: AudioReport.Check, f: AudioReport.Found) { halt(); AudioReport.kept = AudioReport.kept + (c to f) }
    fun ask(c: AudioReport.Check, before: List<String>) {
        app.player.pause(); active = ""; checking = c; said = before; val mine = ++turn
        engine.start(AudioReport.sound(c, before)) { main.post { if (turn == mine) AudioReport.end(c)?.let { finish(c, it) } } }
    }
    fun answer(c: AudioReport.Check, word: String) { val now = said + word; val f = AudioReport.hear(c, now, engine.nowHz); if (f == null) ask(c, now) else finish(c, f) }
    fun play(id: String, mode: Mode) { turn++; checking = null; app.player.pause(); active = id; engine.start(mode) }
    fun toggle(id: String, mode: Mode) { if (active == id && engine.playing) { engine.stop(); active = "" } else play(id, mode) }
    fun setHz(f: Double) { pos = ToneEngine.posOf(f); if (active == "tone" && engine.playing) engine.retune(ToneEngine.hzOf(pos)) }

    /** One test: a round play button (a square while it plays), what it is, and what to listen for. */
    @Composable fun Test(id: String, title: String, listen: String, mode: Mode) {
        val on = active == id && running
        val bring = remember { BringIntoViewRequester() }
        LaunchedEffect(on) { if (on) { withFrameNanos { }; withFrameNanos { }; bring.bringIntoView() } }   // the foot just grew: never behind it
        Row(
            Modifier.bringIntoViewRequester(bring).lively().fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(if (on) sc.accent.copy(alpha = 0.16f) else Color.Transparent).clickable { toggle(id, mode) }.padding(horizontal = 8.dp, vertical = 12.dp),
            horizontalArrangement = Arrangement.spacedBy(16.dp), verticalAlignment = Alignment.CenterVertically,
        ) {
            Box(Modifier.size(46.dp).clip(CircleShape).background(if (on) sc.accent else Color(0x22FFFFFF)), contentAlignment = Alignment.Center) {
                if (on) StopMark(sc.onAccent()) else GlyphIcon(Glyph.PLAY, Modifier.size(20.dp), Color.White)
            }
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                KitTxt(title, KitStyle.BODY, ipod = 16f, color = Color.White, weight = FontWeight.SemiBold, maxLines = 2)
                KitTxt(listen, KitStyle.SMALL, ipod = 13f, color = Color(0xB3FFFFFF), maxLines = 5)
            }
        }
    }
    @Composable fun Card(content: @Composable () -> Unit) = Column(Modifier.fillMaxWidth().padding(bottom = 14.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) { content() }
    @Composable fun Hint(t: String) = KitTxt(t, KitStyle.SMALL, ipod = 13f, modifier = Modifier.padding(horizontal = 4.dp, vertical = 4.dp), color = Color(0xB3FFFFFF), maxLines = 8)

    // ONE APP 1k: a Standard page of the frame (the shared top bar, the tab bar, the mini player); its own header only in the iPod theme's overlay
    val frameNav = LocalPlayerNav.current
    FramePage(frameNav, "Audio test") {
    BoxWithConstraints(Modifier.fillMaxSize(), contentAlignment = Alignment.TopCenter) {
        val short = maxHeight < 440.dp
        var foot by remember { mutableIntStateOf(0) }
        val footDp = with(LocalDensity.current) { foot.toDp() }
        // a tool of its own in the list: what to listen for, then its tests
        @Composable fun Group(id: String) {
            when (id) {
                "lr" -> Card {
                    Hint("Checks each side on its own. Each should be clear, equally loud, and silent in the other ear. If it comes from the wrong side, the cable or channel setting is swapped.")
                    Test("L", "Left ear only", "A steady tone in the left ear, nothing in the right.", Mode.Tone(1000.0, Wave.SINE, Chan.L))
                    Test("R", "Right ear only", "A steady tone in the right ear, nothing in the left.", Mode.Tone(1000.0, Wave.SINE, Chan.R))
                    Test("LR", "Both ears", "The tone should sit in the middle of your head, not to one side.", Mode.Tone(1000.0, Wave.SINE, Chan.LR))
                    Test("alt", "Alternate left / right", "Jumps between ears every second at the same loudness: a quick way to hear a volume imbalance.", Mode.Alternate)
                }
                "tone" -> Card {
                    Hint("One steady tone you control. Move the slider while it plays. 1 Hz to 44 kHz, spread evenly by pitch.")
                    KitTxt(AudioReport.fmt(hz), KitStyle.TITLE, ipod = 36f, modifier = Modifier.padding(horizontal = 4.dp), color = Color.White, weight = FontWeight.Bold)
                    KitTxt(ToneEngine.zoneOf(hz), KitStyle.SMALL, ipod = 13f, modifier = Modifier.padding(horizontal = 4.dp), color = Color(0xB3FFFFFF), maxLines = 3)
                    TestSlider(pos, { pos = it; if (active == "tone" && engine.playing) engine.retune(ToneEngine.hzOf(it)) })
                    Row(Modifier.fillMaxWidth().padding(horizontal = 4.dp), horizontalArrangement = Arrangement.SpaceBetween) {
                        for (l in listOf("1 Hz", "20", "100", "1 k", "10 k", "44 kHz")) KitTxt(l, KitStyle.SMALL, ipod = 11f, color = Color(0x99FFFFFF))
                    }
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        GlossPill("−1 Hz", { setHz(hz - 1) }, height = 36.dp); GlossPill("+1 Hz", { setHz(hz + 1) }, height = 36.dp)
                        GlossPill("½× lower", { setHz(hz / 2) }, height = 36.dp); GlossPill("2× higher", { setHz(hz * 2) }, height = 36.dp)
                    }
                    KitTxt("Jump to (Hz)", KitStyle.SMALL, ipod = 12f, modifier = Modifier.padding(horizontal = 4.dp, vertical = 2.dp), color = Color(0x99FFFFFF))
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        for ((label, f) in listOf("5" to 5.0, "20" to 20.0, "40" to 40.0, "100" to 100.0, "440" to 440.0, "1k" to 1000.0, "4k" to 4000.0, "8k" to 8000.0, "12k" to 12000.0, "16k" to 16000.0, "20k" to 20000.0, "30k" to 30000.0))
                            GlossPill(label, { setHz(f) }, height = 36.dp)
                    }
                    KitTxt("Ear and shape", KitStyle.SMALL, ipod = 12f, modifier = Modifier.padding(horizontal = 4.dp, vertical = 2.dp), color = Color(0x99FFFFFF))
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        for ((label, c) in listOf("Left" to Chan.L, "Both" to Chan.LR, "Right" to Chan.R)) GlossPill(label, { chan = c; if (active == "tone" && engine.playing) play("tone", Mode.Tone(hz, wave, chan)) }, primary = chan == c, height = 36.dp)
                        for ((label, w) in listOf("Sine (pure)" to Wave.SINE, "Triangle" to Wave.TRIANGLE, "Square (harsh)" to Wave.SQUARE, "Saw (buzzy)" to Wave.SAW)) GlossPill(label, { wave = w; if (active == "tone" && engine.playing) play("tone", Mode.Tone(hz, wave, chan)) }, primary = wave == w, height = 36.dp)
                    }
                    Test("tone", "Play this tone", "Plays the frequency above until you stop it.", Mode.Tone(hz, wave, chan))
                    Test("sweep", "Full sweep, 20 Hz → 20 kHz (30 s)", "Glides up through everything you can hear. Note where it appears, where it gets quiet, and where it vanishes. Listen for buzzing or dips.", Mode.Sweep(20.0, 20000.0, 30.0, chan))
                    Test("sweepd", "Deep bass sweep, 1 → 100 Hz (25 s)", "Starts below hearing. You will feel it before you hear it; note where the tone first becomes audible.", Mode.Sweep(1.0, 100.0, 25.0, chan))
                    Test("sweept", "Treble sweep, 2 kHz → 44 kHz (22 s)", "Note where it stops being audible (for most adults somewhere 14–20 kHz). The rest is above hearing and only shows what your device can output.", Mode.Sweep(2000.0, 44000.0, 22.0, chan))
                }
                "bass" -> Card {
                    Hint("How low and how clean the bass goes. A good pair plays 40 Hz clearly and 30 Hz faintly, steady and not rattling. Below 20 Hz is mostly felt, if at all.")
                    Test("bsteps", "Bass steps, 5 → 125 Hz", "Twelve notes, two seconds each, climbing. The screen shows each one. Note the lowest one you hear.", Mode.Steps(listOf(5.0, 10.0, 15.0, 20.0, 25.0, 31.0, 40.0, 50.0, 63.0, 80.0, 100.0, 125.0), Chan.LR))
                    Test("kick", "Kick drum loop", "Should thump deep, then stop cleanly. Boomy or lingering means loose bass; a thin click with no weight means weak bass.", Mode.Kick)
                    Test("bsweep", "Bass sweep, 1 → 200 Hz (30 s)", "Watch the Hz on screen and note where it first becomes audible and whether the volume stays even or has dips and bumps.", Mode.Sweep(1.0, 200.0, 30.0, Chan.LR))
                    Test("pink", "Pink noise", "Balanced across the range. It should sound smooth, like steady rain, with no part sticking out.", Mode.Noise(true, Chan.LR))
                }
                "treble" -> Card {
                    Hint("Top-end detail. Crisp and clean is good, dull means rolled-off treble, and painful or splashy means a harsh peak.")
                    Test("tsteps", "Treble steps, 4 → 22 kHz", "Ten notes, two seconds each. The last ones are very high: note the highest you hear.", Mode.Steps(listOf(4000.0, 6000.0, 8000.0, 10000.0, 12000.0, 14000.0, 16000.0, 18000.0, 20000.0, 22000.0), Chan.LR))
                    Test("clicks", "Clicks", "Each should be one crisp tick. Ringing or a smeared tail means poor transient response.", Mode.Clicks)
                    Test("hat", "Hi-hat", "A short tick and a longer open hat, each with a clear edge, not a hiss.", Mode.HiHat)
                    Test("sss", "“sss” sibilance", "Bright and clear is good. Piercing or painful means a harsh peak around 6–9 kHz.", Mode.Sibilance)
                    Test("c4", "Two close tones (4 Hz apart)", "1000 Hz and 1004 Hz together: a slow wobble, four beats a second.", Mode.Close(4.0))
                    Test("c12", "Two close tones (12 Hz apart)", "A faster flutter. If it is smooth in both, the tones are being kept apart cleanly.", Mode.Close(12.0))
                    Test("white", "White noise", "Bright hiss. Gives a quick feel for how much high-frequency energy there is.", Mode.Noise(false, Chan.LR))
                }
                "space" -> Card {
                    Hint("With headphones on, a sound should move around you, not just between your ears. Front and behind are the hardest to tell apart and depend a lot on your own ears.")
                    Box(Modifier.padding(start = 8.dp).size(150.dp), contentAlignment = Alignment.Center) {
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
                "tunes" -> Card {
                    Hint("Short pieces made here, to hear how your headphones or speakers handle music rather than single tones.")
                    Test("groove", "Bass groove", "A kick, a bass line and hi-hats. The kick should punch, the bass stay clear under it.", Mode.Groove)
                    Test("chime", "Clarity chime", "Bells from middle to very high. Each should ring clean and separate, without hiss.", Mode.Chime)
                    Test("pan", "Stereo sweep", "A note gliding left to right and back. It should move smoothly through the middle.", Mode.Pan)
                }
                "speakers" -> Card {
                    Hint("For speakers and a subwoofer: how low they go, whether they are wired the right way round, and where the middle is.")
                    Test("subpulse", "Sub pulses (35 Hz)", "A subwoofer should push air steadily; nothing should rattle.", Mode.SubPulse)
                    Test("polarity", "Wiring check (polarity)", "Swaps every 3 seconds. In phase sounds fuller than out of phase; if it is the other way round, one speaker is wired backwards.", Mode.Polarity)
                    Test("centre", "Centre image", "Should seem to come from straight between the speakers.", Mode.Centre)
                }
                else -> Card {
                    KitTxt("Using an amp with 250 Ω headphones", KitStyle.BODY, ipod = 18f, modifier = Modifier.padding(4.dp), color = Color.White, weight = FontWeight.Bold)
                    Hint("High-impedance headphones (250 Ω, like the DT 990 Pro) need more voltage than a phone or laptop gives, so they sound quiet and thin without an amp.")
                    Hint("1. Set the amp's gain low, play “Both ears” under Left / right, and raise the amp until the test level here is comfortable, at about the loudness you like for music.")
                    Hint("2. Leave the amp there and use the volume in the app from now on.")
                    Hint("3. Run the bass steps and treble steps before and after the amp to hear what it changed.")
                    Hint("4. Tones below 20 Hz are kept quieter on purpose: they move the driver a long way, so do not turn them up loud.")
                }
            }
        }
        Column(Modifier.widthIn(max = 760.dp).fillMaxSize().padding(bottom = footDp + 14.dp).verticalScroll(rememberScrollState()).padding(horizontal = 16.dp)) {
            if (frameNav == null) Row(verticalAlignment = Alignment.CenterVertically) {
                IconAction(Glyph.BACK, "Back", { engine.stop(); ui.headphonesOpen = false }, tint = Color.White)
                KitTxt("Audio test", KitStyle.SECTION, ipod = 22f, modifier = Modifier.padding(start = 4.dp), color = Color.White, weight = FontWeight.Bold)
            }
            KitTxt("Four checks, about two minutes together.", KitStyle.BODY, ipod = 15f, modifier = Modifier.padding(top = 4.dp, bottom = 14.dp), color = sc.onBgDim, maxLines = 3)
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                for (c in AudioReport.Check.entries) {
                    val f = AudioReport.kept[c]
                    Row(
                        Modifier.lively().fillMaxWidth().heightIn(min = 84.dp).clip(RoundedCornerShape(20.dp)).background(Kit.glassFill).semantics { role = Role.Button }
                            .clickable { ask(c, emptyList()) }.padding(horizontal = 14.dp, vertical = 12.dp),
                        horizontalArrangement = Arrangement.spacedBy(14.dp), verticalAlignment = Alignment.CenterVertically,
                    ) {
                        LineMark(when (c) { AudioReport.Check.SIDES -> I_SIDES; AudioReport.Check.MID -> I_MID; AudioReport.Check.BASS -> I_BASS; AudioReport.Check.TREBLE -> I_TREBLE }, sc.accent)
                        Column(Modifier.weight(1f)) {
                            KitTxt(c.title, KitStyle.BODY, ipod = 16f, color = Color.White, weight = FontWeight.SemiBold, maxLines = 2)
                            KitTxt(f?.words ?: c.about, KitStyle.SMALL, ipod = 13f, color = sc.onBgDim, maxLines = 4)
                        }
                        if (f == null) GlyphIcon(Glyph.CHEVRON, Modifier.size(24.dp), sc.onBgDim) else if (f.fine) GlyphIcon(Glyph.CHECK, Modifier.size(24.dp), Kit.green) else LineMark(I_LOOK, Kit.amber)
                    }
                }
            }
            KitTxt(AudioReport.say(AudioReport.kept), KitStyle.BODY, ipod = 15f, modifier = Modifier.fillMaxWidth().padding(vertical = 14.dp).semantics { liveRegion = LiveRegionMode.Polite }, color = Color.White, maxLines = 2, align = TextAlign.Center)
            KitTxt("All tests", KitStyle.SECTION, ipod = 20f, modifier = Modifier.padding(top = 14.dp, bottom = 6.dp), color = Color.White)
            for ((i, g) in GROUPS.withIndex()) {
                val (id, name) = g; val open = tab == id
                if (i > 0) Box(Modifier.fillMaxWidth().height(1.dp).background(Kit.line))
                Row(
                    Modifier.fillMaxWidth().heightIn(min = 60.dp).semantics { role = Role.Button; stateDescription = if (open) "Open" else "Closed" }.clickable { tab = if (open) "" else id }.padding(horizontal = 4.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    KitTxt(name, KitStyle.BODY, ipod = 16f, modifier = Modifier.weight(1f), color = Color.White, weight = FontWeight.SemiBold, maxLines = 2)
                    val turned = animateFloatAsState(if (open) 180f else 0f, tween(if (Tweaks.motion) 200 else 0), label = "open")
                    GlyphIcon(Glyph.DOWN, Modifier.size(24.dp).graphicsLayer { rotationZ = turned.value }, sc.onBgDim)
                }
                if (open) Group(id)
            }
        }

        val c = checking
        if (c != null) Box(Modifier.fillMaxSize().background(Color(0x99000000)).semantics { contentDescription = "Close this check" }.clickable(remember { MutableInteractionSource() }, null) { halt() })
        Box(Modifier.align(Alignment.BottomCenter).widthIn(max = 776.dp).fillMaxWidth()) {
            // one question, rising from behind the foot
            AnimatedVisibility(c != null, Modifier.align(Alignment.BottomCenter), enter = if (Tweaks.motion) slideInVertically(tween(220)) { it / 5 } + fadeIn(tween(160)) else EnterTransition.None, exit = ExitTransition.None) {
                val q = c ?: return@AnimatedVisibility
                Column(
                    Modifier.fillMaxWidth().clip(RoundedCornerShape(topStart = 26.dp, topEnd = 26.dp)).background(Kit.surface).pointerInput(Unit) { detectTapGestures { } }
                        .padding(start = 16.dp, end = 16.dp, top = 14.dp, bottom = footDp + 12.dp),
                ) {
                    if (!short) CheckWave()
                    KitTxt(q.ask, KitStyle.TITLE, ipod = 24f, modifier = Modifier.fillMaxWidth().padding(top = 6.dp), color = Color.White, maxLines = 2, align = TextAlign.Center)
                    val climbs = q == AudioReport.Check.BASS || q == AudioReport.Check.TREBLE
                    Box(Modifier.fillMaxWidth().height(if (short) 34.dp else 52.dp), contentAlignment = Alignment.Center) {
                        if (climbs && engine.nowHz > 0) KitTxt(AudioReport.fmt(engine.nowHz), KitStyle.SECTION, ipod = 20f, color = sc.onBgDim)
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        for (a in q.answers) Box(
                            Modifier.lively().weight(1f).height(if (short) 52.dp else 64.dp).clip(RoundedCornerShape(18.dp)).background(Kit.glassFill).border(1.dp, Kit.glassRim, RoundedCornerShape(18.dp))
                                .semantics { role = Role.Button }.clickable { answer(q, a) }, contentAlignment = Alignment.Center,
                        ) { KitTxt(a, KitStyle.BODY, ipod = 16f, color = Color.White, weight = FontWeight.SemiBold) }
                    }
                }
            }
            // the foot: what is playing, the level, Stop
            val barShape = RoundedCornerShape(22.dp)
            Column(
                Modifier.align(Alignment.BottomCenter).padding(horizontal = 8.dp).padding(bottom = 8.dp).onSizeChanged { foot = it.height }.fillMaxWidth().clip(barShape).background(Kit.surface2).border(1.dp, Kit.glassRim, barShape)
                    .pointerInput(Unit) { detectTapGestures { } }.padding(start = 16.dp, end = 10.dp),
            ) {
                if (single) Column(Modifier.padding(top = 12.dp, end = 6.dp)) {
                    if (!short) SoundBars(engine)
                    KitTxt(engine.status, KitStyle.SMALL, ipod = 13f, modifier = Modifier.padding(top = 8.dp), color = Color.White, maxLines = 4)
                }
                Row(Modifier.height(if (short) 56.dp else 68.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    GlyphIcon(Glyph.VOLUME, Modifier.size(24.dp), sc.onBgDim)
                    TestSlider(level, { level = it }, Modifier.weight(1f).semantics { contentDescription = "Test level"; stateDescription = "${(level * 100).roundToInt()} percent" })
                    Box(
                        Modifier.lively().size(48.dp).clip(RoundedCornerShape(15.dp)).background(if (running) sc.accent else Kit.glassFill).semantics { role = Role.Button; contentDescription = "Stop" }.clickable { halt() },
                        contentAlignment = Alignment.Center,
                    ) { StopMark(if (running) sc.onAccent() else sc.onBgDim) }
                }
            }
            LaunchedEffect(footDp) { DjSpot.lift = footDp }
        }
    }
    }
}

/** The ink that reads on the accent. */
private fun Scheme.onAccent() = Color(DesignColour.readableOn(accent.toArgb()))

@Composable
private fun StopMark(tint: Color) = Canvas(Modifier.size(24.dp)) { val u = size.width / 24f; drawRoundRect(tint, Offset(6 * u, 6 * u), Size(12 * u, 12 * u), CornerRadius(2 * u)) }
