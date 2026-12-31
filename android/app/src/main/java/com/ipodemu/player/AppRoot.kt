package com.ipodemu.player

import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.focus.focusProperties
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.foundation.focusGroup
import android.view.KeyEvent
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.layout.onPlaced
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.ui.unit.dp
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusDirection
import androidx.compose.ui.viewinterop.AndroidView
import com.ipodemu.App
import com.ipodemu.input.Zone
import com.ipodemu.theme.Themes
import com.ipodemu.ui.IpodView
import com.ipodemu.ui.MainActivity

/** Gamepad / keyboard shortcuts for the Player UI (the RG Rotate's face buttons and shoulders). */
object PlayerKeys {
    /** Returns true/false when the key was handled here, or null to let normal dispatch continue. */
    fun translate(activity: MainActivity, e: KeyEvent): Boolean? {
        val app = App.of(activity)
        val swap = app.prefs.swapFaceButtons
        val a = if (swap) KeyEvent.KEYCODE_BUTTON_B else KeyEvent.KEYCODE_BUTTON_A
        val b = if (swap) KeyEvent.KEYCODE_BUTTON_A else KeyEvent.KEYCODE_BUTTON_B
        val x = if (swap) KeyEvent.KEYCODE_BUTTON_Y else KeyEvent.KEYCODE_BUTTON_X
        val y = if (swap) KeyEvent.KEYCODE_BUTTON_X else KeyEvent.KEYCODE_BUTTON_Y
        val down = e.action == KeyEvent.ACTION_DOWN
        return when (e.keyCode) {
            a -> activity.window.decorView.dispatchKeyEvent(KeyEvent(e.downTime, e.eventTime, e.action, KeyEvent.KEYCODE_DPAD_CENTER, e.repeatCount))
            b, KeyEvent.KEYCODE_ESCAPE -> { if (e.action == KeyEvent.ACTION_UP) activity.onBackPressedDispatcher.onBackPressed(); true }
            x, KeyEvent.KEYCODE_BUTTON_START, KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE -> { if (down && e.repeatCount == 0) app.player.toggle(); true }
            // PLAY and PAUSE on their own (a headset, a keyboard): handled here while the app is in front, because after another app took the audio focus the system
            // can route them to that app's dead session instead of ours (only PLAY_PAUSE reached us)
            KeyEvent.KEYCODE_MEDIA_PLAY, KeyEvent.KEYCODE_MEDIA_PAUSE -> { if (down && e.repeatCount == 0 && com.ipodemu.input.MediaKeys.shouldToggle(e.keyCode, app.player.wantsToPlay)) app.player.toggle(); true }
            y -> { if (down && e.repeatCount == 0) app.ui.requestNowPlaying(); true }
            KeyEvent.KEYCODE_BUTTON_L1, KeyEvent.KEYCODE_BUTTON_L2, KeyEvent.KEYCODE_MEDIA_PREVIOUS -> { if (down && e.repeatCount == 0) app.player.prev(); true }
            KeyEvent.KEYCODE_BUTTON_R1, KeyEvent.KEYCODE_BUTTON_R2, KeyEvent.KEYCODE_MEDIA_NEXT -> { if (down && e.repeatCount == 0) app.player.next(); true }
            else -> null
        }
    }
}

