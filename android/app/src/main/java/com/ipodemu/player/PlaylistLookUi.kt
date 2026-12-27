package com.ipodemu.player

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.blur
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.Role
import androidx.compose.runtime.getValue
import androidx.compose.runtime.setValue
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp

/*
 * A playlist (and Favourites) in the look of the Devices page and Now Playing, the same page as the web's (design-i-playlists.css, .pl-page):
 * rounded glass cards with the cover blurred behind the hero (DevicesUi.kt's DeviceCard), Play and Shuffle as full pills, the quieter actions as
 * Now Playing's row of equal slots, the songs on one glass card with the playing row tinted in the cover's colour, and tags as the Devices chip
 * (an outlined round pill), only the ones that say something: Hi-Res, Streaming and the download state.
 */

/** The Devices page's glass: the kit's faint fill and hairline rim. */
internal val GlassFill = Kit.glassFill
internal val GlassRim = Kit.glassRim

/** The first cover's colours, for the page's tinted parts. Rows read it from [LocalPlaylistLook]; null everywhere else keeps the plain rows. */
class PlaylistLook(val colours: SleeveColours) {
    val accent = Color(colours.main)
    /** NEW LOOK "playlist" (owner, 3 Dec: "…"; rollback: Settings >
     *  New looks > Playlist page, docs/rollbacks.md): the cards on the cover's dark ground, as the DJ panel, with an accent rim. Off: the glass. */
    val cardFill: Color get() = if (Looks.on("playlist")) androidx.compose.ui.graphics.lerp(Color(colours.ground), Color.Black, .12f) else GlassFill
    val cardRim: Color get() = if (Looks.on("playlist")) accent.copy(alpha = .24f) else GlassRim
}

val LocalPlaylistLook = compositionLocalOf<PlaylistLook?> { null }
/** On Favourites every row is a favourite: no column of filled hearts (item 22, owner 30 Nov); the song's menu still un-hearts it. */
val LocalNoHearts = compositionLocalOf { false }
/** An album's page: no row says Streaming or how its download went, a song that came in is a song like the others (4l8). */
val LocalQuietCloud = compositionLocalOf { false }


/** One song's Edit-mode buttons: download, remove, and the ≡ handle to press and drag it up or down (owner, 26 Nov: as in Spotify). [handle] carries the drag. */
@Composable
fun PlaylistEditButtons(downloaded: Boolean, handle: Modifier, onDownload: () -> Unit, onRemove: () -> Unit, editable: Boolean = true) {
    val sc = LocalScheme.current
    // 48 dp targets in the kit's rounded square, as the web's Edit page (owner, 27 Nov: bigger ✕ and ≡)
    @Composable fun b(icon: Glyph, desc: String, enabled: Boolean, tint: Color = sc.onBg, onClick: () -> Unit) {
        Box(Modifier.lively().size(Kit.touch).clip(RoundedCornerShape(Kit.rButtonSmall)).semantics { role = Role.Button; contentDescription = desc }
            .clickable(enabled = enabled, onClick = onClick), contentAlignment = Alignment.Center) {
            GlyphIcon(icon, Modifier.size(20.dp), tint)
        }
    }
    Row(verticalAlignment = Alignment.CenterVertically) {
        b(Glyph.DOWNLOADED, if (downloaded) "Offline" else "Save offline", !downloaded, tint = if (downloaded) Color(0xFF6BD58A) else sc.onBg, onClick = onDownload)
        // somebody else's: only the download is this phone's to do
        if (editable) {
            b(Glyph.CLOSE, "Remove from playlist", true, onClick = onRemove)
            // the handle reads as one: grip lines on a glass square
            Box(handle.size(Kit.touch).clip(RoundedCornerShape(Kit.rButtonSmall)).background(Kit.glassFill).semantics { contentDescription = "Hold and drag to move" }, contentAlignment = Alignment.Center) {
                GlyphIcon(Glyph.LIST, Modifier.size(22.dp), sc.onBg)
            }
        }
    }
}

@Composable
fun rememberPlaylistLook(art: String?): PlaylistLook {
    val cols = rememberPageColours(art)
    return remember(cols) { PlaylistLook(cols) }
}

/** What a tag says, which picks its ink (the web's .badge.fmt.hires, .badge.cloud). */
enum class TagKind { PLAIN, HIRES, CLOUD }

/** One tag: the kit's StatusTag (the Devices chip). [small] trims it to fit in front of the artist on a narrow row. */
@Composable
fun PlTag(text: String, kind: TagKind = TagKind.PLAIN, small: Boolean = false, tone: StatusTone? = null) =
    StatusTag(text, tone ?: when (kind) { TagKind.HIRES -> StatusTone.HIRES; TagKind.CLOUD -> StatusTone.CLOUD; TagKind.PLAIN -> StatusTone.PLAIN }, compact = small)

/** A quieter action of the page: the kit's Slot, the icon over its word, so four fit a phone's row with their words whole (owner, 26 Nov: the
 *  cut-off pills looked odd); [on] fills it with the ink as every slot does now. [accent] is kept for old callers. */
