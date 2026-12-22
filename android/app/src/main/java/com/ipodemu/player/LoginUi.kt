package com.ipodemu.player

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsFocusedAsState
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.ipodemu.Need
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.sin

/** The steps of signing in (3r2, pick D, 22 Dec; the web's Login.razor): the ways in, then one clean page each. */
internal enum class LoginStep { START, SERVER, CODE, PASSWORD, NAS, DEVICE;
    /** Where Back goes: a code or a password is typed after the server, everything else came from the first screen. */
    val back: LoginStep get() = if (this == CODE || this == PASSWORD) SERVER else START
}

/** The wall behind signing in: drawn colours, never the library's own covers (nobody is signed in yet). The web's Login.razor Tile. Pure, unit-tested. */
internal object LoginWall {
    private val HUES = intArrayOf(8, 190, 262, 34, 150, 330, 215, 96)
    private val SHADES = intArrayOf(34, 150, 330, 215, 96, 8, 190, 262)
    const val TILES = 48
    fun columns(widthDp: Float) = if (widthDp >= 1000) 8 else if (widthDp >= 600) 6 else 3
    /** Tile [i]'s slant in degrees, its light hue and its dark one. */
    fun tile(i: Int) = Triple(110 + i * 41 % 360, HUES[(i * 5 + i / 8) % 8], SHADES[(i * 3 + i / 8) % 8])
}

private val SiAccent = Color(0xFFEA7A4E)
private val SiInk = Color(0xFF1A1208)
private val SiSheet = Color(0xFF15191B)
private val SiDim = Color(0xFFC9C4CF)
private val SiLine = Color(0x3AFFFFFF)
private val SiGround = Brush.verticalGradient(0f to Color(0xFF1C4046), .6f to Color(0xFF111416))

/**
 * First screen of a new install and after signing out. Signing in with a Jellyfin user or a NAS login makes that the
 * account: the profile (services, playlists, favourites, preferences) is kept there and in any other account added
 * later, so either one brings everything back. A guest uses this device's files only; nothing is synced.
 */