@OptIn(androidx.compose.ui.ExperimentalComposeUiApi::class)
@Composable
fun AppRoot(activity: MainActivity) {
    val app = App.of(activity)
    val ui = app.ui
    ui.rev
    val nav = remember { PlayerNav().also { n -> FitHooks.nav = n; ui.pageNow = { DjPages.pathOf(n.top) { id -> app.userData.playlists.firstOrNull { it.id == id }?.name } } } }
    LaunchedEffect(ui.djPage) { ui.djPage?.let { p -> ui.djPage = null; openForDj(app, nav, p) } }
    val model = Themes.model(ui.model)
    val wheel = ui.wheelActive
    CompositionLocalProvider(LocalApp provides app) {
        // the picker is an overlay, so opening/closing it never tears down the Player or the wheel view underneath
        Box(Modifier.fillMaxSize()) {
            if (wheel) {
                // rebuild the wheel view when the mode, iPod or colour changes so its theme is re-read from prefs
                androidx.compose.runtime.key(ui.viewMode, ui.model, ui.colorway) { AndroidView(
                    modifier = Modifier.fillMaxSize().safeArea(),
                    factory = { ctx -> IpodView(ctx).also { activity.ipodView = it; it.requestFocus() } },
                    onRelease = { it.release(); if (activity.ipodView === it) activity.ipodView = null },
                ) }
            } else if (ui.syncMode) {
                CompositionLocalProvider(LocalStyle provides remember(model) { IpodStyle(model, model.colors.first(), modern = true) }, LocalScheme provides remember { buildModernScheme(null) }) {
                    Box(Modifier.fillMaxSize().background(androidx.compose.ui.graphics.Color(0xFF0B0B0D)).safeArea()) { SyncModeScreen() }
                }
            } else {
                // under the sign-in screen the app is already drawn: hidden from TalkBack and the Tab key until someone is in (4d5, 23 Dec: Home's Search box was read out there)
                val out = ui.loginMode.isEmpty()
                Box(if (out) Modifier.fillMaxSize().clearAndSetSemantics { }.focusProperties { enter = { FocusRequester.Cancel } }.focusGroup() else Modifier.fillMaxSize()) { PlayerRoot(activity, nav) }
            }
            // overlays sit outside PlayerRoot, so give them the active theme's widget style too
            val oStyle = remember(model, ui.colorway, ui.ipodTheme) { IpodStyle(model, model.colors[ui.colorway.coerceIn(0, model.colors.lastIndex)], !ui.ipodTheme) }
            val overlay: @Composable (@Composable () -> Unit) -> Unit = {
                CompositionLocalProvider(LocalStyle provides oStyle, LocalScheme provides if (ui.ipodTheme) LocalScheme.current else remember { buildModernScheme(null) }) {
                    Box(Modifier.fillMaxSize().background(Palette.bg).safeArea()) { it() }
                }
            }
            PageOver(ui.pickerOpen) { overlay { PickerScreen() } }
            PageOver(ui.syncSetupOpen) { overlay { SyncSetupScreen() } }
            PageOver(ui.jellyfinSetupOpen) { overlay { JellyfinSetupScreen() } }
            PageOver(ui.plexSetupOpen) { overlay { PlexSetupScreen() } }
            PageOver(ui.nasSetupOpen) { overlay { NasSetupScreen() } }
            PageOver(ui.lidarrSetupOpen) { overlay { LidarrSetupScreen() } }
            // ONE APP 1k: in the modern theme these five are Standard pages of the frame (PlayerHost); the iPod theme keeps them as overlays
            val ipod = ui.ipodTheme || wheel || ui.syncMode
            if (ui.downloadsOpen && ipod) overlay { DownloadsScreen() }
            if (ui.headphonesOpen && ipod) overlay { HeadphoneTestScreen() }
            if (ui.accountOpen && ipod) overlay { AccountScreen() }
            // the remote is a full Now Playing: its cover colours reach the screen's edges and it keeps clear of the system bars itself
            PageOver(ui.remoteOpen) { CompositionLocalProvider(LocalStyle provides oStyle, LocalScheme provides if (ui.ipodTheme) LocalScheme.current else remember { buildModernScheme(null) }) {
                Box(Modifier.fillMaxSize().background(Palette.bg)) { RemoteScreen() }
            } }
            if (ui.devicesOpen && ipod) overlay { DevicesScreen() }
            if (ui.jamOpen && ipod) overlay { JamScreen() }
            // car mode (owner, 12 Nov: "…"): its own screen again
            PageOver(ui.carOpen) { overlay { CarScreen { ui.carOpen = false } } }
            // "What's this song?" (owner, 6 Dec, mockups L2 + R3): full screen in the cover's colours, over whichever look is on; it draws its own ground
            PageOver(ui.recogniseOpen && ui.loginMode.isNotEmpty()) { CompositionLocalProvider(LocalStyle provides oStyle) { RecogniseScreen { ui.recogniseOpen = false } } }
            // why we are about to ask for a permission (music on this phone, notifications): never before sign-in
            val asked = remember { arrayOfNulls<com.ipodemu.Need>(1) }   // kept while the page fades away
            ui.permissionReason?.let { asked[0] = it }
            PageOver(ui.permissionReason != null && ui.loginMode.isNotEmpty()) { asked[0]?.let { need -> overlay { PermissionReasonScreen(need) } } }
            // first run and after signing out: nothing else until the user signs in or picks guest
            if (ui.loginMode.isEmpty()) overlay { LoginScreen() }
        }
    }
}

