package com.ipodemu.player

import android.content.Context
import android.media.AudioManager
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.layout.asPaddingValues
import kotlinx.coroutines.launch
import com.ipodemu.Prefs
import com.ipodemu.library.LiveRadio
import com.ipodemu.library.Track
import com.ipodemu.playback.RepeatCycle
import kotlinx.coroutines.flow.first

// 4u9 (29 Dec): Now Playing's Simple view (docs/mockups/simple-np-2, A; the web's .np-s): a Simple / Full switch, the cover and five buttons, Up next,
// then everything else by scrolling. Full is the player as it was.

/** Simple or Full, shared by the player and Settings, kept on this phone. */
internal object NpView {
    private var chosen by mutableStateOf<Boolean?>(null)
    fun simple(prefs: Prefs): Boolean = chosen ?: prefs.npSimple
    fun set(prefs: Prefs, simple: Boolean) { prefs.npSimple = simple; chosen = simple }
    /** The page's parts in order, after the song itself. */
    val PARTS = listOf("Up next", "Lyrics", "Graphs", "Sound", "Play it", "This song", "More")
    /** How many songs of Up next stand before "Show all": the parts under them stay a short scroll away. */
    const val ROWS = 8
    /** Two columns (the song beside the rest) on a screen wider than it is tall with room for both. */
    fun columns(w: Float, h: Float) = w >= 600f && w > h
    /** 4y4 (31 Dec, docs/mockups/simple-np-3, A and D together): Up next and the parts each scroll by themselves where the screen is high enough for both:
     *  three columns where there is room, else two halves (the song, Up next above the parts), a small player on top on a tablet held upright.
     *  A phone, too low or very big text: one list. Two lists in half a phone each showed two songs and caught the finger (5b3). */
    fun shape(w: Float, h: Float, text: Float = 1f): Shape = when {
        h < 520f * text.coerceIn(1f, 1.3f) -> if (columns(w, h)) Shape.BESIDE else Shape.ONE
        w >= 1000f && w > h -> Shape.THREE
        columns(w, h) -> Shape.HALVES
        w < 600f -> Shape.ONE
        else -> Shape.SMALL
    }
    enum class Shape { ONE, BESIDE, SMALL, HALVES, THREE }
    /** How high the cover may be (dp) on a screen [h] high, so that the name, the line and the buttons under it are in sight as the page opens: they take about 205 dp and 60 more for the text's size.
     *  Never under [least]: what then does not fit is reached by scrolling (5b3). */
    fun coverRoom(h: Float, text: Float, least: Float): Float = (h - 205f - 60f * text).coerceAtLeast(least)
    /** Where a part stands in the parts' own list. */
    fun ownPlace(part: String): Int? = when (part) { "lyrics" -> 0; "viz" -> 1; "info" -> PARTS.indexOf("This song") - 1; else -> null }
    /** Where a part the DJ is asked for stands in a list of [items]: Up next first (after the song, unless that has a column of its own), the other parts last. */
    fun place(part: String, items: Int, two: Boolean): Int? {
        val name = when (part) { "queue" -> return if (two) 0 else 1; "lyrics" -> "Lyrics"; "viz" -> "Graphs"; "info" -> "This song"; else -> return null }
        return (items - PARTS.size + PARTS.indexOf(name)).takeIf { it >= 0 }
    }
}

/** The first of [choices] that is no wider than the room there is; none when not even the last fits (nothing is ever drawn cut). */
@Composable
internal fun FirstThatFits(modifier: Modifier = Modifier, vararg choices: @Composable () -> Unit) {
    androidx.compose.ui.layout.SubcomposeLayout(modifier) { c ->
        for ((i, one) in choices.withIndex()) {
            val m = subcompose(i, one).first()
            // every choice made here is also measured: one that is only made waits for its size for ever, and the page never comes to rest (30 Dec)
            val placed = m.measure(androidx.compose.ui.unit.Constraints(maxHeight = c.maxHeight))
            if (placed.width > c.maxWidth) continue
            return@SubcomposeLayout layout(placed.width, placed.height) { placed.place(0, 0) }
        }
        layout(0, 0) {}
    }
}