@Composable
fun LoginScreen() {
    val app = LocalApp.current
    val ui = app.ui
    val acct = app.account
    var step by rememberSaveable { mutableStateOf(LoginStep.START) }
    var server by rememberSaveable { mutableStateOf(app.prefs.accountServer.ifEmpty { app.prefs.jellyfinUrl }) }
    // what went wrong belongs to the page it happened on: another page starts without it
    var old by remember { mutableStateOf(acct.status) }
    val go: (LoginStep) -> Unit = { to -> if (step == LoginStep.CODE && to != LoginStep.CODE) acct.cancelQuickConnect(); old = acct.status; step = to }
    LaunchedEffect(acct.signedIn) {
        if (acct.signedIn) {
            ui.setLogin("account")
            // a Jellyfin sign-in is also the music source: switch it on now, so the library shows up without a trip to Settings
            val p = app.prefs
            if (p.accountKind != "nas" && p.accountServer.isNotBlank() && p.accountToken.isNotBlank() && p.jellyfinUrl.isBlank())
                app.library.connectJellyfin(p.accountServer, p.accountToken)
        }
    }
    // the code has come: its own page; it ran out or was refused: back to the server, which says why
    val code = acct.quickCode
    LaunchedEffect(code) { if (code != null) step = LoginStep.CODE else if (step == LoginStep.CODE && !acct.signedIn) { old = null; step = LoginStep.SERVER } }
    androidx.activity.compose.BackHandler(enabled = step != LoginStep.START) { go(step.back) }
    val bad = acct.status?.takeIf { !acct.busy && code == null && it != old }

    BoxWithConstraints(Modifier.fillMaxSize().background(SiGround)) {
        val wide = maxWidth >= 600.dp
        val cols = LoginWall.columns(maxWidth.value)
        if (wide || step == LoginStep.START) Wall(cols, wide)
        // the sheet rises once, each page after it slides in from the side
        val come = remember(step) { Animatable(if (Tweaks.motion) 0f else 1f) }
        LaunchedEffect(step) { come.animateTo(1f, tween(if (step == LoginStep.START) 450 else 280, easing = OutEase)) }
        val sheet = step == LoginStep.START
        val shape = if (wide) RoundedCornerShape(28.dp) else if (sheet) RoundedCornerShape(topStart = 28.dp, topEnd = 28.dp) else RoundedCornerShape(0.dp)
        Box(Modifier.align(if (wide) Alignment.Center else Alignment.BottomCenter).widthIn(max = if (wide) 480.dp else 10000.dp).fillMaxWidth()
            .then(if (!sheet && !wide) Modifier.fillMaxSize() else Modifier).imePadding()
            .graphicsLayer { alpha = come.value; if (sheet) translationY = (1f - come.value) * size.height * .4f else translationX = (1f - come.value) * 28.dp.toPx() }
            .clip(shape).then(if (!sheet && !wide) Modifier.background(SiGround) else Modifier.background(SiSheet))) {
            Column(Modifier.fillMaxWidth().then(if (sheet) Modifier.navigationBarsPadding() else Modifier.windowSafe(wide)).verticalScroll(rememberScrollState())
                .padding(start = 24.dp, end = 24.dp, top = if (sheet || wide) 26.dp else 18.dp, bottom = 28.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                if (!sheet) BackSquare { go(step.back) }
                Heading(when (step) {
                    LoginStep.START -> "Your music, everywhere"; LoginStep.SERVER -> "Your Jellyfin server"; LoginStep.CODE -> "Enter this code"
                    LoginStep.PASSWORD -> "Your account"; LoginStep.NAS -> "Your NAS"; LoginStep.DEVICE -> "Music on this phone"
                }, if (sheet) 34f else 40f)
                if (bad != null && step != LoginStep.NAS) Refused(bad)
                when (step) {
                    LoginStep.START -> {
                        MainWay("Sign in with Jellyfin", first = true) { go(LoginStep.SERVER) }
                        Way("Sign in with a NAS", Glyph.NAS) { go(LoginStep.NAS) }
                        Way("Music on this phone", Glyph.DEVICES) { go(LoginStep.DEVICE) }
                    }
                    LoginStep.SERVER -> {
                        val ask = { s: String -> if (s.isNotBlank() && !acct.busy) { server = s.trim(); old = null; acct.startQuickConnect(s.trim()) } }
                        // servers on this network (Jellyfin's own discovery): one tap and it's on its way
                        var found by remember { mutableStateOf(emptyList<com.ipodemu.library.JellyfinDiscovery.Found>()) }
                        LaunchedEffect(Unit) { found = kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO) { com.ipodemu.library.JellyfinDiscovery.find() } }
                        found.forEach { f -> Way(f.name, Glyph.JELLYFIN, "Found on this network") { ask(f.address) } }
                        Entry(if (found.isEmpty()) "Address" else "Or type its address", server, { server = it }, "https://jellyfin.example.com", KeyboardType.Uri, last = true) { ask(server) }
                        MainWay(if (acct.busy) "Signing in…" else "Continue", says = if (acct.busy) null else "Continue. Sign in with Quick Connect") { ask(server) }
                        Link("Use a password instead") { go(LoginStep.PASSWORD) }
                    }
                    LoginStep.CODE -> {
                        // six digits, as large as the page is wide
                        androidx.compose.foundation.text.BasicText(code.orEmpty().chunked(3).joinToString(" "), Modifier.fillMaxWidth().padding(top = 16.dp, bottom = 12.dp), maxLines = 1, softWrap = false,
                            style = TextStyle(color = Color(0xFFF4F2F6), fontSize = with(androidx.compose.ui.platform.LocalDensity.current) { 72.dp.toSp() }, fontFamily = DesignFonts.serif, letterSpacing = 3.sp))
                        KitTxt("In a Jellyfin app you're signed in to: Settings, then Quick Connect.", KitStyle.BODY, ipod = 16f, color = SiDim, maxLines = 4)
                        Row(Modifier.padding(top = 8.dp).semantics(mergeDescendants = true) { contentDescription = "Signing in. Waiting for you"; liveRegion = LiveRegionMode.Polite }) {
                            BusyLine("Waiting for you", color = SiDim, ipod = 16f)
                        }
                        Link("Use a password instead") { go(LoginStep.PASSWORD) }
                    }
                    LoginStep.PASSWORD -> {
                        var user by rememberSaveable { mutableStateOf("") }
                        var pass by remember { mutableStateOf("") }
                        val ask = { if (server.isNotBlank() && user.isNotBlank() && !acct.busy) { old = null; acct.signInWithPassword(server, user.trim(), pass) } }
                        Entry("Address", server, { server = it }, "https://jellyfin.example.com", KeyboardType.Uri)
                        Entry("Username", user, { user = it }, "", KeyboardType.Text)
                        Entry("Password", pass, { pass = it }, "", KeyboardType.Password, secret = true, last = true) { ask() }
                        MainWay(if (acct.busy) "Signing in…" else "Sign in") { ask() }
                        Link("Use a code instead") { go(LoginStep.SERVER) }
                    }
                    LoginStep.NAS -> NasSignInForm(bad)
                    LoginStep.DEVICE -> {
                        KitTxt("This plays the music stored on this device and nothing else: no servers, no downloads, no syncing. Anything set up earlier on this device is removed from it. Sign in at any time from Settings to use servers and keep your things in sync.",
                            KitStyle.BODY, ipod = 16f, color = SiDim, maxLines = 12)
                        KitTxt(PermissionText.MEDIA_REASON, KitStyle.BODY, ipod = 15f, color = Color.White, weight = FontWeight.SemiBold, maxLines = 4)
                        KitTxt("Android will ask you to allow it next.", KitStyle.SMALL, ipod = 14f, color = SiDim, maxLines = 4)
                        MainWay("Allow access and start", first = true) {
                            app.library.forgetAllServices(); ui.setLogin("guest")
                            // the reason was on this page; now the system prompt (no-op if the music permission is already held)
                            ui.permissions?.request(Need.MEDIA)
                        }
                        Link("Start without access") {
                            app.library.forgetAllServices(); app.prefs.mediaAsked = true; ui.setLogin("guest"); ui.permissions?.decline(Need.MEDIA)
                        }
                    }
                }
            }
        }
    }
}

