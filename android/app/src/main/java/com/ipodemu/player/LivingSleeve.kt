package com.ipodemu.player

import kotlinx.coroutines.flow.collectLatest
import androidx.activity.compose.BackHandler
import androidx.compose.ui.input.nestedscroll.nestedScroll
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.togetherWith
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.EnterTransition
import androidx.compose.animation.ExitTransition
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.foundation.gestures.animateScrollBy
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.basicMarquee
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsFocusedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.ui.layout.layout
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.State
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.blur
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.BlendMode
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.graphics.CompositingStrategy
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.TransformOrigin
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.layout.findRootCoordinates
import androidx.compose.ui.layout.onPlaced
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.ProgressBarRangeInfo
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.progressBarRangeInfo
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.setProgress
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.ExperimentalTextApi
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontVariation
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import kotlinx.coroutines.flow.drop
import kotlinx.coroutines.flow.filterIsInstance
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import androidx.compose.ui.unit.max as maxDp
import com.ipodemu.R
import com.ipodemu.library.Lyrics
import com.ipodemu.library.RatingStore
import com.ipodemu.library.Track
import com.ipodemu.playback.RepeatCycle
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import androidx.compose.foundation.gestures.detectVerticalDragGestures
import androidx.compose.foundation.layout.wrapContentHeight
import androidx.compose.ui.semantics.heading
import kotlinx.coroutines.withContext
import kotlin.math.max

/*
 * The full-screen player, design I (the same design as the web player: ipodsync/.../NowPlaying.razor and living-sleeve.css, approved by the owner).
 *
 * On a phone: the cover full-bleed across the top ~62% of the screen, fading into a dark ground colour taken from the cover. Over it a top bar (close,
 * an "…" pill, Options for rating / speed / sleep / sound, and Retro). Below: the title in a big serif with its last word in italics, the
 * artist with a format chip and a source chip, a tinted heart; then shuffle, previous, the ring (the song's loudness as bars round the play button,
 * which is the seek bar: dragging round it seeks), next, repeat; the time under the ring; and outlined Lyrics, Up next and More buttons.
 * Nothing that matters sits in the bottom ~100 dp, where the system's home gesture is, and the lyrics are never on the main screen.
 *
 * Lyrics, Up next and Info share one panel. On a phone it is a sheet that slides up over the cover (Back closes the sheet first, then the player);
 * on a wide screen (600 dp and up) it is always there as a second column on the right.
 */

internal val Ink = Color(0xFFF4EFE6)
internal val InkDim = Color(0xB8F4EFE6)
internal val InkFaint = Color(0x70F4EFE6)
private val OnMain = Color(0xFF1A120C)
private val Glass = Color(0x47000000)
internal val Line = Color(0x40F4EFE6)

/** The cover's colours, as States: read inside draw blocks they repaint without recomposing anything. */
internal class SleevePalette(val main: State<Color>, val second: State<Color>, val ground: State<Color>, val tone: State<Color>, val toneFg: State<Color>,
    /** Six of the cover's colours (SleeveColours.palette), for the lyrics background's glows. */
    val pal: List<State<Color>> = emptyList())

/** The three faces of design I, now shared with the rest of the app (DesignI.kt). */
private val SleeveFonts = DesignFonts

/** Text in one of the design's faces (the app's own Txt always uses the app font). */
@Composable
private fun SText(
    text: AnnotatedString, modifier: Modifier = Modifier, family: FontFamily = SleeveFonts.sans, size: Float = 13f, weight: FontWeight = FontWeight.Medium,
    color: Color = Ink, maxLines: Int = 1, spacing: Float = 0f, lineHeight: Float = 0f, align: TextAlign = TextAlign.Start, glow: Boolean = false,
) {
    NoCutText(
        text, modifier,
        style = TextStyle(
            color = color, fontSize = size.sp, fontWeight = weight, fontFamily = family, letterSpacing = spacing.em, textAlign = align,
            lineHeight = if (lineHeight > 0f) (size * lineHeight).sp else androidx.compose.ui.unit.TextUnit.Unspecified,
            // the web's 0 0 34px #96beff80 around the sung lyric line
            shadow = if (glow) androidx.compose.ui.graphics.Shadow(Color(0x8096BEFF), blurRadius = 44f) else null,
        ),
        maxLines = maxLines,
    )
}

@Composable
private fun SText(text: String, modifier: Modifier = Modifier, family: FontFamily = SleeveFonts.sans, size: Float = 13f, weight: FontWeight = FontWeight.Medium, color: Color = Ink, maxLines: Int = 1, spacing: Float = 0f) =
    // plain words on BasicText's String path (lighter than wrapping them in an AnnotatedString); never cut with "…" (NoCut.kt)
    NoCutText(text, modifier, style = TextStyle(color = color, fontSize = size.sp, fontWeight = weight, fontFamily = family, letterSpacing = spacing.em), maxLines = maxLines)

@Composable
fun LivingSleeveBody(snap: PlayerSnap, nav: PlayerNav) {
    val t = snap.track ?: return
    val palette = rememberSleevePalette(t, "now-playing")
    val app = LocalApp.current
    // the + in the bottom row: the same playlist picker as the More sheet's "Add to playlist"
    val addToPlaylist: () -> Unit = { nav.sheet = playlistPicker(app, nav, t) }
    // a tablet or an open fold comes back to the page it was left on; a phone opens on the cover as before (owner, 15 Dec, 1p8; the web does the same)
    val smallest = androidx.compose.ui.platform.LocalConfiguration.current.smallestScreenWidthDp
    val lastPage = remember { NowPlayingPages.reopen(app.prefs.npPage, smallest) }
    var tab by rememberSaveable { mutableStateOf(if (lastPage == "art") "queue" else lastPage) }
    // which More sheet is up: "all" (the ⋯ button) or "playback" (the top bar's Options: rating, speed, sleep timer, sound); null when none
    var moreMode by remember { mutableStateOf<String?>(null) }
    // the player draws every menu it opens in design I itself
    androidx.compose.runtime.DisposableEffect(nav) { nav.designSheets = true; onDispose { nav.designSheets = false } }
    // the phone's panes, as in the old player: Lyrics, the cover, Info, Up next side by side; swipe sideways between them, or use the row at the bottom
    var pane by rememberSaveable { mutableStateOf(lastPage) }
    LaunchedEffect(smallest) { if (smallest >= NowPlayingPages.REMEMBERS) {
        launch { androidx.compose.runtime.snapshotFlow { tab }.drop(1).collect { app.prefs.npPage = it } }
        launch { androidx.compose.runtime.snapshotFlow { pane }.drop(1).collect { app.prefs.npPage = it } }
    } }
    val toggle: (String) -> Unit = { id -> pane = if (pane == id) "art" else id }
    // the DJ was asked for one of these pages ("show me the lyrics"): the side panel of a wide screen or the pane of a phone
    LaunchedEffect(app.ui.djPart) { app.ui.djPart?.let { p -> tab = p; pane = p; app.ui.djPart = null } }
    // which graph the visualisers' page is on (none = the wall), kept while the player is open
    val viz = rememberSaveable(saver = androidx.compose.runtime.saveable.Saver<VizPick, String>({ it.graph ?: "" }, { VizPick(it.ifEmpty { null }, true) })) { VizPick(null, true) }
    // Settings, "Cover colours in the player": off = the plain dark ground on every page, the lyrics' too
    val coloured = app.ui.dynamicColor
    // the player is laid out from under the status bar down, so the strip above it showed the app's own colour (grey on the owner's phone,
    // 26 Nov): the stage's top colour is carried up through it, so the screen reads as one from the very top
    val statusPx = with(LocalDensity.current) { WindowInsets.statusBars.getTop(this).toFloat() }
    val navPx = with(LocalDensity.current) { WindowInsets.navigationBars.getBottom(this).toFloat() }
    BoxWithConstraints(Modifier.fillMaxSize().drawBehind {
        drawRect(calmBrush(palette, coloured, -statusPx, size.height + statusPx + navPx), topLeft = androidx.compose.ui.geometry.Offset(0f, -statusPx - 1f), size = androidx.compose.ui.geometry.Size(size.width, size.height + statusPx + navPx + 2f))
    }.drawWithContent {
        drawContent()
        // pulled down into the bar: its own ground comes over everything on it as it gets small ([NpPull])
        val c = NpPull.cover(nav.npPull)
        if (c > 0f) drawRect(palette.ground.value, androidx.compose.ui.geometry.Offset(0f, -statusPx), androidx.compose.ui.geometry.Size(size.width, size.height + statusPx + navPx), alpha = c)
    }) {
        // how the player fits this screen with nothing to scroll (owner, 10 Nov: his dad had to scroll down to the controls and the graphs): the cover
        // shrinks first, then the band of bars round it, then the secondary things go behind More (NowPlayingFit, unit tested)
        val nav0 = 0.dp   // AppRoot's safeArea already keeps clear of Android's navigation: adding it again left a big gap on three-button phones (S22)
        val top0 = WindowInsets.safeDrawing.asPaddingValues().calculateTopPadding()
        val fontScale = LocalDensity.current.fontScale
        val sideOn = NowPlayingFit.sideBySide ?: LocalApp.current.prefs.npSideBySide
        val fit = remember(maxWidth, maxHeight, fontScale, top0, nav0, sideOn) { NowPlayingFit.plan(maxWidth.value, maxHeight.value, fontScale, top0.value, nav0.value, sideOn) }
        val wide = fit.layout == NowPlayingFit.Layout.WIDE
        // unfolded or folded with a page open: that page is still the one open (25 Dec: song info became the queue)
        var wasWide by rememberSaveable { mutableStateOf(wide) }
        LaunchedEffect(wide) { if (wide != wasWide) { if (wide) tab = PaneCarry.unfolded(pane, tab) else pane = PaneCarry.folded(tab); wasWide = wide } }
        if (wide) {
            // the 50/50 view (owner, 4 Dec: "…"): the top bar across the whole
            // width above both halves (inside the left half it squeezed the song's place to "IB" and crowded the switch), the stage on the left
            // and the panel on the right
            // one fade for the whole screen, top bar and both halves (no bands or edges of colour). Lyrics and Visualisers: their own ground
            // across the whole screen, as on a phone held upright, not a box inside the right half (owner, 11 Dec 19:50: "Bug", a fold's screenshot)
            val wholeGround = SleeveGround.glows(tab, coloured)
            if (wholeGround) SleeveLyricsGround(t, palette, snap.playing, Modifier.matchParentSize(), calm = !SleeveGround.moves(tab, coloured))
            Column(Modifier.fillMaxSize().then(if (wholeGround) Modifier else Modifier.calmGround(palette, coloured))) {
                Box(Modifier.fillMaxWidth().windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Top + WindowInsetsSides.Horizontal))) {
                    SleeveTopBar(snap, nav, t, palette) { moreMode = "playback" }
                }
                Row(Modifier.weight(1f).fillMaxWidth()) {
                    SleeveStage(snap, nav, t, palette, wide = true, tab = tab, onOpen = { tab = it }, onMore = { moreMode = "all" }, onOptions = { moreMode = "playback" }, modifier = Modifier.weight(1.25f).fillMaxHeight(), fit = fit, topBar = false)
                    SleevePanel(snap, nav, t, palette, tab, { tab = it }, onClose = null, ownGround = false, modifier =
                        Modifier.weight(1f).fillMaxHeight().windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Horizontal + WindowInsetsSides.Bottom)).padding(start = 16.dp, end = 24.dp, top = 8.dp, bottom = 12.dp))
                }
            }
        } else {
            BackHandler(enabled = pane != "art" && moreMode == null && nav.sheet == null) { pane = "art" }
            // Lyrics: the cover washed across the whole screen, top bar to the buttons at the foot, its colours moving with the song (owner, 10 Dec)
            // Every other page stands still on the cover's colour, soft and dim, drawn by the page itself (3h3a, 23 Dec; the blurred cover of 3h3 went)
            if (SleeveGround.moves(pane, coloured)) SleeveLyricsGround(t, palette, snap.playing, Modifier.matchParentSize())
            // Visualisers: the chosen graph behind everything, the player on top of it (owner's pick B, 16 Dec, 1r5); none chosen = the wall, on the page
            if (pane == "viz") {
                Box(Modifier.matchParentSize().calmGround(palette, coloured))
                val analysis = remember { com.ipodemu.playback.LiveAnalysis(app.player.live) }
                GraphBehind(viz, analysis, snap.playing, palette.main.value, palette.tone.value, palette.ground.value, Modifier.matchParentSize())
            }
            androidx.compose.runtime.CompositionLocalProvider(LocalVizPick provides viz) { Column(Modifier.fillMaxSize()) {
                // how much taller the row at the foot is while the cover's page has no Up next line (repeat one, the queue's end)
                var footGrow by remember { mutableFloatStateOf(1f) }
                PanePager(PaneNav(pane, toggle, { pane = it }), Modifier.weight(1f).fillMaxWidth()) { id ->
                    when (id) {
                        "art" -> SleeveStage(snap, nav, t, palette, wide = false, tab = null, onOpen = toggle, onMore = { moreMode = "all" }, onOptions = { moreMode = "playback" }, modifier = Modifier.fillMaxSize(), fit = fit,
                            onFootGrow = { if (it != footGrow) footGrow = it })
                        // Lyrics and Info take the cover's place as a card of its size: the title, the seek line and the controls stay where they are
                        "lyrics", "info", "viz" -> SleeveStage(snap, nav, t, palette, wide = false, tab = null, onOpen = toggle, onMore = { moreMode = "all" }, onOptions = { moreMode = "playback" }, modifier = Modifier.fillMaxSize(), card = id, fit = fit)
                        else -> SleevePane(id, snap, nav, t, palette, onTab = { pane = it }) { pane = "art" }
                    }
                }
                // the first few times: say that the pages and the buttons below are there (owner, 1 Nov: his dad never knew about lyrics or swiping)
                var tip by remember { mutableStateOf(app.prefs.playerTips < 3).also { if (it.value) app.prefs.playerTips = app.prefs.playerTips + 1 } }
                if (tip && pane == "art" && fit.tip) Row(
                    Modifier.lively().padding(horizontal = 16.dp).fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(Glass).clickable { tip = false; app.prefs.playerTips = 3 }
                        .padding(horizontal = 16.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically,
                ) {
                    SText("Swipe sideways for Lyrics, Info and Up next, or tap the buttons below", Modifier.weight(1f), size = 13f, color = Ink, maxLines = 2)
                    SText("OK", Modifier.padding(start = 12.dp), size = 13f, weight = FontWeight.Bold, color = Ink)
                }
                // Lyrics, More, Info and Add: secondary actions, so they take the bottom strip (above the gesture bar) instead of leaving it empty;
                // on its side the phone has them at the foot of the controls' column instead; with room for none of them More is beside the heart
                if (fit.layout != NowPlayingFit.Layout.SIDE) {
                    if (fit.actions == NowPlayingFit.Actions.MORE_ONLY) Spacer(Modifier.height(maxDp(nav0 + 10.dp, 18.dp)))
                    else Box(Modifier.fillMaxWidth().padding(top = 8.dp, bottom = maxDp(nav0 + 12.dp, 16.dp))) {
                        SleeveActions(snap, false, pane, grow = if (fit.fits && fit.layout != NowPlayingFit.Layout.SIDE) NowPlayingFit.heightGrow(androidx.compose.ui.platform.LocalConfiguration.current.screenHeightDp.toFloat()) * (if (pane == "art") footGrow else 1f) else 1f,
                            onOpen = toggle, onAdd = addToPlaylist, actions = fit.actions, fill = Color(0x14FFFFFF)) { moreMode = "all" }
                    }
                }
            } }
        }
        CoverFlightLayer(CoverFlights.PLAYER)   // the small cover growing back into the big one (3t4)
        // the DJ's words while it talks, over the top of the cover (faded in and out)
        DjCaptionCard(snap.djCaption, Modifier.align(Alignment.TopCenter).windowInsetsPadding(WindowInsets.safeDrawing).padding(top = 72.dp, start = 24.dp, end = 24.dp))
        // when the row under the controls is just More, its sheet lists Lyrics, Up next and Song info too
        PlayerMoreSheet(moreMode != null, moreMode == "playback", t, nav, palette, onDismiss = { moreMode = null }, onOpen = { id -> if (wide) tab = id else pane = id },
            panes = !wide && fit.actions == NowPlayingFit.Actions.MORE_ONLY, upNext = !wide)
        // every menu the player opens (rating, speed, sleep timer, sound, playlists, MusicBrainz, a queue row) in the same design I sheet
        DesignSheet(nav.sheet, palette) { nav.sheet = null }
    }
}

/** A line of text that is tapped: at least 44 dp high for the finger, while it takes no more room than its words (3g6: 26 dp on a phone on its side). */
internal fun Modifier.fingerTall(): Modifier = layout { m, c ->
    // up over the title, which has no taps, and only 8 dp down: the signal's chip stands right under it (26 Dec)
    val foot = 8.dp.roundToPx(); val own = m.maxIntrinsicHeight(c.maxWidth) - foot; val tall = maxOf(own + foot, 44.dp.roundToPx())
    val p = m.measure(c.copy(minHeight = tall, maxHeight = maxOf(c.maxHeight, tall)))
    layout(p.width, own) { p.place(0, own + foot - p.height) }
}

/** The still ground of every page but Lyrics (3h3a, 23 Dec; the web's .ls): the cover's tone at the top sinking into its ground, both dimmed as on the web
 *  (4d4, 26 Dec: the phone's was a good deal brighter). [coloured] false (the setting): the plain ground alone. */
private fun calmBrush(p: SleevePalette, coloured: Boolean, top: Float, height: Float): Brush =
    if (!coloured) androidx.compose.ui.graphics.SolidColor(p.ground.value)
    else Brush.verticalGradient(listOf(Color(SleeveGround.top(p.tone.value.toArgb())), Color(SleeveGround.foot(p.ground.value.toArgb()))), startY = top, endY = top + height * SleeveGround.SHARE)

/** The same fade behind a page of its own that starts under the clock: the page's piece of the one over the whole screen, so nothing shows where it ends.
 *  Drawn once, again only when the song's colours change. */
@Composable
private fun Modifier.calmGround(p: SleevePalette, coloured: Boolean): Modifier {
    val d = LocalDensity.current; val up = WindowInsets.statusBars.getTop(d).toFloat(); val down = WindowInsets.navigationBars.getBottom(d).toFloat()
    val whole = remember { floatArrayOf(0f) }   // the player's own height, from the box it is laid out in: a page may end above the row at the foot
    return onPlaced { c -> whole[0] = c.findRootCoordinates().size.height.toFloat() }.drawBehind {
        drawRect(calmBrush(p, coloured, -up, whole[0].takeIf { it > 0f } ?: (size.height + up + down)))
    }
}

/** One of the side panes on a phone: a serif title with the way back to the cover, then Lyrics, Info or Up next filling the screen. */
@Composable
private fun SleevePane(id: String, snap: PlayerSnap, nav: PlayerNav, t: Track, p: SleevePalette, onTab: (String) -> Unit = {}, onBack: () -> Unit) {
    val title = when (id) { "lyrics" -> "Lyrics"; "info" -> "Song info"; "viz" -> "Visualisers"; else -> "Up next" }
    // Lyrics and Visualisers: their moving ground behind the whole page, title and tabs included, and on under the status bar and the gesture
    // bar (owner, 15 Dec: "…")
    val coloured = LocalApp.current.ui.dynamicColor
    val whole = SleeveGround.glows(id, coloured)
    Box(Modifier.fillMaxSize()) {
    if (whole) SleeveLyricsGround(t, p, snap.playing, Modifier.matchParentSize(), calm = !SleeveGround.moves(id, coloured))
    Column(
        Modifier.fillMaxSize().then(if (whole) Modifier else Modifier.calmGround(p, coloured))
            .windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Top + WindowInsetsSides.Horizontal)).padding(horizontal = 16.dp),
    ) {
        // F: no tabs; Up next has no button at the foot, so its page keeps a way back to the cover at the top
        Box(Modifier.fillMaxWidth().heightIn(min = 56.dp), contentAlignment = Alignment.CenterEnd) { IconAction(Glyph.DOWN, "Back to the cover", onBack, tint = Ink, size = 48.dp, iconScale = .55f) }
        Box(Modifier.weight(1f).fillMaxWidth().fadeEdges(top = 16.dp, bottom = timingFade(id, t, 40.dp))) {
            TabSwap(id) { id -> when (id) {
                "lyrics" -> { SleeveLyrics(t, snap.playing, big = true) }
                "info", "viz" -> {
                    // the Visualisers sit on the same moving ground as the lyrics, no card round them (owner, 10 Dec evening, as on the web)
                    TrackInfoPanel(t, snap, Modifier.fillMaxSize(), tint = p.main.value, tone = p.tone.value, ground = p.ground.value, nav = nav, lyricsSource = rememberLyricsSource(t),
                        part = if (id == "viz") "viz" else "details")
                }
                else -> androidx.compose.runtime.CompositionLocalProvider(LocalPlayerNav provides nav) { QueuePanel(snap, Modifier.fillMaxSize()) }
            } }
        }
    }
    }
}

