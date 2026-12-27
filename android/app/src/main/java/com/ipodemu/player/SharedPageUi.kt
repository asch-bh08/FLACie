package com.ipodemu.player

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import com.ipodemu.library.*
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/** What the page round a header can do, when it is not one of the library's own kinds: the header beside the songs then shows these. */
internal val LocalPageActions = compositionLocalOf<Pair<List<PageAction>, List<SheetItem>>?> { null }

/** What a shared page shows and plays: the songs this library has, the rest by title and artist, and what Play starts (with none of them here they all stream, as on the web). */
internal class SharedSongs(val here: List<Track>, val rest: List<Pair<String, String>>, val plays: List<Track>) {
    companion object {
        fun of(list: LinkAnswers.ListOf?, find: (title: String, artist: String) -> Track?, stream: ((RadioStations.Song) -> Track?)?): SharedSongs {
            val rows = list?.tracks.orEmpty().filter { it.second.isNotBlank() }.map { (a, t, _) -> Triple(t, a, find(t, a)) }
            val here = rows.mapNotNull { it.third }.distinctBy { it.path }
            val rest = rows.filter { it.third == null }.map { it.first to it.second }.distinct()
            return SharedSongs(here, rest, here.ifEmpty { rest.mapNotNull { (t, a) -> stream?.invoke(RadioStations.Song(t, a, 0)) } })
        }
        /** A free name for the saved playlist: the shared one's, numbered when it is taken (the web's SharedLink.Save). */
        fun freeName(name: String, taken: List<String>): String {
            var out = name; var n = 2
            while (taken.any { it.equals(out, ignoreCase = true) }) out = "$name ${n++}"
            return out
        }
    }
}

