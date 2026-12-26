package com.ipodemu.player

import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsFocusedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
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
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.focus.FocusDirection
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shadow
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import com.ipodemu.Need
import com.ipodemu.library.JellyfinDiscovery
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.sin

// The web's sign-in colours (signin.css): always dark, the wall of covers is the light
private val SiAccent = Color(0xFFEA7A4E)
private val SiInk = Color(0xFFF4F2F6)
private val SiDim = Color(0xFFC9C4CF)
private val SiLine = Color(0x3AFFFFFF)
private val SiGround = Brush.verticalGradient(0f to Color(0xFF1C4046), .6f to Color(0xFF111416))

private enum class Step { START, SERVER, CODE, PASSWORD, NAS, PHONE }

/**
 * First screen of a new install and after signing out (3r2, mockup D, picked 22 Dec; the web's Login.razor): drawn covers drift behind and the ways in
 * rise from the bottom, then one clean page a step. Signing in with a Jellyfin user or a NAS login makes that the account: the profile (services,
 * playlists, favourites, preferences) is kept there and in any other account added later, so either one brings everything back. A guest uses this
 * device's files only; nothing is synced.
 */
@Composable
fun LoginScreen() {
    val app = LocalApp.current
    val ui = app.ui
    val acct = app.account
    var step by rememberSaveable { mutableStateOf(Step.START) }
    var server by rememberSaveable { mutableStateOf(app.prefs.accountServer.ifEmpty { app.prefs.jellyfinUrl }) }
    // what went wrong is said on the step it happened on, not carried to the next one
    var asked by remember { mutableStateOf(false) }
    // a button pressed with an empty box says what it needs (the web's words)
    var lacking by remember { mutableStateOf<String?>(null) }
    LaunchedEffect(acct.signedIn) {
        if (acct.signedIn) {
            ui.setLogin("account")
            // a Jellyfin sign-in is also the music source: switch it on now, so the library shows up without a trip to Settings
            val p = app.prefs
            if (p.accountKind != "nas" && p.accountServer.isNotBlank() && p.accountToken.isNotBlank() && p.jellyfinUrl.isBlank())
                app.library.connectJellyfin(p.accountServer, p.accountToken)
        }
    }
    // the code's page is there from the code until you are in: once it is approved the code is gone, but the account is still being fetched
    var lastCode by rememberSaveable { mutableStateOf("") }
    LaunchedEffect(acct.quickCode, acct.busy) {
        val c = acct.quickCode
        if (c != null) { lastCode = c; step = Step.CODE } else if (step == Step.CODE && !acct.busy && !acct.signedIn) step = Step.SERVER
    }
    fun go(to: Step) { acct.cancelQuickConnect(); asked = false; lacking = null; step = to }
    fun code(at: String) { server = at; lacking = if (at.isBlank()) "Enter the server's address." else null; if (at.isNotBlank() && !acct.busy) { asked = true; acct.startQuickConnect(at) } }
    val back = { go(if (step == Step.CODE || step == Step.PASSWORD) Step.SERVER else Step.START) }
    BackHandler(enabled = step != Step.START) { back() }
    val said = lacking ?: if (asked && !acct.busy && acct.quickCode == null) acct.status else null

    BoxWithConstraints(Modifier.fillMaxSize().background(SiGround)) {
        val wide = maxWidth >= 600.dp
        // the name (4d5): over the sheet or the card where there is height for it, else in the row of Back or the title, so it takes no room from a step
        val low = maxHeight < 480.dp
        CoverWall(if (wide) 6 else 3, wide)
        AnimatedContent(step, Modifier.fillMaxSize(), label = "sign in", transitionSpec = {
            val ms = if (Tweaks.motion) KitTokens.MOTION_PAGE_MS else 0
            (fadeIn(tween(ms)) + slideInVertically(tween(ms, easing = MoveEase)) { it / 12 }) togetherWith fadeOut(tween(ms / 2))
        }) { at ->
            // a phone: the ways in are a sheet over the wall, every step after it a whole page; a tablet: a card in the middle
            val sheet = at == Step.START
            val over = (wide || sheet) && !low
            Column(if (wide) Modifier.fillMaxSize().safeDrawingPadding().padding(24.dp) else if (sheet) Modifier.fillMaxSize() else Modifier.fillMaxSize().background(SiGround),
                verticalArrangement = if (wide) Arrangement.Center else if (sheet) Arrangement.Bottom else Arrangement.Top, horizontalAlignment = Alignment.CenterHorizontally) {
                if (over) SiName(36f, if (wide) Modifier.padding(bottom = 16.dp) else Modifier.fillMaxWidth().statusBarsPadding().padding(start = 24.dp, end = 24.dp, top = 12.dp, bottom = 14.dp))
                val card = when { wide -> Modifier.widthIn(max = 480.dp).clip(RoundedCornerShape(28.dp)).background(Color(0xFF15191B))
                    sheet -> Modifier.riseIn().clip(RoundedCornerShape(topStart = 28.dp, topEnd = 28.dp)).background(Color(0xFF15191B)); else -> Modifier }
                Column(card.weight(1f, fill = !wide && !sheet).fillMaxWidth().verticalScroll(rememberScrollState()).then(if (wide) Modifier else Modifier.safeDrawingPadding().imePadding()).padding(horizontal = 24.dp, vertical = if (sheet || wide) 26.dp else 18.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    if (!sheet) Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.SpaceBetween) {
                        Box(Modifier.offset((-12).dp).lively().size(48.dp).clip(RoundedCornerShape(16.dp)).semantics { role = Role.Button; contentDescription = "Back" }.clickable { back() }, contentAlignment = Alignment.Center) {
                            GlyphIcon(Glyph.BACK, Modifier.size(24.dp), SiInk)
                        }
                        if (!over) SiName(28f)
                    }
                    val size = if (sheet || wide) 34f else 40f
                    when (at) {
                        Step.START -> {
                            if (over) SiTitle("Your music, everywhere", size)
                            else Row(verticalAlignment = Alignment.Top, horizontalArrangement = Arrangement.spacedBy(16.dp)) { Box(Modifier.weight(1f)) { SiTitle("Your music, everywhere", size) }; SiName(24f, Modifier.padding(top = 6.dp)) }
                            SiMain("Sign in with Jellyfin", focusFirst = true) { go(Step.SERVER) }
                            SiRow("Sign in with a NAS", Glyph.NAS) { go(Step.NAS) }
                            SiRow("Music on this phone", Glyph.DEVICES) { go(Step.PHONE) }
                        }
                        Step.SERVER -> {
                            SiTitle("Your Jellyfin server", size)
                            Refused(said)
                            // servers on this network (Jellyfin's own discovery): one tap goes on with it. Never put in above an address being typed
                            var found by remember { mutableStateOf(emptyList<JellyfinDiscovery.Found>()) }
                            LaunchedEffect(Unit) { val f = withContext(Dispatchers.IO) { JellyfinDiscovery.find() }; if (server.isBlank()) found = f }
                            found.forEach { f -> SiRow(f.name, Glyph.JELLYFIN, "Found on this network") { code(f.address) } }
                            SiField(if (found.isEmpty()) "Its address" else "Or type its address", server, { server = it }, "https://jellyfin.example.com", KeyboardType.Uri, last = true) { code(server) }
                            // (its spoken name says what comes next: a code, no password)
                            SiMain(if (acct.busy) "Signing in…" else "Continue", spoken = if (acct.busy) null else "Continue: Sign in with Quick Connect") { code(server) }
                            SiLink("Use a password instead") { go(Step.PASSWORD) }
                        }
                        Step.CODE -> {
                            SiTitle("Enter this code", size)
                            val code = lastCode
                            SerifTitle(code.chunked(3).joinToString(" "), Modifier.padding(top = 20.dp, bottom = 16.dp).semantics { contentDescription = code.toList().joinToString(" ") }, size = 68f, color = SiInk, italicWords = 0)
                            SiWords("In a Jellyfin app you're signed in to: Settings, then Quick Connect.")
                            Row(Modifier.padding(top = 16.dp).clearAndSetSemantics { contentDescription = "Signing in: waiting for you" }, verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                                TinySpin(Modifier.size(18.dp), Color(0xFFFFA07C)); SiWords("Waiting for you")
                            }
                            SiLink("Use a password instead") { go(Step.PASSWORD) }
                        }
                        Step.PASSWORD -> {
                            var user by rememberSaveable { mutableStateOf("") }
                            var pass by remember { mutableStateOf("") }
                            val enter = {
                                lacking = if (server.isBlank() || user.isBlank()) "Enter the server and your username." else null
                                if (lacking == null && !acct.busy) { asked = true; acct.signInWithPassword(server, user.trim(), pass) }
                            }
                            SiTitle("Your account", size)
                            Refused(said)
                            SiField("Address", server, { server = it }, "https://jellyfin.example.com", KeyboardType.Uri)
                            SiField("Username", user, { user = it })
                            SiField("Password", pass, { pass = it }, type = KeyboardType.Password, last = true, onDone = enter)
                            SiMain(if (acct.busy) "Signing in…" else "Sign in", onClick = enter)
                            SiLink("Use a code instead") { val at0 = server; go(Step.SERVER); if (at0.isNotBlank()) code(at0) }
                        }
                        Step.NAS -> {
                            var host by rememberSaveable { mutableStateOf("") }
                            var share by rememberSaveable { mutableStateOf("") }
                            var folder by rememberSaveable { mutableStateOf("") }
                            var user by rememberSaveable { mutableStateOf("") }
                            var pass by remember { mutableStateOf("") }
                            // the login is checked against the share before anything is saved
                            val enter = {
                                lacking = if (host.isBlank() || share.isBlank()) "Enter the NAS address and share." else null
                                if (lacking == null && !acct.busy) { asked = true; acct.signInWithNas(host, share, folder, user, pass, "") }
                            }
                            SiTitle("Your NAS", size)
                            Refused(said)
                            SiField("Address", host, { host = it }, "nas.local", KeyboardType.Uri)
                            SiField("Shared folder", share, { share = it }, "Music")
                            SiField("Folder inside it, if there is one", folder, { folder = it })
                            SiField("Username", user, { user = it })
                            SiField("Password", pass, { pass = it }, type = KeyboardType.Password, last = true, onDone = enter)
                            SiMain(if (acct.busy) "Checking…" else "Sign in", onClick = enter)
                        }
                        Step.PHONE -> {
                            SiTitle("Music on this phone", size)
                            SiWords("FLACie plays the music stored here and nothing else: no account, no internet, nothing synced. Anything set up earlier on this phone is removed. You can sign in later from Settings.")
                            SiWords(PermissionText.MEDIA_REASON + " Android will ask you to allow it next.")
                            SiMain("Allow access and start", focusFirst = true) {
                                app.library.forgetAllServices(); ui.setLogin("guest")
                                // the reason was on this page; now the system prompt (no-op if the music permission is already held)
                                ui.permissions?.request(Need.MEDIA)
                            }
                            SiLink("Start without access") { app.library.forgetAllServices(); app.prefs.mediaAsked = true; ui.setLogin("guest"); ui.permissions?.decline(Need.MEDIA) }
                        }
                    }
                }
            }
        }
    }
}

