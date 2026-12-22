package com.ipodemu.player

import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsFocusedAsState
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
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
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.graphics.vector.PathParser
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import com.ipodemu.App
import com.ipodemu.library.FlacieWebClient
import com.ipodemu.library.JellyfinPaths
import com.ipodemu.library.Track
import com.ipodemu.playback.VersionSound
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.MainScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/** The four versions, in the web sheet's order and the studio's own words. */
internal enum class VersionPick(val sound: VersionSound, val label: String, val mark: String) {
    SLOWED(VersionSound.SLOWED, "Slowed + reverb", "M20 14.5A8.5 8.5 0 1 1 10 4a7 7 0 0 0 10 10.5z"),
    DEEPER(VersionSound.DEEPER, "Slowed deeper", "M3 9c3-4 6-4 9 0s6 4 9 0M3 16c3-4 6-4 9 0s6 4 9 0"),
    SPED(VersionSound.SPED, "Sped up", "M4 6l7 6-7 6zM13 6l7 6-7 6z"),
    BASS(VersionSound.BASS, "Bass boosted", "M4 10v4M8 6v12M12 3v18M16 8v8M20 10v4"),
}

/** What the Keep button is about: nothing picked, one to keep, one being made, one in the library. Pure, unit-tested. */
internal object KeepButton {
    fun words(pick: VersionPick?, made: Boolean?, how: String?): String = when {
        pick == null -> "Pick a version"
        made == null -> "Keep ${pick.label.lowercase()}"
        made -> "In your library"
        else -> how?.takeIf { it.isNotBlank() } ?: "Keeping it"
    }
    fun canPress(pick: VersionPick?, made: Boolean?) = pick != null && made == null
}

/**
 * "Make a version" (3r1, pick A, 22 Dec; the web's MakeVersionSheet.razor): the song keeps playing and turns into a version the moment one is tapped
 * ([com.ipodemu.playback.PlayerController.setVersion]); tapping it again, or closing the sheet, gives the song back. Nothing is made until Keep, which has
 * FLACie Web's remix studio make the file, beside the original in the library. Only songs FLACie Web has in Jellyfin.
 */
internal object RemixUi {
    // (a version being kept is followed after the sheet has closed too, so it can say when it is there)
    private val scope = MainScope()

    /** The Jellyfin song to remix: the track's own, else your library's copy of the same song (a song FLACie just downloaded plays from its
     *  download, not from Jellyfin: owner, 15 Dec) */
    fun itemOf(t: Track, find: (String, String) -> Track?): String? =
        JellyfinPaths.idOf(t.path) ?: find(t.title, t.artist)?.let { JellyfinPaths.idOf(it.path) }

    fun available(app: App, t: Track): Boolean = t.isMusic && !app.ui.guest && itemOf(t) { ti, ar -> app.library.findSong(ti, ar) } != null && FlacieWebClient(app.prefs).available

    fun open(app: App, nav: PlayerNav, t: Track) {
        val item = itemOf(t) { ti, ar -> app.library.findSong(ti, ar) } ?: return
        nav.sheet = SheetSpec("Make a version", null, emptyList(), icon = Glyph.EQ, body = { c -> Body(app, nav, t, item, c) }).also { it.colourOf = t.artKey; it.tall = true }
    }

    /** The versions asked for: false while one is being made, true once it is in the library; [how]: how it is getting on. */
    private class Kept { val made = mutableStateMapOf<VersionPick, Boolean>(); var how by mutableStateOf<String?>(null); var note by mutableStateOf<String?>(null); var open = true }

    private fun keep(app: App, item: String, p: VersionPick, k: Kept) {
        if (k.made.containsKey(p)) return
        k.made[p] = false; k.how = null; k.note = null
        scope.launch {
            val web = FlacieWebClient(app.prefs)
            val id = withContext(Dispatchers.IO) { try { web.remixStart(item, p.sound.id, preview = false) } catch (e: Exception) { null } }
            if (id == null) { k.made.remove(p); if (k.open) k.note = "Couldn't start it. Try again." else app.ui.say("Couldn't keep it"); return@launch }
            var lost = 0
            while (k.open) {
                val s = withContext(Dispatchers.IO) { try { web.remixStatus(id) } catch (e: Exception) { null } }
                if (s == null) { if (++lost > 20) break } else lost = 0
                if (s?.done == true) { k.made[p] = true; app.ui.say("${p.label} is in your library"); return@launch }
                if (s?.failed == true) { k.made.remove(p); k.note = "Couldn't make this version. Try again."; return@launch }
                if (s != null) k.how = s.words
                delay(1500)
            }
            // it goes on by itself: Downloads says how
            app.ui.say("${p.label} is being made: it's in Downloads")
        }
    }