/** The page behind a share link (4l7, 26 Dec), as the web's /s/{id}: a playlist's page, with the round Play on its cover, Shuffle, Share and More. */
@Composable
internal fun SharedScreen(d: Screen.Shared, nav: PlayerNav, snap: PlayerSnap) {
    val app = LocalApp.current
    val ctx = LocalContext.current
    val libRev = rememberLibRev(app.library)
    val online = rememberOnline()
    var list by remember(d.link) { mutableStateOf(app.ui.linkedList?.takeIf { it.first == d.link }?.second) }
    var failed by remember(d.link) { mutableStateOf(false) }
    // opened again after the app was closed: read once more, and again once the line is back
    LaunchedEffect(d.link, online) {
        if (list != null) return@LaunchedEffect
        failed = false
        list = try { withContext(Dispatchers.IO) { FlacieWebClient(app.prefs).readLink(d.link) } as? LinkAnswers.ListOf } catch (e: kotlinx.coroutines.CancellationException) { throw e } catch (_: Exception) { null }
        list?.let { app.ui.linkedList = d.link to it }
        failed = list == null
    }
    val songs = remember(list, libRev, online) { SharedSongs.of(list, { t, a -> app.library.findSong(t, a) }, otherSongs(app)) }
    val title = list?.name?.ifBlank { null } ?: d.name
    val art = songs.here.firstNotNullOfOrNull { it.artKey }
    val total = songs.here.size + songs.rest.size
    val count = if (total == 1) "1 song" else "$total songs"
    val by = list?.by.orEmpty().let { if (it.isEmpty()) "Shared" else "Shared by $it" }
    var saved by rememberSaveable(d.link) { mutableStateOf<String?>(null) }
    val entrance = rememberEntrance()
    BackdropArt(nav, art)
    DisposableEffect(title) { nav.playContext = title.ifEmpty { null }; nav.playMade = true; onDispose { if (nav.playContext == title) { nav.playContext = null; nav.playMade = false } } }

    val plays = songs.plays
    val actions = listOf(
        PageAction("Shuffle", Glyph.SHUFFLE) { if (plays.isNotEmpty()) app.player.play(plays, plays.indices.random(), true, title) },
        PageAction("Share", Glyph.SHARE) { sendText(ctx, title, "$title: ${d.link}") },   // the same link again, not a new one
        PageAction("Play next", Glyph.NEXT) { plays.asReversed().forEach { app.player.addNext(it) }; app.ui.say(if (plays.size == 1) "1 song plays next" else "${plays.size} songs play next") },
        PageAction("Add to queue", Glyph.QUEUE) { plays.forEach { app.player.addToQueue(it) }; app.ui.say("Added “$title” to the queue") },
    )
    val more = listOfNotNull(plays.firstOrNull()?.let { primaryArtist(it.artist) }?.takeIf { it.isNotBlank() }?.let { from -> SheetItem(PageRadio.LABEL, Glyph.RADIO, detail = PageRadio.WHAT) { startRadio(app, from, title) } })
    val save: @Composable () -> Unit = {
        val done = saved?.takeIf { id -> app.userData.playlists.any { it.id == id } }
        if (songs.here.isNotEmpty()) DesignChip(if (done != null) "Saved to my playlists" else "Save to my playlists", done != null, {
            if (done != null) nav.push(Screen.Detail(DetailKind.USER, done))
            else {
                val pl = app.userData.createPlaylist(SharedSongs.freeName(title, app.userData.playlists.map { it.name }))
                songs.here.forEach { app.userData.addToPlaylist(pl.id, it.path) }
                saved = pl.id; app.ui.say("Added “${pl.name}” to your playlists")
            }
        }, icon = if (done != null) Glyph.CHECK else Glyph.PLUS)
    }

    val modern = LocalStyle.current.modern
    val cfg = LocalConfiguration.current
    val twoPane = DetailFit.twoPane(cfg.screenWidthDp.toFloat(), cfg.screenHeightDp.toFloat())
    CompositionLocalProvider(LocalPlaylistLook provides if (modern) rememberPlaylistLook(art) else null, LocalPageActions provides (actions to more)) {
    CoverColouredIf(modern, art) {
        val cols = rememberPageColours(art)
        val covers = remember(songs) { SearchLayout.listCovers(songs.here) }
        val empty = songs.here.isEmpty() && songs.rest.isEmpty()
        if (modern && !twoPane && !empty) FullPageScaffold(
            art, title, "Playlist", nav, entrance, Color(cols.main), Color(DesignColour.readableOn(cols.main)), rememberPagePlay(plays, title, null, snap), actions, more,
            mosaic = covers, band = covers.ifEmpty { listOfNotNull(art) }, roomier = true,
            under = { KindFacts(if (list?.of == "song") "Song" else "Playlist", "$by · $count", size = 13f, upper = false, maxLines = 3, mono = false); save() },
        ) { header, state -> SongList(songs.here, nav, snap, showArt = true, missing = songs.rest, header = header, listState = state) }
        else Box(Modifier.fillMaxSize()) {
            if (modern && twoPane && FullPage.roomy(cfg.screenWidthDp.toFloat())) CoverBand(covers.ifEmpty { listOfNotNull(art) }, FullPage.bandHeight(cfg.screenHeightDp.toFloat()).dp, songsOver = true) { 0 }
            Column(Modifier.fillMaxSize()) {
                TopBar(if (modern) "" else title, nav, showBack = true)
                val head: @Composable () -> Unit = {
                    DetailHeader(art, title, by, count, plays, nav, null, "Playlist", null, since = entrance)
                    if (modern) KitTxt(by, KitStyle.SMALL, ipod = 13f, color = LocalScheme.current.onBgDim, maxLines = 2)
                    save()
                }
                if (empty && list == null && !failed) ShapeRows("Loading the playlist", Modifier.weight(1f).padding(horizontal = 16.dp, vertical = 20.dp))
                else if (empty) Box(Modifier.weight(1f).fillMaxWidth()) {
                    EmptyState(if (list != null) "None of these songs could be found." else if (online) "This link doesn't lead to anything." else "Can't reach FLACie Web to read that link. It's read as soon as you're back online.")
                } else if (twoPane) Row(Modifier.fillMaxSize()) {
                    Column(Modifier.width(DetailFit.sideWidth(cfg.screenWidthDp.toFloat(), FullPage.big(cfg.screenWidthDp.toFloat(), cfg.screenHeightDp.toFloat())).dp).fillMaxHeight()
                        .verticalScroll(rememberScrollState()).padding(16.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) { head() }
                    SongList(songs.here, nav, snap, showArt = true, missing = songs.rest)
                } else SongList(songs.here, nav, snap, showArt = true, missing = songs.rest, header = { Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) { head() } })
            }
        }
    }
    }
}