/** A whole page keeps clear of the camera and Android's own bars; a card in the middle needs neither. */
@Composable
private fun Modifier.windowSafe(card: Boolean) = if (card) this else this.safeArea()

/** The covers drifting up behind, two lengths of them so the loop has no seam. Drawn once: only its layer moves. Still with Animations off. */
@Composable
private fun Wall(cols: Int, wide: Boolean) {
    val drift = if (Tweaks.motion) rememberInfiniteTransition(label = "wall").animateFloat(0f, 1f, infiniteRepeatable(tween(140_000, easing = LinearEasing), RepeatMode.Restart), label = "drift") else null
    BoxWithConstraints(Modifier.fillMaxSize().clip(RoundedCornerShape(0.dp))) {
        val gap = if (wide) 14.dp else 10.dp
        val tile = (maxWidth - gap * (cols + 1)) / cols
        val half = (tile + gap) * (LoginWall.TILES / cols)
        Box(Modifier.fillMaxSize().graphicsLayer { translationY = -(drift?.value ?: 0f) * half.toPx() }.drawBehind {
            val t = tile.toPx(); val g = gap.toPx()
            // one length and a screen's worth more is all that ever shows
            for (i in 0 until LoginWall.TILES * 2) {
                val at = Offset(g + (i % cols) * (t + g), g + (i / cols) * (t + g))
                if (at.y > half.toPx() + size.height) break
                val (deg, light, dark) = LoginWall.tile(i % LoginWall.TILES)
                val a = deg * PI / 180; val far = t * .7f; val mid = at + Offset(t / 2, t / 2); val way = Offset((sin(a) * far).toFloat(), (-cos(a) * far).toFloat())
                drawRoundRect(Brush.linearGradient(listOf(Color.hsl(light.toFloat(), .55f, .46f), Color.hsl(dark.toFloat(), .48f, .18f)), mid - way, mid + way), at, Size(t, t), CornerRadius(10.dp.toPx()))
            }
        })
        Box(Modifier.fillMaxSize().background(if (wide) SolidColor(Color(0x66111416)) else Brush.verticalGradient(0f to Color(0x33111416), .58f to Color(0xD9111416))))
    }
}

