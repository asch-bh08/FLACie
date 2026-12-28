package com.ipodemu.player

import kotlinx.coroutines.launch
import androidx.compose.ui.unit.sp
import androidx.compose.ui.graphics.graphicsLayer

import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsFocusedAsState
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.add
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.displayCutout
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.systemBars
import androidx.compose.foundation.layout.union
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.ui.draw.drawBehind
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp

// ---- safe area -----------------------------------------------------------------------------------------------------

/** Debug aid only (`am start --es fakecutout 32`): pretends the display has a cutout this tall at the top, so the
 * safe-area handling can be checked on a device without a punch-hole. 0 in normal use. */
val LocalDebugCutout = staticCompositionLocalOf { 0.dp }

/** Everything the UI must stay clear of: the camera cutout / punch-hole (the window is laid out edge-to-edge into it,
 * `shortEdges`), plus the status/navigation bars when they are showing (they are normally hidden). */
@Composable
fun safeInsets(): WindowInsets = WindowInsets.displayCutout.union(WindowInsets.systemBars).add(WindowInsets(top = LocalDebugCutout.current))

/** Pads content into the safe area; backgrounds drawn by the caller before this still fill the whole screen. */
@Composable
fun Modifier.safeArea(): Modifier = this.windowInsetsPadding(safeInsets())

// ---- modern theme --------------------------------------------------------------------------------------------------

private fun hsvOf(c: Color): FloatArray { val o = FloatArray(3); android.graphics.Color.colorToHSV(c.toArgb(), o); return o }
private fun hsvColor(h: Float, s: Float, v: Float) = Color(android.graphics.Color.HSVToColor(floatArrayOf(h, s.coerceIn(0f, 1f), v.coerceIn(0f, 1f))))

/** The web's own palette (app.css :root), so the phone and the browser look like one app: flat near-black, one pink accent (or the one chosen in
 * Settings), raised surfaces with a hairline. Only the full-screen player takes a wash of the cover's colour, like the web's blurred backdrop. */
object Palette {
    // the kit's tokens (Kit.kt) under the old names; the ground is the web's slate now (plan decision 1)
    val bg = Kit.bg; val surface = Kit.surface; val surface2 = Kit.surface2; val surface3 = Kit.surface3
    val line = Kit.line; val ink = Kit.ink; val dim = Kit.dim; val faint = Kit.faint; val pink = Kit.pink
}

/** [coverAccent]: the playing song's colour (cover colours on), the accent on every page as on the web (queue 1b4); a colour picked by hand wins. */
fun buildModernScheme(art: ArtColors?, coverAccent: Color? = null): Scheme {
    val accent = Tweaks.accent ?: coverAccent ?: Palette.pink
    val top = if (art == null) Palette.bg else hsvOf(art.primary).let { p -> hsvColor(p[0], p[1] * 0.55f, 0.27f) }
    return Scheme(top, Palette.bg, accent, Palette.ink, Palette.dim, Palette.surface, Palette.line, true)
}

// ---- top bar -------------------------------------------------------------------------------------------------------

/** Modern title bar: 64dp tall, 48dp touch targets, back arrow + left-aligned title, actions on the right. */
@Composable
fun ModernTopBar(title: String, onBack: (() -> Unit)?, actions: @Composable () -> Unit = {}) {
    Row(Modifier.fillMaxWidth().heightIn(min = 64.dp).padding(horizontal = 4.dp), verticalAlignment = Alignment.CenterVertically) {
        if (onBack != null) IconAction(Glyph.BACK, "Back", onBack) else Box(Modifier.width(12.dp))
        // design I: the screen's name in the serif, last word in italics; the song's chip beside it while the bar is folded away (the title keeps its
        // room; a long one wraps to two lines, never cut off)
        HeaderWithChip(Modifier.weight(1f).padding(start = 4.dp), title = true) { SerifTitle(title, size = 30f, maxLines = 2) }
        // the account button on every page, as on Home (it was Home only): the account, sign-in and sync are one tap from anywhere
        Row(horizontalArrangement = Arrangement.spacedBy(4.dp), verticalAlignment = Alignment.CenterVertically) { actions(); if (title != "Settings") AccountAction() }
    }
}