/** The sheet comes up from the bottom the first time it is seen. */
@Composable
private fun Modifier.riseIn(): Modifier {
    val up = remember { androidx.compose.animation.core.Animatable(if (Tweaks.motion) 0f else 1f) }
    LaunchedEffect(Unit) { up.animateTo(1f, tween(450, easing = MoveEase)) }
    return graphicsLayer { translationY = (1 - up.value) * size.height * .4f; alpha = up.value }
}

/** The web's wall: 48 covers in drawn colours (never the library's own: nobody is signed in yet), drifting up without an end. Drawn once, then only moved. */
@Composable
private fun CoverWall(columns: Int, wide: Boolean) {
    val drift = if (Tweaks.motion) rememberInfiniteTransition(label = "wall").animateFloat(0f, 1f, infiniteRepeatable(tween(140_000, easing = LinearEasing)), label = "drift") else null
    BoxWithConstraints(Modifier.fillMaxSize().clipToBounds()) {
        val gap = if (wide) 14.dp else 10.dp
        val tile = (maxWidth - gap * (columns + 1)) / columns
        val half = (tile + gap) * (48 / columns)
        Canvas(Modifier.fillMaxSize().graphicsLayer { translationY = -(drift?.value ?: 0f) * half.toPx() }) {
            val g = gap.toPx(); val t = tile.toPx(); val r = CornerRadius(10.dp.toPx())
            for (i in 0 until 96) {
                val at = Offset(g + (i % columns) * (t + g), g + (i / columns) * (t + g)); val (from, to, deg) = WallTile.of(i % 48)
                // a CSS gradient's line: through the middle, as long as the square is deep that way
                val a = Math.toRadians(deg.toDouble()); val dx = sin(a).toFloat(); val dy = -cos(a).toFloat(); val l = t * (abs(dx) + abs(dy)) / 2; val mid = Offset(at.x + t / 2, at.y + t / 2)
                drawRoundRect(Brush.linearGradient(listOf(from, to), Offset(mid.x - dx * l, mid.y - dy * l), Offset(mid.x + dx * l, mid.y + dy * l)), at, Size(t, t), r)
            }
        }
        Box(Modifier.fillMaxSize().background(if (wide) SolidColor(Color(0x66111416)) else Brush.verticalGradient(0f to Color(0x33111416), .58f to Color(0xD9111416))))
    }
}