// ---- colours --------------------------------------------------------------------------------------------------------------

/** The cover's colours, read once per cover off the main thread from a 24 px copy; a song with no cover gets the default, and one whose cover is still loading keeps the last colours until it is in. */
@Composable
internal fun rememberSleevePalette(t: Track, place: String? = null): SleevePalette = rememberSleevePalette(t.artKey, place)

/** The same colours from a cover key alone: another device's song (the remote) has no Track here. [place]: the page says when they are in ([ColourSignal]). */
@Composable
internal fun rememberSleevePalette(artKey: String?, place: String? = null): SleevePalette {
    val bmp = rememberArt(artKey, thumb = false, full = true)
    // one song = one accent everywhere: the colours kept for this cover (CoverColourMemo), else the last ones read until it loads, never the orange default
    val start = remember(artKey) { CoverColourMemo.shared.startFor(artKey) }
    var cols by remember { mutableStateOf(start?.first ?: SleeveColours.DEFAULT) }
    var six by remember { mutableStateOf(start?.second ?: SleeveColours.palette(IntArray(0))) }
    var read by remember(artKey) { mutableStateOf(false) }
    LaunchedEffect(bmp, artKey) {
        val kept = artKey?.let { CoverColourMemo.shared[it] }
        if (kept != null) { cols = kept.first; six = kept.second; read = true }
        else if (bmp != null && artKey != null) withContext(Dispatchers.Default) { coverReading(artKey, bmp) }.let { cols = it.first; six = it.second; read = true }
        else if (artKey == null) { cols = SleeveColours.DEFAULT; six = SleeveColours.palette(IntArray(0)) }
    }
    val ms = if (Tweaks.motion) 1200 else 0
    if (place != null) ColourSignal.Of(place, artKey, read, ms)
    return SleevePalette(
        animateColorAsState(Color(cols.main), tween(ms), label = "sleeveMain"),
        animateColorAsState(Color(cols.second), tween(ms), label = "sleeveSecond"),
        animateColorAsState(Color(cols.ground), tween(ms), label = "sleeveGround"),
        animateColorAsState(Color(cols.tone), tween(ms), label = "sleeveTone"),
        animateColorAsState(Color(cols.toneFg), tween(ms), label = "sleeveToneFg"),
        List(6) { i -> animateColorAsState(Color(six[i]), tween(ms), label = "sleevePal$i") },
    )
}

/** Reads a cover's colours from a 24 px copy and keeps them for every place showing that cover (off the main thread). */
internal fun coverReading(artKey: String, bmp: android.graphics.Bitmap): Pair<SleeveColours, List<Int>> {
    val small = android.graphics.Bitmap.createScaledBitmap(bmp, 24, 24, true)
    val px = IntArray(24 * 24)
    small.getPixels(px, 0, 24, 0, 0, 24, 24)
    if (small !== bmp) small.recycle()
    return CoverColourMemo.shared.remember(artKey, SleeveColours.extract(px), SleeveColours.palette(px))
}

/** Fades the top and bottom edges of a scrolling panel into the background instead of cutting the text off. */
private fun Modifier.fadeEdges(top: Dp = 40.dp, bottom: Dp = 64.dp): Modifier = this.bleed()
    .graphicsLayer { compositingStrategy = CompositingStrategy.Offscreen }
    .drawWithContent {
        drawContent()
        val h = size.height
        if (h > 0f) drawRect(
            Brush.verticalGradient(
                0f to Color.Transparent, (top.toPx() / h).coerceIn(0f, .5f) to Color.Black,
                (1f - bottom.toPx() / h).coerceIn(.5f, 1f) to Color.Black, 1f to Color.Transparent,
            ),
            blendMode = BlendMode.DstIn,
        )
    }
    .padding(horizontal = GLOW_ROOM)

/** The room beside the words for the sung line's glow: a layer of its own is cut at its edge, and the glow ended there in a straight line down (26 Dec). */
private val GLOW_ROOM = 16.dp
/** [GLOW_ROOM] wider to both sides, without taking that room from anything. */
private fun Modifier.bleed(): Modifier = layout { m, c ->
    val e = GLOW_ROOM.roundToPx(); val p = m.measure(if (c.hasBoundedWidth) c.copy(minWidth = c.minWidth + 2 * e, maxWidth = c.maxWidth + 2 * e) else c)
    layout(p.width - 2 * e, p.height) { p.place(-e, 0) }
}

/** The fade at the foot of a page, or none while the lyrics' timing buttons are there: they stood in it, half gone on a phone and nearly all on a tablet
 *  (23 Dec, 3z5). The words above them have a fade of their own. */
@Composable
private fun timingFade(page: String, t: Track, usual: Dp): Dp = if (page == "lyrics" && LocalApp.current.lyrics.timingFor == t.path) 0.dp else usual

// ---- the stage: hero cover, top bar, title, controls, actions ------------------------------------------------------------

@Composable
private fun SleeveStage(snap: PlayerSnap, nav: PlayerNav, t: Track, p: SleevePalette, wide: Boolean, tab: String?, onOpen: (String) -> Unit, onMore: () -> Unit, onOptions: () -> Unit, modifier: Modifier, card: String? = null, fit: NowPlayingFit.Plan, topBar: Boolean = true, onFootGrow: (Float) -> Unit = {}) {
    val app = LocalApp.current
    // the next two songs' shapes are made while this one plays, so the frame is drawn the moment each starts (as the web does); looked at again now and
    // then, because the prefetcher fills the cache with them as the song goes on
    LaunchedEffect(t.path) { delay(4000); while (true) { try { WaveAnalyzer.prefetch(app, app.player.upNext(2).map { it.second }) } catch (_: Exception) { }; delay(20_000) } }
    val coloured = app.ui.dynamicColor
    // the cover's tone at the top sinking into the ground, as on the web player; in the 50/50 view the whole screen has the one fade
    // (each half painting its own, starting under the top bar, made hard edges of colour: owner, 4 Dec)
    // Lyrics: the whole screen is the lyrics' ground, drawn under the pages by LivingSleeveBody (owner, 10 Dec: "…")
    BoxWithConstraints(modifier.then(if (topBar && card != "lyrics" && card != "viz") Modifier.calmGround(p, coloured) else Modifier)) {
        val h = maxHeight
        // nothing scrolls: a short phone shrinks the cover, then the frame's band, then puts the secondary things behind More (NowPlayingFit), and a phone
        // on its side puts the cover beside the controls. Only a split-screen sliver that no plan fits still scrolls, as a last resort
        val cramped = !fit.fits
        val scroll = rememberScrollState()
        // the bottom ~100 dp is the home gesture's: nothing that matters goes there (the navigation bar is inside this, not added to it)
        val nav0 = 0.dp   // AppRoot's safeArea already keeps clear of Android's navigation: adding it again left a big gap on three-button phones (S22)
        // on a phone the next card's peek already keeps the home-gesture strip clear; a wide screen keeps its own margin
        // wide: the row at the foot ends just above the gesture bar, as the panel beside it does; a fixed 92 dp left an empty band under the buttons
        // and a smaller cover (owner, 11 Dec 20:39: "…")
        val bottomClear = if (!wide) 8.dp else maxDp(nav0 + 16.dp, 16.dp)
        val pos = rememberPosition(app.player, snap.playing)
        val dur = remember { mutableLongStateOf(app.player.durationMs) }
        SeenEffect(t.path) { while (true) { dur.longValue = app.player.durationMs; delay(500) } }
        val scrub = remember { mutableFloatStateOf(-1f) }   // where the finger is on the frame while it is down (0..1), else -1
        if (fit.layout == NowPlayingFit.Layout.SIDE && !cramped) Row(
            // a phone on its side: the cover in its frame as tall as the screen allows on the left, the rest on the right, nothing below the fold
            Modifier.fillMaxSize().windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Top + WindowInsetsSides.Horizontal)),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            BoxWithConstraints(Modifier.weight(.45f).fillMaxHeight().padding(bottom = 8.dp), contentAlignment = Alignment.Center) {
                val side = minOf(maxWidth - 16.dp, maxHeight, NowPlayingFit.COVER_MAX.dp)
                if (card == null) SleeveFrame(snap, t, p, side, pos, dur, scrub, fit.compactBand)
                else SleeveCard(card, snap, t, p, Modifier.width(maxWidth - 16.dp).fillMaxHeight(), nav, onTab = { onOpen(it) }) { onOpen(card) }
            }
            Column(Modifier.weight(.55f).fillMaxHeight().padding(end = 8.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                SleeveTopBar(snap, nav, t, p, onOptions)
                Spacer(Modifier.weight(1f))
                // also while the words or Song info stand in the cover's place: the title went with the cover and left a hole, and on a small phone, where
                // More is beside the heart, there was no way to More, nor out of the words but Back (24 Dec, 3z5)
                SleeveTitle(nav, t, p, Modifier.padding(horizontal = 12.dp), fit, snap, onMore.takeIf { fit.actions == NowPlayingFit.Actions.MORE_ONLY })
                Spacer(Modifier.height(8.dp))
                SleeveTimeRow(snap, p, Modifier.padding(horizontal = 12.dp), NowPlayingSlots.togglesBesideTime(fit.actions)) { if (com.ipodemu.library.LiveRadio.isLive(t)) LiveTimeNote(LiveRed) else if (card == null) SleeveTime(pos, dur, scrub) else SleeveSeekLine(pos, dur, p, Modifier) }
                Spacer(Modifier.height(8.dp))
                SleeveControls(snap, p, Modifier.padding(horizontal = 8.dp), fit.bigControls)
                Spacer(Modifier.weight(1f))
                // with no room for the row, More is beside the heart (the time's sides are shuffle and repeat now)
                if (fit.actions != NowPlayingFit.Actions.MORE_ONLY) Box(Modifier.fillMaxWidth().padding(top = 8.dp, bottom = maxDp(nav0 + 12.dp, 16.dp))) {
                    SleeveActions(snap, false, card, onOpen, { nav.sheet = playlistPicker(app, nav, t) }, fit.actions, onMore = onMore)
                } else Spacer(Modifier.height(maxDp(nav0, 8.dp)))
            }
        } else Column(
            Modifier.fillMaxSize().windowInsetsPadding(WindowInsets.safeDrawing.only(if (topBar) WindowInsetsSides.Top + WindowInsetsSides.Horizontal else WindowInsetsSides.Horizontal))
                .then(if (cramped) Modifier.verticalScroll(scroll) else Modifier).padding(bottom = bottomClear),
            horizontalAlignment = Alignment.CenterHorizontally,
            // whatever height is left (more once the first-run tip has gone) is shared out between the parts, not left as one empty band at the
            // foot (owner, 26 Nov: "…")
            verticalArrangement = if (cramped) Arrangement.Top else Arrangement.SpaceBetween,
        ) {
            if (topBar) SleeveTopBar(snap, nav, t, p, onOptions)
            // the cover in its frame of bars takes whatever height is left, as a square: on a short screen the plan has already made room by
            // compacting the band and putting the secondary things away, so the time, the title and the controls below are always on screen
            // only as tall as the cover's square (fill = false): the height a tall phone has spare is no longer split into gaps above and below
            // the cover (owner, 26 Nov: "…"), it goes to the foot, where Up next names the next song
            var spare by remember { mutableStateOf(0.dp) }
            // the Up next line's own height while it shows: the room is judged as if it were not there, so showing it never takes away the room
            // that made it show (that loop flickered the line and moved the buttons under the finger; owner, 26 Nov)
            var peekH by remember { mutableStateOf(0.dp) }
            var peekOn by remember { mutableStateOf(false) }
            // the height the play row and the foot row took for themselves while there is no Up next line (added back to what is measured)
            var given by remember { mutableStateOf(0f) }
            BoxWithConstraints(if (cramped) Modifier.fillMaxWidth().height(200.dp) else Modifier.fillMaxWidth().weight(1f, fill = false).padding(top = 4.dp), contentAlignment = Alignment.Center) {
                // (less the room the plan keeps for the one-line Up next on a short phone: an S22 with Samsung's buttons, 3g5 / 3k8)
                val side = minOf(maxWidth - 16.dp, maxHeight - fit.upNextRoom.dp, NowPlayingFit.COVER_MAX.dp)
                if (!cramped) SideEffect { spare = maxHeight - side }
                if (card == null) SleeveFrame(snap, t, p, side, pos, dur, scrub, fit.compactBand)
                // Lyrics and Info take all the room above the controls, not just the cover's square: on an S22 the graph and the lyrics were below the fold (owner, 1 Nov)
                else SleeveCard(card, snap, t, p, Modifier.width(minOf(maxWidth - 16.dp, NowPlayingFit.COVER_MAX.dp)).fillMaxHeight(), nav, onTab = { onOpen(it) }) { onOpen(card) }
            }
            // shuffle and repeat either side of the time: the room beside it is used and previous / play / next get their row (owner, 26 Nov)
            // Lyrics / Info: the song as one small line above the seek line, since the card has taken the title's place
            if (card != null) Row(Modifier.fillMaxWidth().padding(horizontal = 24.dp, vertical = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                // on the lyrics page the cover is bigger and glows in its own colour (the web's lyrics cover)
                val big = card == "lyrics"
                // a tap on it goes back to the big cover, which it grows into (owner, 21 Dec, 3t4; the web's does the same)
                val small = rememberSpot()
                ArtImage(t.artKey, Modifier.lively().spot(small).clickable(remember { androidx.compose.foundation.interaction.MutableInteractionSource() }, null) { CoverFlights.toPlayer(t.artKey, small); onOpen(card) }
                    .semantics { contentDescription = "Back to the cover"; role = Role.Button }.size(if (big) 56.dp else 40.dp).then(if (big) Modifier.drawBehind {
                    drawCircle(Brush.radialGradient(listOf(p.main.value.copy(alpha = .55f), Color.Transparent)), radius = size.maxDimension * .95f)
                } else Modifier), thumb = true, corner = if (big) 12.dp else 8.dp)
                Column(Modifier.padding(start = 12.dp).weight(1f)) { Body(t.title, color = Ink, weight = FontWeight.SemiBold); Small(t.artist, color = InkDim) }
            }
            if (card == null && !cramped && h >= 640.dp) PlayerTuner(snap, Modifier.padding(horizontal = 24.dp, vertical = 8.dp))
            SleeveTimeRow(snap, p, Modifier.padding(horizontal = 24.dp), NowPlayingSlots.togglesBesideTime(fit.actions)) { if (com.ipodemu.library.LiveRadio.isLive(t)) LiveTimeNote(LiveRed) else if (card == null) SleeveTime(pos, dur, scrub) else SleeveSeekLine(pos, dur, p, Modifier) }
            Spacer(Modifier.height(if (h < 700.dp) 8.dp else 14.dp))
            // the card's header names the song, so the big title steps aside for it
            if (card == null) {
                SleeveTitle(nav, t, p, Modifier.padding(horizontal = 24.dp), fit, snap, onMore.takeIf { !wide && fit.actions == NowPlayingFit.Actions.MORE_ONLY })
                Spacer(Modifier.height(if (h < 700.dp) 10.dp else 16.dp))
            }
            val grow = if (cramped || wide) 1f else NowPlayingFit.heightGrow(androidx.compose.ui.platform.LocalConfiguration.current.screenHeightDp.toFloat())
            // on a wide screen (the Fold open, a tablet) the row is held to a comfortable width and its buttons are bigger, instead of five small
            // buttons spread across the whole screen (owner, 4 Dec: "…")
            val wideScreen = androidx.compose.ui.platform.LocalConfiguration.current.screenWidthDp >= 600
            // the next song in play order (shuffle included), read afresh each time: a remembered one went stale when the shuffle order was rebuilt
            // after the toggle, and the line vanished for good (owner, 6 Dec). Repeat one has no line: the song plays again.
            val next = if (wide || snap.repeat == RepeatCycle.ONE) null else app.player.upNext(1).firstOrNull()?.second   // (on Lyrics, Visuals and Info too: F)
            // with no line, its room goes to the play row and the row below (owner, 6 Dec: "…")
            val slotH = NowPlayingFit.SLOT_H * grow
            // repeat one: its own line where Up next goes, counting the times round (owner, 6 Dec: "…"), instead of the controls stretching into the room
            val onRepeat = snap.repeat == RepeatCycle.ONE && !wide && card == null && !cramped
            val free = if (next == null && !onRepeat && card == null && !wide && !cramped) NowPlayingFit.freeWithoutUpNext(fit, spare.value + given) else 0f
            val g = NowPlayingFit.given(free, fit.bigControls, slotH)
            if (g != given) SideEffect { given = g }
            if (card == null) SideEffect { onFootGrow(NowPlayingFit.footGrow(free, slotH)) }
            SleeveControls(snap, p, Modifier.padding(horizontal = 16.dp).then(if (wideScreen) Modifier.widthIn(max = 600.dp) else Modifier), fit.bigControls, if (wideScreen) maxOf(grow, 1.3f) else grow,
                tall = NowPlayingFit.transportTall(free, fit.bigControls))
            Spacer(Modifier.height(12.dp))
            val room = spare + if (peekOn) peekH else 0.dp
            // the full line (cover, two lines) from 56 dp of room, a slim one-line one from 28 (owner, 30 Nov: the S22 had room for it; the cover gives up a few dp for it)
            val wantPeek = next != null && room > 28.dp
            val slimPeek = room <= 56.dp
            if (wantPeek != peekOn) SideEffect { peekOn = wantPeek }
            if (peekOn && next != null) {
                val d = LocalDensity.current
                // a height of 0 (a frame with nothing in it) is not kept: the room judged without the line would then never let it back (6 Dec)
                Box(Modifier.onSizeChanged { if (it.height > 0) peekH = with(d) { it.height.toDp() } }) { SleeveUpNextPeek(next, p, slimPeek) { onOpen("queue") } }
            }
            if (onRepeat) SleeveRepeatLine(t)
            // on a phone the Lyrics / Up next / Info / More row sits at the foot of the screen, under every pane
            if (wide) { Spacer(Modifier.height(if (h < 700.dp) 8.dp else 14.dp)); SleeveActions(snap, wide, tab, onOpen, { nav.sheet = playlistPicker(app, nav, t) }, fit.actions, onMore = onMore) }
        }
    }
}

/** A dark-glass icon button for the top bar over the cover: the kit's one button shape (owner, 26 Nov: no circles). */
@Composable
private fun GlassButton(label: String, onClick: () -> Unit, size: Dp = 44.dp, modifier: Modifier = Modifier, content: @Composable () -> Unit) {
    val shape = RoundedCornerShape(Kit.rButtonSmall)
    Box(
        modifier.lively().size(size).clip(shape).background(Glass).focusRing(shape)
            .semantics { contentDescription = label; role = Role.Button }.clickable(onClick = onClick),
        contentAlignment = Alignment.Center,
    ) { content() }
}

/** Three sliders, the Options icon (the app's glyph set has none). */
@Composable
private fun SlidersIcon(tint: Color) {
    Canvas(Modifier.size(22.dp)) {
        val sw = 1.8.dp.toPx(); val r = 2.6.dp.toPx()
        for ((row, knob) in listOf(.25f to .68f, .5f to .32f, .75f to .6f)) {
            val y = size.height * row
            drawLine(tint, Offset(size.width * .1f, y), Offset(size.width * .9f, y), sw, StrokeCap.Round)
            drawCircle(tint, r, Offset(size.width * knob, y))
        }
    }
}

