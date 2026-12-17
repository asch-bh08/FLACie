package com.ipodemu.player

import androidx.compose.foundation.border
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsFocusedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.background
import androidx.compose.runtime.Composable
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.runtime.getValue
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.ipodemu.library.Mix

/**
 * True when the app is showing a faithful device recreation ("Player in an iPod body"): there the UI sticks to what the
 * real hardware had (the classic menu list, no recommendations, no swipe shortcuts). The modern Player keeps everything.
 */
val LocalHardware = compositionLocalOf { false }

/** A generated mix: cover of its first track, an iPod-style glossy badge, title and one-line reason. */
@Composable
fun MixCard(mix: Mix, modifier: Modifier = Modifier, onClick: () -> Unit) {
    val sc = LocalScheme.current
    val src = remember { MutableInteractionSource() }
    val focused by src.collectIsFocusedAsState()
    Column(modifier.lively().clip(RoundedCornerShape(14.dp)).clickable(src, null, onClick = onClick).padding(4.dp)) {
        Box {
            // the first song with a cover already here, so a mix opening on an uncovered song still has a picture
            val app = LocalApp.current
            val key = remember(mix.id, mix.tracks.size, LocalLibRev.current) { mix.tracks.mapNotNull { it.artKey }.distinct().take(12).firstOrNull { app.art.has(it) } ?: mix.artKey }
            ArtImage(key, Modifier.fillMaxWidth().aspectRatio(1f).border(if (focused) 3.dp else 0.dp, if (focused) sc.accent else Color.Transparent, RoundedCornerShape(12.dp)), corner = 12.dp)
            Box(
                Modifier.align(Alignment.BottomStart).padding(8.dp).size(30.dp).clip(CircleShape).background(sc.accent),
                contentAlignment = Alignment.Center,
            ) { GlyphIcon(Glyph.PLAY, Modifier.size(14.dp), sc.accent.readableInk()) }
        }
        KitTxt(mix.title, KitStyle.SMALL, ipod = 14f, modifier = Modifier.padding(top = 8.dp), weight = FontWeight.SemiBold, maxLines = 1)
        KitTxt(mix.subtitle, KitStyle.SMALL, ipod = 12f, color = sc.onBgDim, maxLines = 2)
    }
}

/** The classic iPod main menu, used in the faithful body view. */
@Composable
fun HardwareHome(nav: PlayerNav, snap: PlayerSnap) {
    val app = LocalApp.current
    val sc = LocalScheme.current
    Column(Modifier.fillMaxSize()) {
        TopBar("FLACie", nav, showBack = false)
        LazyColumn(Modifier.fillMaxSize()) {
            item { HwRow("Music", true) { nav.push(Screen.Music) } }
            item { HwRow("Voice Memos", true) { nav.push(Screen.Lib(LibKind.MEMOS)) } }
            item { HwRow("Settings", true) { nav.push(Screen.Settings) } }
            item { HwRow("Shuffle Songs", false) { val s = app.library.songs(); if (s.isNotEmpty()) { app.player.shuffleAll(s) } } }
            if (snap.track != null) item { HwRow("Now Playing", true) { nav.nowPlaying = true } }
        }
    }
}

@Composable
fun MusicMenu(nav: PlayerNav) {
    Column(Modifier.fillMaxSize()) {
        TopBar("Music", nav, showBack = true)
        LazyColumn(Modifier.fillMaxSize()) {
            listOf(LibKind.PLAYLISTS, LibKind.ARTISTS, LibKind.ALBUMS, LibKind.SONGS, LibKind.GENRES).forEach { k ->
                item { HwRow(k.title, true) { nav.push(Screen.Lib(k)) } }
            }
        }
    }
}

@Composable
private fun HwRow(title: String, chevron: Boolean, onClick: () -> Unit) {
    IpodRow(onClick, height = 52.dp, trailing = { if (chevron) GlyphIcon(Glyph.CHEVRON, Modifier.size(18.dp), rowDim()) }) { hi ->
        KitTxt(title, KitStyle.BODY, ipod = 17f, color = if (hi) Color.White else LocalScheme.current.onBg, weight = FontWeight.Medium)
    }
}