/** One cover of the wall, by the web's own sums (Login.razor's Tile), so both walls are the same one. */
internal object WallTile {
    private val hues = intArrayOf(8, 190, 262, 34, 150, 330, 215, 96)
    private val shades = intArrayOf(34, 150, 330, 215, 96, 8, 190, 262)
    fun of(i: Int): Triple<Color, Color, Int> =
        Triple(Color.hsl(hues[(i * 5 + i / 8) % 8].toFloat(), .55f, .46f), Color.hsl(shades[(i * 3 + i / 8) % 8].toFloat(), .48f, .18f), 110 + i * 41 % 360)
}

/** The name as Home writes it: the serif, "ie" in italics and in the accent (the web's .si-name). */
@Composable
private fun SiName(size: Float, modifier: Modifier = Modifier) {
    val word = remember { buildAnnotatedString { append("FLAC"); withStyle(SpanStyle(fontStyle = FontStyle.Italic, color = Color(0xFFFFA07C))) { append("ie") } } }
    NoCutText(word, modifier, style = TextStyle(color = SiInk, fontSize = size.sp, fontFamily = DesignFonts.serif, lineHeight = size.sp, letterSpacing = (-0.01f).em, shadow = Shadow(Color(0x99000000), Offset(0f, 2f), 18f)))
}