@Composable
private fun SleeveTopBar(snap: PlayerSnap, nav: PlayerNav, t: Track, p: SleevePalette, onOptions: () -> Unit) {
    val app = LocalApp.current
    val ctx = LocalContext.current
    app.userData.rev
    val sleepLeft = rememberSleepLeft(app)
    // on a narrow phone (360 dp) the close button, the DJ, the mic, Options and Retro at 52 dp with 8-10 dp gaps took more than the width, so the
    // last button was pushed off the right edge; there they are 44 dp (still a full touch target) with smaller gaps (owner, 9 Nov: nothing may
    // hang off). The bar stays one row of fixed height, so the cover below it never moves under the buttons.
    BoxWithConstraints(Modifier.fillMaxWidth()) {
    val narrow = maxWidth < 400.dp
    val big = if (narrow) 44.dp else 52.dp
    val gap = if (narrow) 4.dp else 8.dp
    Row(Modifier.fillMaxWidth().heightIn(min = 60.dp).padding(horizontal = if (narrow) 10.dp else 14.dp), verticalAlignment = Alignment.CenterVertically) {
        GlassButton("Close Now Playing", { nav.nowPlaying = false }, big) { GlyphIcon(Glyph.DOWN, Modifier.size(24.dp), Color.White) }
        Spacer(Modifier.width(gap + 2.dp))
        val fallback = app.player.contextName ?: ""
        // the pill takes what it needs from the space left (up to all of it), and the buttons stay against the right edge
        // soft ends, so a name scrolling through the narrow gap between the buttons reads as moving, not cut off (owner, 2 Dec: "QUICK P")
        Box(Modifier.weight(1f).padding(end = 8.dp)
            .graphicsLayer { compositingStrategy = androidx.compose.ui.graphics.CompositingStrategy.Offscreen }
            .drawWithContent {
                drawContent()
                val f = minOf(14.dp.toPx(), size.width / 4)
                drawRect(Brush.horizontalGradient(0f to Color.Transparent, f / size.width to Color.Black, 1f - f / size.width to Color.Black, 1f to Color.Transparent),
                    blendMode = androidx.compose.ui.graphics.BlendMode.DstIn)
            }, contentAlignment = Alignment.Center) {
            SText(
                SleeveText.where(t.album, t.trackNo, fallback),
                // plain centred text as on the web ("THE ALBUM · TRACK 1"), no pill (owner, 26 Nov); a name too long for the room scrolls slowly (12 Nov)
                Modifier.padding(vertical = 7.dp).basicMarquee(iterations = Int.MAX_VALUE, initialDelayMillis = 1500),
                family = SleeveFonts.mono, size = 11f, color = Color.White, spacing = .14f, maxLines = 1,
            )
        }
        // a running sleep timer stays in sight: Options alone would hide it
        if (sleepLeft != null) SleepChip(sleepLeft) { nav.sheet = sleepSheet(app) }
        // the speed is shown when it is not normal, for the same reason
        if (snap.speed != 1f) SText(com.ipodemu.playback.SpeedPolicy.label(snap.speed), Modifier.lively().padding(end = 8.dp).clickable { nav.sheet = speedSheet(app) }, size = 15f, weight = FontWeight.Bold, color = p.main.value)
        // the DJ and the mic, back up here and bigger than before b122 (owner, 8 Nov): white when off, the cover's colour when on
        snap.dj?.let { dj ->
            DjPlainButton(dj, { nav.sheet = djPanelSheet(app, nav) }, { openDjSettings(nav) }, p.main.value, big, glass = true)
            Spacer(Modifier.width(gap))
            DjMicButton(big, tint = Color.White, glass = Glass, lit = p.main.value)
            Spacer(Modifier.width(gap))
        }
        // (no Options button: it only opened the playback part of the ⋯ menu; owner, 12 Dec: "…")
        // Settings always up here, as on the web's player (owner, 25 Nov: "…": it was only in More);
        // on a phone it takes Retro's place (Retro is in More), with room (a tablet, an open Fold) both are here
        // on a wide screen: the 50/50 switch, as the web's swap button (owner, 3 Dec: "…")
        if (androidx.compose.ui.platform.LocalConfiguration.current.let { NowPlayingFit.twoColumns(it.screenWidthDp.toFloat(), it.screenHeightDp.toFloat()) }) {
            val app = LocalApp.current
            val on = NowPlayingFit.sideBySide ?: app.prefs.npSideBySide
            GlassButton(if (on) "One column" else "Side by side", { val v = !on; app.prefs.npSideBySide = v; NowPlayingFit.sideBySide = v }, big) {
                androidx.compose.foundation.Canvas(Modifier.size(22.dp)) {
                    val s = size.minDimension; val sw = 2.dp.toPx(); val r = androidx.compose.ui.geometry.CornerRadius(3.dp.toPx())
                    if (on) { drawRoundRect(Color.White, topLeft = androidx.compose.ui.geometry.Offset(sw, s * .2f), size = androidx.compose.ui.geometry.Size(s - 2 * sw, s * .6f), cornerRadius = r, style = androidx.compose.ui.graphics.drawscope.Stroke(sw)) }
                    else { val w2 = (s - 3 * sw) / 2; for (k in 0..1) drawRoundRect(Color.White, topLeft = androidx.compose.ui.geometry.Offset(sw + k * (w2 + sw), s * .2f), size = androidx.compose.ui.geometry.Size(w2, s * .6f), cornerRadius = r, style = androidx.compose.ui.graphics.drawscope.Stroke(sw)) }
                }
            }
        }
        // (a gap after the switch, as between every other button: it touched Settings, which read as clipped)
        if (androidx.compose.ui.platform.LocalConfiguration.current.let { NowPlayingFit.twoColumns(it.screenWidthDp.toFloat(), it.screenHeightDp.toFloat()) }) Spacer(Modifier.width(gap + 2.dp))
        GlassButton("Settings", { nav.nowPlaying = false; nav.push(Screen.Settings) }, big) { GlyphIcon(Glyph.GEAR, Modifier.size(22.dp), Color.White) }
        if (this@BoxWithConstraints.maxWidth >= 600.dp) { Spacer(Modifier.width(gap + 2.dp)); GlassButton("Retro", { openRetro(ctx) }, big) { GlyphIcon(Glyph.CASSETTE, Modifier.size(22.dp), Color.White) } }
    }
    }
}

@Composable
private fun SleeveTitle(nav: PlayerNav, t: Track, p: SleevePalette, modifier: Modifier, fit: NowPlayingFit.Plan, snap: PlayerSnap, onMore: (() -> Unit)? = null) {
    val app = LocalApp.current
    val fav by app.userData.favState(t)
    val ai = rememberAudioInfo(app, t)
    Row(modifier.fillMaxWidth(), verticalAlignment = Alignment.Bottom, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        val live = com.ipodemu.library.LiveRadio.isLive(t)
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            // live radio: the red LIVE RADIO line with the station's name, the song on air as the title under it (owner, 13 Dec)
            if (live) LiveRadioLine(t, size = 13f)
            // one of FLACie's own live stations: the song as ever, LIVE and the station over it, who is listening under it (owner, 1w2)
            val station = app.stations.view
            if (station != null) StationLine(station.name)
            val (lead, last) = remember(t.title) { SleeveText.split(t.title) }
            val title = remember(lead, last) { buildAnnotatedString { append(lead); withStyle(SpanStyle(fontStyle = FontStyle.Italic)) { append(last) } } }
            // on a short screen the title is smaller, then one line (NowPlayingFit), so the controls below stay on screen
            val screenH = androidx.compose.ui.platform.LocalConfiguration.current.screenHeightDp
            SText(title, family = SleeveFonts.serif, size = minOf(SleeveText.titleSize(fit.layout == NowPlayingFit.Layout.WIDE, screenH, t.title), fit.titleSp, if (fit.layout == NowPlayingFit.Layout.WIDE) 52f else 34f), weight = FontWeight.Normal, maxLines = if (t.title.length > SleeveText.LONG_TITLE) maxOf(fit.titleLines, 3) else fit.titleLines, spacing = -.01f, lineHeight = .98f)
            // what is going on: a short message, or a station's ad break while it lasts, said by the chip under the artist; on a short screen with no
            // chips the break takes the artist's line, as the way back to the station must be there (3s5 A)
            val wide = fit.layout == NowPlayingFit.Layout.WIDE; val chips = fit.chips || wide
            val said = app.ui.snack?.takeIf { it.quiet }; val away = snap.breakOn != null || snap.advertsOn != null
            val onMain = Color(DesignColour.readableOn(p.main.value.toArgb()))
            val breakChip: @Composable () -> Unit = {
                snap.breakOn?.let { SaysChip((if (snap.breakEnding) "Music’s back · " else "Ad break · ") + com.ipodemu.library.LiveRadio.shortName(it), Glyph.RADIO, p.main.value, onMain, "Back", "Back to the radio") { app.player.backToRadio() } }
                    ?: SaysChip("Ad break", Glyph.RADIO, p.main.value, onMain, "Play a song", "Play a song instead") { app.player.askCover() }
            }
            SayingSpot(chips)
            // the artist has this line to itself (owner, 21 Dec, 3t2)
            if (away && !chips) breakChip() else SText(t.artist.ifEmpty { "Unknown Artist" }, Modifier.lively().fingerTall().clickable(enabled = t.artist.isNotEmpty()) {
                nav.nowPlaying = false; nav.push(Screen.Detail(DetailKind.ARTIST, t.albumArtist.ifEmpty { t.artist }))
            }.wrapContentHeight(Alignment.Bottom).padding(bottom = 8.dp), size = 15f, weight = FontWeight.Bold)
            // the quality under it, one chip; no source word (Song info has it), only Jellyfin's mark (4d2). On a
            // short screen it steps aside (the format is in Song info, the download in More), but the Fold open and a tablet always show it (owner, 3 Dec:
            // "…"). While the signal's chip shows, that one says the quality.
            if (chips && said != null) SaysChip(said.text, said.glyph, if (said.warn) Kit.amber else p.main.value, if (said.warn) Kit.onAmber else onMain)
            else if (chips && away) breakChip()
            else if (live) {
                // live: the station's quality ("AAC 127 kbps"), never a file's format or "Streaming"
                if (fit.chips || wide) com.ipodemu.library.LiveRadio.stationOf(t)?.quality?.takeIf { it.isNotEmpty() }?.let { q -> QualityMark(AnnotatedString(q), p.tone.value, p.toneFg.value) }
            } else if ((fit.chips && station == null || wide) && !signalShown(snap)) {
                // its room is kept while the song's facts load, so nothing under it moves; each tag whole or not at all (fit check, 21 Dec)
                WholeRow(Modifier.heightIn(min = 22.dp), gap = 8.dp) {
                    // Streaming in blue for a song that isn't in the library yet
                    if (t.source == com.ipodemu.library.TrackSource.CLOUD) SleeveChip(com.ipodemu.library.TapToEar.label(t), Color(0xCC12233B), Color(0xFF6DB3FF))
                    val main = if (ai.hiRes) "Hi-Res" else ai.codec
                    // gold for Hi-Res, green for lossless; beside Jellyfin's mark any other quality is in the theme colour, as the mark is (4p4, 4p5)
                    val jf = t.source == com.ipodemu.library.TrackSource.JELLYFIN
                    val ground = if (ai.hiRes) Kit.amber else if (ai.lossless) Color(0xFF1D2A1C) else p.tone.value
                    val fg = if (ai.hiRes) Kit.onAmber else if (ai.lossless) Color(0xFFB8F0A8) else if (jf) JellyfinMark.lit(p.main.value, p.tone.value) else p.toneFg.value
                    if (main.isNotEmpty()) QualityMark(buildAnnotatedString { append(main); if (ai.sampling.isNotEmpty()) withStyle(SpanStyle(color = fg.copy(alpha = .8f))) { append(" " + ai.sampling) } }, ground, fg)
                    // where it plays from: Jellyfin's own mark, no word (4d2)
                    if (jf) JellyfinChip(p.main.value, if (main.isEmpty()) p.tone.value else ground, ink = fg.takeIf { main.isNotEmpty() })
                }
            }
            if (station != null) StationStrip(Ink)
            if (fit.chips && !live && station == null) DownloadTagLine(t, size = 13f, showNew = false)
            // the signal's chip takes the quality's place, not Jellyfin's mark: it stands after the chip wherever the quality's row would be (4j3)
            val mark = p.main.value.takeIf { t.source == com.ipodemu.library.TrackSource.JELLYFIN && !live && !(chips && (said != null || away)) && (fit.chips && station == null || wide) }
            SignalWithSource(snap, mark, p.tone.value, size = 13f)
        }
        val heartShape = RoundedCornerShape(Kit.rButtonSmall)
        // live: the heart opens a little sheet, the song on air or the station (owner, 14 Dec), as on the web
        val liveStation = if (live) com.ipodemu.library.LiveRadio.stationOf(t) else null
        if (liveStation != null) LiveHeart(liveStation, app.player.onAir?.takeIf { app.player.onAirPath == t.path }, p.toneFg.value, p.main.value,
            Modifier.clip(heartShape).drawBehind { drawRect(p.tone.value) })
        else if (!live) Box(
            Modifier.lively(sparks = true).size(Kit.sizes(false).icon).clip(heartShape).drawBehind { drawRect(p.tone.value) }.focusRing(heartShape)
                .semantics { contentDescription = if (fav) "Remove from liked songs" else "Add to liked songs"; role = Role.Button }.clickable { app.userData.toggleFavorite(t) },
            contentAlignment = Alignment.Center,
        ) { GlyphIcon(if (fav) Glyph.HEART_FILLED else Glyph.HEART, Modifier.size(24.dp), if (fav) p.main.value else p.toneFg.value) }
        // the shortest screens have no row of slots: More sits here, beside the heart, at no extra height
        if (onMore != null) GlassButton("More options", onMore, Kit.sizes(false).icon, Modifier.helpSpot("more")) { GlyphIcon(Glyph.MORE, Modifier.size(24.dp), Color.White) }
    }
}

/** A row that shows its items in order, each at its own width, and leaves out whole those that no longer fit (never cut: owner's rule). */
object WholeRow {
    /** How many of [widths] fit in [max] with [gap] between them, from the first. */
    fun fitting(widths: List<Int>, gap: Int, max: Int): Int {
        var used = 0
        widths.forEachIndexed { i, w -> val next = used + (if (i > 0) gap else 0) + w; if (next > max) return i; used = next }
        return widths.size
    }
}

@Composable
private fun WholeRow(modifier: Modifier = Modifier, gap: androidx.compose.ui.unit.Dp, content: @Composable () -> Unit) =
    androidx.compose.ui.layout.Layout(content, modifier) { ms, c ->
        val g = gap.roundToPx()
        val ps = ms.map { it.measure(androidx.compose.ui.unit.Constraints()) }
        val n = WholeRow.fitting(ps.map { it.width }, g, c.maxWidth)
        val shown = ps.take(n)
        val w = shown.sumOf { it.width } + g * (shown.size - 1).coerceAtLeast(0)
        val h = shown.maxOfOrNull { it.height } ?: 0
        val left = leftOut(ps, shown)
        layout(w.coerceIn(c.minWidth, c.maxWidth), h.coerceIn(c.minHeight, c.maxHeight)) {
            left.forEach { it.place(0, 0) }
            var x = 0
            shown.forEach { pl -> pl.placeRelative(x, (h - pl.height) / 2); x += pl.width + g }
        }
    }

/** A small chip in the web's look, small square-cornered mono capitals (owner, 26 Nov: the web's Now Playing looked better than the round pills). */
@Composable
private fun SleeveChip(text: String, bg: Color, fg: Color) = FormatTag(text, bg = bg, fg = fg)

/** The quality's chip ("HI-RES 24-BIT / 48 KHZ"): the same look, words only (4j3), as on the web. */
@Composable
private fun QualityMark(text: AnnotatedString, bg: Color, fg: Color) =
    Box(Modifier.clip(RoundedCornerShape(Kit.rFormat)).drawBehind { drawRect(bg) }) { FormatTag(text, bg = Color.Transparent, fg = fg) }

// ---- the ring: the song's loudness round the play button -----------------------------------------------------------------

/** The song's loudness shape: from disk when it has been worked out before, else decoded once in the background (null, and so level bars, until then). */
@Composable
private fun rememberWaveShape(t: Track): State<IntArray?> {
    val app = LocalApp.current
    return produceState<IntArray?>(null, t.path) {
        value = null
        val t0 = android.os.SystemClock.elapsedRealtime()
        var first = true
        // a still shape once one is known for the whole song (saved, from the player's cache, or exact); the frame rests level until then
        WaveAnalyzer.shapes(app, t).collect { s ->
            if (first) { first = false; android.util.Log.i("FLACieWave", "first shape for ${t.title} after ${android.os.SystemClock.elapsedRealtime() - t0} ms (${s.count { it >= 0 }} of ${s.size} bars known)") }
            value = s
        }
    }
}

@Composable
private fun SleeveControls(snap: PlayerSnap, p: SleevePalette, modifier: Modifier, big: Boolean, grow: Float = 1f, tall: Float = 1f) {
    val app = LocalApp.current
    // shuffle | previous | play | next | repeat, big (owner, 26 Nov: car mode's feel), play the biggest.
    // NowPlayingFit says big or a step down; only a very narrow screen shrinks them further, gaps too, so the three always fit
    // a live station has its own order and only goes forwards; Next asks the others (owner, 1v1)
    val onStation = app.stations.on
    val noOrder = onStation || snap.track?.let { com.ipodemu.library.LiveRadio.isLive(it) } == true
    BoxWithConstraints(modifier.fillMaxWidth().widthIn(max = 520.dp)) {
        // fixed sizes from design/tokens.json, the web's too (owner, 29 Nov: the phone's shuffle was a stretched bar, the web's a square: "ONE APP");
        // only a screen too narrow for the five shrinks them all together
        val base = Kit.transport(!big, short = androidx.compose.ui.platform.LocalConfiguration.current.screenHeightDp < KitTokens.SHORT_BELOW_H)
        val need = (base.toggleW * 2 + base.skipW * 2 + base.playW).value + 4 * 10f
        // [tall] > 1 when the Up next line isn't there: the buttons take its room, taller always, wider as far as the row allows (owner, 6 Dec)
        val kw = (maxWidth.value / need).coerceAtMost(tall)
        val kh = if (tall > 1f) tall else kw
        val ki = minOf(kh, 1.25f)
        // a row wider than the five need: they widen to share it, with the same 10 dp gaps, instead of the room becoming big gaps that left shuffle and
        // repeat stranded at the edges (owner, 6 Dec: "…")
        val fill = (maxWidth.value / need).coerceIn(1f, 1.6f)
        val ts = if (tall > 1f) TransportSizes(base.toggleW * kw, base.toggleH * kh, base.skipW * kw, base.skipH * kh, base.playW * kw, base.playH * kh, base.icon * ki, base.playIcon * ki)
            else if (fill > 1.01f) TransportSizes(base.toggleW * fill, base.toggleH, base.skipW * fill, base.skipH, base.playW * fill, base.playH, base.icon, base.playIcon)
            else base
        val k = if (tall > 1f || fill > 1.01f) 1f else kw
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.size(ts.toggleW * k, ts.toggleH * k)) { SleeveToggleFill(Glyph.SHUFFLE, if (snap.shuffle) "Shuffle on" else "Shuffle off", snap.shuffle && !noOrder, p, ts.toggleH.value * k, ts.icon, usable = !noOrder) { app.shuffleTap() } }
            Box(if (onStation) Modifier.graphicsLayer { alpha = .4f } else Modifier) { SleevePillButton(Glyph.PREV, "Previous", p, sized = ts, k = k) { app.player.prev() } }
            SleevePlay(snap.playing, p, focus = true, sized = ts, k = k) { app.player.toggle() }
            SleevePillButton(Glyph.NEXT, if (onStation) "Ask to skip" else "Next", p, sized = ts, k = k) { app.player.next() }
            Box(Modifier.size(ts.toggleW * k, ts.toggleH * k)) {
                SleeveToggleFill(if (snap.repeat == RepeatCycle.ONE) Glyph.REPEAT_ONE else Glyph.REPEAT, RepeatCycle.label(snap.repeat), snap.repeat != RepeatCycle.OFF && !noOrder, p, ts.toggleH.value * k, ts.icon, usable = !noOrder) { repeatTap(app) }
            }
        }
        // an audiobook, a podcast or a long item, or a changed speed: back 10 / forward 10 under the play row (owner, 19 Dec, 3c1: "…"), as the web's (it had only the
        // screen reader's actions; found in the 19 Dec audit, 3b5)
        val t = snap.track
        if (t != null && !com.ipodemu.library.LiveRadio.isLive(t) && com.ipodemu.playback.SpeedPolicy.showLongItemControls(t.genre, t.durationMs, snap.speed))
            Row(Modifier.padding(top = 10.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                SmallButton("−10 s", { app.player.skipBy(-10_000L) }, Modifier.semantics { contentDescription = "Back 10 seconds" })
                SmallButton("+10 s", { app.player.skipBy(10_000L) }, Modifier.semantics { contentDescription = "Forward 10 seconds" })
            }
        }
    }
}

/**
 * The time (or, while a card covers the frame, the seek line) with shuffle at its left and repeat at its right: the room beside the time is
 * used rather than left empty (owner, 26 Nov).
 */
@Composable
private fun SleeveTimeRow(snap: PlayerSnap, p: SleevePalette, modifier: Modifier, toggles: Boolean = true, middle: @Composable () -> Unit) {
    val app = LocalApp.current
    // layout B (1g-2): Shuffle and Repeat are in the slot row, so the time or the seek line has the whole width (it was squashed between them)
    if (!toggles) { Box(modifier.fillMaxWidth(), contentAlignment = Alignment.Center) { middle() }; return }
    Row(modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        SleeveToggle(Glyph.SHUFFLE, if (snap.shuffle) "Shuffle on" else "Shuffle off", snap.shuffle && !app.stationOrder, p, usable = !app.stationOrder) { app.shuffleTap() }
        Box(Modifier.weight(1f).padding(horizontal = 12.dp), contentAlignment = Alignment.Center) { middle() }
        // off, all (the queue starts again at its end, Autoplay adds nothing), one; a short note says which, as the glyph alone did not
        SleeveToggle(if (snap.repeat == RepeatCycle.ONE) Glyph.REPEAT_ONE else Glyph.REPEAT, RepeatCycle.label(snap.repeat), snap.repeat != RepeatCycle.OFF && !app.stationOrder, p, usable = !app.stationOrder) { repeatTap(app) }
    }
}

/** Shuffle or repeat: a 48 dp rounded square of glass; on, it is lit: a fill tinted with the cover's colour and the icon in it (no dot: owner, 27 Nov,
 *  "…"; the web does the same). Repeat one keeps its "1" glyph. */