@OptIn(androidx.compose.ui.ExperimentalComposeUiApi::class)
@Composable
private fun PlayerRoot(activity: MainActivity, nav: PlayerNav) {
    val app = LocalApp.current
    val ui = app.ui
    ui.rev
    val model = Themes.model(ui.model)
    val cw = model.colors[ui.colorway.coerceIn(0, model.colors.lastIndex)]
    val modern = !ui.ipodTheme
    val style = remember(model, cw, modern) { IpodStyle(model, cw, modern) }
    val mode = if (modern) 0 else ui.viewMode
    val snap = rememberSnap(app.player, app.prefs)

    // administrators of the FLACie server get the Hi-Res download (and the Dashboard); without a server the phone's own user is its administrator
    val adminWeb = remember { com.ipodemu.library.FlacieWebClient(app.prefs) }
    LaunchedEffect(app.prefs.flacieWebUrl, ui.guest) {
        ui.isAdmin = if (ui.guest) false
            else if (!adminWeb.available) true
            else try { kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO) { adminWeb.account().admin } } catch (_: Exception) { ui.isAdmin }
    }

    // the real format of every song (for the Hi-Res badge and the Explore quality filters), kept from the last run and refreshed from FLACie Web
    // the system bars follow the theme: shown (so you can swipe out) everywhere but the full-bleed click-wheel view
    LaunchedEffect(ui.uiTheme, ui.viewMode, ui.model) { activity.applySystemBars() }
    val factsFile = remember { java.io.File(app.filesDir, "audiofacts.json") }
    LaunchedEffect(app.prefs.flacieWebUrl) {
        kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO) {
            if (com.ipodemu.library.AudioFacts.size == 0) com.ipodemu.library.AudioFacts.load(factsFile)
            com.ipodemu.library.AudioFacts.refresh(adminWeb, factsFile)
            // version names, songs' own albums and the hidden second copies, from FLACie Web (owner, 13 Nov)
            val fixesFile = java.io.File(app.filesDir, "library-fixes.json")
            com.ipodemu.library.LibraryFixes.loadOnce(fixesFile); app.library.fixesCame()
            com.ipodemu.library.LibraryFixes.refresh(adminWeb, fixesFile); app.library.fixesCame()
        }

    }

    // a playlist/album page left open under Now Playing used to pin the tint to its cover while the songs changed
    val artKey = (if (nav.nowPlaying) null else nav.overrideArt) ?: snap.track?.artKey
    var artColors by remember { mutableStateOf<ArtColors?>(null) }
    LaunchedEffect(artKey, ui.dynamicColor) {
        if (!ui.dynamicColor || artKey == null) artColors = null
        else artColors = ArtPalette.of(app.art, artKey)
    }
    // the playing song's colour as the accent on every page, not only in Now Playing (owner, 13 Dec, queue 1b4: "…"): the same colour Now Playing reads (CoverColourMemo), worked out
    // off the main thread once per song, so the screen recomposes once when it changes, not every frame of the fade
    // 3u8, 3u9 (22 Dec): a page with a cover of its own wears that cover's, the others by ThemeColour.wear; a cover further down the list is only read when the ones before it have nothing
    val worn = ui.dynamicColor && modern
    val asPlayed = nav.nowPlaying || nav.top == Screen.Home
    val missed = HashSet<String>(); var waiting = false
    @Composable fun lookOf(key: String?, place: String? = null): ThemeColour.Look? { val r = rememberCoverRead(key); if (place != null) ColourSignal.Of(place, key, r.cols != null, if (Tweaks.motion) 400 else 0); if (r.missed && key != null) missed += key else if (key != null && r.cols == null) waiting = true; return r.cols?.let { ThemeColour.Look(key!!, it) } }
    fun short(l: ThemeColour.Look?, key: String?) = worn && (key == null || key in missed || l != null && !asPlayed && !l.cols.leads)
    val pageLook = lookOf(if (worn) nav.overrideArt else null, "page")?.takeIf { ThemeColour.wears(it.cols) }
    val songArt = snap.track?.artKey
    val songLook = lookOf(if (worn) songArt else null, "song")
    val seenArt = if (short(songLook, songArt) && !asPlayed) ui.seenArt else null
    val seenLook = lookOf(seenArt)
    val lastArt = if (short(songLook, songArt) && short(seenLook, seenArt)) app.userData.recents.firstOrNull()?.let { k -> app.library.byPath()[k]?.artKey } else null
    val lastLook = lookOf(lastArt)
    val pickLook = lookOf(if (short(songLook, songArt) && short(seenLook, seenArt) && short(lastLook, lastArt)) ui.homePickArt else null)
    val look = ThemeColour.wear(if (nav.nowPlaying) null else pageLook, asPlayed, songLook, seenLook, lastLook, pickLook)
        ?: if (waiting) nav.worn else null   // the next song's cover is still coming: the colour there now stays, not a flash of the fixed one
    androidx.compose.runtime.SideEffect {
        nav.pageLook = pageLook?.cols
        if (nav.worn?.art != look?.art || nav.worn?.cols != look?.cols) nav.worn = look
        if (pageLook?.cols?.leads == true) ui.seenArt = pageLook.art
    }
    val coverAccent = look?.let { androidx.compose.ui.graphics.Color(it.cols.main) }
    val glow = androidx.compose.animation.animateColorAsState(
        if (nav.glowHue != null && !nav.nowPlaying) androidx.compose.ui.graphics.Color.hsl(nav.glowHue!!, .62f, .34f).copy(alpha = .75f)
        else if (look == null || nav.nowPlaying || nav.top == Screen.Home) androidx.compose.ui.graphics.Color.Transparent else androidx.compose.ui.graphics.Color(look.cols.glow).copy(alpha = .75f),
        androidx.compose.animation.core.tween(if (Tweaks.motion) 400 else 0), label = "pageGlow")
    val dark = when (app.prefs.appearance) { 0 -> true; 1 -> false; else -> isSystemInDarkTheme() }
    val scheme = animatedScheme(if (modern) buildModernScheme(if (ui.dynamicColor && nav.nowPlaying) artColors else null, coverAccent) else buildScheme(style, artColors, if (style.mono) false else dark, ui.dynamicColor))

    CompositionLocalProvider(LocalStyle provides style, LocalScheme provides scheme, LocalHardware provides (mode == 1), LocalPageGlow provides glow) {
        // (movableContentOf here left a frozen, unresponsive copy of the screen after switching modes, so the UI is simply rebuilt)
        val content: @Composable (@Composable () -> Unit) -> Unit = { it() }
        val body: @Composable () -> Unit = {
            Box(Modifier.fillMaxSize().onPlaced { nav.grounds.whole = it }.drawBehind { paintOpen(if (mode == 1) null else nav.grounds.overApp()) { drawFade(scheme.top, scheme.bottom, endY = if (modern) size.height * 0.55f else size.height); if (modern) drawPageGlow(glow.value, androidx.compose.ui.geometry.Offset.Zero, size.width) } }.let { if (mode == 1) it else it.safeArea() }) {
                CompositionLocalProvider(LocalPlayerNav provides nav) { PlayerHost(nav) }
                StationAskCard(Modifier.align(androidx.compose.ui.Alignment.TopCenter))
                SnackHost(ui, Modifier.align(androidx.compose.ui.Alignment.BottomCenter).padding(bottom = 96.dp), covered = nav.sheet != null || nav.nameDialog != null || ui.pickerOpen || ui.devicesOpen)
                InviteBanner(Modifier.align(androidx.compose.ui.Alignment.TopCenter))
                PlaylistShareHost()
                BackHandler(enabled = !ui.pickerOpen && nav.stack.size == 1 && nav.top == Screen.Home && !nav.nowPlaying && nav.sheet == null && nav.nameDialog == null) { activity.moveTaskToBack(true) }
            }
        }
        if (mode == 1) {
            // straight into Compose's focus owner: view-level dispatch is dropped while the window is in touch mode
            val composeView = androidx.compose.ui.platform.LocalView.current
            val focusManager = androidx.compose.ui.platform.LocalFocusManager.current
            // keep the highlighted row when the finger lands on the wheel (touching would otherwise drop focus)
            androidx.compose.runtime.SideEffect { composeView.isFocusableInTouchMode = true }
            var lastStep by androidx.compose.runtime.remember { androidx.compose.runtime.mutableLongStateOf(0L) }
            val inputMode = androidx.compose.ui.platform.LocalInputModeManager.current
            // clickable rows are only focusable in keyboard mode; the wheel acts like a keyboard/D-pad
            fun keyboardMode() {
                if (inputMode.inputMode != androidx.compose.ui.input.InputMode.Keyboard) inputMode.requestInputMode(androidx.compose.ui.input.InputMode.Keyboard)
                WheelFocus.restore()
            }
            fun key(code: Int) {
                keyboardMode()
                val t = android.os.SystemClock.uptimeMillis()
                composeView.dispatchKeyEvent(KeyEvent(t, t, KeyEvent.ACTION_DOWN, code, 0))
                composeView.dispatchKeyEvent(KeyEvent(t, t, KeyEvent.ACTION_UP, code, 0))
            }
            DeviceFrame(model, cw, onWheel = { z ->
                when (z) {
                    Zone.MENU -> if (nav.sheet != null) nav.sheet = null else if (nav.nowPlaying) nav.nowPlaying = false else if (!nav.pop()) nav.home()
                    Zone.PLAY_PAUSE -> app.player.toggle()
                    Zone.NEXT -> app.player.next()
                    Zone.PREV -> app.player.prev()
                    Zone.CENTER -> if (nav.nowPlaying) app.player.toggle() else key(KeyEvent.KEYCODE_DPAD_CENTER)
                }
            }, onStep = { d ->
                if (nav.nowPlaying) app.player.seekBy(d * 5000L)
                else {
                    val now = android.os.SystemClock.uptimeMillis()
                    if (now - lastStep > 250) keyboardMode()
                    lastStep = now
                    if (!focusManager.moveFocus(if (d > 0) FocusDirection.Down else FocusDirection.Up)) focusManager.moveFocus(if (d > 0) FocusDirection.Next else FocusDirection.Previous)
                }
            }, content = { content(body) })
        } else content(body)
    }
}

/** The phone fit check (3g6, a unit test) moves between pages through the app's own navigation: the last one made. Never read by the app. */
internal object FitHooks { @Volatile var nav: PlayerNav? = null; /** the signal a test wants shown */ @Volatile var signal: com.ipodemu.playback.SignalState? = null; /** the station a test wants covered by a song while its adverts are on */ var breakOn by mutableStateOf<com.ipodemu.library.Track?>(null) }