/** A 48dp icon button (Material minimum touch target) -- the Modern theme's top-bar and toolbar action. */
@OptIn(androidx.compose.foundation.ExperimentalFoundationApi::class)
@Composable
fun IconAction(g: Glyph, label: String, onClick: () -> Unit, tint: Color = LocalScheme.current.onBg, size: Dp = 48.dp, iconScale: Float = 0.5f, dot: Boolean = false,
    onLongClick: (() -> Unit)? = null) {
    val tick = rememberTick()
    val src = remember { MutableInteractionSource() }
    val focused by src.collectIsFocusedAsState()
    val pressed by src.collectIsPressedAsState()
    Box(
        Modifier.lively().size(size).then(if (Lively.on) Modifier else Modifier.pressSpring(pressed, KitTokens.PRESS_ICON)).clip(CircleShape).background(if (focused || pressed) Color(0x33FFFFFF) else Color.Transparent).ringWhen(focused, CircleShape)
            .semanticsLabel(label).wheelTracked()
            .then(if (onLongClick != null) Modifier.combinedClickable(interactionSource = src, indication = null, onLongClick = onLongClick, onClick = tick(onClick)) else Modifier.clickable(src, null, onClick = tick(onClick))),
        contentAlignment = Alignment.Center,
    ) {
        // a glyph that changes bounces; a heart has its own pop and burst (GlyphIcon), so it is not bounced twice
        GlyphIcon(g, Modifier.size(size * iconScale).bumpOnChange(if (g == Glyph.HEART_FILLED) Glyph.HEART else g), tint)
        // a toggle that is on says so with more than colour: a dot under the glyph
        if (dot) Box(Modifier.align(Alignment.BottomCenter).padding(bottom = size * 0.12f).size(4.dp).clip(CircleShape).background(tint))
    }
}

private fun Modifier.semanticsLabel(label: String) = this.semantics { contentDescription = label; role = androidx.compose.ui.semantics.Role.Button }

// ---- navigation ----------------------------------------------------------------------------------------------------

/**
 * The bottom navigation: the web's five places, Home, Search, Library, Devices and Settings (ONE APP part 10; the web's phone-width bar is the same). Library holds Favourites, Playlists, Jam and the rest of the
 * collection (six tabs were too cramped to hit); Devices opens its panel over whatever is on screen. Explore and Settings are on Search (its chips)
 * and on Home's top bar, so nothing went away.
 */
enum class Tab(val label: String, val glyph: Glyph, val root: Screen?) {
    HOME("Home", Glyph.HOME, Screen.Home), SEARCH("Search", Glyph.SEARCH, Screen.Search),
    LIBRARY("Library", Glyph.LIST, Screen.Sources), DEVICES("Devices", Glyph.DEVICES, Screen.Devices), SETTINGS("Settings", Glyph.GEAR, Screen.Settings),
}

// the lit tab is the frame's: a page under a tab keeps it lit (PageTypes.tabFor, as the web's PageFrame.TabFor)
fun PlayerNav.currentTab(): Tab = PageTypes.tabFor(stack.last())
fun PlayerNav.selectTab(t: Tab) {
    val root = t.root ?: return
    nowPlaying = false; queueFromPlayer = false
    if (stack.size == 1 && stack.first() == root) return
    stack.clear(); stack.add(root)
}

/** The tabs this person sees: the web's five, in its order (ONE APP part 10): Home, Search, Library, Devices, Settings; a guest has no Devices. */
@Composable
private fun shownTabs(): List<Tab> {
    val app = LocalApp.current
    return tabsFor(app.ui.guest)
}

/** Pure, unit-tested: the five tabs, Devices left out for a guest, and while the song's cover sits in the tabs (owner, 7 Dec: Devices is in the
 *  account menu then, and the cover in the middle of four). */
fun tabsFor(guest: Boolean, docked: Boolean = false): List<Tab> = Tab.entries.filter { it != Tab.DEVICES || (!guest && !docked) }

/** A tab's press: a page tab switches page; Devices opens its panel. */
@Composable
private fun tabPress(nav: PlayerNav): (Tab) -> Unit {
    val app = LocalApp.current
    // every tab opens its page now: Devices is a Standard page of the frame (ONE APP 1k), not a panel over the screen
    // the tab is marked in the very next frame and its page built in the one after: both in one frame left the tap without an answer until the whole
    // page stood there, a good part of a second on a slow phone (4l1)
    val scope = androidx.compose.runtime.rememberCoroutineScope()
    val going = remember { arrayOfNulls<kotlinx.coroutines.Job>(1) }
    return { t ->
        going[0]?.cancel()
        // (Search opens at once: its page is light, and the two frames made it 140 to 200 ms later than before, measured 26 Dec)
        if (t == nav.currentTab() || t == Tab.SEARCH) { nav.asked = null; nav.selectTab(t) }
        else {
            nav.asked = t
            going[0] = scope.launch {
                repeat(2) { androidx.compose.runtime.withFrameNanos { } }
                nav.selectTab(t); nav.asked = null
            }
        }
    }
}