@Composable
private fun SleeveToggle(g: Glyph, label: String, on: Boolean, p: SleevePalette, usable: Boolean = true, onClick: () -> Unit) {
    val shape = RoundedCornerShape(Kit.rButtonSmall)
    Box(
        Modifier.faintUnless(usable).lively().size(NowPlayingFit.ROUND.dp).clip(shape).drawBehind { drawRect(if (on) p.main.value.copy(alpha = .22f) else Glass) }.focusRing(shape)
            .semantics { contentDescription = label; role = Role.Button }.clickable(onClick = onClick),
        contentAlignment = Alignment.Center,
    ) { GlyphIcon(g, Modifier.size(22.dp), if (on) p.main.value else InkDim) }
}

/** Shuffle or repeat at an end of the play row: as wide as its share of the row, [h] dp tall (smaller than previous / next), lit when on. */
@Composable
private fun SleeveToggleFill(g: Glyph, label: String, on: Boolean, p: SleevePalette, h: Float, icon: Dp = 22.dp, usable: Boolean = true, onClick: () -> Unit) {
    val shape = RoundedCornerShape(KitTokens.rToggle)
    Box(
        Modifier.faintUnless(usable).lively().fillMaxWidth().height(h.dp).clip(shape).drawBehind { drawRect(if (on) p.main.value.copy(alpha = KitTokens.ON_TINT) else Glass) }.focusRing(shape)
            .semantics { contentDescription = label; role = Role.Button; stateDescription = if (on) "On" else "Off" }.clickable(onClick = onClick),
        contentAlignment = Alignment.Center,
    ) { GlyphIcon(g, Modifier.size(icon), if (on) p.main.value else InkDim) }
}

/** The DJ button at the left of the controls: the icon in the cover's colour while the DJ is on for this queue, dim when off; a long press opens its settings. */
@OptIn(androidx.compose.foundation.ExperimentalFoundationApi::class)
@Composable
private fun DjPlainButton(on: Boolean, onClick: () -> Unit, onLong: () -> Unit, accent: Color, size: Dp, glass: Boolean = false) {
    val shape = RoundedCornerShape(Kit.rButtonSmall)
    Box(
        Modifier.lively().size(size).clip(shape).background(if (glass) Glass else Color.Transparent).focusRing(shape)
            .semantics { contentDescription = djLabel(on); role = Role.Button; stateDescription = if (on) "On" else "Off" }
            .combinedClickable(onClick = onClick, onLongClick = onLong),
        contentAlignment = Alignment.Center,
    ) { GlyphIcon(Glyph.DJ, Modifier.size(size * .48f), if (on) accent else if (glass) Color.White else InkDim) }
}

/** Previous and next: the kit's rounded rectangle in the cover's tone, big unless the screen is tight ([big]); [k] shrinks it on a very narrow one. */
@Composable
private fun SleevePillButton(g: Glyph, label: String, p: SleevePalette, k: Float = 1f, big: Boolean = true, fill: Boolean = false, sized: TransportSizes? = null, onClick: () -> Unit) {
    val src = remember { MutableInteractionSource() }
    // [sized]: the play row's fixed size from design/tokens.json (shared with the web)
    val shape = RoundedCornerShape(if (sized != null) KitTokens.rSkip else Kit.rButton)
    val w = sized?.skipW?.value ?: if (big) NowPlayingFit.PILL_W else NowPlayingFit.PILL_W_TIGHT
    val h = sized?.skipH?.value ?: if (big) NowPlayingFit.PILL_H else NowPlayingFit.PILL_H_TIGHT
    Box(
        (if (fill) Modifier.fillMaxWidth().height(h.dp * k) else Modifier.size(w.dp * k, h.dp * k)).lively()
            .clip(shape).drawBehind { drawRect(p.tone.value) }.focusRing(shape)
            .semantics { contentDescription = label; role = Role.Button }.clickable(src, null, onClick = onClick),
        contentAlignment = Alignment.Center,
    ) { GlyphIcon(g, Modifier.size(sized?.icon ?: if (big) 28.dp else 24.dp), p.toneFg.value) }
}

/**
 * The seek bar as a FRAME round the cover (the web's PC player, flacie.js npWave drawFrame): bars standing out from a rounded square just outside the
 * picture, as long as the song is loud there, starting at 12 o'clock and going clockwise, the played part in the cover's colour. A press on the frame
 * seeks there and dragging scrubs (the seek happens on release); a tap on the picture itself plays or pauses.
 */
@Composable
private fun SleeveFrame(snap: PlayerSnap, t: Track, p: SleevePalette, side: Dp, pos: State<Long>, dur: State<Long>, scrub: androidx.compose.runtime.MutableFloatState, compact: Boolean = false) {
    val app = LocalApp.current
    val shape by rememberWaveShape(t)
    Box {
        val carried = app.player.carriedOn?.takeIf { it.first == t.path }?.second
        CoverFrame(t.artKey, snap.playing, shape, p, side, pos, dur, scrub, compact, shared = true, mark = carried,
            onSeek = { app.player.seekTo(it) }, onToggle = { app.player.toggle() }, onSkip = { app.player.skipBy(it) }, onFast = { app.player.holdFast(it) })
        // live radio: a LIVE tag on the cover (owner, 13 Dec)
        if (com.ipodemu.library.LiveRadio.isLive(t)) LiveTag(Modifier.align(Alignment.TopCenter).padding(top = 10.dp))
        // where Listen picked the song up: said in words on the cover's foot (no height of its own, so nothing below moves); a press goes back there
        if (carried != null && snap.breakOn == null) Row(
            Modifier.align(Alignment.BottomCenter).lively().padding(bottom = (if (compact) NowPlayingFit.COMPACT_BAND.dp else NowPlayingFit.normalBand(side.value).dp) + 12.dp)
                .clip(RoundedCornerShape(10.dp)).background(Color(0xCC000000)).clickable(onClickLabel = "Go back there") { app.player.seekTo(carried) }
                .heightIn(min = 40.dp).padding(horizontal = 12.dp, vertical = 4.dp),
            verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Box(Modifier.size(4.dp, 14.dp).clip(RoundedCornerShape(2.dp)).background(ListenGold))
            SText("Carried on from Listen · %d:%02d".format(carried / 60_000, carried / 1000 % 60), size = 13f, weight = FontWeight.SemiBold, color = ListenGold)
        }
    }
}

/** The place Listen carried a song on from, on the seek bar (the web's #ffc94d). */
private val ListenGold = Color(0xFFFFC94D)

/**
 * The frame and the cover inside it, for this phone's song ([SleeveFrame]) or another device's (the remote, whose loudness is not known here, so its
 * bars rest level). [onSeek] takes a place in ms, [onSkip] a step in ms; [shared] lets the mini player's cover fly into this one.
 */
/** A double tap on the cover, as YouTube's (owner, 19 Dec, 3c1): its left half goes back 10 seconds, its right half forward 10. */
internal object CoverDoubleTap {
    fun skipMs(x: Float, width: Float): Long = if (x < width / 2f) -10_000L else 10_000L
}

@Composable
private fun CoverFrame(
    artKey: String?, playing: Boolean, shape: IntArray?, p: SleevePalette, side: Dp, pos: State<Long>, dur: State<Long>, scrub: androidx.compose.runtime.MutableFloatState,
    compact: Boolean, shared: Boolean, mark: Long? = null, onSeek: (Long) -> Unit, onToggle: () -> Unit, onSkip: (Long) -> Unit, onFast: ((Boolean) -> Unit)? = null,
) {
    // no room left for a cover (320 dp, big text, a live station's own buttons): none, instead of one smaller than nothing, which stopped the app (25 Dec)
    if (!NowPlayingFit.coverShows(side.value, compact)) return
    // the gesture below outlives a recomposition, so it calls the newest lambdas (the remote's device report changes under it)
    val toggleNow by androidx.compose.runtime.rememberUpdatedState(onToggle)
    val seekNow by androidx.compose.runtime.rememberUpdatedState(onSeek)
    val fastNow by androidx.compose.runtime.rememberUpdatedState(onFast)
    var fast by remember { mutableStateOf(false) }
    val skipNow by androidx.compose.runtime.rememberUpdatedState(onSkip)
    // the last double tap's side (-1 back, 1 forward) and when, for the "−10 s" / "+10 s" that shows on that side for a moment
    var tapSkip by remember { mutableStateOf(0 to 0L) }
    val density = LocalDensity.current
    // the frame's width: room for the gap and the bars on each side of the cover (the web uses 40 px on a PC; a phone gets a little less). On a short
    // screen the band is compact (NowPlayingFit): shorter bars, the same 3 dp bars at the same spacing, so the graph keeps its detail
    val frameW = if (compact) NowPlayingFit.COMPACT_BAND.dp else NowPlayingFit.normalBand(side.value).dp
    val gap = NowPlayingFit.gap(compact).dp
    val cover = side - frameW * 2
    val corner = cover * .06f
    val geo = remember(side, compact, density) { with(density) { FrameSeek(cover.toPx(), corner.toPx(), gap.toPx()) } }
    val bw = with(density) { 3.dp.toPx() }
    val n = remember(geo, bw) { geo.bars(bw) }
    val heights = remember(shape, n) { WaveBars.heights(shape, n) }
    fun fraction() = if (scrub.floatValue >= 0f) scrub.floatValue else if (dur.value > 0) (pos.value.toFloat() / dur.value).coerceIn(0f, 1f) else 0f
    fun seek(f: Float) { val d = dur.value; if (d > 0) seekNow((f.coerceIn(0f, 1f) * d).toLong()) }
    // how many bars are played: only a change in this whole number repaints the frame (not every 250 ms tick)
    val played by remember(n) { derivedStateOf { (0 until n).count { RingSeek.isPlayed(it, n, fraction()) } } }
    // the bar being played fills little by little, as the web's does, instead of the frame moving a whole bar at a time (3e8): where the song is between
    // two readings of its place, a quarter of a second apart, is worked out from the clock
    val between = remember { androidx.compose.runtime.mutableLongStateOf(0L) }
    val moving = playing && Tweaks.motion
    SeenEffect(moving, n) {
        var last = pos.value; var at = android.os.SystemClock.elapsedRealtime()
        while (moving) {
            val now = android.os.SystemClock.elapsedRealtime()
            if (pos.value != last) { last = pos.value; at = now }
            between.longValue = (now - at).coerceAtMost(400)
            kotlinx.coroutines.delay(RingSeek.lookEveryMs(n, dur.value))
        }
        between.longValue = 0L
    }
    // (which bar, and how full: read by the one small drawing over the frame, so nothing else is drawn again)
    val filling by remember(n) { derivedStateOf {
        val f = if (scrub.floatValue >= 0f || dur.value <= 0) fraction() else ((pos.value + between.longValue).toFloat() / dur.value).coerceIn(0f, 1f)
        (f * n + .5f).toInt() to RingSeek.filling(n, f)
    } }
    Box(
        Modifier.size(side)
            .semantics {
                contentDescription = "Seek"
                stateDescription = ScrubModel.stateDescription(pos.value, dur.value)
                progressBarRangeInfo = ProgressBarRangeInfo(fraction(), 0f..1f)
                setProgress { f -> seek(f); true }
                customActions = listOf(
                    CustomAccessibilityAction("Back 10 seconds") { onSkip(-10_000L); true },
                    CustomAccessibilityAction("Forward 10 seconds") { onSkip(10_000L); true },
                )
            }
            .pointerInput(geo) {
                awaitEachGesture {
                    val down = awaitFirstDown(requireUnconsumed = true)
                    val cx = size.width / 2f; val cy = size.height / 2f
                    val f0 = geo.fraction(down.position.x - cx, down.position.y - cy)
                    if (f0 == null) {
                        down.consume()
                        // on the picture: a tap plays or pauses (a finger that slides far away is not a tap); held still while playing, the song
                        // runs at 2x until the finger lifts (owner, 30 Nov), and lifting then is not a tap
                        var moved = false
                        val t0 = System.nanoTime()
                        try {
                            while (true) {
                                val ev = withTimeoutOrNull(50L) { awaitPointerEvent() }
                                val c = ev?.changes?.firstOrNull { it.id == down.id }
                                if (ev != null && c == null) break
                                if (c != null && (c.position - down.position).getDistance() > viewConfiguration.touchSlop) moved = true
                                if (!fast && !moved && playing && fastNow != null && (System.nanoTime() - t0) / 1_000_000 >= viewConfiguration.longPressTimeoutMillis) {
                                    fast = true; fastNow?.invoke(true)
                                }
                                if (c != null && !c.pressed) {
                                    c.consume()
                                    if (!moved && !fast) {
                                        // a second tap soon after is a double tap: 10 seconds back or on, by the side; otherwise the tap plays or pauses
                                        val again = withTimeoutOrNull(viewConfiguration.doubleTapTimeoutMillis) { awaitFirstDown(requireUnconsumed = false) }
                                        if (again != null) { again.consume(); val d = CoverDoubleTap.skipMs(again.position.x, size.width.toFloat()); skipNow(d); tapSkip = (if (d < 0) -1 else 1) to System.nanoTime() }
                                        else toggleNow()
                                    }
                                    break
                                }
                            }
                        } finally { if (fast) { fast = false; fastNow?.invoke(false) } }
                        return@awaitEachGesture
                    }
                    // on the frame: nothing is claimed until SeekIntent says tap or scrub; a swipe goes on to the page untouched (owner, 11 Nov)
                    val t0 = System.nanoTime(); var at = down.position; var released = false
                    var kind = SeekIntent.Kind.WAIT
                    while (kind == SeekIntent.Kind.WAIT) {
                        val ev = withTimeoutOrNull(20L) { awaitPointerEvent() }
                        if (ev != null) {
                            val c = ev.changes.firstOrNull { it.id == down.id }
                            if (c == null) { kind = SeekIntent.Kind.SWIPE; break }
                            at = c.position; released = !c.pressed
                        }
                        // the ring's sides run up and down, its top and bottom across: which way the finger moves along it, which way across
                        val m = at - down.position
                        val side = kotlin.math.abs(down.position.x - cx) > kotlin.math.abs(down.position.y - cy)
                        val along = kotlin.math.abs(if (side) m.y else m.x); val across = kotlin.math.abs(if (side) m.x else m.y)
                        kind = SeekIntent.decide((System.nanoTime() - t0) / 1_000_000, m.getDistance(), viewConfiguration.touchSlop, released, along, across)
                    }
                    when (kind) {
                        SeekIntent.Kind.SWIPE -> return@awaitEachGesture
                        SeekIntent.Kind.TAP -> { currentEvent.changes.forEach { it.consume() }; seek(f0); return@awaitEachGesture }
                        else -> {}
                    }
                    scrub.floatValue = geo.nearest(at.x - cx, at.y - cy)
                    currentEvent.changes.forEach { it.consume() }
                    while (true) {
                        val ev = awaitPointerEvent()
                        val c = ev.changes.firstOrNull { it.id == down.id } ?: break
                        if (!c.pressed) { c.consume(); break }
                        c.consume()
                        scrub.floatValue = geo.nearest(c.position.x - cx, c.position.y - cy)
                    }
                    if (scrub.floatValue >= 0f) seek(scrub.floatValue)
                    scrub.floatValue = -1f
                }
            },
        contentAlignment = Alignment.Center,
    ) {
        val rest = Color(0x38F4EFE6)
        Canvas(Modifier.fillMaxSize()) {
            val maxL = (frameW - gap - 4.dp).toPx()
            val inset = 1.5.dp.toPx(); val minL = 3.dp.toPx()
            val on = p.main.value
            val upTo = played
            // where Listen carried the song on from: three full-height gold bars, as the web
            val gold = mark?.takeIf { dur.value > 0 }?.let { minOf(n - 1, (it.toFloat() / dur.value * n).toInt().coerceAtLeast(0)) } ?: -9
            for (i in 0 until n) {
                val marked = kotlin.math.abs(i - gold) <= 1
                val w = geo.walk((i + .5f) / n)
                val len = if (marked) maxL else max(minL, heights[i] * maxL)
                val x = center.x + w[0]; val y = center.y + w[1]
                drawLine(if (marked) ListenGold else if (i < upTo) on else rest, Offset(x + w[2] * inset, y + w[3] * inset), Offset(x + w[2] * (len - inset), y + w[3] * (len - inset)), bw, StrokeCap.Round)
            }
        }
        Canvas(Modifier.fillMaxSize()) {
            val (i, full) = filling
            val gold = mark?.takeIf { dur.value > 0 }?.let { minOf(n - 1, (it.toFloat() / dur.value * n).toInt().coerceAtLeast(0)) } ?: -9
            if (i !in 0 until n || kotlin.math.abs(i - gold) <= 1) return@Canvas
            val inset = 1.5.dp.toPx()
            fun bar(k: Int, a: Float) { val w = geo.walk((k + .5f) / n); val l = max(3.dp.toPx(), heights[k] * (frameW - gap - 4.dp).toPx()); val x = center.x + w[0]; val y = center.y + w[1]
                drawLine(p.main.value.copy(alpha = a), Offset(x + w[2] * inset, y + w[3] * inset), Offset(x + w[2] * (l - inset), y + w[3] * (l - inset)), bw, StrokeCap.Round) }
            // (the clock can be a bar ahead of the last reading: the ones in between are full already)
            for (k in played.coerceAtLeast(i - 2) until i) if (kotlin.math.abs(k - gold) > 1) bar(k, 1f)
            if (full > 0f) bar(i, full)
        }
        // it breathes with the music (4j4): only its layer is scaled, nothing is measured or drawn again, and it rests while paused, unseen, on battery saver or switched off
        val swell = remember { androidx.compose.runtime.mutableFloatStateOf(0f) }
        val breathes = playing && Tweaks.ambient && VizCover.on(LocalApp.current.prefs)
        SeenEffect(breathes, heights) {
            val t0 = android.os.SystemClock.elapsedRealtime()
            while (breathes) {
                val x = fraction() * (n - 1); val i = x.toInt().coerceIn(0, n - 1); val a = heights[i]; val b = heights[minOf(n - 1, i + 1)]
                swell.floatValue = VizCover.swell((android.os.SystemClock.elapsedRealtime() - t0) / 1000f, a + (b - a) * (x - i))
                kotlinx.coroutines.delay(VizCover.STEP_MS)
            }
            // back to rest softly, not in one jump
            while (swell.floatValue > .0004f) { swell.floatValue *= .8f; kotlinx.coroutines.delay(16) }
            swell.floatValue = 0f
        }
        // the cover, rounded, with a soft shadow; a tap on it is play / pause (handled above, so a press on the frame never reaches it)
        ArtImage(
            artKey,
            // the cover that opened the player (the mini player's, or a row's) flies into this one and back (SharedCover.kt)
            Modifier.size(cover).graphicsLayer { val k = 1f + swell.floatValue; scaleX = k; scaleY = k }.coverFlightEnd(artKey, home = false, into = CoverFlights.PLAYER).then(if (shared) Modifier.sharedCover(corner) else Modifier).shadow(24.dp, RoundedCornerShape(corner), clip = false, ambientColor = Color.Black, spotColor = Color.Black)
                .semantics { contentDescription = if (playing) "Pause" else "Play"; role = Role.Button },
            corner = corner, full = true,
        )
        if (tapSkip.first != 0) {
            val shown = remember(tapSkip) { androidx.compose.animation.core.Animatable(1f) }
            LaunchedEffect(tapSkip) { shown.animateTo(0f, tween(700, delayMillis = 250)) }
            Box(Modifier.align(if (tapSkip.first < 0) Alignment.CenterStart else Alignment.CenterEnd).padding(horizontal = frameW + 16.dp)
                .graphicsLayer { alpha = shown.value; val k = 1.15f - .15f * shown.value; scaleX = k; scaleY = k }
                .background(Color(0xCC000000), RoundedCornerShape(12.dp)).padding(horizontal = 12.dp, vertical = 6.dp)) {
                SText(if (tapSkip.first < 0) "◀◀  10 s" else "10 s  ▶▶", family = SleeveFonts.mono, size = 15f, weight = FontWeight.SemiBold, color = Color.White)
            }
        }
        // held at 2x: the tag sits in the middle of the cover, like the -10/+10 tag (owner, 20 Dec 3e2)
        if (fast) Box(Modifier.align(Alignment.Center).background(Color(0xCC000000), RoundedCornerShape(12.dp)).padding(horizontal = 12.dp, vertical = 6.dp)) {
            SText("2x  ▶▶", family = SleeveFonts.mono, size = 15f, weight = FontWeight.SemiBold, color = Color.White)
        }
    }
}

/**
 * The play button: a rounded square in the cover's colour with dark text, between the previous and next pills (the web phone's 76 x 60).
 * [focus] hands it the focus when the player opens, for a keyboard or remote; [onClick] plays or pauses this phone, or the device being controlled.
 */