    @Composable
    private fun ColumnScope.Body(app: App, nav: PlayerNav, t: Track, item: String, c: SheetColours) {
        val snap = rememberSnap(app.player, app.prefs)
        val on = snap.track?.path == t.path
        val kept = remember { Kept() }
        var pick by remember { mutableStateOf<VersionPick?>(null) }
        var studio by remember { mutableStateOf(true) }
        LaunchedEffect(Unit) {
            val styles = withContext(Dispatchers.IO) { try { FlacieWebClient(app.prefs).remixStyles() } catch (e: Exception) { null } }
            if (styles?.isEmpty() == true) { studio = false; kept.note = "Versions can't be kept on this server. You can still hear them here." }
        }
        DisposableEffect(Unit) { onDispose { kept.open = false; app.player.setVersion(null) } }
        // the next song is never heard as a version: once this one has played, the sheet goes with it
        var sounded by remember { mutableStateOf(on) }
        LaunchedEffect(on, snap.track == null) { if (on) sounded = true else if (sounded) nav.sheet = null }
        val here = app.player.interceptor == null

        fun choose(p: VersionPick) {
            pick = if (pick == p) null else p
            kept.note = if (here) null else "The music plays somewhere else: you hear the change once it's kept."
            if (!here) return
            if (pick != null && !on) app.player.playNow(t)
            app.player.setVersion(pick?.sound, of = t)
            if (pick != null && on && !snap.playing) app.player.toggle()
        }

        val accent = c.accent(); val inkOn = Color(DesignColour.readableOn(accent.toArgb()))
        val small = LocalConfiguration.current.screenHeightDp < 560
        Column(Modifier.fillMaxWidth().padding(horizontal = 20.dp).padding(bottom = 12.dp)) {
            if (!small) ArtImage(t.artKey, Modifier.align(Alignment.CenterHorizontally).size((LocalConfiguration.current.screenHeightDp * .26f).coerceAtMost(240f).dp), corner = 18.dp)
            Row(Modifier.fillMaxWidth().padding(top = 14.dp), horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    SerifTitle(t.title, size = 28f, color = c.ink, maxLines = 2)
                    KitTxt(t.artist, KitStyle.SMALL, ipod = 15f, color = c.dim, modifier = Modifier.padding(top = 2.dp))
                }
                val going = on && snap.playing
                Tap({ if (on) app.player.toggle() else app.player.playNow(t) }, CircleShape, Modifier.size(56.dp).background(Color(0x1CFFFFFF)).semantics { contentDescription = if (going) "Pause" else "Play" }) {
                    GlyphIcon(if (going) Glyph.PAUSE else Glyph.PLAY, Modifier.size(24.dp), c.ink)
                }
            }
            Time(app, t, on, snap.playing, pick?.sound?.rate ?: 1f, accent, c)
            for (two in VersionPick.entries.chunked(2)) Row(Modifier.fillMaxWidth().padding(bottom = 10.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                for (p in two) {
                    val sel = pick == p
                    Tap({ choose(p) }, RoundedCornerShape(18.dp), Modifier.weight(1f), Modifier.fillMaxWidth().background(if (sel) accent else Color(0x14FFFFFF)).semantics { selected = sel }.heightIn(min = 60.dp).padding(horizontal = 14.dp, vertical = 6.dp)) {
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(11.dp), verticalAlignment = Alignment.CenterVertically) {
                            Mark(p.mark, if (sel) inkOn else c.ink)
                            KitTxt(p.label, KitStyle.BODY, ipod = 16f, color = if (sel) inkOn else c.ink, weight = FontWeight.Medium, maxLines = 2, modifier = Modifier.weight(1f))
                        }
                    }
                }
            }
            kept.note?.let { KitTxt(it, KitStyle.SMALL, ipod = 15f, color = c.dim, maxLines = 3, modifier = Modifier.padding(bottom = 10.dp).semantics { liveRegion = LiveRegionMode.Polite }) }
            val made = pick?.let { kept.made[it] }; val can = studio && KeepButton.canPress(pick, made)
            val ink = if (can) inkOn else c.dim
            Tap({ pick?.let { keep(app, item, it, kept) } }, RoundedCornerShape(18.dp), Modifier.fillMaxWidth(), Modifier.fillMaxWidth().background(if (can) accent else Color(0x12FFFFFF)).heightIn(min = 54.dp).padding(horizontal = 16.dp, vertical = 8.dp), enabled = can) {
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
                    when { pick == null -> Unit; made == null -> GlyphIcon(Glyph.DOWNLOAD, Modifier.size(20.dp), ink); made -> GlyphIcon(Glyph.CHECK, Modifier.size(20.dp), ink)
                        else -> Turning(ink) }
                    KitTxt(KeepButton.words(pick, made, kept.how), KitStyle.BODY, ipod = 17f, color = ink, weight = FontWeight.SemiBold, maxLines = 2, align = TextAlign.Center)
                }
            }
        }
    }

    /** Where the song is, and how long it takes at this speed. */
    @Composable
    private fun Time(app: App, t: Track, on: Boolean, playing: Boolean, rate: Float, accent: Color, c: SheetColours) {
        val pos by rememberPosition(app.player, on && playing)
        val whole = if (on && app.player.durationMs > 0) app.player.durationMs else t.durationMs
        val at = if (on) pos else 0L
        Box(Modifier.padding(top = 14.dp, bottom = 6.dp).fillMaxWidth().height(5.dp).clip(CircleShape).drawBehind {
            drawRect(Color(0x26FFFFFF)); if (whole > 0) drawRect(accent, size = size.copy(width = size.width * (at.toFloat() / whole).coerceIn(0f, 1f)))
        })
        Row(Modifier.fillMaxWidth().padding(bottom = 12.dp), horizontalArrangement = Arrangement.SpaceBetween) {
            KitTxt(fmtTime((at / rate).toLong()), KitStyle.SMALL, ipod = 14f, color = c.dim); KitTxt(fmtTime((whole / rate).toLong()), KitStyle.SMALL, ipod = 14f, color = c.dim)
        }
    }

    /** The mockup's own small drawings (a moon, two waves, two arrows, a bar graph), stroked. */
    @Composable
    private fun Mark(d: String, colour: Color) {
        val path = remember(d) { PathParser().parsePathString(d).toPath() }
        Box(Modifier.size(22.dp).drawBehind { scale(size.width / 24f, size.height / 24f, androidx.compose.ui.geometry.Offset.Zero) { drawPath(path, colour, style = Stroke(2f, cap = StrokeCap.Round, join = StrokeJoin.Round)) } })
    }

    /** A ring with a gap, going round while the version is made (still with Animations off). */
    @Composable
    private fun Turning(colour: Color) {
        val at = if (Tweaks.motion) rememberInfiniteTransition(label = "making").animateFloat(0f, 360f, infiniteRepeatable(tween(800, easing = LinearEasing)), label = "ring") else null
        Box(Modifier.size(18.dp).drawBehind { drawArc(colour, (at?.value ?: 0f), 270f, false, style = Stroke(2.5.dp.toPx(), cap = StrokeCap.Round)) })
    }

    @Composable
    private fun Tap(onClick: () -> Unit, shape: Shape, outer: Modifier, inner: Modifier = Modifier, enabled: Boolean = true, content: @Composable BoxScope.() -> Unit) {
        val src = remember { MutableInteractionSource() }
        val pressed by src.collectIsPressedAsState(); val focused by src.collectIsFocusedAsState()
        Box(Modifier.pressSpring(pressed, .96f).then(Modifier.clip(shape)).then(outer).ringWhen(focused, shape).lively().wheelTracked().clickable(src, null, enabled, role = Role.Button, onClick = rememberTick()(onClick)).then(inner), contentAlignment = Alignment.Center, content = content)
    }
}