@Composable
private fun SiTitle(text: String, size: Float) = SerifTitle(text, Modifier.padding(bottom = 8.dp).semantics { heading() }, size = size, color = SiInk, maxLines = 2)

@Composable
private fun SiWords(text: String) = KitTxt(text, KitStyle.BODY, ipod = 16f, color = SiDim, maxLines = 8)

@Composable
private fun ColumnScope.Refused(words: String?) {
    if (words != null) Box(Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(Color(0x1FFF8A80)).padding(horizontal = 16.dp, vertical = 12.dp)) {
        KitTxt(words, KitStyle.BODY, ipod = 16f, color = Color(0xFFFFB4AB), maxLines = 5)
    }
}

/** A white ring round what a D-pad or a gamepad is on. */
@Composable
private fun Modifier.siPress(src: MutableInteractionSource, onClick: () -> Unit): Modifier {
    val focused by src.collectIsFocusedAsState()
    val shape = RoundedCornerShape(16.dp)
    return lively().clip(shape).then(if (focused) Modifier.border(2.5.dp, Color.White, shape) else Modifier).clickable(src, null, role = Role.Button, onClick = onClick)
}

@Composable
private fun SiMain(text: String, spoken: String? = null, focusFirst: Boolean = false, onClick: () -> Unit) {
    val fr = remember { FocusRequester() }
    if (focusFirst) LaunchedEffect(Unit) { try { fr.requestFocus() } catch (_: Exception) {} }
    Box(Modifier.fillMaxWidth().then(if (focusFirst) Modifier.focusRequester(fr) else Modifier).siPress(remember { MutableInteractionSource() }, onClick).background(SiAccent).heightIn(min = 56.dp)
        .then(if (spoken != null) Modifier.clearAndSetSemantics { contentDescription = spoken; role = Role.Button } else Modifier).padding(horizontal = 16.dp, vertical = 8.dp), contentAlignment = Alignment.Center) {
        KitTxt(text, KitStyle.BODY, ipod = 17f, color = Color(0xFF1A1208), weight = FontWeight.SemiBold, maxLines = 2)
    }
}