/** The switch in the full player's top bar: both words, or only the way to Simple where a small phone, big text or a sleep timer leave less room. */
@Composable
internal fun NpViewSwitchInBar() = FirstThatFits(Modifier, { NpViewSwitch() }, { NpViewSwitch(padX = 6.dp) }, { NpViewSwitch(padX = 6.dp, only = true) })

/** The switch at the top of Now Playing. [only] = just the view that is not on. */
@Composable
internal fun NpViewSwitch(modifier: Modifier = Modifier, padX: androidx.compose.ui.unit.Dp = 12.dp, only: Boolean = false) {
    val app = LocalApp.current
    val simple = NpView.simple(app.prefs)
    Row(modifier.clip(RoundedCornerShape(16.dp)).background(Color(0x47000000)).padding(4.dp), horizontalArrangement = Arrangement.spacedBy(2.dp)) {
        for ((word, on) in listOf("Simple" to true, "Full" to false)) {
            val picked = simple == on
            if (only && picked) continue
            Box(
                Modifier.lively().heightIn(min = 36.dp).clip(RoundedCornerShape(12.dp)).background(if (picked) Color(0x2EFFFFFF) else Color.Transparent)
                    .semantics { contentDescription = "$word view"; role = Role.Button; selected = picked }.clickable { NpView.set(app.prefs, on) }.padding(horizontal = padX),
                contentAlignment = Alignment.Center,
            ) { KitTxt(word, KitStyle.SMALL, ipod = 13f, color = if (picked) Color.White else Color(0xB8FFFFFF), weight = FontWeight.Bold) }
        }
    }
}

@Composable
internal fun SimpleNowPlaying(snap: PlayerSnap, nav: PlayerNav, t: Track, p: SleevePalette, ground: Modifier, asked: String? = null, onAsked: () -> Unit = {}) {
    val app = LocalApp.current
    val list = androidx.compose.foundation.lazy.rememberLazyListState()
    val top: @Composable () -> Unit = {
        Box(Modifier.fillMaxWidth().heightIn(min = 60.dp).padding(horizontal = 10.dp)) {
            Box(Modifier.align(Alignment.CenterStart)) { GlassButton("Close Now Playing", { nav.nowPlaying = false }) { GlyphIcon(Glyph.DOWN, Modifier.size(24.dp), Color.White) } }
            NpViewSwitch(Modifier.align(Alignment.Center))
            snap.dj?.let { dj -> Box(Modifier.align(Alignment.CenterEnd)) { DjPlainButton(dj, { nav.sheet = djPanelSheet(app, nav) }, { openDjSettings(nav) }, p.main.value, 44.dp, glass = true) } }
        }
    }
    var all by remember(t.path) { mutableStateOf(false) }
    Column(ground.fillMaxSize().windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Top + WindowInsetsSides.Horizontal))) {
        top()
        BoxWithConstraints(Modifier.weight(1f).fillMaxWidth()) {
            val h = maxHeight
            val shape = NpView.shape(maxWidth.value, h.value, androidx.compose.ui.platform.LocalDensity.current.fontScale)
            if (shape == NpView.Shape.SMALL || shape == NpView.Shape.HALVES || shape == NpView.Shape.THREE) {
                androidx.compose.runtime.CompositionLocalProvider(LocalPlayerNav provides nav) { SimpleSplit(shape, maxWidth, h, snap, nav, t, p, asked, onAsked) }
                return@BoxWithConstraints
            }
            val two = shape == NpView.Shape.BESIDE
            // the DJ was asked for a part ("show me the lyrics"): the page goes to it, once it is there
            LaunchedEffect(asked) {
                val part = asked ?: return@LaunchedEffect
                val items = androidx.compose.runtime.snapshotFlow { list.layoutInfo.totalItemsCount }.first { it > 0 }
                NpView.place(part, items, two)?.let { if (Tweaks.motion) list.animateScrollToItem(it) else list.scrollToItem(it) }
                onAsked()
            }
            val room = NpView.coverRoom(h.value, androidx.compose.ui.platform.LocalDensity.current.fontScale, if (two) 84f else 120f).dp
            val cover = if (two) minOf(maxWidth / 2 - 48.dp, room, 432.dp) else minOf(maxWidth - 48.dp, h * .46f, minOf(room, 440.dp))
            val face: @Composable () -> Unit = { SimpleFace(snap, nav, t, p, cover) }
            val rest: LazyListScope.() -> Unit = { simpleRest(snap, nav, t, p, app, all) { all = true } }
            val under = WindowInsets.safeDrawing.asPaddingValues().calculateBottomPadding()   // (the page's end stands clear of the phone's own bar)
            androidx.compose.runtime.CompositionLocalProvider(LocalPlayerNav provides nav) {
                if (two) Row(Modifier.fillMaxSize()) {
                    SongColumn(Modifier.weight(1f).fillMaxHeight(), under) { face() }
                    LazyColumn(Modifier.weight(1f).fillMaxHeight(), state = list, contentPadding = PaddingValues(start = 8.dp, end = 16.dp, bottom = 24.dp + under), verticalArrangement = Arrangement.spacedBy(8.dp), content = rest)
                } else LazyColumn(Modifier.fillMaxSize(), state = list, contentPadding = PaddingValues(start = 10.dp, end = 10.dp, bottom = 32.dp + under), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    item(key = "face") { face() }
                    rest()
                }
            }
        }
    }
}