/**
 * "Quick picks": small cover, title and artist in rows of four (the YouTube Music shelf). The page takes the width of the screen less a sliver of the next
 * one, and on a wide screen (a tablet, the unfolded Fold) two or three pages sit side by side instead of one thin column with empty space beside it.
 * A tap plays that song with the rest of the shelf queued behind it.
 */
@OptIn(androidx.compose.foundation.ExperimentalFoundationApi::class)
@Composable
fun QuickPicks(tracks: List<com.ipodemu.library.Track>, nav: PlayerNav, onPlay: (Int) -> Unit) {
    val app = LocalApp.current
    // the circle selector (owner, 30 Nov): one size of round cover, the front one big; a side one comes to the front before it plays
    val nowPath0 = rememberSnap(app.player, app.prefs).track?.path
    CoverCarousel(tracks.take(10).mapIndexed { i, t -> CarouselItem(t.path, t.artKey, t.title, t.artist, { onPlay(i) }, now = t.path == nowPath0) }, "Quick picks")
    return
    @Suppress("UNREACHABLE_CODE")
    val sc = LocalScheme.current
    val pages = remember(tracks) { tracks.chunked(4) }
    val nowPath = rememberSnap(app.player, app.prefs).track?.path
    // the screen width (not BoxWithConstraints: a SubcomposeLayout nested in a lazy item was a suspect in a Compose slot-table crash)
    val maxWidth = androidx.compose.ui.platform.LocalConfiguration.current.screenWidthDp.dp
    if ((maxWidth / 330.dp).toInt() < 2) { QuickPicksFeature(tracks, nav, nowPath, onPlay); return }
    Box(Modifier.fillMaxWidth()) {
        val gap = 14.dp; val side = 16.dp
        val cols = (maxWidth / 330.dp).toInt().coerceIn(1, 3)
        // one column: a sliver (24dp) of the next page shows, so it is clear there is more; several columns: whole pages
        val pageW = if (cols == 1) maxWidth - side - 28.dp else (maxWidth - side * 2 - gap * (cols - 1)) / cols
        val state = androidx.compose.foundation.lazy.rememberLazyListState()
        androidx.compose.foundation.lazy.LazyRow(
            state = state, flingBehavior = androidx.compose.foundation.gestures.snapping.rememberSnapFlingBehavior(state),
            contentPadding = PaddingValues(horizontal = side), horizontalArrangement = Arrangement.spacedBy(gap),
        ) {
            itemsIndexed(pages) { pi, page ->
                Column(Modifier.width(pageW)) {
                    page.forEachIndexed { ri, t ->
                        val idx = pi * 4 + ri
                        PickRow(t, idx, nowPath, nav, onPlay)
                    }
                }
            }
        }
    }
}

