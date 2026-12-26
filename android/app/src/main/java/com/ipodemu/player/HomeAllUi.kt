package com.ipodemu.player

import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.GridItemSpan
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.Dispatchers

/** A Home shelf in full (owner, 20 Dec, 3f8: "…"): the web's /all/<id>. */
object HomeAll {
    const val MIXES = "mixes"
    const val ARTISTS = "artists"

    /** The page's title: the shelf's own name, or the name of the Mixes / Artists rows. */
    fun title(id: String, shelfTitle: String?): String = when (id) {
        MIXES -> "Mixes for you"
        ARTISTS -> "Artists on repeat"
        else -> shelfTitle ?: "Home"
    }
}

/** Every card of one Home shelf in a grid, with the shelf's name; a song shelf also has Play all and Shuffle. Opened from the shelf's See all. */
@Composable
fun HomeAllScreen(id: String, nav: PlayerNav) {
    val app = LocalApp.current
    val sc = LocalScheme.current
    val lib = app.library
    val shelf = if (id == HomeAll.MIXES || id == HomeAll.ARTISTS) null else HomeCache.last?.shelves?.firstOrNull { it.id == id }
    val mixes by produceState(emptyList<com.ipodemu.library.Mix>(), id) {
        if (id == HomeAll.MIXES) value = kotlinx.coroutines.withContext(Dispatchers.IO) { try { com.ipodemu.library.DayMixes.today(app) } catch (_: Exception) { emptyList() } }
    }
    var looked by remember(id) { mutableStateOf(false) }
    val artists by produceState(emptyList<Pair<String, String?>>(), id) {
        if (id == HomeAll.ARTISTS) { value = kotlinx.coroutines.withContext(Dispatchers.Default) { repeatArtists(app, lib) }; looked = true }
    }
    val entrance = rememberEntrance()
    FramePage(nav, HomeAll.title(id, shelf?.title)) {
        LazyVerticalGrid(GridCells.Adaptive(150.dp), Modifier.fillMaxSize(), contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 8.dp, bottom = 140.dp),
            horizontalArrangement = Arrangement.spacedBy(12.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {
            // the line under the title, and Play all / Shuffle for a shelf of songs
            item("lede", span = { GridItemSpan(maxLineSpan) }) {
                Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    val sub = when (id) {
                        HomeAll.MIXES -> if (mixes.isEmpty()) "" else "${mixes.size} ${if (mixes.size == 1) "mix" else "mixes"} made for you, new every day"
                        HomeAll.ARTISTS -> if (artists.isEmpty()) { if (looked) "Play some music, and the artists you play most stand here." else "" } else "${artists.size} ${if (artists.size == 1) "artist" else "artists"} you play most"
                        else -> shelf?.subtitle ?: "Working out your shelves"
                    }
                    if (sub.isNotEmpty()) KitTxt(sub, KitStyle.SMALL, ipod = 14f, color = sc.onBgDim, maxLines = 3)
                    val songs = shelf?.tracks.orEmpty()
                    if (songs.isNotEmpty()) Row(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
                        AccentPlay("Play all") { playShelf(app, songs, songs.first(), shelf!!.title) }
                        SmallButton("Shuffle", { app.player.play(songs.shuffled(), 0, null, shelf!!.title, from = "home") }, icon = Glyph.SHUFFLE)
                    }
                }
            }
            when (id) {
                HomeAll.MIXES -> itemsIndexedSafe(mixes) { i, m ->
                    val covers = m.tracks.asSequence().mapNotNull { it.artKey }.distinct().take(4).toList().let { if (it.size in 2..3) it.take(1) else it }
                    Column(Modifier.lively().entranceRise(entrance, i).clip(RoundedCornerShape(16.dp))
                        .semantics(mergeDescendants = true) { contentDescription = m.title + ", " + m.subtitle }
                        .clickable { nav.push(Screen.Detail(DetailKind.MIX, m.id)) }) {
                        RadioCover(m.title, Modifier.fillMaxWidth(), covers = covers, label = "MIX")
                        KitTxt(m.subtitle, KitStyle.SMALL, ipod = 12f, modifier = Modifier.padding(start = 4.dp, end = 4.dp, top = 6.dp, bottom = 6.dp), color = sc.onBgDim, maxLines = 2)
                    }
                }
                HomeAll.ARTISTS -> itemsIndexedSafe(artists) { i, (name, art) ->
                    Column(Modifier.lively().entranceRise(entrance, i).clip(RoundedCornerShape(16.dp)).clickable { nav.push(Screen.Detail(DetailKind.ARTIST, name)) }.padding(4.dp),
                        horizontalAlignment = Alignment.CenterHorizontally) {
                        Box(Modifier.fillMaxWidth().aspectRatio(1f).border(2.dp, sc.accent, CircleShape).padding(4.dp).clip(CircleShape)) {
                            ArtImage(art, Modifier.fillMaxSize(), thumb = true, corner = 0.dp, circle = true)
                        }
                        KitTxt(name, KitStyle.SMALL, ipod = 13f, modifier = Modifier.padding(top = 8.dp), weight = FontWeight.SemiBold, maxLines = 2, align = TextAlign.Center)
                    }
                }
                else -> if (shelf != null) {
                    if (shelf.tracks.isNotEmpty()) itemsIndexedSafe(shelf.tracks.distinctBy { it.path }) { i, t ->
                        TrackCard(t, Modifier.entranceRise(entrance, i)) { playShelf(app, shelf.tracks, t, shelf.title) }
                    } else itemsIndexedSafe(shelf.albums) { i, g ->
                        AlbumCard(g, Modifier.entranceRise(entrance, i)) { nav.push(Screen.Detail(DetailKind.ALBUM, g.tracks.first().albumKey)) }
                    }
                }
            }
        }
    }
}

/** Grid items with their place, keyed by place (a shelf can hold the same album twice after a rebuild). */
private fun <T> androidx.compose.foundation.lazy.grid.LazyGridScope.itemsIndexedSafe(list: List<T>, content: @Composable (Int, T) -> Unit) =
    items(list.size) { i -> content(i, list[i]) }