@Composable
private fun SleevePlay(playing: Boolean, p: SleevePalette, k: Float = 1f, big: Boolean = true, focus: Boolean = false, label: String? = null, fill: Boolean = false, sized: TransportSizes? = null, onClick: () -> Unit) {
    val playFocus = remember { FocusRequester() }
    if (focus) LaunchedEffect(Unit) { try { playFocus.requestFocus() } catch (_: Exception) {} }
    val src = remember { MutableInteractionSource() }
    val focused by src.collectIsFocusedAsState()
    val keys = androidx.compose.ui.platform.LocalInputModeManager.current.inputMode == androidx.compose.ui.input.InputMode.Keyboard
    val shape = RoundedCornerShape(if (sized != null) KitTokens.rPlay else Kit.rButton)
    val w = sized?.playW?.value ?: if (big) NowPlayingFit.PLAY_W else NowPlayingFit.PLAY_W_TIGHT
    val h = sized?.playH?.value ?: if (big) NowPlayingFit.PLAY_H else NowPlayingFit.PLAY_H_TIGHT
    Box(
        (if (fill) Modifier.fillMaxWidth().height(h.dp * k) else Modifier.size(w.dp * k, h.dp * k)).lively(sparks = true)
            .clip(shape).drawBehind { drawRect(p.main.value) }
            // the ring only for a keyboard or remote: the player hands focus to play when it opens, and a finger should not see that
            .then(if (focused && keys) Modifier.border(3.dp, Ink, shape) else Modifier)
            .focusRequester(playFocus)
            .semantics { contentDescription = label ?: if (playing) "Pause" else "Play"; role = Role.Button }
            .clickable(src, null, onClick = onClick),
        contentAlignment = Alignment.Center,
    ) {
        androidx.compose.animation.AnimatedContent(playing, label = "sleevePlay", transitionSpec = {
            if (Tweaks.motion) (androidx.compose.animation.fadeIn(tween(140)) + androidx.compose.animation.scaleIn(tween(160), initialScale = .6f)) togetherWith
                (androidx.compose.animation.fadeOut(tween(90)) + androidx.compose.animation.scaleOut(tween(120), targetScale = .6f))
            else EnterTransition.None togetherWith ExitTransition.None
        }) { playing -> GlyphIcon(if (playing) Glyph.PAUSE else Glyph.PLAY, Modifier.size(sized?.playIcon ?: if (big) 36.dp else 30.dp), Color(DesignColour.readableOn(p.main.value.toArgb()))) }
    }
}
/** "1:36 / 4:12" under the ring; while the ring is being dragged the first time is where the finger is. */
@Composable
private fun SleeveTime(pos: State<Long>, dur: State<Long>, scrub: State<Float>) {
    val s = scrub.value
    val d = dur.value
    val text = buildAnnotatedString {
        append(fmtTime(if (s >= 0f) (s * d).toLong() else pos.value))
        withStyle(SpanStyle(color = InkDim)) { append(" / " + fmtTime(d.coerceAtLeast(0))) }
    }
    // a tap on the time goes back to the start of the song, however near the end (owner, 3 Dec: "…"); 48 dp tall to hit
    val app = LocalApp.current
    SText(text, Modifier.lively().padding(top = 2.dp).clip(RoundedCornerShape(10.dp)).clickable { app.player.seekTo(0L) }
        .semantics { contentDescription = "Back to the start of the song"; role = androidx.compose.ui.semantics.Role.Button }.heightIn(min = 40.dp).padding(horizontal = 12.dp, vertical = 8.dp),
        family = SleeveFonts.mono, size = 15f, weight = FontWeight.Medium, align = TextAlign.Center)
}

/** Lyrics or Info in a card over the cover's place, with its name, the song and a way back to the cover at the top; the content scrolls inside it. */
@Composable
private fun SleeveCard(id: String, snap: PlayerSnap, t: Track, p: SleevePalette, size: Modifier, nav: PlayerNav, onTab: (String) -> Unit = {}, onClose: () -> Unit) {
    val shape = RoundedCornerShape(28.dp)
    val open = id == "lyrics" || id == "viz"   // the lyrics and the graphs sit straight on the page's ground: no box round them
    Column(if (open) size.padding(start = 8.dp, top = 4.dp) else size.clip(shape).background(Color(0x38000000)).border(1.dp, Color(0x1FF4EFE6), shape).padding(start = 16.dp, end = 8.dp, top = 8.dp)) {
        // F (owner, 15 Dec, queue 1l6): no tabs at the top, the foot buttons switch the pages ("…") and the
        // lit one goes back to the cover; the Up next line stays under the controls as on the cover
        Spacer(Modifier.height(8.dp))
        Box(Modifier.weight(1f).fillMaxWidth().padding(end = 12.dp).fadeEdges(top = 12.dp, bottom = timingFade(id, t, 28.dp))) {
            if (id == "lyrics") SleeveLyrics(t, snap.playing, big = true)
            else TrackInfoPanel(t, snap, Modifier.fillMaxSize(), tint = p.main.value, tone = p.tone.value, ground = p.ground.value, nav = nav, lyricsSource = rememberLyricsSource(t),
                part = if (id == "viz") "viz" else "details")
        }
    }
}

/** While a card covers the frame, the seek is a plain line: the time at each end, the played part in the cover's colour; tap or drag to seek. */
@Composable
private fun SleeveSeekLine(pos: State<Long>, dur: State<Long>, p: SleevePalette, modifier: Modifier) {
    val app = LocalApp.current
    var drag by remember { mutableFloatStateOf(-1f) }
    // where it was let go, held until the song gets there (or 1.5 s), so the thumb does not jump back to the old place first (owner, 30 Nov)
    var held by remember { mutableFloatStateOf(-1f) }
    var heldAt by remember { mutableLongStateOf(0L) }
    val d = dur.value.coerceAtLeast(1)
    val now = (pos.value.toFloat() / d).coerceIn(0f, 1f)
    if (held >= 0f && (kotlin.math.abs(now - held) * d < 1500f || System.currentTimeMillis() - heldAt > 1500)) SideEffect { held = -1f }
    val frac = if (drag >= 0f) drag else if (held >= 0f) held else now
    Column(modifier.fillMaxWidth().padding(top = 12.dp)) {
        Box(
            Modifier.fillMaxWidth().height(44.dp)
                .semantics { contentDescription = "Seek"; stateDescription = fmtTime((frac * d).toLong()) + " of " + fmtTime(d) }
                // one gesture, claimed the moment the finger is down: Lyrics and Info sit in a pager that swipes sideways, and a drag that had to
                // travel first before it counted was often taken by the pager (the page turned instead of the song moving; owner, 30 Nov). A tap
                // and a drag both end where the finger lifts
                .pointerInput(Unit) {
                    awaitEachGesture {
                        val down = awaitFirstDown(requireUnconsumed = false)
                        down.consume()
                        drag = (down.position.x / size.width).coerceIn(0f, 1f)
                        while (true) {
                            val ev = awaitPointerEvent()
                            val c = ev.changes.firstOrNull { it.id == down.id } ?: break
                            c.consume()
                            drag = (c.position.x / size.width).coerceIn(0f, 1f)
                            if (!c.pressed) break
                        }
                        if (drag >= 0f) {
                            held = drag; heldAt = System.currentTimeMillis()
                            app.player.seekTo((drag * app.player.durationMs).toLong())
                        }
                        drag = -1f
                    }
                }
                .drawBehind {
                    // a little bolder than a hairline, and a tall rounded-rectangle thumb, the kit's button shape (owner, 26 Nov: "too plain")
                    val y = size.height / 2; val h = 6.dp.toPx()
                    drawRoundRect(Line, Offset(0f, y - h / 2), androidx.compose.ui.geometry.Size(size.width, h), androidx.compose.ui.geometry.CornerRadius(h / 2))
                    drawRoundRect(p.main.value, Offset(0f, y - h / 2), androidx.compose.ui.geometry.Size(size.width * frac, h), androidx.compose.ui.geometry.CornerRadius(h / 2))
                    val tw = 8.dp.toPx(); val th = 24.dp.toPx()
                    val tx = (size.width * frac - tw / 2).coerceIn(0f, size.width - tw)
                    drawRoundRect(Ink, Offset(tx, y - th / 2), androidx.compose.ui.geometry.Size(tw, th), androidx.compose.ui.geometry.CornerRadius(3.dp.toPx()))
                },
        )
        Row(Modifier.fillMaxWidth()) {
            SText(fmtTime((frac * d).toLong()), family = SleeveFonts.mono, size = 13f, color = InkDim)
            Spacer(Modifier.weight(1f))
            SText(fmtTime(dur.value.coerceAtLeast(0)), family = SleeveFonts.mono, size = 13f, color = InkDim)
        }
    }
}

// ---- Lyrics, Up next, More --------------------------------------------------------------------------------------------------

@Composable
private fun SleeveActions(snap: PlayerSnap, wide: Boolean, tab: String?, onOpen: (String) -> Unit, onAdd: (() -> Unit)? = null, actions: NowPlayingFit.Actions = NowPlayingFit.Actions.FULL, fill: Color? = null, grow: Float = 1f, onMore: () -> Unit) {
    // Lyrics · More · Info · Add (owner, 26 Nov: no Up next slot, swiping and the Up next line under the controls go there; Add a little narrower).
    // Each is an icon over its word (icons alone left the owner's dad not knowing there were lyrics; 1 Nov); the open pane's slot is solid cream.
    // On a short screen (NowPlayingFit) the slots are 40 dp with the word alone, and at the last step only More is left, its sheet listing the panes
    val full = actions == NowPlayingFit.Actions.FULL
    // NowPlayingFit gives a full row the kit's big slot (SLOT_H), so the slots are big by default
    androidx.compose.runtime.CompositionLocalProvider(LocalKitTight provides !full) {
    Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp), horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.CenterHorizontally), verticalAlignment = Alignment.CenterVertically) {
        // the kit's Slot on Now Playing's darker glass, cream ink over the cover's colours (owner, 26 Nov: "…")
        @Composable
        fun Slot(label: String, word: String, on: Boolean, glyph: Glyph, onClick: () -> Unit, tab: Boolean = true, weight: Float = 1f) =
            com.ipodemu.player.Slot(word, glyph, onClick, Modifier.weight(weight).then(when (label) { "Lyrics" -> Modifier.helpSpot("lyrics"); "More options" -> Modifier.helpSpot("more"); else -> Modifier }).then(if (full) Modifier.height((NowPlayingFit.SLOT_H * grow).dp) else Modifier), on = on, description = label, tab = tab, compact = !full, iconOnly = true, fill = fill ?: Glass, ink = Ink, onInk = OnMain, rim = false)
        // ONE APP 1g-2, layout B: Shuffle and Repeat are two-state slots here (ink when on), so the transport keeps its row alone; Add is in More
        val app = LocalApp.current
        val slots = NowPlayingSlots.of(actions, panelTabs = wide)
        // More alone keeps a slot's width, in the middle, not stretched across the row
        if (wide && slots.size == 1) Spacer(Modifier.weight(1.5f))
        for (id in slots) when (id) {
            "shuffle" -> Slot(if (snap.shuffle) "Shuffle on" else "Shuffle off", "Shuffle", snap.shuffle, Glyph.SHUFFLE, { app.shuffleTap() }, tab = false)
            "repeat" -> Slot(RepeatCycle.label(snap.repeat), if (snap.repeat == RepeatCycle.ONE) "Repeat 1" else "Repeat", snap.repeat != RepeatCycle.OFF,
                if (snap.repeat == RepeatCycle.ONE) Glyph.REPEAT_ONE else Glyph.REPEAT, { repeatTap(app) }, tab = false)
            "lyrics" -> Slot("Lyrics", "Lyrics", tab == "lyrics", Glyph.LYRICS, { onOpen("lyrics") })
            "viz" -> Slot("Visualisers", "Visuals", tab == "viz", Glyph.WAVE, { onOpen("viz") })
            "info" -> Slot("Song info", "Info", tab == "info", Glyph.INFO, { onOpen("info") })
            else -> Slot("More options", "More", false, Glyph.MORE, onMore, tab = false)
        }
        if (wide && slots.size == 1) Spacer(Modifier.weight(1.5f))
    }
    }
}

/** Shares the song as words (title, artist, album) through Android's share sheet: the file itself stays where it is. */
internal fun shareTrack(ctx: android.content.Context, t: Track) = shareSongs(ctx, "song", t.title, listOf(t))

/**
 * Shares songs as a link to them on the FLACie server (ShareLinks), which opens in the FLACie of whoever gets it; with no server to ask, the song's
 * name goes as words instead. Android's share sheet sends it (Messages, WhatsApp, email...).
 */
internal fun shareSongs(ctx: android.content.Context, kind: String, name: String, songs: List<Track>) {
    val app = com.ipodemu.App.of(ctx)
    kotlinx.coroutines.CoroutineScope(kotlinx.coroutines.Dispatchers.Main).launch {
        // the share sheet waits for the server's link: a press that would leave the screen as it was says what it is doing (3e8, 25 Dec)
        val link = com.ipodemu.library.ShareLinks.saidWhenSlow(com.ipodemu.library.ShareLinks.SLOW_MS, { app.ui.say("Getting the link…") }) {
            com.ipodemu.library.ShareLinks.create(app.prefs, kind, name, songs)
        }
        val one = songs.firstOrNull()
        val text = when {
            link != null && kind == "song" && one != null -> "${one.title} by ${one.artist}: $link"
            link != null -> "$name: $link"
            one != null && songs.size == 1 -> listOf(one.title, one.artist, one.album).filter { it.isNotBlank() }.joinToString(" · ")
            else -> name + "\n" + songs.take(50).joinToString("\n") { "${it.title} · ${it.artist}" }
        }
        // no link: say why, rather than quietly sending only the name
        if (link == null) app.ui.say(if (app.prefs.flacieWebUrl.isBlank()) "No link: open FLACie on the web once so this phone learns its address" else "Couldn't reach FLACie Web for a link: sharing the name", warn = true)
        sendText(ctx, name, text)
    }
}

/** The phone's own share sheet with [text]; a subject too, so apps that file shared text (email, notes) name it after the song rather than "text". */
internal fun sendText(ctx: android.content.Context, name: String, text: String) {
    val send = android.content.Intent(android.content.Intent.ACTION_SEND).setType("text/plain").putExtra(android.content.Intent.EXTRA_TEXT, text)
        .putExtra(android.content.Intent.EXTRA_SUBJECT, name).putExtra(android.content.Intent.EXTRA_TITLE, name)
    try { ctx.startActivity(android.content.Intent.createChooser(send, "Share").addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK)) } catch (_: Exception) { }
}

/** An outlined button (Lyrics, Up next, More): solid cream with dark text while its panel is open. */
@Composable
private fun SleeveOutline(label: String, on: Boolean, glyph: Glyph? = null, onClick: () -> Unit) {
    val shape = RoundedCornerShape(Kit.rButtonSmall)
    Box(
        Modifier.lively().height(48.dp).then(if (glyph != null) Modifier.width(48.dp) else Modifier).clip(shape)
            .background(if (on) Ink else Color.Transparent).border(1.dp, if (on) Ink else Line, shape).focusRing(shape)
            .semantics { contentDescription = label; role = Role.Button }.clickable(onClick = onClick)
            .padding(horizontal = if (glyph != null) 0.dp else 16.dp),
        contentAlignment = Alignment.Center,
    ) {
        if (glyph != null) GlyphIcon(glyph, Modifier.size(20.dp), Ink)
        else SText(label, size = 15f, weight = FontWeight.Medium, color = if (on) OnMain else Ink)
    }
}

/** A panel tab (Up next, Lyrics, Visualisers, Info): its word, dim until chosen; the chosen one bright with a short bar in the cover's colour
 *  that grows in under it (260 ms; a plain fade with motion off). The web's .ls-seg, 10 Dec night. */
/** The pages of Now Playing on a phone as the web's tab row (owner, 12 Dec: "…", on the web's Up next / Lyrics /
 *  Visualisers / Info): Cover first, so the way back is one tap and the page you are on is the underlined one. It scrolls rather than cut a word. */
@Composable
private fun PageTabs(current: String, p: SleevePalette, onTab: (String) -> Unit) {
    // as the web's (owner, 13 Dec: "…"): the panels as small
    // bold words with a thin white line under the open one, and ⌄ at the right back to the cover (in place of a "Cover" tab)
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        Row(Modifier.weight(1f).horizontalScroll(rememberScrollState()), verticalAlignment = Alignment.CenterVertically) {
            for ((id, label) in NowPlayingPages.TABS) if (id != "art") SleeveTab(label, NowPlayingPages.selected(id, current), p) { onTab(id) }
        }
        Box(Modifier.lively().size(44.dp).clip(RoundedCornerShape(12.dp)).semantics { contentDescription = "Back to the cover"; role = Role.Button }.clickable { onTab("art") },
            contentAlignment = Alignment.Center) { GlyphIcon(Glyph.DOWN, Modifier.size(22.dp), Ink) }
    }
}

@Composable
private fun SleeveTab(label: String, on: Boolean, p: SleevePalette, onClick: () -> Unit) {
    val still = !Tweaks.motion
    val grow by animateFloatAsState(if (on) 1f else 0f, if (still) tween(150) else tween(260, easing = androidx.compose.animation.core.CubicBezierEasing(.2f, .8f, .2f, 1f)), label = "tab")
    val shape = RoundedCornerShape(12.dp)
    Box(
        Modifier.lively().height(48.dp).clip(shape).focusRing(shape)
            .clickable(onClick = onClick).semantics(mergeDescendants = true) { role = Role.Tab; selected = on }
            // the line under the open tab, drawn on the tab itself: a filling child had no width inside the scrolling row (12 Dec)
            .drawBehind {
                if (grow <= 0f) return@drawBehind
                val pad = 8.dp.toPx(); val w = (size.width - 2 * pad) * (if (still) 1f else grow); val h = 2.dp.toPx()
                drawRoundRect(Ink.copy(alpha = .9f * grow), androidx.compose.ui.geometry.Offset((size.width - w) / 2, size.height - 6.dp.toPx() - h),
                    androidx.compose.ui.geometry.Size(w, h), androidx.compose.ui.geometry.CornerRadius(h / 2))
            }.padding(horizontal = 8.dp),
        contentAlignment = Alignment.Center,
    ) {
        SText(label, size = 15f, weight = FontWeight.Bold, color = if (on) Ink else Ink.copy(alpha = .5f))
    }
}

/** The wide panel's switch, as the web's (NowPlaying.razor ls-seg-f): Lyrics, Visualisers, Info, Up next, as icons. */
/** The page open in Now Playing as the screen turns wide or narrow: one page, whichever way it is shown. Pure, unit-tested. */
object PaneCarry {
    /** Wide, a page always stands beside the cover: the one that was open, or with the cover alone the last one there. */
    fun unfolded(pane: String, tab: String): String = if (pane == "art") tab else pane
    /** Narrow: the queue is what the wide screen shows when nothing was asked for, so that is the cover. */
    fun folded(tab: String): String = if (tab == "queue") "art" else tab
}

object SleevePanelTabs {
    data class Tab(val id: String, val word: String, val glyph: Glyph)
    val all = listOf(Tab("lyrics", "Lyrics", Glyph.LYRICS), Tab("viz", "Visualisers", Glyph.WAVE), Tab("info", "Info", Glyph.INFO), Tab("queue", "Up next", Glyph.QUEUE))
}

// ---- the panel: Lyrics | Up next | Info -----------------------------------------------------------------------------------

@Composable
private fun SleevePanel(snap: PlayerSnap, nav: PlayerNav, t: Track, p: SleevePalette, tab: String, onTab: (String) -> Unit, onClose: (() -> Unit)?, modifier: Modifier, ownGround: Boolean = true) {
    Column(modifier, verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.SpaceBetween) {
            // the web's switch (owner, 15 Dec, 1l2: "…"): the foot
            // row's icon slots, Lyrics first and Up next last, the open one filled. One fixed size: tabs that resized with the panel crashed
            // Compose's lookahead on a fold opening ("…", 11 Dec)
            Row(Modifier.weight(1f, fill = false).horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                for (t in SleevePanelTabs.all) Slot(t.word, t.glyph, { onTab(t.id) }, Modifier.width(56.dp), on = tab == t.id, tab = true, iconOnly = true,
                    fill = Glass, ink = Ink, onInk = OnMain, rim = false)
            }
            if (onClose != null) IconAction(Glyph.DOWN, "Back to the cover", onClose, tint = Ink, size = 48.dp, iconScale = .55f)
        }
        // the panel is a column beside the cover: its song rows go by its width, not the screen's (2e0)
        androidx.compose.foundation.layout.BoxWithConstraints(Modifier.weight(1f).fillMaxWidth().fadeEdges(bottom = timingFade(tab, t, 64.dp))) {
            val w = maxWidth.value.toInt()
            androidx.compose.runtime.CompositionLocalProvider(LocalRowRoom provides w) {
            TabSwap(tab) { tab -> when (tab) {
                "lyrics" -> { if (ownGround) SleeveLyricsGround(t, p, snap.playing, Modifier.matchParentSize()); SleeveLyrics(t, snap.playing, big = true) }
                "info", "viz" -> {
                    if (tab == "viz" && ownGround) SleeveLyricsGround(t, p, snap.playing, Modifier.matchParentSize(), calm = true)
                    TrackInfoPanel(t, snap, Modifier.fillMaxSize(), tint = p.main.value, tone = p.tone.value, ground = p.ground.value, nav = nav, lyricsSource = rememberLyricsSource(t),
                        part = if (tab == "viz") "viz" else "details")
                }
                else -> {
                    androidx.compose.runtime.CompositionLocalProvider(LocalPlayerNav provides nav) { QueuePanel(snap, Modifier.fillMaxSize()) }
                }
            } }
            }
        }
    }
}