/** One Quick pick as a row: small cover, title, artist and quality tag, its menu; the song playing now is lit. */
@Composable
private fun PickRow(t: com.ipodemu.library.Track, idx: Int, nowPath: String?, nav: PlayerNav, onPlay: (Int) -> Unit) {
    val app = LocalApp.current
    val sc = LocalScheme.current
    // a focus ring for the D-pad / keyboard (the row had no indication at all)
    var focused by remember { androidx.compose.runtime.mutableStateOf(false) }
    val tagged = isTagged(t)   // a download tag takes a third line
    Row(
        // at least that tall, taller when big text needs it (the third line ran out of the row at font scale 1.5)
        Modifier.lively().fillMaxWidth().heightIn(min = if (tagged) 78.dp else 64.dp).clip(RoundedCornerShape(10.dp))
            // the song playing now is lit (owner, 12 Nov: "alive"; as the web's Quick picks)
            .then(if (nowPath == t.path) Modifier.background(sc.accent.copy(alpha = .14f)) else Modifier)
            .border(if (focused) 2.dp else 0.dp, if (focused) sc.accent else Color.Transparent, RoundedCornerShape(10.dp))
            .onFocusChanged { focused = it.isFocused }
            .clickable { onPlay(idx) }.padding(vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        // the first pick bigger (owner, 13 Nov: "alternating sizes"; the web's two big tiles), and each with a small Hi-Res or lossless tag
        val big = false
        ArtImage(t.artKey, Modifier.size(if (big) 76.dp else 52.dp), thumb = !big, corner = if (big) 12.dp else 8.dp)
        Column(Modifier.weight(1f)) {
            Txt(t.title, size = if (big) 17f else 15f, weight = FontWeight.SemiBold, maxLines = 1)
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                KitTxt(t.artist, KitStyle.SMALL, ipod = 12.5f, modifier = Modifier.weight(1f, fill = false), color = sc.onBgDim, maxLines = 1)
                pickQuality(t)?.let { q -> KitTxt(q, KitStyle.SMALL, ipod = 9.5f, modifier = Modifier.border(1.dp, if (q == "Hi-Res") Color(0x66F0C46A) else sc.onBgDim.copy(alpha = .3f), RoundedCornerShape(5.dp)).padding(horizontal = 4.dp), color = if (q == "Hi-Res") Color(0xFFF0C46A) else sc.onBgDim, maxLines = 1) }
            }
            if (tagged) DownloadTagLine(t, size = 11f)
            else if (com.ipodemu.library.HomeShelves.isNew(t)) KitTxt("New · tap to get it", KitStyle.SMALL, ipod = 11f, color = sc.accent, maxLines = 1)
        }
        // a song not in the library yet has no menu (nothing to queue, rate or share until it arrives)
        if (!com.ipodemu.library.HomeShelves.isNew(t)) Box(Modifier.lively().size(44.dp).clip(CircleShape).semantics { contentDescription = "More for ${t.title}" }.clickable { openTrackSheet(app, nav, t) }, contentAlignment = Alignment.Center) { GlyphIcon(Glyph.MORE, Modifier.size(20.dp), sc.onBgDim) }
    }
}

/** A phone: the web's Quick picks (owner, 29 Nov: "I like the web vibe better"): the first two as big covers side by side, then the rest as rows. */
@Composable
private fun QuickPicksFeature(tracks: List<com.ipodemu.library.Track>, nav: PlayerNav, nowPath: String?, onPlay: (Int) -> Unit) {
    val sc = LocalScheme.current
    Column(Modifier.fillMaxWidth().padding(horizontal = 16.dp)) {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(16.dp)) {
            tracks.take(2).forEachIndexed { i, t ->
                Column(Modifier.weight(1f).lively().clip(RoundedCornerShape(Kit.rCard)).clickable { onPlay(i) }.semantics { contentDescription = "Play ${t.title} by ${t.artist}" }) {
                    ArtImage(t.artKey, Modifier.fillMaxWidth().aspectRatio(1f).then(if (nowPath == t.path) Modifier.border(2.dp, sc.accent, RoundedCornerShape(14.dp)) else Modifier), corner = 14.dp)
                    KitTxt(t.title, KitStyle.BODY, ipod = 16f, modifier = Modifier.padding(top = 8.dp), weight = FontWeight.Bold, maxLines = 1)
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        KitTxt(t.artist, KitStyle.SMALL, ipod = 13f, modifier = Modifier.weight(1f, fill = false), color = sc.onBgDim, maxLines = 1)
                        pickQuality(t)?.let { q -> KitTxt(q, KitStyle.SMALL, ipod = 9.5f, modifier = Modifier.border(1.dp, if (q == "Hi-Res") Color(0x66F0C46A) else sc.onBgDim.copy(alpha = .3f), RoundedCornerShape(5.dp)).padding(horizontal = 4.dp), color = if (q == "Hi-Res") Color(0xFFF0C46A) else sc.onBgDim, maxLines = 1) }
                    }
                }
            }
            if (tracks.size == 1) Spacer(Modifier.weight(1f))
        }
        Spacer(Modifier.height(12.dp))
        tracks.drop(2).take(10).forEachIndexed { i, t -> PickRow(t, i + 2, nowPath, nav, onPlay) }
    }
}

/** The small quality tag on a Quick pick: "Hi-Res", or the lossless format ("FLAC"); nothing for a lossy file or one not known yet (as the web's). */
internal fun pickQuality(t: com.ipodemu.library.Track): String? = com.ipodemu.library.AudioFacts.of(t)?.let { f -> if (f.hiRes) "Hi-Res" else if (f.lossless) com.ipodemu.playback.CarLabel.plainCodec(f.codec) else null }