/** Bottom navigation bar for phones and the Fold's cover screen. */
@Composable
fun BottomNav(nav: PlayerNav) {
    val sc = LocalScheme.current
    val cur = nav.asked ?: nav.currentTab()
    // the plain dark of every page (its glow, on a short screen, goes on behind the tabs: 3u8)
    // no room for Android's own navigation here: AppRoot's safeArea keeps the tabs above it (lifting them too doubled the gap on an S22)
    Row(Modifier.fillMaxWidth().pageGround().drawBehind { drawLine(Palette.line, androidx.compose.ui.geometry.Offset(0f, 0f), androidx.compose.ui.geometry.Offset(size.width, 0f), 1f) }.height(76.dp).padding(horizontal = 8.dp), verticalAlignment = Alignment.CenterVertically) {
        val press = tabPress(nav)
        // (the song's chip is at the top of the page now, not in the tabs: all five tabs stay, owner 7 Dec)
        shownTabs().forEach { t -> NavItem(t, t == cur && t.root != null, Modifier.weight(1f).fillMaxHeight().helpSpot(t.name.lowercase())) { press(t) } }
    }
}

/** How far a tab's word grows with the phone's text size: never past the room its tab has. Pure, unit-tested. */
internal object TabWord {
    /** A bold sans letter is about this much of its size wide. */
    private const val LETTER = .58f
    fun scale(room: Float, letters: Int, size: Float, asked: Float): Float = if (asked <= 1f) asked else minOf(asked, room.coerceAtMost(76f) / (letters * size * LETTER)).coerceAtLeast(1f)
}

/** When the rail replaces the tab bar. The web's rule (28 Nov): held upright, even a tablet is a tall phone with the tab bar; only an
 *  upright screen wider than 1100 dp keeps the rail. */
object NavRailRule {
    fun useRail(widthDp: Float, heightDp: Float): Boolean = widthDp >= heightDp || widthDp > 1100f
}

/** Navigation rail for wide screens: the unfolded Fold, tablets, landscape, and the square RG Rotate panel (where a
 * bottom bar would eat too much of the short height). */
@Composable
fun NavRail(nav: PlayerNav) {
    val cur = nav.asked ?: nav.currentTab()
    androidx.compose.foundation.layout.BoxWithConstraints(Modifier.width(80.dp).fillMaxHeight().pageGround()) {
        // the items share the height there is (a landscape phone is only about 400dp tall): they shrink to fit, and still scroll if even that is too much
        val itemH = ((maxHeight - 16.dp) / Tab.entries.size - 2.dp).coerceIn(50.dp, 68.dp)
        Column(
            Modifier.fillMaxSize().verticalScroll(androidx.compose.foundation.rememberScrollState()).padding(vertical = 8.dp),
            verticalArrangement = Arrangement.spacedBy(2.dp, Alignment.CenterVertically), horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            val press = tabPress(nav)
            shownTabs().forEach { t -> NavItem(t, t == cur && t.root != null, Modifier.width(80.dp).height(itemH).helpSpot(t.name.lowercase())) { press(t) } }
        }
    }
}

/** A tab's press; Search held asks the DJ (4d1, as on the web). */
@OptIn(androidx.compose.foundation.ExperimentalFoundationApi::class)
@Composable
private fun Modifier.tabPresses(t: Tab, src: MutableInteractionSource, onClick: () -> Unit): Modifier {
    if (t != Tab.SEARCH) return clickable(src, null, onClick = onClick)
    val touch = androidx.compose.ui.platform.LocalHapticFeedback.current
    return combinedClickable(src, null, onLongClickLabel = "Ask the DJ", onLongClick = { touch.performHapticFeedback(androidx.compose.ui.hapticfeedback.HapticFeedbackType.LongPress); DjSpot.asked = true }, onClick = onClick)
}