/**
 * A panel's page changing (owner's finished look, 10 Dec night): the new page fades in rising 12 dp over 260 ms on the app's one easing,
 * cubic-bezier(.2, .8, .2, 1); with motion off, a plain 150 ms fade.
 */
@Composable
private fun TabSwap(page: String, content: @Composable androidx.compose.foundation.layout.BoxScope.(String) -> Unit) {
    val rise = with(LocalDensity.current) { 12.dp.roundToPx() }
    val ease = androidx.compose.animation.core.CubicBezierEasing(.2f, .8f, .2f, 1f)
    androidx.compose.animation.AnimatedContent(page, Modifier.fillMaxSize(), transitionSpec = {
        if (Tweaks.motion) (androidx.compose.animation.fadeIn(tween(260, easing = ease)) + androidx.compose.animation.slideInVertically(tween(260, easing = ease)) { rise })
            .togetherWith(androidx.compose.animation.fadeOut(tween(150)))
        else androidx.compose.animation.fadeIn(tween(150)).togetherWith(androidx.compose.animation.fadeOut(tween(150)))
    }, label = "panelPage") { Box(Modifier.fillMaxSize()) { content(it) } }
}

private sealed interface LyricsState {
    data object Loading : LyricsState
    data object None : LyricsState
    class Ready(val lyrics: Lyrics) : LyricsState
}

/**
 * Lyrics as big bold left-aligned lines straight on the background (no box). When they are timed, the line being sung is bright and a little larger,
 * the others dim, and the list keeps that line in the middle; tapping a line jumps the song there. Plain lyrics just scroll.
 */
@OptIn(androidx.compose.foundation.layout.ExperimentalLayoutApi::class)
@Composable
private fun SleeveLyrics(t0: Track, playing: Boolean, big: Boolean = false) {
    val app = LocalApp.current
    // live radio: the on-air song's lyrics, timed by the second of this phone's stream it began at; plain when that isn't known (joined part way through and the
    // station doesn't say; owner, 16 Dec: "…"); none until the station names the song
    val live = com.ipodemu.library.LiveRadio.isLive(t0)
    if (live && (t0.origTitle.isEmpty() || t0.artist.startsWith("DAB radio"))) {
        KitTxt("Lyrics show when the station names the song.", KitStyle.BODY, ipod = 16f, modifier = Modifier.padding(4.dp), color = InkDim, maxLines = 3); return
    }
    val t = if (live) t0.copy(path = "radio-on-air:" + t0.artist + "|" + t0.title) else t0
    when (val s = rememberLyrics(t)) {
        LyricsState.Loading -> BusyLine("Looking for lyrics", color = InkDim, modifier = Modifier.padding(4.dp), ipod = 16f)
        LyricsState.None -> KitTxt("No lyrics for this song.", KitStyle.BODY, ipod = 16f, modifier = Modifier.padding(4.dp), color = InkDim)
        is LyricsState.Ready -> {
            // the song's own nudge ("Lyrics early / late", kept per song): every line moved by it, the highlight and a tap on a line too
            var nudge by remember(t.path) { androidx.compose.runtime.mutableLongStateOf(app.lyrics.nudge(if (live) t0 else t)) }   // a station's own lag is the nudge, kept for the station
            // lined up with this recording by FLACie Web (it listened to the song once), for the few songs whose lyric sources disagree; looked at again
            // a minute later while the lyrics are open, as the server may still be listening
            val kept = remember(t.path) { if (live) null else app.lyrics.timing(t) }   // the last answer: right at once, and offline (3z5)
            var auto by remember(t.path) { androidx.compose.runtime.mutableLongStateOf(kept?.offsetMs ?: 0L) }
            var linedUp by remember(t.path) { mutableStateOf(kept?.linedUp == true) }
            var wrongTiming by remember(t.path) { mutableStateOf(kept?.wrong == true) }
            // lyrics timed for another version, lined up to this one by ear on the server (3l3): shown as they are
            var fitted by remember(t.path) { mutableStateOf<List<com.ipodemu.library.LyricLine>?>(kept?.lines) }
            LaunchedEffect(t.path, s.lyrics) {
                if (live || !s.lyrics.synced) return@LaunchedEffect
                repeat(16) { n ->
                    val o = kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO) { app.lyrics.refreshTiming(t, s.lyrics) }
                    if (o != null) { auto = o.offsetMs; linedUp = o.linedUp; wrongTiming = o.wrong; fitted = o.lines
                        nudge = app.lyrics.nudge(t)   // one from before the lines were put right is gone
                        // still being lined up by ear: asked again, as the server may still be listening
                        if (!o.wrong && !o.again) return@LaunchedEffect }
                    kotlinx.coroutines.delay((30_000L * (n + 1)).coerceAtMost(120_000L))
                }
            }
            // each word's own time (3t1), asked for while the lyrics are open: the server looks and listens once, so it is asked again until it has
            var sung by remember(t.path) { mutableStateOf<List<com.ipodemu.library.SungLine>>(emptyList()) }
            LaunchedEffect(t.path, s.lyrics) {
                if (live || !s.lyrics.synced) return@LaunchedEffect
                repeat(6) { n ->
                    kotlinx.coroutines.delay(if (n == 0) 500L else 20_000L * n)
                    val w = kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO) { app.lyrics.serverWords(t) }
                    if (!w.isNullOrEmpty()) { sung = w; return@LaunchedEffect }
                }
            }
            val songAt = if (live) rememberSongAt(app.player) else null
            if (live) androidx.compose.runtime.DisposableEffect(app.player) { app.player.liveWords = true; onDispose { app.player.liveWords = false } }
            // word by word only while the lyrics are not moved by hand, as on the web
            val words = if (live || nudge != 0L || sung.isEmpty()) null else sung
            val l = remember(s.lyrics, nudge, auto, songAt, wrongTiming, fitted, words) {
                if (words != null) return@remember com.ipodemu.library.Lyrics(words.map { com.ipodemu.library.LyricLine(it.timeMs, it.text) }, true, s.lyrics.source)
                // lined up to this recording by ear (3l3)
                val f = fitted
                if (!live && f != null) com.ipodemu.library.Lyrics(f, true, s.lyrics.source).shifted(nudge)
                // the song doesn't follow these lines' timing (3k3 / 3k6): plain words, no moving highlight
                else if (!live && !com.ipodemu.library.LyricsTiming.showTimed(s.lyrics.synced, wrongTiming)) com.ipodemu.library.Lyrics(s.lyrics.lines, false, s.lyrics.source)
                else if (!live) s.lyrics.shifted(auto + nudge) else if (songAt == null) com.ipodemu.library.Lyrics(s.lyrics.lines, false, s.lyrics.source)
                else com.ipodemu.library.LyricsTiming.onAir(s.lyrics, (songAt * 1000).toLong() + nudge)
            }
            val pos = rememberPosition(app.player, playing && l.synced)
            // the current line is a derived number: the list is only touched when the song moves on to the next line
            val current by remember(l) { derivedStateOf { if (!l.synced) -1 else l.lines.indexOfLast { it.timeMs <= pos.value + 250 } } }
            val list = rememberLazyListState()
            // the first scroll after the lyrics open lands on the current line at once; only the moves after it glide (owner, 5 Nov)
            var placed by remember(l) { androidx.compose.runtime.mutableStateOf(false) }
            LaunchedEffect(current) {
                if (current >= 0) {
                    // the line's middle a little above the panel's middle (42 %, where the eye reads: more of what's coming shows below; 10 Dec, as on the web)
                    val vh = list.layoutInfo.viewportSize.height
                    val h = list.layoutInfo.visibleItemsInfo.firstOrNull { it.index == current + 1 }?.size ?: 60
                    val offset = -((vh * .42f).toInt() - h / 2)
                    if (Tweaks.motion && placed) {
                        // the glide: 700 ms on the app's one easing, cubic-bezier(.2, .8, .2, 1) (owner's pick, 10 Dec night), when the line is on screen
                        val target = list.layoutInfo.visibleItemsInfo.firstOrNull { it.index == current + 1 }
                        if (target != null) list.animateScrollBy((target.offset + offset).toFloat(), tween(700, easing = androidx.compose.animation.core.CubicBezierEasing(.2f, .8f, .2f, 1f)))
                        else list.animateScrollToItem(current + 1, offset)
                    } else list.scrollToItem(current + 1, offset)
                    placed = true
                }
            }
            // owner, 12 Dec: "…": the lines fade into both edges instead of being sliced
            Column(Modifier.fillMaxSize()) {
            // measured, as the room over the first line goes by the card's height (1n7, 25 Dec)
            androidx.compose.foundation.layout.BoxWithConstraints(Modifier.weight(1f).fillMaxWidth()) {
            val over = LyricsFit.over(maxHeight.value, if (big) 14f else 8f, if (big) 32f else 24f).dp
            LazyColumn(Modifier.fillMaxSize().bleed()
                .graphicsLayer { compositingStrategy = androidx.compose.ui.graphics.CompositingStrategy.Offscreen }
                .drawWithContent {
                    drawContent()
                    // and a clear gap under the tabs, as the web (owner, 15 Dec: "…")
                    // the web phone's own fade (living-sleeve.css .lyrics-tab .ls-panel: in by 8 %, out from 84 %), so the lines use the whole card (owner, 15 Dec:
                    // "…")
                    drawRect(androidx.compose.ui.graphics.Brush.verticalGradient(0f to Color.Transparent, .08f to Color.Black, .84f to Color.Black, 1f to Color.Transparent),
                        blendMode = androidx.compose.ui.graphics.BlendMode.DstIn)
                }, state = list, contentPadding = PaddingValues(start = GLOW_ROOM, end = GLOW_ROOM, bottom = 120.dp), verticalArrangement = Arrangement.spacedBy(if (big) 14.dp else 8.dp)) {
                item { Spacer(Modifier.height(over)) }
                itemsIndexed(l.lines) { i, line ->
                    val cur = l.synced && i == current
                    // owner, 9 Dec (Apple Music's look, as on the web): the sung line bright, the next two fading out under it, the rest dim,
                    // the sung ones dimmer; no growing
                    // (700 ms, as the list glides: owner's pick, 10 Dec night)
                    val color by androidx.compose.animation.animateColorAsState(if (cur) Color.White else LyricLook.colour(l.synced, i, current, Ink, words != null),
                        tween(if (Tweaks.motion) 700 else 0), label = "lyricColour")
                    val soft by androidx.compose.animation.core.animateFloatAsState(if (Tweaks.motion) LyricLook.blur(l.synced, i, current, words != null) else 0f,
                        tween(if (Tweaks.motion) 700 else 0), label = "lyricSoft")
                    val text = line.text.ifEmpty { "♪" }
                    val sungWords = if (cur) words?.getOrNull(i)?.words else null
                    val look = Modifier.fillMaxWidth().heightIn(min = 48.dp)
                            .then(if (soft > .05f && android.os.Build.VERSION.SDK_INT >= 31) Modifier.blur(soft.dp, androidx.compose.ui.draw.BlurredEdgeTreatment.Unbounded) else Modifier)
                            .then(if (l.synced && !live) Modifier.lively().clickable(onClickLabel = "Play from this line") { app.player.seekTo(line.timeMs) } else Modifier)
                            .semantics { if (cur) stateDescription = "Now singing" }
                            .padding(vertical = 8.dp)
                    val size = LyricsFit.sp(big, l.synced, LocalDensity.current.fontScale)
                    if (sungWords != null) WordFillText(text, sungWords, { app.player.positionMs }, playing,
                        TextStyle(fontSize = size.sp, fontWeight = FontWeight.ExtraBold, fontFamily = SleeveFonts.sans, letterSpacing = 0.em, lineHeight = (size * 1.16f).sp), look)
                    else SText(
                        AnnotatedString(text), look,
                        // kept under 40 / 32 sp as drawn at big text, so a line is more than eight letters (LyricsFit)
                        size = size, weight = FontWeight.ExtraBold,   // the lyrics role's one weight (item 26, tokens: 800)
                        color = color, maxLines = 8, lineHeight = 1.16f, glow = words == null && LyricLook.glow(l.synced, i, current),
                    )
                }
                item { KitTxt("Lyrics via ${l.source}", KitStyle.SMALL, ipod = 12f, modifier = Modifier.padding(top = 12.dp), color = InkFaint) }
            }
            }
            // the timing check: only there once asked for in the More menu (23 Dec, 3z5), then under the words and never scrolled away with them until it is
            // closed or the song ends (as on the web): a tenth of a second at a time, held down
            // it keeps going; or another version's timing (LyricsTiming)
            if (!l.synced && app.lyrics.timingFor == t0.path) Row(Modifier.fillMaxWidth().padding(top = 8.dp), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                KitTxt("These words have no times to move", KitStyle.SMALL, ipod = 12f, color = InkDim, modifier = Modifier.weight(1f, fill = false).semantics { liveRegion = androidx.compose.ui.semantics.LiveRegionMode.Polite })
                LyricsSyncButton("", "Close lyrics timing", glyph = Glyph.CLOSE) { app.lyrics.timingFor = null }
            }
            if (l.synced && app.lyrics.timingFor == t0.path) {
                fun set(ms: Long) { nudge = ms; app.lyrics.setNudge(if (live) t0 else t, ms) }
                // what the two buttons did goes beside them, or above them on a narrow screen: they stay under the finger when it comes and goes
                val said: (@Composable () -> Unit)? = if (nudge != 0L) ({
                    KitTxt("Shown ${com.ipodemu.library.LyricsTiming.describe(nudge)}", KitStyle.SMALL, ipod = 12f, color = InkDim, modifier = Modifier.semantics { liveRegion = androidx.compose.ui.semantics.LiveRegionMode.Polite })
                    LyricsSyncButton("Reset", "Show the lyrics at their own times") { set(0) }
                }) else if (linedUp) ({ KitTxt("Lined up with this recording", KitStyle.SMALL, ipod = 12f, color = InkDim) }) else null
                androidx.compose.foundation.layout.BoxWithConstraints(Modifier.fillMaxWidth().padding(top = 8.dp)) {
                    // a phone on its side has no room for the line about another version (as on the web)
                    val lying = androidx.compose.ui.platform.LocalConfiguration.current.let { it.screenWidthDp > it.screenHeightDp && it.screenHeightDp <= 520 }
                    val beside = maxWidth >= 460.dp * LocalDensity.current.fontScale
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        if (auto == 0L && fitted == null && !lying) s.lyrics.alts.firstOrNull { it != nudge }?.let { alt -> Row(verticalAlignment = Alignment.CenterVertically) {
                            KitTxt("Another version is timed ${com.ipodemu.library.LyricsTiming.describe(alt)}", KitStyle.SMALL, ipod = 12f, modifier = Modifier.weight(1f, fill = false).padding(end = 12.dp), color = InkDim)
                            LyricsSyncButton("Use it", "Show the lyrics ${com.ipodemu.library.LyricsTiming.describe(alt)}") { set(alt) }
                        } }
                        if (!beside && said != null) Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) { said() }
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                            LyricsSyncButton("Lyrics early", "The words come before the singing: show them later", Modifier.weight(1f, fill = false), held = true) { set(com.ipodemu.library.LyricsTiming.step(nudge, lyricsEarly = true)) }
                            LyricsSyncButton("Lyrics late", "The words come after the singing: show them sooner", Modifier.weight(1f, fill = false), held = true) { set(com.ipodemu.library.LyricsTiming.step(nudge, lyricsEarly = false)) }
                            LyricsSyncButton("", "Close lyrics timing", glyph = Glyph.CLOSE) { app.lyrics.timingFor = null }
                            if (beside && said != null) said()
                        }
                    }
                }
            }
            }
        }
    }
}

/** The second of the phone's own stream the song on air began at, as it becomes known. */
@Composable
private fun rememberSongAt(player: com.ipodemu.playback.PlayerController): Double? {
    var at by remember { mutableStateOf(player.onAir?.songAt) }
    androidx.compose.runtime.DisposableEffect(player) { val stop = player.observe { at = player.onAir?.songAt }; onDispose { stop() } }
    return at
}

/**
 * With each word's time ([worded], 3t1; the web's lyrics-words.css): what comes next waits evenly at .29, what was sung stays at .4, nothing blurred. Else:
 * How bright and how soft each lyric line is: "Flow" (owner's pick, 10 Dec night; the web's .ls-lyrics.synced:has(li.cur) rules): the sung line
 * full, sharp and glowing, the next three .4 / .26 / .16 and softer each time, the one just sung .22, older ones .08. Before the first line all wait at .3.
 */
internal object LyricLook {
    fun alpha(synced: Boolean, i: Int, current: Int, worded: Boolean = false): Float = when {
        synced && worded && i != current -> if (i < current) .4f else .29f
        !synced -> .78f
        current < 0 -> .30f
        i == current -> 1f
        i == current + 1 -> .4f   // a step dimmer, so the sung line is plain to see (owner, 18 Dec, 2e8: "…")
        i == current + 2 -> .26f
        i > current -> .16f
        i == current - 1 -> .22f
        else -> .08f
    }
    /** The blur in dp (drawn on Android 12+). */
    fun blur(synced: Boolean, i: Int, current: Int, worded: Boolean = false): Float = when {
        !synced || worded || current < 0 || i == current -> 0f
        i == current + 1 -> .4f
        i == current + 2 -> 1.2f
        i > current -> 2.2f
        i == current - 1 -> 1.6f
        else -> 3f
    }
    /** The sung line glows, as the web's li.cur text-shadow (owner, 18 Dec, 2e8: "…"). */
    fun glow(synced: Boolean, i: Int, current: Int): Boolean = synced && current >= 0 && i == current
    fun colour(synced: Boolean, i: Int, current: Int, ink: Color, worded: Boolean = false): Color = ink.copy(alpha = ink.alpha * alpha(synced, i, current, worded))
}

/**
 * The background behind the lyrics (owner, 9 Dec: "…"; the web's flacie.aura): five big soft
 * glows in the cover's colours drifting slowly. Only the draw step runs per frame (no recomposition), 20 frames a second at most, and it holds
 * still while paused or with animations off (battery saver, the phone's Remove animations, FLACie's own Motion switch).
 */
@Composable
internal fun SleeveAura(p: SleevePalette, playing: Boolean, modifier: Modifier = Modifier, levels: FloatArray? = null, tick: State<Int>? = null) {
    val time = remember { androidx.compose.runtime.mutableFloatStateOf(0f) }
    val moving = playing && Tweaks.motion
    SeenEffect(moving) {
        if (!moving) return@SeenEffect
        // 20 steps a second by a timer: a frame loop here asked for 60 frames a second the whole time a song played (owner, 16 Dec)
        var last = System.nanoTime()
        while (true) {
            kotlinx.coroutines.delay(50)
            val now = System.nanoTime()
            time.floatValue += minOf((now - last) / 1e9f, .1f) * 6f; last = now
        }
    }
    Box(modifier.drawBehind {
        val t = time.floatValue
        tick?.value   // a new reading of the music repaints the glows (drawing only, nothing recomposes)
        // the cover's six colours (owner, 10 Dec: "…"); the old three before they are read
        val cols = if (p.pal.size == 6) p.pal.map { it.value } else listOf(p.main.value, p.second.value, p.tone.value)
        val w = size.width; val h = size.height; val big = maxOf(w, h)
        // with the music: the low end swells the first two glows, the middle the next two, the top the last two, a beat brightens them all
        val lo = levels?.get(0) ?: 0f; val mid = levels?.get(1) ?: 0f; val hi = levels?.get(2) ?: 0f; val kick = levels?.get(3) ?: 0f
        for (i in 0 until 6) {
            val c = cols[i % cols.size]; val k = i * 1.7f
            val band = when (i / 2) { 0 -> lo; 1 -> mid; else -> hi }
            val x = w * (.5f + .40f * kotlin.math.sin(t * (.05f + i * .013f) + k))
            val y = h * (.5f + .40f * kotlin.math.cos(t * (.04f + i * .011f) + k * 1.3f))
            // (more of a visualiser since 10 Dec evening: the glows swell and brighten further with their part of the music, from a dimmer rest)
            // (the finished look, owner 10 Dec 21:13: no bars, only the colours: the warm one swells up to 22 % with each bass hit, the cool one
            // breathes slowly, the third flickers with the highs; the rest only drift)
            val swell = when (i) { 0 -> 1f + .22f * kick + .08f * lo; 1 -> 1f + .08f * kotlin.math.sin(t * .3f); else -> 1f + .06f * band }
            val r = big * (.34f + .05f * kotlin.math.sin(t * .07f + k)) * swell
            val a = when (i) { 2 -> .16f + .36f * hi; else -> .24f + .10f * band }.coerceAtMost(.6f)
            drawCircle(Brush.radialGradient(listOf(c.copy(alpha = a), c.copy(alpha = 0f)), center = androidx.compose.ui.geometry.Offset(x, y), radius = r),
                radius = r, center = androidx.compose.ui.geometry.Offset(x, y), blendMode = androidx.compose.ui.graphics.BlendMode.Plus)
        }
    })
}