@Composable
private fun Heading(text: String, size: Float) = SerifTitle(text, Modifier.padding(bottom = 8.dp), size = size, color = Color(0xFFF4F2F6), maxLines = 3)

@Composable
private fun Refused(why: String) = Box(Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(Color(0x1FFF8A80)).padding(horizontal = 16.dp, vertical = 12.dp).semantics { liveRegion = LiveRegionMode.Polite }) {
    KitTxt(why, KitStyle.BODY, ipod = 15f, color = Color(0xFFFFB4AB), maxLines = 5)
}

/** Something to press on these pages: it gives under the finger, and a D-pad's focus has a ring. [first]: a controller starts on it. */
@Composable
private fun Press(onClick: () -> Unit, modifier: Modifier, first: Boolean = false, says: String? = null, content: @Composable androidx.compose.foundation.layout.BoxScope.() -> Unit) {
    val src = remember { MutableInteractionSource() }
    val focused by src.collectIsFocusedAsState(); val pressed by src.collectIsPressedAsState()
    val fr = remember { FocusRequester() }
    if (first) LaunchedEffect(Unit) { try { fr.requestFocus() } catch (_: Exception) {} }
    val shape = RoundedCornerShape(16.dp)
    Box(Modifier.pressSpring(pressed, .98f).then(if (first) Modifier.focusRequester(fr) else Modifier).clip(shape).ringWhen(focused, shape)
        .then(if (says != null) Modifier.semantics { contentDescription = says } else Modifier).lively().clickable(src, null, role = Role.Button, onClick = rememberTick()(onClick)).then(modifier),
        contentAlignment = Alignment.Center, content = content)
}

/** The one filled button of a page. [says]: what a screen reader hears when the word alone says too little. */
@Composable
private fun MainWay(text: String, first: Boolean = false, says: String? = null, onClick: () -> Unit) =
    Press(onClick, Modifier.fillMaxWidth().background(SiAccent).heightIn(min = 56.dp).padding(horizontal = 16.dp, vertical = 8.dp), first, says) {
        KitTxt(text, KitStyle.BODY, ipod = 17f, color = SiInk, weight = FontWeight.SemiBold, maxLines = 2, align = TextAlign.Center)
    }

/** Another way in: outlined, its picture before its name. */
@Composable
private fun Way(text: String, glyph: Glyph, under: String? = null, onClick: () -> Unit) =
    Press(onClick, Modifier.fillMaxWidth().border(1.dp, SiLine, RoundedCornerShape(16.dp)).heightIn(min = 60.dp).padding(horizontal = 16.dp, vertical = 8.dp)) {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(14.dp), verticalAlignment = Alignment.CenterVertically) {
            GlyphIcon(glyph, Modifier.size(24.dp), Color(0xFFF4F2F6))
            Column(Modifier.weight(1f)) {
                KitTxt(text, KitStyle.BODY, ipod = 16f, color = Color(0xFFF4F2F6), weight = FontWeight.Medium, maxLines = 2)
                if (under != null) KitTxt(under, KitStyle.SMALL, ipod = 14f, color = Color(0xFFAAA5B2), maxLines = 2)
            }
        }
    }