/** The song beside the rest: in the middle of its column, and where it is higher than the screen (a phone on its side, big text) it scrolls, as on the web; it was cut at both ends (5b3). */
@Composable
private fun SongColumn(modifier: Modifier, under: androidx.compose.ui.unit.Dp = 0.dp, face: @Composable () -> Unit) {
    Box(modifier, contentAlignment = Alignment.Center) {
        Column(Modifier.fillMaxWidth().verticalScroll(androidx.compose.foundation.rememberScrollState()).padding(bottom = under)) { face() }
    }
}

/** The song, Up next and the parts, each in sight and each with a scroll of its own (4y4). */
@Composable
private fun SimpleSplit(shape: NpView.Shape, w: androidx.compose.ui.unit.Dp, h: androidx.compose.ui.unit.Dp, snap: PlayerSnap, nav: PlayerNav, t: Track, p: SleevePalette, asked: String?, onAsked: () -> Unit) {
    val app = LocalApp.current
    val parts = androidx.compose.foundation.lazy.rememberLazyListState()
    val scope = androidx.compose.runtime.rememberCoroutineScope()
    suspend fun go(i: Int) { if (Tweaks.motion) parts.animateScrollToItem(i) else parts.scrollToItem(i) }
    LaunchedEffect(asked) {
        val part = asked ?: return@LaunchedEffect
        androidx.compose.runtime.snapshotFlow { parts.layoutInfo.totalItemsCount }.first { it > 0 }
        NpView.ownPlace(part)?.let { go(it) }
        onAsked()
    }
    val queue: @Composable (Modifier) -> Unit = { m ->
        Column(m) {
            val live = LiveRadio.isLive(t)
            if (live || snap.breakOn != null) QueuePanel(snap, Modifier.fillMaxSize())
            else {
                val next = app.player.upNext(2000)
                SimpleQueueHead(nav, app, next.isNotEmpty(), p.main.value)
                LazyColumn(Modifier.weight(1f).fillMaxWidth(), contentPadding = PaddingValues(bottom = 12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) { simpleQueue(snap, nav, app, next, next.size) {} }
            }
        }
    }
    val rest: @Composable (Modifier) -> Unit = { m ->
        Column(m, verticalArrangement = Arrangement.spacedBy(8.dp)) {
            // the way to each part under the words, always in sight
            Row(Modifier.fillMaxWidth().horizontalScroll(androidx.compose.foundation.rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                for ((i, part) in NpView.PARTS.drop(1).withIndex()) DesignChip(part, false, { scope.launch { go(i) } })
            }
            BoxWithConstraints(Modifier.weight(1f).fillMaxWidth()) {
                val words = (if (shape == NpView.Shape.THREE) maxHeight * .62f else maxHeight - 104.dp).coerceAtLeast(120.dp)
                LazyColumn(Modifier.fillMaxSize(), state = parts, contentPadding = PaddingValues(bottom = 24.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) { simpleParts(snap, nav, t, p, app, words) }
            }
        }
    }
    val bottom = Modifier.windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Bottom))
    if (shape == NpView.Shape.SMALL) Column(bottom.fillMaxSize().padding(horizontal = 12.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        SimpleFace(snap, nav, t, p, 84.dp, small = true)
        queue(Modifier.weight(1f).fillMaxWidth())
        rest(Modifier.weight(1f).fillMaxWidth())
    } else Row(bottom.fillMaxSize().padding(horizontal = 20.dp), horizontalArrangement = Arrangement.spacedBy(28.dp)) {
        val side = if (shape == NpView.Shape.THREE) w / 3 - 40.dp else w / 2 - 48.dp
        SongColumn(Modifier.weight(1f).fillMaxHeight()) { SimpleFace(snap, nav, t, p, minOf(side, h - 330.dp, 432.dp).coerceAtLeast(160.dp)) }
        if (shape == NpView.Shape.THREE) { queue(Modifier.weight(1f).fillMaxHeight()); rest(Modifier.weight(1f).fillMaxHeight()) }
        else Column(Modifier.weight(1f).fillMaxHeight(), verticalArrangement = Arrangement.spacedBy(12.dp)) { queue(Modifier.weight(1f).fillMaxWidth()); rest(Modifier.weight(1f).fillMaxWidth()) }
    }
}

/** The cover, the name between the heart and More, the seek line and the buttons. [small] = a small cover beside the name, on a phone (4y4). */
@Composable
private fun SimpleFace(snap: PlayerSnap, nav: PlayerNav, t: Track, p: SleevePalette, cover: androidx.compose.ui.unit.Dp, small: Boolean = false) {
    val app = LocalApp.current
    val ctx = LocalContext.current
    val live = LiveRadio.isLive(t)
    val fav by app.userData.favState(t)
    val pos = rememberPosition(app.player, snap.playing)
    val dur = remember { androidx.compose.runtime.mutableLongStateOf(app.player.durationMs) }
    SeenEffect(t.path) { while (true) { dur.longValue = app.player.durationMs; kotlinx.coroutines.delay(500) } }
    Column(Modifier.fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(10.dp)) {
        // a tap plays or pauses; a double tap skips 10 s back on the left half, on on the right, as on the full view
        val art: @Composable () -> Unit = { Box(Modifier.size(cover).clip(RoundedCornerShape(20.dp)).drawBehind { drawRect(p.tone.value) }
            .semantics { contentDescription = if (snap.playing) "Pause" else "Play"; role = Role.Button; onClick { app.player.toggle(); true } }
            .pointerInput(t.path) { detectTapGestures(onTap = { app.player.toggle() }, onDoubleTap = { at -> app.player.skipBy(CoverDoubleTap.skipMs(at.x, size.width.toFloat())) }) }) {
            // (the mini player's cover flies into this one and back, as on the full view)
            ArtImage(t.artKey, Modifier.fillMaxSize().coverFlightEnd(t.artKey, home = false, into = CoverFlights.PLAYER).sharedCover(20.dp), corner = if (small) 14.dp else 20.dp, full = true)
        } }
        if (!small) art()
        Row(Modifier.fillMaxWidth().padding(horizontal = if (small) 0.dp else 8.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            if (small) art()
            val station = if (live) LiveRadio.stationOf(t) else null
            val side = if (small) TextAlign.Start else TextAlign.Center
            val heart: @Composable () -> Unit = {
            if (station != null) LiveHeart(station, app.player.onAir?.takeIf { app.player.onAirPath == t.path }, Ink, p.main.value, Modifier)
            else SquareButton(if (fav) "Remove from liked songs" else "Add to liked songs", { app.userData.toggleFavorite(t) }) { GlyphIcon(if (fav) Glyph.HEART_FILLED else Glyph.HEART, Modifier.size(24.dp), if (fav) p.main.value else Ink) }
            }
            if (!small) heart()
            Column(Modifier.weight(1f), horizontalAlignment = if (small) Alignment.Start else Alignment.CenterHorizontally) {
                app.stations.view?.let { StationLine(it.name) }
                val (lead, last) = remember(t.title) { SleeveText.split(t.title) }
                val title = remember(lead, last) { buildAnnotatedString { append(lead); withStyle(SpanStyle(fontStyle = FontStyle.Italic)) { append(last) } } }
                val screenH = androidx.compose.ui.platform.LocalConfiguration.current.screenHeightDp
                SText(title, Modifier.fillMaxWidth(), family = SleeveFonts.serif, size = minOf(SleeveText.titleSize(false, screenH, t.title), if (small) 23f else 34f), weight = FontWeight.Normal, maxLines = 3, lineHeight = .98f, align = side)
                KitTxt(t.artist.ifEmpty { "Unknown Artist" }, KitStyle.BODY, ipod = 15f, color = InkDim, maxLines = 3, align = side,
                    modifier = Modifier.lively().fillMaxWidth().clickable(enabled = !live && t.artist.isNotEmpty()) { goToArtist(nav, t) }.padding(vertical = 4.dp))
                // over a station's adverts: the way back to it, or a song instead
                if (snap.breakOn != null || snap.advertsOn != null) Spacer(Modifier.height(12.dp))   // (a finger on the artist's name must not reach the button)
                if (snap.breakOn != null) DesignChip((if (snap.breakEnding) "Music’s back" else "Ad break") + " · Back to the radio", true, { app.player.backToRadio() }, icon = Glyph.RADIO)
                else if (snap.advertsOn != null) DesignChip("Ad break · Play a song", true, { app.player.askCover() }, icon = Glyph.RADIO)
                if (!live) DownloadTagLine(t, size = 13f, align = TextAlign.Center, showNew = false)
            }
            if (small) heart()
            SquareButton("More options", { openTrackSheet(app, nav, t) }) { GlyphIcon(Glyph.MORE, Modifier.size(24.dp), Ink) }
        }
        // where it plays from and what it is, under the name as on the web (5c6, 5c7: a streamed song's real codec and rate)
        if (!live && snap.breakOn == null && snap.advertsOn == null) SongLabel(t)
        if (!live) SleeveSeekLine(pos, dur, p, Modifier.widthIn(max = 520.dp).padding(horizontal = 8.dp), inScroll = true)
        SleeveControls(snap, p, Modifier.padding(horizontal = if (small) 0.dp else 8.dp), big = !small, jumps = !live)
        if (snap.repeat == RepeatCycle.ONE) SleeveRepeatLine(t)
    }
}

/** Everything under (or beside) the song: Up next, then the parts of [NpView.PARTS]. Only what is on screen is built. */
private fun LazyListScope.simpleRest(snap: PlayerSnap, nav: PlayerNav, t: Track, p: SleevePalette, app: com.ipodemu.App, all: Boolean, showAll: () -> Unit) {
    val live = LiveRadio.isLive(t)
    // a station's queue is its stations: the full view's own list
    if (live || snap.breakOn != null) item(key = "queue") { QueuePanel(snap, Modifier.fillMaxWidth().height(360.dp)) }
    else {
        val next = app.player.upNext(2000)
        if (app.stations.on) item(key = "dial") { PlayerTuner(snap) }   // one of FLACie's own stations: its dial, as in the full view's Up next
        item(key = "qhead") { SimpleQueueHead(nav, app, next.isNotEmpty(), p.main.value) }
        simpleQueue(snap, nav, app, next, if (all) next.size else NpView.ROWS, showAll)
    }
    simpleParts(snap, nav, t, p, app, null)
}

/** The songs of Up next, [rows] of them before "Show all". */
private fun LazyListScope.simpleQueue(snap: PlayerSnap, nav: PlayerNav, app: com.ipodemu.App, next: List<Pair<Int, Track>>, rows: Int, showAll: () -> Unit) {
        if (next.isEmpty()) item(key = "qnone") { KitTxt("Nothing after this song.", KitStyle.SMALL, ipod = 13f, color = InkDim, modifier = Modifier.padding(8.dp), maxLines = 3) }
        val shown = next.take(rows)
        val keys = QueueKeys.of(shown.map { it.second.path })
        itemsIndexed(shown, key = { i, _ -> keys[i] }) { i, row ->
            DrawerRow(row.second, current = false, tag = false, onMore = { openTrackSheet(app, nav, row.second, upNextPlace(app, row.first, i, next.size, next.size >= 2000, false)) }) { app.player.skipTo(row.first) }
        }
        if (next.size > shown.size) item(key = "qall") { Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) { DesignChip("Show all ${next.size} songs still to come", false, showAll) } }
}

/** The parts after Up next, in the order of [NpView.PARTS]; the words [words] high with a scroll of their own, or (null) a piece of the page that leaves the finger to it. */
private fun LazyListScope.simpleParts(snap: PlayerSnap, nav: PlayerNav, t: Track, p: SleevePalette, app: com.ipodemu.App, words: androidx.compose.ui.unit.Dp?) {
    item(key = "lyrics") {
        SimpleCard("Lyrics") {
            if (words == null) SleeveLyrics(t, snap.playing, inPage = true) else Box(Modifier.fillMaxWidth().height(words)) { SleeveLyrics(t, snap.playing) }
            if (app.lyrics.timingFor != t.path) DesignChip("Lyrics timing", false, { app.lyrics.timingFor = t.path }, icon = Glyph.CLOCK)
        }
    }
    item(key = "graphs") {
        SimpleCard("Graphs") {
            TrackInfoPanel(t, snap, if (words == null) Modifier.fillMaxWidth() else Modifier.fillMaxWidth().height(380.dp), tint = p.main.value, tone = p.tone.value, ground = p.ground.value, nav = nav, part = "viz", inPage = words == null)
        }
    }
    item(key = "sound") { SimpleCard("Sound") { SimpleSound(snap, nav, app, p) } }
    item(key = "play") {
        SimpleCard("Play it") {
            SimpleTiles(buildList {
                if (!app.ui.guest) {
                    add(Triple("Devices", Glyph.DEVICES) { app.ui.devicesOpen = true })
                    add(Triple(if (app.jam.inJam) "In a Jam" else "Jam", Glyph.JAM) { app.ui.jamOpen = true })
                }
                add(Triple("Car mode", Glyph.CAR) { nav.nowPlaying = false; app.ui.carOpen = true })
            })
        }
    }
    item(key = "song") { SimpleThisSong(snap, nav, t, p, app) }
    item(key = "more") {
        val ctx = LocalContext.current
        SimpleCard("More") {
            SimpleTiles(buildList {
                if (snap.dj != null) add(Triple("DJ", Glyph.DJ) { nav.sheet = djPanelSheet(app, nav) })
                add(Triple("Retro", Glyph.CASSETTE) { openRetro(ctx) })
                add(Triple("Settings", Glyph.GEAR) { nav.nowPlaying = false; nav.push(Screen.Settings) })
            })
            if (snap.dj != null) Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                DjMicButton(48.dp, tint = Ink, glass = Glass, lit = p.main.value)
                KitTxt("Talk to FLACie", KitStyle.BODY, ipod = 14f, color = Ink, maxLines = 2)
            }
        }
    }
}

private fun goToArtist(nav: PlayerNav, t: Track) { nav.nowPlaying = false; nav.push(Screen.Detail(DetailKind.ARTIST, t.albumArtist.ifEmpty { t.artist })) }

/** "Up next" with Autoplay, save as a playlist and keep the songs on this phone (the web's radio, add and save). */
@Composable
private fun SimpleQueueHead(nav: PlayerNav, app: com.ipodemu.App, any: Boolean, lit: Color) {
    var auto by remember { mutableStateOf(app.prefs.autoplay) }
    Row(Modifier.fillMaxWidth().padding(start = 8.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
        val head = remember { buildAnnotatedString { append("Up "); withStyle(SpanStyle(fontStyle = FontStyle.Italic)) { append("next") } } }
        SText(head, Modifier.weight(1f), family = SleeveFonts.serif, size = 26f, weight = FontWeight.Normal)
        // (a station goes on by itself: nothing to add, nothing of yours to save)
        if (!app.stations.on) {
            DesignChip(if (auto) "Autoplay on" else "Autoplay off", auto, { auto = !auto; app.prefs.autoplay = auto }, Modifier.semantics { contentDescription = "Autoplay when the queue ends" })
            if (any) {
                SquareButton("Save the queue as a playlist", { saveQueueAsPlaylist(app) }) { GlyphIcon(Glyph.PLUS, Modifier.size(22.dp), Ink) }
                SquareButton("Save these songs offline", {
                    val songs = listOfNotNull(app.player.current) + app.player.upNext(10_000).map { it.second }
                    askQuality(app, nav, songs.size) { k -> val n = app.offline.enqueue(songs, com.ipodemu.library.offline.OfflineReason.MANUAL, want = k); app.ui.say(if (n > 0) "Saving $n ${if (n == 1) "song" else "songs"} offline" else "Already offline") }
                }) { GlyphIcon(Glyph.DOWNLOAD, Modifier.size(22.dp), Ink) }
            }
        }
    }
}

/** A plain rounded-square button, 44 dp. */
@Composable
private fun SquareButton(label: String, onClick: () -> Unit, on: Boolean = false, content: @Composable () -> Unit) {
    val shape = RoundedCornerShape(Kit.rButtonSmall)
    Box(
        Modifier.lively().size(44.dp).clip(shape).background(if (on) Color(0x2EFFFFFF) else Color.Transparent).focusRing(shape)
            .semantics { contentDescription = label; role = Role.Button; selected = on }.clickable(onClick = onClick),
        contentAlignment = Alignment.Center,
    ) { content() }
}

@Composable
private fun SimpleCard(title: String, content: @Composable () -> Unit) {
    Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(18.dp)).background(Glass).padding(12.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        KitTxt(title, KitStyle.SMALL, ipod = 13f, color = InkDim, weight = FontWeight.Bold)
        content()
    }
}

/** A part's buttons, three to a row: an icon over its words. */
@Composable
private fun SimpleTiles(tiles: List<Triple<String, Glyph, () -> Unit>>) {
    for (row in tiles.chunked(3)) Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        for ((label, glyph, onClick) in row) Column(
            Modifier.weight(1f).lively().heightIn(min = 66.dp).clip(RoundedCornerShape(12.dp)).background(Glass)
                .semantics(mergeDescendants = true) { contentDescription = label; role = Role.Button }.clickable(onClick = onClick).padding(6.dp),
            horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(6.dp, Alignment.CenterVertically),
        ) {
            GlyphIcon(glyph, Modifier.size(22.dp), Ink)
            KitTxt(label, KitStyle.SMALL, ipod = 13f, color = Ink, weight = FontWeight.SemiBold, maxLines = 3, align = TextAlign.Center)
        }
        repeat(3 - row.size) { Spacer(Modifier.weight(1f)) }
    }
}