/**
 * The lyrics page's ground (owner, 10 Dec: "…"): the cover blurred
 * and dimmed across the whole page, the six-colour aura over it moving with the song (the live tap the graphs use, read while it is shown and
 * playing), and a dark fade at the foot so the controls stay easy to read.
 */
@Composable
internal fun SleeveLyricsGround(t: Track, p: SleevePalette, playing: Boolean, modifier: Modifier = Modifier, calm: Boolean = false, bleed: Boolean = true) {
    val app = LocalApp.current
    val levels = remember { FloatArray(4) }
    val tick = remember { androidx.compose.runtime.mutableIntStateOf(0) }
    // (the Visualisers' page is calm, owner 10 Dec 21:10: the cover's colours held still at about half strength, nothing moving with the music)
    val live = playing && Tweaks.motion && !calm
    if (live) {
        val analysis = remember { com.ipodemu.playback.LiveAnalysis(app.player.live) }
        // watched only while it is seen: with the phone locked nobody needs the sound read
        SeenEffect(analysis) { analysis.watch(true); try { kotlinx.coroutines.awaitCancellation() } finally { analysis.watch(false) } }
        SeenEffect(analysis) {
            val f = analysis.freq; val n = f.size
            // the bands as slices of the spectrum (2048-point at 44.1 kHz: a bin is about 21.5 Hz): to 250 Hz, to 2 kHz, to 8 kHz
            fun band(from: Int, to: Int): Float { var sum = 0; for (k in from until minOf(to, n)) sum += f[k]; return sum / (255f * maxOf(1, minOf(to, n) - from)) }
            var lastLo = 0f
            while (true) {
                withContext(Dispatchers.Default) { analysis.update() }
                val lo = band(1, 12); val mid = band(12, 93); val hi = band(93, 372)
                levels[0] = levels[0] * .6f + lo * .4f; levels[1] = levels[1] * .6f + mid * .4f; levels[2] = levels[2] * .6f + hi * .4f
                levels[3] = if (lo - lastLo > .08f) 1f else levels[3] * .8f
                lastLo = lo
                tick.intValue++
                kotlinx.coroutines.delay(84)
            }
        }
    }
    // it reaches up under the status bar and down under the gesture bar (owner, 15 Dec: "…"): the app keeps clear of them, so the ground is drawn past its own edges by their height
    val d = LocalDensity.current
    val upPx = if (bleed) WindowInsets.statusBars.getTop(d) else 0
    val downPx = if (bleed) WindowInsets.navigationBars.getBottom(d) else 0
    Box(modifier.layout { m, c -> val pl = m.measure(androidx.compose.ui.unit.Constraints.fixed(c.maxWidth, c.maxHeight + upPx + downPx)); layout(c.maxWidth, c.maxHeight) { pl.place(0, -upPx) } }
        // the song's own ground under the whole stretch, at full strength: the calm (see-through) Visualisers ground over the bare window
        // left a darker band under the status and gesture bars (owner, 15 Dec: "…")
        .then(if (bleed) Modifier.background(p.ground.value) else Modifier)
        .then(if (calm) Modifier.graphicsLayer { alpha = .55f } else Modifier)) {
        val blur = android.os.Build.VERSION.SDK_INT >= 31
        // the cover washed across the page: blurred where Android can (12+), else only faint so it reads as colour, not a picture
        // (dimmer since 10 Dec evening, owner: "…")
        // never behind a graph (4j4, 24 Dec): the calm ground is the Visualisers', which has the cover's colours alone
        if (!calm) ArtImage(t.artKey, Modifier.matchParentSize().graphicsLayer { alpha = if (blur) .36f else .12f }.then(if (blur) Modifier.blur(80.dp) else Modifier), thumb = true, corner = 0.dp)
        Box(Modifier.matchParentSize().background(Color(0x8C000000)))
        SleeveAura(p, playing && !calm, Modifier.matchParentSize(), levels.takeIf { live }, tick)
        // darker toward the edges and the foot
        Box(Modifier.matchParentSize().drawBehind {
            drawRect(Brush.radialGradient(0f to Color.Transparent, .45f to Color.Transparent, 1f to Color(0x9E000000),
                center = androidx.compose.ui.geometry.Offset(size.width / 2, size.height * .42f), radius = maxOf(size.width, size.height) * .75f))
        })
        Box(Modifier.matchParentSize().background(Brush.verticalGradient(0f to Color.Transparent, .55f to Color.Transparent, 1f to Color(SleeveGround.foot(p.ground.value.toArgb())).copy(alpha = .9f))))
    }
}

/** One of the lyrics' timing buttons: a 44 dp glass pill with its word (the web's .ls-sync-b), on two lines where a row is too narrow for it. */
@Composable
internal fun LyricsSyncButton(word: String, description: String, modifier: Modifier = Modifier, held: Boolean = false, glyph: Glyph? = null, onClick: () -> Unit) {
    val shape = RoundedCornerShape(12.dp)
    val press by androidx.compose.runtime.rememberUpdatedState(onClick)
    val touch = remember { androidx.compose.foundation.interaction.MutableInteractionSource() }
    // held down: more steps until let go; the click that ends a hold is not one more
    var many by remember { mutableStateOf(false) }
    if (held) SeenEffect(touch) {
        // (presses only: the focus coming or going, or a mouse, is news here too and ended the hold, 23 Dec)
        touch.interactions.filterIsInstance<androidx.compose.foundation.interaction.PressInteraction>().collectLatest { i ->
            if (i is androidx.compose.foundation.interaction.PressInteraction.Press) {
                many = false; kotlinx.coroutines.delay(450); many = true
                repeat(200) { press(); kotlinx.coroutines.delay(110) }   // from one end of the nudge to the other: more than that does nothing
            } else if (i is androidx.compose.foundation.interaction.PressInteraction.Cancel) many = false   // no click comes after this one
        }
    }
    Box(modifier.lively().heightIn(min = 44.dp).clip(shape).background(Ink.copy(alpha = .10f)).focusRing(shape)
        .semantics { contentDescription = if (glyph != null) description else "$word. $description"; role = Role.Button }
        .clickable(touch, androidx.compose.foundation.LocalIndication.current) { if (!many) press(); many = false }.padding(horizontal = 16.dp),
        contentAlignment = Alignment.Center) { if (glyph != null) GlyphIcon(glyph, Modifier.size(16.dp), Ink) else KitTxt(word, KitStyle.SMALL, ipod = 12f, color = Ink, maxLines = 2) }
}

// ---- the More sheet ----------------------------------------------------------------------------------------------------------

/** A row of the More sheet: its own icon, the label, the current value in DM Mono, a chevron when it opens something further. */
private class MoreRow(val label: String, val icon: @Composable (Color) -> Unit, val value: String? = null, val opens: Boolean = false, val onClick: () -> Unit)

/**
 * Everything the player can do with the song, in design I: a rounded sheet with a handle (drag it down, tap outside or Back to close), the song's cover,
 * title and artist, four big tiles for the things done most, then the rest in groups (the song menu's GO TO, SHARE AND SAVE, FOR YOU AND THE DJ, then PLAYBACK, MORE) of 56 dp rows, each with its own icon.
 */
@Composable
private fun PlayerMoreSheet(open: Boolean, playbackOnly: Boolean, t: Track, nav: PlayerNav, p: SleevePalette, onDismiss: () -> Unit, onOpen: (String) -> Unit, panes: Boolean = false, upNext: Boolean = false) {
    val app = LocalApp.current
    val ctx = LocalContext.current
    val scrim = animateFloatAsState(if (open) 1f else 0f, tween(if (Tweaks.motion) KitTokens.MOTION_OPEN_MS else 0), label = "moreScrim")
    // only whether there is a dim is composed, as in the kit's Sheet: read here, every row was composed again in each frame it opened (3f7)
    val dimmed by remember { androidx.compose.runtime.derivedStateOf { scrim.value > 0f } }
    val pull = rememberSheetPull(onDismiss)
    if (open) BackHandler { onDismiss() }
    if (dimmed) Box(Modifier.fillMaxSize().drawBehind { drawRect(Color.Black.copy(alpha = .55f * scrim.value * pull.dim())) }.then(if (open) Modifier.pointerInput(Unit) { detectTapGestures { onDismiss() } } else Modifier))
    LaunchedEffect(open) { if (open) pull.reset() }
    AnimatedVisibility(
        open, Modifier.fillMaxSize(), enter = EnterTransition.None, exit = ExitTransition.None,
    ) {
        // it unrolls up from the foot and rolls back down, as every other menu (owner, 16 Dec, pick B)
        val unrolled = transition.animateFloat({
            if (!Tweaks.motion) androidx.compose.animation.core.snap() else if (targetState == androidx.compose.animation.EnterExitState.Visible) unfoldOpen() else unfoldClose()
        }, label = "unfold") { if (it == androidx.compose.animation.EnterExitState.Visible) 1f else 0f }
        BoxWithConstraints(Modifier.fillMaxSize().windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Top + WindowInsetsSides.Horizontal)), contentAlignment = Alignment.BottomCenter) {
            val fav by app.userData.favState(t)
            app.userData.rev
            val close: (() -> Unit) -> () -> Unit = { action -> { onDismiss(); action() } }
            val off = app.offline.entry(t.path)
            val song = buildList {
                // moving the words by hand, only when wanted (23 Dec, 3z5; as in the web's menu)
                val lt = if (com.ipodemu.library.LiveRadio.isLive(t)) t.copy(path = "radio-on-air:" + t.artist + "|" + t.title) else t
                // there until the words are known to have no times: they are only read once Lyrics opens, and a song just started had no such row
                val unplaced = lt !== t && app.player.onAir?.songAt == null && app.lyrics.cached(lt) != null   // on air, and nobody knows since when
                // decided as the menu opens: the words arriving took the row away, and every row under it moved up under the finger (24 Dec, 3f7)
                val timed = remember(lt.path) { !unplaced && !app.lyrics.timeless(lt) }
                if (timed) add(MoreRow("Lyrics timing", { GlyphIcon(Glyph.CLOCK, Modifier.size(24.dp), it) },
                    app.lyrics.nudge(t).takeIf { it != 0L }?.let { com.ipodemu.library.LyricsTiming.describe(it) }, true, close { app.lyrics.timingFor = t.path; onOpen("lyrics") }))
                // (Info and Lyrics are their own buttons under the cover, so they are not repeated here: owner, 7 Nov, "…";
                // only on a screen too short for that row, where More is all that is left of it, are they listed here, first)
                if (panes) {
                    add(MoreRow("Lyrics", { GlyphIcon(Glyph.LYRICS, Modifier.size(24.dp), it) }, null, true, close { onOpen("lyrics") }))
                    add(MoreRow("Up next", { GlyphIcon(Glyph.QUEUE, Modifier.size(24.dp), it) }, null, true, close { onOpen("queue") }))
                    add(MoreRow("Visualisers", { GlyphIcon(Glyph.WAVE, Modifier.size(24.dp), it) }, null, true, close { onOpen("viz") }))
                    add(MoreRow("Song info", { GlyphIcon(Glyph.INFO, Modifier.size(24.dp), it) }, null, true, close { onOpen("info") }))
                } else {
                    // Up next has no slot of its own now (swiping, or the line under the controls on a tall phone): here too, so a tap always reaches it
                    if (upNext) add(MoreRow("Up next", { GlyphIcon(Glyph.QUEUE, Modifier.size(24.dp), it) }, null, true, close { onOpen("queue") }))
                    // (Info is a button under the cover again: owner, 28 Nov, "where's Info")
                }
            }
            // the same words in the same order as every other song menu (docs/plans/one-app-words.md), under the web's labels; this sheet has room,
            // so More…'s four are listed flat
            val goTo = buildList {
                if (t.isMusic && t.artist.isNotEmpty()) add(MoreRow("Go to artist", { GlyphIcon(Glyph.ARTIST, Modifier.size(24.dp), it) }, t.artist, true, close { nav.nowPlaying = false; nav.push(Screen.Detail(DetailKind.ARTIST, t.albumArtist.ifEmpty { t.artist })) }))
                if (t.isMusic && t.album.isNotEmpty()) add(MoreRow("Go to album", { GlyphIcon(Glyph.ALBUM, Modifier.size(24.dp), it) }, t.album, true, close { nav.nowPlaying = false; nav.push(Screen.Detail(DetailKind.ALBUM, t.albumKey)) }))
            }
            val shareSave = buildList {
                add(MoreRow("Share", { ShareIcon(it) }, null, false, close { shareTrack(ctx, t) }))
                // with Share: on a live station or in a jam, invite people to it (2h0: "…")
                (app.stations.view?.name ?: app.jam.groupName.takeIf { app.jam.inJam })?.let { onName ->
                    add(MoreRow("Invite to $onName", { GlyphIcon(Glyph.ARTIST, Modifier.size(24.dp), it) }, null, true, close { nav.nowPlaying = false; nav.push(Screen.Together(invite = true)) }))
                }
                if (t.source == com.ipodemu.library.TrackSource.JELLYFIN) {
                    // "Save offline", not "Download" (item 25, owner 30 Nov: Download already means fetching a song for the library)
                    if (off == null) add(MoreRow("Save offline", { GlyphIcon(Glyph.DOWNLOADED, Modifier.size(24.dp), it) }, null, false, close {
                        askQuality(app, nav, 1) { k -> val n = app.offline.enqueue(listOf(t), com.ipodemu.library.offline.OfflineReason.MANUAL, want = k); app.ui.say(if (n > 0) "Saving “${t.title}” offline" else "Already offline") }
                    }))
                    else {
                        val failed = off.state == com.ipodemu.library.offline.OfflineState.FAILED
                        add(MoreRow(when (off.state) { com.ipodemu.library.offline.OfflineState.DONE -> "Remove from offline"; com.ipodemu.library.offline.OfflineState.FAILED -> "Save again"; else -> "Stop saving" },
                            { GlyphIcon(if (failed) Glyph.DOWNLOAD else Glyph.CLOSE, Modifier.size(24.dp), it) }, if (failed) "Failed" else null, false,
                            close { if (failed) app.offline.enqueue(listOf(t), com.ipodemu.library.offline.OfflineReason.MANUAL) else app.offline.remove(t.path) }))
                    }
                }
            }
            val forYou = buildList {
                if (t.isMusic) add(MoreRow("Not for me", { GlyphIcon(Glyph.CLOSE, Modifier.size(24.dp), it) }, null, true, close {
                    nav.sheet = SheetSpec("Not for me", t.title, listOf(
                        SheetItem("Less like this", Glyph.MORE) { app.listened(com.ipodemu.library.ListenKind.LESS_LIKE_THIS, t); app.ui.say("Fewer songs like “${t.title}”") },
                        SheetItem("Never pick this song", Glyph.CLOSE) { thumbsDown(app, t) },
                    ))
                }))
                add(MoreRow("Rate", { GlyphIcon(Glyph.STAR, Modifier.size(24.dp), it) }, app.userData.rating(t).takeIf { it > 0 }?.let { RatingStore.label(it) } ?: "None", true, close { nav.sheet = ratingSheet(app, t) }))
                if (djSongAvailable(app, t)) add(MoreRow("The DJ and this song", { GlyphIcon(Glyph.DJ, Modifier.size(24.dp), it) }, null, true, close { nav.sheet = djSongSheet(app, t) }))
                // the remix studio, as the song menu and the web's Now Playing menu have it (owner, 13 Dec, 1b0: "…")
                if (RemixUi.available(app, t)) add(MoreRow("Make a version", { GlyphIcon(Glyph.EQ, Modifier.size(24.dp), it) }, null, true, close { RemixUi.open(app, nav, t) }))
            }
            val songMore = buildList {
                if (hiResAllowed(app, t)) add(MoreRow("✦ Hi-Res version", { GlyphIcon(Glyph.IPOD, Modifier.size(24.dp), it) }, null, true, close { nav.sheet = hiResAsk(app, t) }))
                if (t.isMusic) add(MoreRow("Fix the match", { GlyphIcon(Glyph.SEARCH, Modifier.size(24.dp), it) }, null, true, close { musicBrainzSheet(app, nav, t) }))
            }
            val playback = listOf(
                // the volume dial (owner, 3 Dec: "…"), with Max and Min on it; it was "…" (30 Nov)
                if (Looks.on("volume")) MoreRow("Volume", { GlyphIcon(Glyph.VOLUME, Modifier.size(24.dp), it) }, volumeNow(ctx), true, close { nav.sheet = volumeDialSheet(app) })
                // (the "volume" look turned off: Max in one move and back, as it was)
                else MoreRow("Volume to max", { GlyphIcon(Glyph.VOLUME, Modifier.size(24.dp), it) }, "Again goes back", false, close {
                    app.ui.say(if (com.ipodemu.playback.VolumeMax.toggle(ctx)) "Volume at max" else "Volume back down")
                }),
                MoreRow("Speed", { GaugeIcon(it) }, com.ipodemu.playback.SpeedPolicy.label(app.player.speed), true, close { nav.sheet = speedSheet(app) }),
                MoreRow("Sleep timer", { MoonIcon(it) }, sleepStatus(app), true, close { nav.sheet = sleepSheet(app) }),
                MoreRow("Sound", { GlyphIcon(Glyph.WAVE, Modifier.size(24.dp), it) }, soundLabel(app), true, close { nav.sheet = soundSheet(app) }),
                MoreRow("Equaliser", { GlyphIcon(Glyph.EQ, Modifier.size(24.dp), it) }, com.ipodemu.playback.SharedEq.read(app.prefs.eqBands)?.let { com.ipodemu.playback.SharedEq.nameOf(it) } ?: "Flat", true, close { nav.sheet = eqSheet(app) }),
                // as the web bar's More (parity list 1j: the phone could only tuck the bar away, nothing closed the player)
                MoreRow("Stop playing", { GlyphIcon(Glyph.CLOSE, Modifier.size(24.dp), it) }, "Close the player", false, close { nav.nowPlaying = false; app.player.clearQueue() }),
            )
            // the song's More rows lead the sheet's own More group, so the sheet has one MORE label, not two
            val more = buildList {
                addAll(songMore)
                if (!app.ui.guest) {
                    add(MoreRow(if (app.jam.inJam) "In a Jam" else "Jam", { GlyphIcon(Glyph.JAM, Modifier.size(24.dp), it) }, null, true, close { app.ui.jamOpen = true }))
                    add(MoreRow("Devices", { GlyphIcon(Glyph.DEVICES, Modifier.size(24.dp), it) }, null, true, close { app.ui.devicesOpen = true }))
                }
                // Settings from the player too (owner, 12 Nov: "…")
                add(MoreRow("Settings", { GlyphIcon(Glyph.GEAR, Modifier.size(24.dp), it) }, null, true, close { nav.nowPlaying = false; nav.push(Screen.Settings) }))
                add(MoreRow("Car mode", { GlyphIcon(Glyph.CAR, Modifier.size(24.dp), it) }, null, true, close { nav.nowPlaying = false; app.ui.carOpen = true }))
                add(MoreRow("Retro", { GlyphIcon(Glyph.CASSETTE, Modifier.size(24.dp), it) }, null, true, close { openRetro(ctx) }))
            }
            val shape = RoundedCornerShape(topStart = 28.dp, topEnd = 28.dp)
            // the kit's sheet behaviour (item 7): opens at half height, rises as you scroll, a scroll down past the top closes it
            val rise = rememberSheetRise(playbackOnly, maxHeight, .92f, pull)
            Column(
                Modifier.cappedWidth(1f, 640.dp).then(rise.room)
                    .unfold(playbackOnly, unrolled)
                    .graphicsLayer { translationY = pull.y }
                    .nestedScroll(rise.connection)
                    .clip(shape).drawBehind { drawRect(Brush.verticalGradient(listOf(p.tone.value, p.ground.value), endY = 420.dp.toPx())) }
                    .border(1.dp, Line, shape)
                    .pointerInput(Unit) { detectTapGestures { } },
            ) {
                // the handle: drag the sheet down to close it
                Box(
                    Modifier.lively().fillMaxWidth().height(28.dp)
                        .semantics { contentDescription = "Close"; role = Role.Button }
                        .clickable(onClick = onDismiss).pullToClose(pull),
                    contentAlignment = Alignment.Center,
                ) { Box(Modifier.size(40.dp, 4.dp).clip(CircleShape).background(InkFaint)) }
                Column(Modifier.weight(1f, fill = false).verticalScroll(rememberScrollState()).windowInsetsPadding(WindowInsets.navigationBars).padding(bottom = 12.dp)) {
                    Row(rise.row(-1).cascadeIn(0, Unit).fillMaxWidth().padding(horizontal = 16.dp, vertical = 4.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                        ArtImage(t.artKey, Modifier.size(56.dp), thumb = true, corner = 10.dp)
                        Column(Modifier.weight(1f)) {
                            SText(remember(t.title) { serifTitle(t.title) }, family = SleeveFonts.serif, size = 24f, weight = FontWeight.Normal)
                            SText(listOf(t.artist, t.album).filter { it.isNotEmpty() }.joinToString(" · "), size = 13f, color = InkDim)
                        }
                    }
                    Spacer(Modifier.height(16.dp))
                    // all four the same height, the tallest's: "Add to playlist" takes two lines (owner, 15 Dec: "…")
                    Row(rise.row(-2).cascadeIn(1, Unit).fillMaxWidth().height(androidx.compose.foundation.layout.IntrinsicSize.Max).padding(horizontal = 16.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        // the web's words under the icons (owner, 12 Dec: "…": they fit in two lines)
                        MoreTile("Play next", Glyph.NEXT, p, false, Modifier.weight(1f).fillMaxHeight(), word = "Play next", onClick = close { app.player.addNext(t); app.ui.say("“${t.title}” plays next") })
                        MoreTile("Add to queue", Glyph.QUEUE, p, false, Modifier.weight(1f).fillMaxHeight(), word = "Add to queue", onClick = close { app.player.addToQueue(t); app.ui.say("Added “${t.title}” to the queue") })
                        MoreTile(if (fav) "Remove from liked songs" else "Add to liked songs", if (fav) Glyph.HEART_FILLED else Glyph.HEART, p, fav, Modifier.weight(1f).fillMaxHeight(), word = "Like") { app.userData.toggleFavorite(t) }
                        MoreTile("Add to playlist", Glyph.PLUS, p, false, Modifier.weight(1f).fillMaxHeight(), word = "Add to playlist", onClick = close { nav.sheet = playlistPicker(app, nav, t) })
                    }
                    // each group's rows keyed apart (100 a group), so the opening height can stop under a whole row
                    MoreGroup("Song", song, rise, 0)
                    MoreGroup(SongMenuGroups.GO_TO, goTo, rise, 100)
                    MoreGroup(SongMenuGroups.SHARE_AND_SAVE, shareSave, rise, 200)
                    MoreGroup(SongMenuGroups.FOR_YOU, forYou, rise, 300)
                    MoreGroup("Playback", playback, rise, 400)
                    MoreGroup("More", more, rise, 500)
                }
            }
        }
    }
}