@Composable
private fun Link(text: String, onClick: () -> Unit) = Press(onClick, Modifier.fillMaxWidth().heightIn(min = 48.dp).padding(horizontal = 16.dp, vertical = 8.dp)) {
    KitTxt(text, KitStyle.BODY, ipod = 16f, color = Color(0xFFD8D3DD), weight = FontWeight.Medium, maxLines = 2, align = TextAlign.Center)
}

@Composable
private fun BackSquare(onClick: () -> Unit) = Box(Modifier.offset(x = (-12).dp)) { Press(onClick, Modifier.size(48.dp), says = "Back") { GlyphIcon(Glyph.BACK, Modifier.size(24.dp), Color(0xFFF4F2F6)) } }

/** A name over its box. [last]: the keyboard's own Done key goes on, the others step to the next box. */
@Composable
private fun Entry(label: String, value: String, onChange: (String) -> Unit, hint: String, type: KeyboardType, secret: Boolean = false, last: Boolean = false, onDone: () -> Unit = {}) {
    val src = remember { MutableInteractionSource() }
    val focused by src.collectIsFocusedAsState()
    val shape = RoundedCornerShape(16.dp)
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        KitTxt(label, KitStyle.SMALL, ipod = 15f, color = SiDim, maxLines = 2)
        Box(Modifier.fillMaxWidth().heightIn(min = 54.dp).clip(shape).background(Color(0x66000000)).border(if (focused) 2.dp else 1.dp, if (focused) Color(0xFFFFA07C) else SiLine, shape), contentAlignment = Alignment.CenterStart) {
            if (value.isEmpty() && hint.isNotEmpty()) KitTxt(hint, KitStyle.BODY, ipod = 17f, color = Color(0xFF8F8A96), modifier = Modifier.padding(horizontal = 16.dp))
            BasicTextField(
                value, onChange, singleLine = true, cursorBrush = SolidColor(Color(0xFFFFA07C)), interactionSource = src,
                textStyle = TextStyle(color = Color(0xFFF4F2F6), fontSize = 17.sp),
                keyboardOptions = KeyboardOptions(keyboardType = type, autoCorrect = false, imeAction = if (last) ImeAction.Go else ImeAction.Next),
                keyboardActions = KeyboardActions(onGo = { onDone() }),
                visualTransformation = if (secret) PasswordVisualTransformation() else VisualTransformation.None,
                modifier = Modifier.fillMaxWidth().semantics { contentDescription = label }.padding(horizontal = 16.dp, vertical = 14.dp),
            )
        }
    }
}

/** NAS sign-in: the login is checked against the share before anything is saved. */
@Composable
private fun NasSignInForm(bad: String?) {
    val acct = LocalApp.current.account
    var host by rememberSaveable { mutableStateOf("") }
    var share by rememberSaveable { mutableStateOf("") }
    var folder by rememberSaveable { mutableStateOf("") }
    var user by rememberSaveable { mutableStateOf("") }
    var pass by remember { mutableStateOf("") }
    val ask = { if (host.isNotBlank() && share.isNotBlank() && !acct.busy) acct.signInWithNas(host, share, folder, user, pass, "") }
    if (bad != null) Refused(bad)
    Entry("Address", host, { host = it }, "nas.local", KeyboardType.Uri)
    Entry("Shared folder", share, { share = it }, "Music", KeyboardType.Text)
    Entry("Folder inside it, if there is one", folder, { folder = it }, "", KeyboardType.Text)
    Entry("Username", user, { user = it }, "", KeyboardType.Text)
    Entry("Password", pass, { pass = it }, "", KeyboardType.Password, secret = true, last = true) { ask() }
    MainWay(if (acct.busy) "Checking…" else "Sign in") { ask() }
}