@Composable
private fun NavItem(t: Tab, selected: Boolean, modifier: Modifier, dockRoom: Boolean = false, onClick: () -> Unit) {
    val sc = LocalScheme.current
    val src = remember { MutableInteractionSource() }
    val focused by src.collectIsFocusedAsState()
    val col = if (selected) sc.accent else Palette.dim
    // the chosen tab is ONE rounded square round its icon and its word together (owner, 30 Nov: "…", not a
    // pill behind the icon); it grows in (a spring, transform and alpha only) and the icon gives a small bounce as it is chosen
    Box(modifier.lively().wheelTracked().tabPresses(t, src, onClick).padding(horizontal = 2.dp, vertical = 8.dp), contentAlignment = Alignment.Center) {
        val k = chosenAmount(selected, "tab")
        Box(Modifier.matchParentSize().graphicsLayer { scaleX = .85f + .15f * k; scaleY = .85f + .15f * k; alpha = k }.clip(RoundedCornerShape(14.dp)).background(sc.accent.copy(alpha = .16f)))
        Box(Modifier.matchParentSize().clip(RoundedCornerShape(14.dp)).background(if (focused && !selected) Color(0x22FFFFFF) else Color.Transparent).ringWhen(focused, RoundedCornerShape(14.dp)))
        Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center) {
            GlyphIcon(t.glyph, Modifier.size(24.dp).hopsOn(selected), col)
            // the word whole on every phone (owner, 30 Nov: "SETTI…", "LIBRA…" cut on a 320 dp phone): where a tab is under 76 dp the caps lose
            // their tracking and step down to 10 sp, so "SETTINGS" needs ~48 dp
            val narrow = (androidx.compose.ui.platform.LocalConfiguration.current.screenWidthDp - (if (dockRoom) 72 else 0)) / shownTabs().size < 76
            // the web's bottom row (owner, 13 Dec, 1b7: "…"): the word as written ("Home"), in the plain sans, not caps
            // and with the phone's biggest letters they grow as far as the longest of them stays whole (25 Dec: "Searc", "orary" at 320 dp)
            val big = androidx.compose.ui.platform.LocalDensity.current.fontScale; val base = if (narrow) 11f else 12.5f
            val grown = TabWord.scale((androidx.compose.ui.platform.LocalConfiguration.current.screenWidthDp - 16f) / shownTabs().size - 4f, shownTabs().maxOf { it.label.length }, base, big)
            if ((narrow || grown < big) && LocalStyle.current.modern) NoCutText(t.label, Modifier.padding(top = 4.dp),
                style = KitText.small(col, if (selected) FontWeight.SemiBold else FontWeight.Medium, TextAlign.Center).copy(fontSize = (base * grown / big).sp, letterSpacing = 0.sp))
            else KitTxt(t.label, KitStyle.SMALL, ipod = 12.5f, modifier = Modifier.padding(top = 4.dp), color = col, weight = if (selected) FontWeight.SemiBold else FontWeight.Medium, maxLines = 1, align = TextAlign.Center)
        }
    }
}

// ---- library tab ---------------------------------------------------------------------------------------------------