@Composable
private fun MoreTile(label: String, g: Glyph, p: SleevePalette, on: Boolean, modifier: Modifier, word: String? = null, onClick: () -> Unit) {
    val src = remember { MutableInteractionSource() }
    Column(
        modifier.lively().heightIn(min = 60.dp).clip(RoundedCornerShape(18.dp))
            .drawBehind { drawRect(if (on) p.main.value else p.tone.value) }
            .semantics(mergeDescendants = true) { role = Role.Button; contentDescription = label; if (g == Glyph.HEART || g == Glyph.HEART_FILLED) stateDescription = if (on) "On" else "Off" }
            .clickable(src, null, onClick = onClick).padding(horizontal = if (androidx.compose.ui.platform.LocalDensity.current.fontScale > 1.2f) 4.dp else 8.dp, vertical = 8.dp),
        horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center,
    ) {
        // on, the tile is the cover's colour: its ink is the one that reads on it (white on a dark cover), not a fixed dark
        val onInk = Color(DesignColour.readableOn(p.main.value.toArgb()))
        GlyphIcon(g, Modifier.size(28.dp), if (on) onInk else p.toneFg.value)
        // the word under it, as the web's tile; two short lines at most, never cut with "…" (owner's rule)
        if (word != null) WholeWords(word, (minOf(androidx.compose.ui.platform.LocalConfiguration.current.screenWidthDp, 560) - 56) / 4f - 8f, 11f) {
            SText(AnnotatedString(word), Modifier.padding(top = 4.dp), size = 11f, weight = FontWeight.Medium, color = if (on) onInk else p.toneFg.value, maxLines = 2, align = TextAlign.Center)
        }
    }
}

@Composable
private fun MoreGroup(name: String, rows: List<MoreRow>, rise: SheetRise, at: Int) {
    if (rows.isEmpty()) return
    SText(name.uppercase(), Modifier.padding(start = 24.dp, top = 16.dp, bottom = 4.dp).semantics { heading() }, family = SleeveFonts.mono, size = 11f, color = InkDim, spacing = .14f)
    // the value leaves the label its room on a narrow phone at big text (SheetFit); the rows grow rather than cut a label
    val cfg = androidx.compose.ui.platform.LocalConfiguration.current
    val valueMax = SheetFit.valueMax(minOf(cfg.screenWidthDp, 640).toFloat(), cfg.fontScale).dp
    rows.forEachIndexed { i, r ->
        Row(
            rise.row(at + i).cascadeIn(at + i + 2, Unit).lively().fillMaxWidth().heightIn(min = 56.dp).semantics(mergeDescendants = true) { role = Role.Button }.clickable(onClick = r.onClick).padding(horizontal = 24.dp, vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            Box(Modifier.size(24.dp), contentAlignment = Alignment.Center) { r.icon(Ink) }
            SText(r.label, Modifier.weight(1f), size = 15f, weight = FontWeight.Medium, maxLines = 2)
            if (r.value != null) SText(r.value, Modifier.widthIn(max = valueMax), family = SleeveFonts.mono, size = 13f, color = InkDim)
            if (r.opens) GlyphIcon(Glyph.CHEVRON, Modifier.size(16.dp), InkFaint)
        }
    }
}

/** Outlined icons the app's glyph set lacks, drawn in the same 1.8 dp line: share, a speed gauge, a moon for the sleep timer. */
@Composable
private fun ShareIcon(tint: Color) = Canvas(Modifier.size(22.dp)) {
    val w = 1.8.dp.toPx(); val r = size.width * .13f
    val a = Offset(size.width * .78f, size.height * .2f); val b = Offset(size.width * .22f, size.height * .5f); val c = Offset(size.width * .78f, size.height * .8f)
    drawLine(tint, a, b, w); drawLine(tint, b, c, w)
    for (o in listOf(a, b, c)) drawCircle(tint, r, o, style = androidx.compose.ui.graphics.drawscope.Stroke(w))
}

@Composable
private fun GaugeIcon(tint: Color) = Canvas(Modifier.size(22.dp)) {
    val w = 1.8.dp.toPx()
    drawArc(tint, 150f, 240f, false, topLeft = Offset(w, w + size.height * .08f), size = Size(size.width - 2 * w, size.height - 2 * w), style = androidx.compose.ui.graphics.drawscope.Stroke(w, cap = StrokeCap.Round))
    drawLine(tint, Offset(size.width / 2, size.height * .58f), Offset(size.width * .74f, size.height * .32f), w, StrokeCap.Round)
}

@Composable
private fun MoonIcon(tint: Color) = Canvas(Modifier.size(22.dp)) {
    val w = 1.8.dp.toPx()
    val path = androidx.compose.ui.graphics.Path().apply {
        val r = size.width * .4f; val cx = size.width / 2; val cy = size.height / 2
        addOval(androidx.compose.ui.geometry.Rect(Offset(cx, cy), r))
        val cut = androidx.compose.ui.graphics.Path().apply { addOval(androidx.compose.ui.geometry.Rect(Offset(cx + r * .55f, cy - r * .45f), r * .85f)) }
        op(this, cut, androidx.compose.ui.graphics.PathOperation.Difference)
    }
    drawPath(path, tint, style = androidx.compose.ui.graphics.drawscope.Stroke(w))
}


/** Where this song's lyrics come from, for Song info (null when it has none or they are still being looked for). */
@Composable
private fun rememberLyricsSource(t: Track): String? = (rememberLyrics(t) as? LyricsState.Ready)?.lyrics?.source

@Composable
private fun rememberLyrics(t: Track): LyricsState {
    val app = LocalApp.current
    var state by remember(t.path) { mutableStateOf<LyricsState>(LyricsState.Loading) }
    LaunchedEffect(t.path) { state = app.lyrics.get(t)?.let { LyricsState.Ready(it) } ?: LyricsState.None }
    return state
}

/** A menu of the player (a SheetSpec) as the kit's one Sheet, washed in the cover's tone and ground with its accent for the chosen value. */
@Composable
private fun DesignSheet(spec: SheetSpec?, p: SleevePalette, onDismiss: () -> Unit) {
    // the "popups" look: one solid ground, as the web's DJ pop-up; off: the tone fading into the ground, as before
    val dj = Looks.on("popups")
    val colours = remember(p, dj) { if (dj) SheetColours({ popGround(p.ground.value) }, { popGround(p.ground.value) }, { p.main.value }, Ink, InkDim, InkFaint, Line)
        else SheetColours({ p.tone.value }, { p.ground.value }, { p.main.value }, Ink, InkDim, InkFaint, Line) }
    Sheet(spec, onDismiss, colours)
}
// ---- another device's song: the same player, driving that device ------------------------------------------------------------

/**
 * Another device's Now Playing (opened from its bar, or from its card in Devices), drawn as this phone's own player is (owner, 26 Nov: the same
 * player "…"): the cover's colours and blurred hero, the top bar, the cover in its frame (the frame seeks that device;
 * its bars rest level, as a song's loudness is only known for songs played here), the time, the serif title with its chips, then previous | play |
 * next. At the foot, "Play here" brings the music to this phone, same song and same second. Shuffle, repeat, the DJ, lyrics and Up next belong to
 * the queue on that device, which Jellyfin does not share, so they are not offered.
 */
@Composable
fun RemoteSleeveBody(s: com.ipodemu.library.JellyfinConnect.Session, onClose: () -> Unit, onDevices: () -> Unit, onPlayHere: () -> Unit) {
    val app = LocalApp.current
    val c = app.connect
    val art = s.artKey ?: "jf${s.itemId}"
    val p = rememberSleevePalette(art)
    // the session is replaced on every poll: the ticking clock and the buttons always use the newest report
    val latest by androidx.compose.runtime.rememberUpdatedState(s)
    val pos = remember { mutableLongStateOf(s.estimatedMs(System.currentTimeMillis())) }
    val dur = remember { mutableLongStateOf(s.durationMs) }
    SeenEffect(Unit) { while (true) { val x = latest; pos.longValue = x.estimatedMs(System.currentTimeMillis()); dur.longValue = x.durationMs; delay(250) } }
    val scrub = remember { mutableFloatStateOf(-1f) }
    fun seek(ms: Long) { val x = latest; if (x.controllable && x.durationMs > 0) c.seek(x, ms.coerceIn(0, x.durationMs)) }
    BoxWithConstraints(Modifier.fillMaxSize().calmGround(p, app.ui.dynamicColor)) {
        val h = maxHeight
        val nav0 = 0.dp   // AppRoot's safeArea already keeps clear of Android's navigation: adding it again left a big gap on three-button phones (S22)
        val top0 = WindowInsets.safeDrawing.asPaddingValues().calculateTopPadding()
        val fontScale = LocalDensity.current.fontScale
        // the same plan as this phone's player: on a short screen the frame's band compacts first; only a sliver no plan fits scrolls
        val sideOn = NowPlayingFit.sideBySide ?: LocalApp.current.prefs.npSideBySide
        val fit = remember(maxWidth, maxHeight, fontScale, top0, nav0, sideOn) { NowPlayingFit.plan(maxWidth.value, maxHeight.value, fontScale, top0.value, nav0.value, sideOn) }
        val wide = fit.layout == NowPlayingFit.Layout.WIDE
        val cramped = !fit.fits
        Column(
            Modifier.fillMaxSize().windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Top + WindowInsetsSides.Horizontal))
                .then(if (cramped) Modifier.verticalScroll(rememberScrollState()) else Modifier).padding(bottom = maxDp(nav0 + 12.dp, 16.dp)),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            RemoteTopBar(s.device, onClose, onDevices)
            // only as tall as the cover's square (fill = false): the height a tall phone has spare is no longer split into gaps above and below
            // the cover (owner, 26 Nov: "…"), it goes to the foot, where Up next names the next song
            var spare by remember { mutableStateOf(0.dp) }
            BoxWithConstraints(if (cramped) Modifier.fillMaxWidth().height(200.dp) else Modifier.fillMaxWidth().weight(1f, fill = false).padding(top = 4.dp), contentAlignment = Alignment.Center) {
                val side = minOf(maxWidth - 16.dp, maxHeight, NowPlayingFit.COVER_MAX.dp)
                if (!cramped) SideEffect { spare = maxHeight - side }
                CoverFrame(art, !s.paused, null, p, side, pos, dur, scrub, fit.compactBand, shared = false,
                    onSeek = { seek(it) }, onToggle = { c.command(latest, "PlayPause") }, onSkip = { d -> seek(pos.longValue + d) })
            }
            SleeveTime(pos, dur, scrub)
            Spacer(Modifier.height(if (h < 700.dp) 8.dp else 14.dp))
            RemoteTitle(s, p, fit, Modifier.padding(horizontal = 24.dp))
            Spacer(Modifier.height(if (h < 700.dp) 10.dp else 16.dp))
            // the web phone's 14 dp between the pills and play; three buttons always fit at full size
            Row(Modifier.padding(horizontal = 8.dp), horizontalArrangement = Arrangement.spacedBy(16.dp), verticalAlignment = Alignment.CenterVertically) {
                SleevePillButton(Glyph.PREV, "Previous on ${s.device}", p) { c.command(latest, "PreviousTrack") }
                SleevePlay(!s.paused, p, focus = true, label = if (s.paused) "Play on ${s.device}" else "Pause ${s.device}") { c.command(latest, "PlayPause") }
                SleevePillButton(Glyph.NEXT, "Next on ${s.device}", p) { c.command(latest, "NextTrack") }
            }
            Spacer(Modifier.height(16.dp))
            RemotePlayHere(p, onPlayHere)
        }
    }
}

/** The remote's top bar: close, "LISTENING ON <DEVICE>" in the pill where this phone's player names the album, and Devices on the right. */
@Composable
private fun RemoteTopBar(device: String, onClose: () -> Unit, onDevices: () -> Unit) {
    Row(Modifier.fillMaxWidth().heightIn(min = 60.dp).padding(horizontal = 16.dp), verticalAlignment = Alignment.CenterVertically) {
        GlassButton("Close", onClose) { GlyphIcon(Glyph.DOWN, Modifier.size(24.dp), Color.White) }
        Spacer(Modifier.width(12.dp))
        Box(Modifier.weight(1f).padding(end = 8.dp)) {
            SText(
                SleeveText.listeningOn(device),
                Modifier.clip(RoundedCornerShape(50)).background(Glass).padding(horizontal = 12.dp, vertical = 7.dp).basicMarquee(iterations = Int.MAX_VALUE, initialDelayMillis = 1500),
                family = SleeveFonts.mono, size = 11f, color = Color.White, spacing = .14f, maxLines = 1,
            )
        }
        GlassButton("Devices", onDevices) { GlyphIcon(Glyph.DEVICES, Modifier.size(22.dp), Color.White) }
    }
}

/** The remote's title, as [SleeveTitle]: the serif with its last word in italics, the artist, and chips for what the device is and whether it is paused. */
@Composable
private fun RemoteTitle(s: com.ipodemu.library.JellyfinConnect.Session, p: SleevePalette, fit: NowPlayingFit.Plan, modifier: Modifier) {
    Column(modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        val (lead, last) = remember(s.title) { SleeveText.split(s.title) }
        val title = remember(lead, last) { buildAnnotatedString { append(lead); withStyle(SpanStyle(fontStyle = FontStyle.Italic)) { append(last) } } }
        val screenH = androidx.compose.ui.platform.LocalConfiguration.current.screenHeightDp
        SText(title, family = SleeveFonts.serif, size = minOf(SleeveText.titleSize(fit.layout == NowPlayingFit.Layout.WIDE, screenH, s.title), fit.titleSp), weight = FontWeight.Normal,
            maxLines = if (s.title.length > SleeveText.LONG_TITLE) maxOf(fit.titleLines, 3) else fit.titleLines, spacing = -.01f, lineHeight = .98f)
        @OptIn(androidx.compose.foundation.layout.ExperimentalLayoutApi::class)
        androidx.compose.foundation.layout.FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            SText(s.artist.ifEmpty { "Unknown Artist" }, Modifier.align(Alignment.CenterVertically), size = 15f, weight = FontWeight.Bold)
            if (fit.chips) Row(Modifier.align(Alignment.CenterVertically), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                SleeveChip(com.ipodemu.library.WhereYouWere.kind(s.device), p.tone.value, p.toneFg.value)
                if (s.paused) SleeveChip("Paused", Color(0x3D000000), Ink)
            }
        }
    }
}

/** "Play here" across the foot, where this phone's player has its Lyrics / Up next / More row: a slot of the same height in the cover's colour. */
@Composable
private fun RemotePlayHere(p: SleevePalette, onClick: () -> Unit) {
    val shape = RoundedCornerShape(18.dp)
    val fg = Color(DesignColour.readableOn(p.main.value.toArgb()))
    Row(
        Modifier.lively().padding(horizontal = 16.dp).fillMaxWidth().height(58.dp).clip(shape).drawBehind { drawRect(p.main.value) }.focusRing(shape)
            .semantics(mergeDescendants = true) { role = Role.Button }.clickable(onClick = onClick),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.Center,
    ) {
        GlyphIcon(Glyph.PLAY, Modifier.size(20.dp), fg)
        Spacer(Modifier.width(9.dp))
        SText("Play here", size = 15f, weight = FontWeight.SemiBold, color = fg)
    }
}


/** The next song, in the room a tall phone has under the controls: a tap opens Up next. Nothing when the queue ends here. */
/** Repeat one's line where Up next goes: "On repeat", the time round it is on now as a row of numbered beads (1 2 3 4…, the current one lit, the
 *  last eight shown), and how many times the song has been played in all on this phone, with when it was first counted when known. */
@Composable
private fun SleeveRepeatLine(t: Track) {
    val app = LocalApp.current
    val ud = app.userData
    ud.rev   // follows the play count
    val total = ud.plays[t.path] ?: 0
    // the count when repeat was switched on (or the song changed), so the first time round is 1
    val start = remember(t.path) { total }
    val round = (total - start + 1).coerceAtLeast(1)
    Row(Modifier.padding(horizontal = 16.dp).fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(Ink.copy(alpha = .07f))
        .semantics { contentDescription = "On repeat, time $round round. Played $total times in all" }
        .padding(horizontal = 12.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
        GlyphIcon(Glyph.REPEAT_ONE, Modifier.size(22.dp), Ink.copy(alpha = .85f))
        Column(Modifier.weight(1f).padding(horizontal = 12.dp)) {
            SText("ON REPEAT", size = 11f, color = Ink.copy(alpha = .6f), maxLines = 1)
            SText(if (total > 1) "Played $total times in all" else "Repeating this song", size = 13f, color = Ink, maxLines = 1)
        }
        // the times round: numbered beads, the one playing now lit
        Row(horizontalArrangement = Arrangement.spacedBy(4.dp), verticalAlignment = Alignment.CenterVertically) {
            for (k in maxOf(1, round - 7)..round) {
                val now = k == round
                Box(Modifier.size(if (now) 26.dp else 20.dp).clip(androidx.compose.foundation.shape.CircleShape).background(if (now) Ink else Ink.copy(alpha = .16f)),
                    contentAlignment = Alignment.Center) {
                    SText("$k", size = if (now) 13f else 10f, color = if (now) Color.Black else Ink.copy(alpha = .8f), maxLines = 1)
                }
            }
        }
    }
}

@Composable
private fun SleeveUpNextPeek(next: Track, p: SleevePalette, slim: Boolean = false, onOpen: () -> Unit) {
    // [slim]: one line, about 32 dp, for the smaller gap a shorter phone has (an S22): no cover, "UP NEXT" and the song side by side
    if (slim) {
        Row(Modifier.lively().padding(horizontal = 16.dp).fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(Ink.copy(alpha = .07f))
            .clickable(onClick = onOpen).padding(horizontal = 12.dp, vertical = 7.dp), verticalAlignment = Alignment.CenterVertically) {
            SText("UP NEXT", size = 11f, color = Ink.copy(alpha = .6f), maxLines = 1)
            SText("${next.title} · ${next.artist}", Modifier.weight(1f).padding(horizontal = 12.dp), size = 15f, color = Ink, maxLines = 1)
            GlyphIcon(Glyph.QUEUE, Modifier.size(18.dp), Ink.copy(alpha = .7f))
        }
        return
    }
    // slim (about 52 dp) so it fits the room a tall phone has under the controls
    Row(Modifier.lively().padding(horizontal = 16.dp).fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(Ink.copy(alpha = .07f))
        .clickable(onClick = onOpen).padding(horizontal = 12.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
        ArtImage(next.artKey, Modifier.size(36.dp), corner = 7.dp, thumb = true)
        Column(Modifier.weight(1f).padding(horizontal = 12.dp)) {
            SText("UP NEXT", size = 11f, color = Ink.copy(alpha = .6f), maxLines = 1)
            SText("${next.title} · ${next.artist}", size = 15f, color = Ink, maxLines = 1)
        }
        GlyphIcon(Glyph.QUEUE, Modifier.size(20.dp), Ink.copy(alpha = .7f))
    }
}