@Composable
private fun SiRow(text: String, glyph: Glyph, detail: String? = null, onClick: () -> Unit) {
    Row(Modifier.fillMaxWidth().border(1.dp, SiLine, RoundedCornerShape(16.dp)).siPress(remember { MutableInteractionSource() }, onClick).heightIn(min = 60.dp).padding(horizontal = 16.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(14.dp)) {
        GlyphIcon(glyph, Modifier.size(24.dp), SiInk)
        Column(Modifier.weight(1f)) {
            KitTxt(text, KitStyle.BODY, ipod = 16f, color = SiInk, weight = FontWeight.Medium, maxLines = 2)
            if (detail != null) KitTxt(detail, KitStyle.SMALL, ipod = 14f, color = SiDim, maxLines = 2)
        }
    }
}

@Composable
private fun SiLink(text: String, onClick: () -> Unit) {
    Box(Modifier.fillMaxWidth().siPress(remember { MutableInteractionSource() }, onClick).heightIn(min = 48.dp), contentAlignment = Alignment.Center) {
        KitTxt(text, KitStyle.BODY, ipod = 16f, color = Color(0xFFD8D3DD), weight = FontWeight.Medium, maxLines = 2)
    }
}

/** A box to type in: Next goes to the one under it, the last one's Done goes on ([onDone]). */
@Composable
private fun SiField(label: String, value: String, onChange: (String) -> Unit, hint: String = "", type: KeyboardType = KeyboardType.Text, last: Boolean = false, onDone: () -> Unit = {}) {
    val focus = LocalFocusManager.current
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        KitTxt(label, KitStyle.SMALL, ipod = 15f, color = SiDim, maxLines = 2)
        BasicTextField(value, onChange, Modifier.fillMaxWidth().semantics { contentDescription = label }, singleLine = true, cursorBrush = SolidColor(SiAccent), textStyle = TextStyle(fontFamily = DesignFonts.sans, color = SiInk, fontSize = 17.sp),
            keyboardOptions = KeyboardOptions(keyboardType = type, autoCorrect = false, imeAction = if (last) ImeAction.Go else ImeAction.Next),
            keyboardActions = KeyboardActions(onNext = { focus.moveFocus(FocusDirection.Down) }, onGo = { focus.clearFocus(); onDone() }),
            visualTransformation = if (type == KeyboardType.Password) PasswordVisualTransformation() else VisualTransformation.None,
            decorationBox = { inner ->
                Box(Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(Color(0x66000000)).border(1.dp, SiLine, RoundedCornerShape(16.dp)).heightIn(min = 54.dp).padding(horizontal = 16.dp, vertical = 12.dp), contentAlignment = Alignment.CenterStart) {
                    if (value.isEmpty() && hint.isNotEmpty()) KitTxt(hint, KitStyle.BODY, ipod = 17f, color = Color(0xFF8F8A96))
                    inner()
                }
            })
    }
}