@Composable
fun LibraryHome(nav: PlayerNav) {
    LocalLibRev.current
    val app = LocalApp.current
    val lib = app.library
    val ud = app.userData
    ud.rev
    val since = rememberEntrance()
    val rev = LocalLibRev.current
    val pics = remember(rev, ud.favorites.size, ud.recents.firstOrNull(), ud.downloads.size) { LibPics.kept(app, rev) }
    val list = androidx.compose.foundation.lazy.rememberLazyListState()
    val stood = remember { list.firstVisibleItemIndex > 0 || list.firstVisibleItemScrollOffset > 0 }
    val step = rememberSteps(3, since == 0L || !Tweaks.motion || stood)
    Column(Modifier.fillMaxSize()) {
        LazyColumn(Modifier.fillMaxSize().statusBarsPadding(), state = list, contentPadding = PaddingValues(bottom = 16.dp)) {
            // design I: the serif heading, as on the web; a tab's root has no back button
            item {
                Row(Modifier.fillMaxWidth().padding(end = 8.dp).entranceRise(since, 0), verticalAlignment = Alignment.CenterVertically) {
                    HeaderWithChip(Modifier.weight(1f).padding(start = 20.dp, top = 16.dp, bottom = 12.dp), title = true) { Title("Your library") }   // (20 dp: where every page title starts; it was 16, item 35 frame check)
                    AccountAction()
                }
            }
            // design I, as Home and the web (owner, 25 Nov: "…": it was a long list of the same
            // pink rows). Your things as four tiles, your playlists as covers, then the library itself as four tiles; the sources as chips
            item(key = "mine") {
                val narrowLib = androidx.compose.ui.platform.LocalConfiguration.current.screenWidthDp < 400
                // the Offline tile opens Downloads: for administrators only (owner, 12 Dec, 0v); a phone with no server is its own administrator
                // 4a3: Liked songs leads as a wide box of its own covers; without a heart yet it is a box in words
                val liked: () -> Unit = { nav.push(Screen.Detail(DetailKind.FAVORITES)) }
                if (pics.liked.isNotEmpty()) LikedBand(pics.liked, ud.favorites.size, Modifier.padding(start = 16.dp, end = 16.dp, bottom = 12.dp).helpSpot("favorites").lively().entranceRise(since, 1), liked)
                LibTiles(since, 2, listOfNotNull(
                    if (pics.liked.isNotEmpty()) null else LibTile("Liked songs", Glyph.HEART_FILLED, if (ud.favorites.isEmpty()) "Give a song a heart" else com.ipodemu.library.offline.OfflineMath.songs(ud.favorites.size), onClick = liked),
                    LibTile("Recent", Glyph.CLOCK, "${ud.recents.size} played") { nav.push(Screen.Detail(DetailKind.RECENT)) }.pic(pics.recent),
                    // listening with others (2h0, pick B): the invites waiting, a jam, live stations; a red dot while an invite waits
                    LibTile("Mixes", Glyph.NOTE, LibMore.MIXES) { nav.push(Screen.HomeAll(HomeAll.MIXES)) }.pic(pics.mixes),
                    // the songs kept for listening without signal, apart from the new music fetched into the library ("Downloads", as the screen it opens)
                    // a narrow phone (an S22, 360) has ~94 dp for the words: "Offline / music" broke over two lines and its line ran to four (sweep 5 Dec)
                    if (!OfflineTile.shown(app.ui.isAdmin, app.offline.doneCount, app.offline.pendingCount, app.prefs.offlineAutoFavorites)) null else if (narrowLib) LibTile("Offline", Glyph.DOWNLOADED, com.ipodemu.library.offline.OfflineMath.songs(app.offline.doneCount)) { nav.push(Screen.Downloads) }
                    else LibTile("Offline music", Glyph.DOWNLOADED, "${com.ipodemu.library.offline.OfflineMath.songs(app.offline.doneCount)}, play without signal") { nav.push(Screen.Downloads) },
                    LibTile("New songs", Glyph.PLUS, if (narrowLib) "${ud.downloads.size} added" else "${ud.downloads.size} recently added") { nav.push(Screen.Detail(DetailKind.DOWNLOADS)) }.pic(pics.new),
                    // it was only in the profile menu (3r8); Radio has its own part below
                    if (app.prefs.accountKind.isEmpty()) null else LibTile("Import music", Glyph.IMPORT, LibMore.IMPORT) { app.ui.importOpen = true },
                ))
            }
            if (step.value < 1) return@LazyColumn
            // yours (your own and the public ones, all in "All N"), then "Shared with you" (someone shared these with you by name) as a shelf of its own
            // (owner, 18 Dec, 2g2: "…"; 19-20 Dec, 3d2: "…")
            val groups = com.ipodemu.library.SharedWithYou.split(shownPlaylists(app))
            val lists = groups.mine
            val nLists = lists.size + shownFolderPlaylists(app).size
            item(key = "pl-head") {
                Row(Modifier.lively().fillMaxWidth().entranceRise(since, 5).clickable { nav.push(Screen.Lib(LibKind.PLAYLISTS)) }.padding(start = 16.dp, end = 16.dp, top = 16.dp, bottom = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                    Section("Your playlists", Modifier.weight(1f))
                    SmallButton(if (nLists > 0) "All $nLists" else "New playlist", { nav.push(Screen.Lib(LibKind.PLAYLISTS)) })
                }
            }
            // none yet: one line says how to make one, instead of an empty band (as the web, 28 Nov)
            if (lists.isEmpty()) item(key = "pl-none") {
                Small("None yet. Make one here, tick songs in any list, or save what is playing from Up next.", Modifier.padding(horizontal = 16.dp), maxLines = 3)
            }
            if (lists.isNotEmpty()) item(key = "pl-row") { if (lists.size > 2) LeadShelf(nav, lists, since) else PlaylistShelf(nav, lists, since) }
            if (groups.shared.isNotEmpty()) {
                item(key = "sw-head") { SharedWithYouHead(groups.shared.size, Modifier.entranceRise(since, 7).padding(start = 16.dp, end = 16.dp, top = 16.dp, bottom = 8.dp)) }
                item(key = "sw-row") { PlaylistShelf(nav, groups.shared, since, shared = true) }
            }
            if (step.value < 2) return@LazyColumn
            // everything lives in the Library, each saying what it is (owner, 21 Dec, 3m4; the web's .lib-more): Radio split into the real stations on
            // air and the endless ones made from your songs, then Jams and Devices
            item(key = "radio-head") { Section("Radio", Modifier.entranceRise(since, 7).padding(start = 16.dp, top = 16.dp, bottom = 8.dp)) }
            item(key = "radio") {
                LibTiles(since, 7, listOf(
                    LibTile("Live radio", Glyph.RADIO, LibMore.LIVE) { nav.radioAsk = DialKind.DAB; nav.push(Screen.Radio) },
                    LibTile("Stations from your music", Glyph.WAVE, LibMore.MADE) { nav.radioAsk = DialKind.MIX; nav.push(Screen.Radio) }))
            }
            item(key = "together-head") { Section("Together", Modifier.entranceRise(since, 8).padding(start = 16.dp, top = 16.dp, bottom = 8.dp)) }
            item(key = "together") {
                LibTiles(since, 8, listOf(
                    LibTile("Jams", Glyph.JAM, app.invites.waiting.let { if (it > 0) "$it ${if (it == 1) "invite" else "invites"} waiting" else LibMore.JAMS }, dot = app.invites.waiting > 0) { nav.push(Screen.Together()) },
                    LibTile("Devices", Glyph.DEVICES, LibMore.DEVICES) { nav.push(Screen.Devices) }))
            }
            if (step.value < 3) return@LazyColumn
            // the two that only the profile menu had (3h9): hard to find there
            item(key = "sound-head") { Section("Sound and players", Modifier.entranceRise(since, 9).padding(start = 16.dp, top = 16.dp, bottom = 8.dp)) }
            item(key = "sound") {
                val ctx = androidx.compose.ui.platform.LocalContext.current
                LibTiles(since, 9, listOf(
                    LibTile("Audio test", Glyph.HEADPHONES, LibMore.TEST) { app.ui.headphonesOpen = true },
                    LibTile("Retro", Glyph.CASSETTE, LibMore.RETRO) { openRetro(ctx) }))
            }
            item(key = "browse-head") { Section("Browse", Modifier.entranceRise(since, 9).padding(start = 16.dp, top = 16.dp, bottom = 8.dp)) }
            item(key = "browse") {
                LibTiles(since, 10, listOf(
                    LibTile("Artists", Glyph.ARTIST, "${lib.artists().size}") { nav.push(Screen.Lib(LibKind.ARTISTS)) }.pic(pics.artists, round = true),
                    LibTile("Albums", Glyph.ALBUM, "${lib.albums().size}") { nav.push(Screen.Lib(LibKind.ALBUMS)) }.pic(pics.albums),
                    LibTile("Songs", Glyph.NOTE, "${lib.songs().size}") { nav.push(Screen.Lib(LibKind.SONGS)) }.pic(pics.songs),
                    LibTile("Genres", Glyph.STAR, "${lib.genres().size}") { nav.push(Screen.Lib(LibKind.GENRES)) }.pic(pics.genres),
                ))
            }
            // where the songs come from, as tiles of their own under Browse (owner, 5 Dec: the Jellyfin / Plex / NAS buttons back, Songs kept): each opens
            // Songs with that source's chip on. Shown with one source too: Jellyfin is what the app is
            fun n(k: Int) = "$k ${if (k == 1) "song" else "songs"}"
            val sources = buildList {
                if (lib.jellyfinTracks.isNotEmpty()) add(LibTile("Jellyfin", Glyph.JELLYFIN, n(lib.jellyfinTracks.size)) { nav.push(Screen.Lib(LibKind.JELLYFIN)) })
                if (lib.plexTracks.isNotEmpty()) add(LibTile("Plex", Glyph.PLEX, n(lib.plexTracks.size)) { nav.push(Screen.Lib(LibKind.PLEX)) })
                lib.nasOnlyTracks().takeIf { it.isNotEmpty() }?.let { add(LibTile("NAS", Glyph.NAS, n(it.size) + " only there") { nav.push(Screen.Lib(LibKind.NAS)) }) }
                if (lib.memos.isNotEmpty()) add(LibTile("Voice memos", Glyph.MIC, "${lib.memos.size}") { nav.push(Screen.Lib(LibKind.MEMOS)) })
            }
            if (sources.isNotEmpty()) {
                item(key = "sources-head") { Section("Where your music is", Modifier.entranceRise(since, 14).padding(start = 16.dp, top = 16.dp, bottom = 8.dp)) }
                item(key = "sources") { Box(Modifier.padding(bottom = 16.dp)) { LibTiles(since, 15, sources) } }
            }
        }
    }
}

private class LibTile(val title: String, val glyph: Glyph, val sub: String, val dot: Boolean = false, val onClick: () -> Unit) {
    var art: String? = null; var round = false
    /** 4a3: a real cover where the icon was; without one the icon stays. */
    fun pic(key: String?, round: Boolean = false) = apply { art = key; this.round = round }
}

/** Tiles two to a row, four on a wide screen, and every row full (the Library tab, and the web's /library): a kit card with a glyph in the accent, the name in Body, a Small line under it; one tap opens it.
 *  They fly into their grid one after another as the tab opens ([since], from the [first]th place of its stagger). */
@Composable
private fun LibTiles(since: Long, first: Int, tiles: List<LibTile>) {
    val sc = LocalScheme.current
    val shape = RoundedCornerShape(Kit.rCard)
    val rowH = kitSizes().row
    val screenW = androidx.compose.ui.platform.LocalConfiguration.current.screenWidthDp; val narrow = screenW < 400
    val tight = screenW < 360 && androidx.compose.ui.platform.LocalDensity.current.fontScale > 1.1f   // big text on the smallest phone: the picture gives way, or "Albums" and "headphones" broke in the middle (23 Dec, 4a3)
    val split = LibLook.rows(tiles.size, LibLook.most(screenW.toFloat())); var from = 0
    val rows = split.map { n -> tiles.subList(from, from + n).also { from += n } }
    Column(Modifier.padding(horizontal = 16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        for ((r, row) in rows.withIndex()) Row(Modifier.height(androidx.compose.foundation.layout.IntrinsicSize.Min), horizontalArrangement = Arrangement.spacedBy(12.dp)) {   // side by side as tall as the tallest (4a3)
            for ((c, t) in row.withIndex()) Row(
                // at least a row tall, taller rather than cut ("Favou…", "120 pla…" on a 360 dp S22, owner 29 Nov); a narrow phone a smaller icon square
                Modifier.weight(1f).then(if (t.title == "Liked songs") Modifier.helpSpot("favorites") else Modifier).lively().entranceRise(since, first + r * 2 + c).fillMaxHeight().heightIn(min = rowH).clip(shape).background(Kit.glassFill).border(1.dp, Kit.glassRim, shape)
                    .semantics { contentDescription = t.title; stateDescription = t.sub; role = androidx.compose.ui.semantics.Role.Button }.clickable(onClick = t.onClick)
                    .padding(horizontal = if (tight) 8.dp else if (narrow) 10.dp else 14.dp, vertical = 8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                if (t.art != null) ArtImage(t.art, Modifier.size(if (tight) 32.dp else if (narrow) 42.dp else 48.dp), thumb = true, corner = 12.dp, circle = t.round)
                else Box(Modifier.size(if (tight) 32.dp else if (narrow) 34.dp else 40.dp).clip(RoundedCornerShape(12.dp)).background(sc.accent.copy(alpha = .16f)), contentAlignment = Alignment.Center) { GlyphIcon(t.glyph, Modifier.size(if (narrow) 20.dp else 22.dp), sc.accent)
                    // a red dot while something waits there (Together: an invite)
                    if (t.dot) Box(Modifier.align(Alignment.TopEnd).size(10.dp).clip(androidx.compose.foundation.shape.CircleShape).background(Color(0xFFFF3B4E)).semantics { contentDescription = "Something waiting" })
                }
                Column(Modifier.padding(start = if (tight) 8.dp else if (narrow) 10.dp else 12.dp)) {
                    // the Jellyfin tile is its logo and the count (4n2); its name is still the tile's contentDescription
                    if (t.glyph != Glyph.JELLYFIN) Body(t.title, weight = FontWeight.SemiBold, maxLines = 2)   // two lines rather than "Favou…" at 360 (old bug 1)
                    Small(t.sub, maxLines = 2)
                }
            }
        }
    }
}

/** The four page types of the one frame (docs/plans/one-app-consolidate.md; the web's PageType). */
enum class PageType { STANDARD, FULL, SHEET, PLAIN }

/**
 * ONE APP 1k, the one frame on the phone: what each screen is. Every screen in the stack is a Standard page (the shared top bar, the tab bar,
 * the mini player); Now Playing, the full-screen graph and Car are Full screen; menus are Sheets; sign-in and setup Plain (those are not in the
 * stack). Pure, unit-tested (PageTypesTest); the web's twin is PageFrame.cs.
 */
object PageTypes {
    fun typeOf(@Suppress("UNUSED_PARAMETER") s: Screen): PageType = PageType.STANDARD

    fun isTabRoot(s: Screen): Boolean = Tab.entries.any { it.root == s }

    fun tabFor(s: Screen): Tab = when (s) {
        Screen.Home, Screen.Radio, is Screen.RadioStation, Screen.Stations, is Screen.HomeAll -> Tab.HOME
        Screen.Search, Screen.Library -> Tab.SEARCH
        Screen.Devices, Screen.Jam -> Tab.DEVICES
        Screen.Settings, Screen.Dashboard, is Screen.Legal, Screen.Offline, Screen.Account, Screen.DownloadLog, Screen.Headphones, Screen.Import, is Screen.ImportSongs -> Tab.SETTINGS
        else -> Tab.LIBRARY
    }

    /** An open flag (ui.devicesOpen, ui.jamOpen ...) puts its page on top of the stack, once. */
    fun open(stack: MutableList<Screen>, s: Screen) { if (stack.lastOrNull() != s) { stack.remove(s); stack.add(s) } }

    /** Leaving a page (its flag cleared) takes it off the stack; a tab root stays. */
    fun close(stack: MutableList<Screen>, s: Screen) { if (stack.size > 1 && !isTabRoot(s)) stack.remove(s) }
}

/**
 * A Standard page of the one frame: the shared top bar (back top left unless the page is a tab root, the serif title, the account) over the
 * page's content. [nav] is null where a screen is still an overlay (the iPod theme): then only the content, with the screen's own header.
 */
@Composable
fun FramePage(nav: PlayerNav?, title: String, content: @Composable () -> Unit) {
    if (nav == null) { content(); return }
    // the header comes in first, then the page under it (the overhaul, 10 Dec: a page's content staggers in)
    val since = rememberEntrance()
    Column(Modifier.fillMaxSize()) {
        Box(Modifier.fillMaxWidth().entranceRise(since, 0)) { TopBar(title, nav, showBack = !PageTypes.isTabRoot(nav.top)) }
        Box(Modifier.weight(1f).fillMaxWidth().entranceRise(since, 3)) { content() }
    }
}

/** A sideways shelf of playlists on Library: the name, then "18 songs", as the web's (1b7: "Library / use the webs"). */
@Composable
private fun PlaylistShelf(nav: PlayerNav, lists: List<com.ipodemu.library.UserPlaylist>, since: Long, shared: Boolean = false) {
    val app = LocalApp.current; val lib = app.library
    val by0 = lib.byPath()
    SideRow(contentPadding = PaddingValues(horizontal = 16.dp), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        items(lists.take(12).size) { i ->
            val pl = lists[i]
            // (the songs the page shows, so the cover flying from here is the one its collage starts from: 3c8)
            val ts = remember(pl.id, pl.paths.size) { app.userData.visiblePaths(pl.id).asSequence().take(6).mapNotNull { by0[it] ?: lib.resolve(it, app.userData.meta[it]) }.toList() }
            Box(Modifier.width(140.dp).entranceRise(since, 6 + i)) {
                AlbumCard(com.ipodemu.library.Group(pl.name, ts, ts.firstNotNullOfOrNull { it.artKey }), Modifier.fillMaxWidth(), sub = madeByLine(app, pl, songCount(pl.paths.size)), subLines = if (shared) 2 else 1) { nav.push(Screen.Detail(DetailKind.USER, pl.id)) }
                // shared with you by name: the "Shared" tag on the cover's corner (3d2)
                if (shared) SharedCoverTag(Modifier.align(Alignment.TopStart).padding(start = 12.dp, top = 12.dp))
            }
        }
    }
}

/** Library's Offline music tile: the admin always; anyone else once anything is kept on the phone or on its way, or liked songs are set to download,
 *  so the switch is one tap from Library (owner, 20 Dec, 3g9: on dad's phone it was hidden while liked songs downloaded, and he dug through Settings). */
object OfflineTile {
    fun shown(admin: Boolean, offlineSongs: Int, waiting: Int, autoLiked: Boolean): Boolean = admin || offlineSongs > 0 || waiting > 0 || autoLiked
}

/** The Library's Radio and Together tiles' lines, the same words as the web's (3m4). */
object LibMore {
    const val IMPORT = "Playlist links and files"
    const val LIVE = "Real stations on air now, like a car radio"
    const val MADE = "Not live: endless songs like ones you pick"
    const val JAMS = "Listen at the same time with friends"
    const val DEVICES = "Move the music between phone, PC and speakers"
    const val MIXES = "New each day"
    const val TEST = "Check your headphones and speakers"
    const val RETRO = "Play on a classic iPod, a boombox or a desk"
}

/** Whose place in the page is kept (24 Dec, 4e9). Going back to a page finds it where it was left; so do the main tabs. A page that was closed starts at its
 *  top the next time: kept for ever, a playlist opened again began half way down, without its cover, Play and Shuffle. */
object PageKeep {
    fun key(depth: Int, s: Screen): String = "$depth:$s"

    /** Of the pages with a place kept, those no longer under or on the screen. The first page of the stack is a tab: its place stays. */
    fun gone(kept: Collection<String>, stack: List<Screen>): List<String> {
        val open = stack.mapIndexedTo(HashSet()) { i, s -> key(i + 1, s) }
        return kept.filter { !it.startsWith("1:") && it !in open }
    }
}