/** Volume, speed, sleep timer, fade, even out and the equaliser, all in place. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun SimpleSound(snap: PlayerSnap, nav: PlayerNav, app: com.ipodemu.App, p: SleevePalette) {
    val am = LocalContext.current.getSystemService(Context.AUDIO_SERVICE) as AudioManager
    val most = am.getStreamMaxVolume(AudioManager.STREAM_MUSIC).coerceAtLeast(1)
    // (the settings here are not watched by themselves: this draws the part again after a press)
    var rev by remember { mutableIntStateOf(0) }
    rev
    rememberSleepLeft(app)
    DjLevelRow("Volume", "This phone's media volume", am.getStreamVolume(AudioManager.STREAM_MUSIC) * 100 / most, ink = Ink, dim = InkDim, accent = p.main.value, side = 0.dp) { v ->
        am.setStreamVolume(AudioManager.STREAM_MUSIC, (v * most + 50) / 100, 0)
    }
    @Composable
    fun line(label: String, chips: List<Triple<String, Boolean, () -> Unit>>) {
        KitTxt(label, KitStyle.SMALL, ipod = 13f, color = InkDim, maxLines = 2)
        FlowRow(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            for ((word, on, press) in chips) DesignChip(word, on, { press(); rev++ })
        }
    }
    line("Speed", com.ipodemu.playback.SpeedPolicy.STEPS.map { s -> Triple(com.ipodemu.playback.SpeedPolicy.label(s), Math.abs(s - snap.speed) < 0.001f) { app.player.setSpeed(s) } })
    val sleep = app.player.sleepMode
    line("Sleep timer" + (if (sleep == com.ipodemu.playback.SleepMode.OFF) "" else " · " + sleepStatus(app)),
        listOf(Triple("Off", sleep == com.ipodemu.playback.SleepMode.OFF) { app.player.setSleepTimer(0) }) +
            listOf(15, 30, 60, 90, 120).map { m -> Triple("$m min", false) { app.player.setSleepTimer(m) } } +
            Triple("End of song", sleep == com.ipodemu.playback.SleepMode.END_OF_TRACK) { app.player.setSleepEndOfTrack() } +
            Triple("End of album", sleep == com.ipodemu.playback.SleepMode.END_OF_ALBUM) { app.player.setSleepEndOfAlbum() })
    line("Fade between songs", com.ipodemu.playback.FadeBetween.CHOICES.map { n -> Triple(if (n == 0) "Off" else "$n s", app.prefs.fadeSecs == n) { app.prefs.fadeSecs = n; app.player.applyFade() } })
    line("Even out volume", listOf(Triple(if (app.prefs.levelVolume) "On" else "Off", app.prefs.levelVolume) { app.prefs.levelVolume = !app.prefs.levelVolume; app.player.applyLeveling() }))
    KitTxt("Equaliser", KitStyle.SMALL, ipod = 13f, color = InkDim)
    EqPanel(app, remember(p) { SheetColours({ p.tone.value }, { p.ground.value }, { p.main.value }, Ink, InkDim, InkFaint, Line) }, wrap = true)
}

/** What can be done with this song, as big buttons; Info opens the file's details in place. */
@Composable
private fun SimpleThisSong(snap: PlayerSnap, nav: PlayerNav, t: Track, p: SleevePalette, app: com.ipodemu.App) {
    var info by remember(t.path) { mutableStateOf(false) }
    val away = t.path.startsWith("catalog:")
    val live = LiveRadio.isLive(t)
    SimpleCard("This song") {
        SimpleTiles(buildList {
            if (!live) {
                add(Triple("Add to playlist", Glyph.PLUS) { nav.sheet = playlistPicker(app, nav, t) })
                if (!away) add(Triple("Add to queue", Glyph.QUEUE) { app.player.addToQueue(t); app.ui.say("Added “${t.title}” to the queue") })
                if (t.album.isNotEmpty()) add(Triple("Go to album", Glyph.ALBUM) { nav.nowPlaying = false; nav.push(Screen.Detail(DetailKind.ALBUM, t.albumKey)) })
                if (t.artist.isNotEmpty()) add(Triple("Go to artist", Glyph.ARTIST) { goToArtist(nav, t) })
                if (!away) {
                    add(Triple("Share", Glyph.SHARE) { shareTrack(app, t) })
                    add(Triple("Save offline", Glyph.DOWNLOADED) { askQuality(app, nav, 1) { k -> val n = app.offline.enqueue(listOf(t), com.ipodemu.library.offline.OfflineReason.MANUAL, want = k); app.ui.say(if (n > 0) "Saving “${t.title}” offline" else "Already offline") } })
                }
                if (t.artist.isNotEmpty()) add(Triple("Start a radio", Glyph.RADIO) { startRadio(app, com.ipodemu.library.primaryArtist(t.albumArtist.ifEmpty { t.artist }), t.title) })
            }
            add(Triple("Info", Glyph.INFO) { info = !info })
        })
        if (info) TrackInfoPanel(t, snap, Modifier.fillMaxWidth().height(420.dp), tint = p.main.value, tone = p.tone.value, ground = p.ground.value, nav = nav, part = "details")
    }
}