@Composable
fun ToolSlot(label: String, icon: Glyph, onClick: () -> Unit, modifier: Modifier = Modifier, on: Boolean = false, accent: Color = LocalScheme.current.accent) =
    // the new look: the same filled square as Shuffle, Share and Edit beside it (owner, 4 Dec: "…"), lit in the cover's colour when on; the old look: an icon alone, its word read out (item 22, owner 30 Nov)
    if (Looks.on("playlist")) IconMain(icon, label, if (on) accent.copy(alpha = .30f) else LocalScheme.current.onBg.copy(alpha = .12f), LocalScheme.current.onBg, onClick, modifier)
    else IconButton(icon, label, onClick, modifier, on = on)

/** The hero: a glass card with the cover blurred behind it (a Devices card), holding the cover, the title, the facts and the buttons. */
@Composable
fun PlaylistHeroCard(look: PlaylistLook, art: String?, content: @Composable ColumnScope.() -> Unit) {
    // square at the foot: the songs' card continues straight on from it, one card (owner, 2 Dec: "…")
    val shape = RoundedCornerShape(topStart = 22.dp, topEnd = 22.dp)
    // the new look: the rim round the top and both sides only, so it runs on down the songs' card and goes round the whole page's card (owner,
    // 4 Dec: "…"); the old look keeps its own rim
    // no box or frame round the header or the songs, as the web's on a phone (owner, 13 Dec, asked whether the phone should match: "Yes";
    // this replaces the 4 Dec rim round the whole page). The old look keeps its card.
    val frameless = Looks.on("playlist")
    Box(Modifier.fillMaxWidth().then(if (frameless) Modifier else Modifier.clip(shape).background(look.cardFill).border(1.dp, look.cardRim, shape))) {
        // the cover's colours behind the card (a plain faint fill on phones too old to blur), and the accent faintly when there is no cover
        // (the new look: the DJ pop-up's one solid ground, no blurred cover behind it, so it is the songs' card's colour too)
        if (Looks.on("playlist")) Unit
        else if (art != null) ArtImage(art, Modifier.matchParentSize().blur(48.dp).alpha(.4f), thumb = true, corner = 0.dp)
        else Box(Modifier.matchParentSize().background(look.accent.copy(alpha = .14f)))
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) { content() }
    }
}

/** The songs' glass card is drawn a row at a time (the rows are a lazy list): the first rounds the top, the last the bottom (the web's ol.tracks card). */
fun Modifier.playlistCardRow(index: Int, count: Int, look: PlaylistLook? = null): Modifier {
    // (square at the top and the header's own side edges: the hero card above runs straight into it)
    val top = 0.dp
    val bottom = if (index == count - 1) 22.dp else 0.dp
    return this.padding(horizontal = 16.dp)
        // the new look's rim down both sides, round the foot on the last row (see PlaylistHeroCard)
        // (drawn after the row's own fill: drawn behind, the fill covered it and the rim stopped at the songs; owner, 4 Dec)
        // the new look: no card behind the songs (owner, 13 Dec: "Yes", the web's frameless list); the old look keeps its glass card
        .then(if (look != null && Looks.on("playlist")) Modifier else Modifier.clip(RoundedCornerShape(top, top, bottom, bottom)).background(look?.cardFill ?: GlassFill))
        .padding(start = 4.dp, end = 4.dp, top = if (index == 0) 4.dp else 0.dp, bottom = if (index == count - 1) 4.dp else 0.dp)
}

/** The playing row: tinted in the cover's colour, as Now Playing's queue marks it. */
fun Modifier.playlistNowRow(look: PlaylistLook?, now: Boolean): Modifier =
    // the new look: no fill, only the row's own live bars on its cover and its name in the accent (owner, 4 Dec: "…"); the old look tints the row
    if (look != null && now && !Looks.on("playlist")) this.clip(RoundedCornerShape(16.dp)).background(look.accent.copy(alpha = .20f)) else this

/** The rim of the playlist's one card, drawn a piece at a time: [top] the head (round top corners and the sides), else a row (the sides, and the
 *  round foot when [last]). [r] the corner radius. */
internal fun androidx.compose.ui.graphics.drawscope.DrawScope.rimPath(color: Color, r: Float, top: Boolean, last: Boolean = false) {
    val sw = 1.dp.toPx(); val h = size.height; val w = size.width; val x0 = sw / 2; val x1 = w - sw / 2
    val path = androidx.compose.ui.graphics.Path()
    if (top) {
        path.moveTo(x0, h); path.lineTo(x0, r)
        path.arcTo(androidx.compose.ui.geometry.Rect(x0, sw / 2, x0 + 2 * r, sw / 2 + 2 * r), 180f, 90f, false)
        path.lineTo(x1 - r, sw / 2)
        path.arcTo(androidx.compose.ui.geometry.Rect(x1 - 2 * r, sw / 2, x1, sw / 2 + 2 * r), 270f, 90f, false)
        path.lineTo(x1, h)
    } else if (last) {
        val yb = h - sw / 2
        path.moveTo(x0, 0f); path.lineTo(x0, yb - r)
        path.arcTo(androidx.compose.ui.geometry.Rect(x0, yb - 2 * r, x0 + 2 * r, yb), 180f, -90f, false)
        path.lineTo(x1 - r, yb)
        path.arcTo(androidx.compose.ui.geometry.Rect(x1 - 2 * r, yb - 2 * r, x1, yb), 90f, -90f, false)
        path.lineTo(x1, 0f)
    } else { path.moveTo(x0, 0f); path.lineTo(x0, h); path.moveTo(x1, 0f); path.lineTo(x1, h) }
    drawPath(path, color, style = androidx.compose.ui.graphics.drawscope.Stroke(sw))
}
