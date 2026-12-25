package com.ipodemu.player

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import com.ipodemu.App
import com.ipodemu.library.FlacieWebClient
import com.ipodemu.library.LiveRadio
import com.ipodemu.library.RadioStations
import com.ipodemu.library.Track
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/**
 * The line above a shelf (3u2, pick A, 22 Dec; the web's ShelfHead): the title opens the whole list (a small arrow says so), one round Play at
 * the end. [onOpen] null: nothing more to see. [onPlay] null: nothing to play. [playing]: what this shelf's Play started is on, so it pauses.
 */
@Composable
fun ShelfLine(title: String, sub: String = "", playing: Boolean = false, onOpen: (() -> Unit)? = null, onPlay: (() -> Unit)? = null) {
    val sc = LocalScheme.current
    Row(Modifier.fillMaxWidth().padding(start = if (onOpen == null) 12.dp else 2.dp, end = 12.dp, top = 18.dp, bottom = 6.dp), horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
        val open = if (onOpen == null) Modifier else Modifier.clip(androidx.compose.foundation.shape.RoundedCornerShape(12.dp)).clickable(onClickLabel = "See all", role = Role.Button, onClick = onOpen)
            .padding(start = 10.dp)   // (its round corner cut the foot of the lower line's first letter, 24 Dec)
        Column(Modifier.weight(1f).then(open).heightIn(min = 48.dp).semantics(mergeDescendants = true) { }, verticalArrangement = Arrangement.Center) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                Section(title, Modifier.weight(1f, fill = false))
                if (onOpen != null) GlyphIcon(Glyph.CHEVRON, Modifier.size(20.dp).offset(y = 2.dp), sc.onBgDim)
            }
            if (sub.isNotBlank()) KitTxt(sub, KitStyle.SMALL, ipod = 13f, color = sc.onBgDim, maxLines = 2)
        }
        if (onPlay != null) Box(Modifier.djMakesWay().lively(sparks = true).size(48.dp).clip(CircleShape).background(if (playing) sc.accent else sc.onBg.copy(alpha = .08f))
            .clickable(role = Role.Button, onClick = rememberTick()(onPlay)).semantics { contentDescription = (if (playing) "Pause " else "Play ") + title }, contentAlignment = Alignment.Center) {
            GlyphIcon(if (playing) Glyph.PAUSE else Glyph.PLAY, Modifier.size(20.dp), if (playing) sc.accent.readableInk() else sc.onBg)
        }
    }
}

/** A shelf's Play: the whole row, one after another; pressed again while the row is what is on, it pauses or goes on. */
internal fun playWholeShelf(app: App, title: String, songs: List<Track>) {
    if (app.player.contextName == title && app.player.hasQueue) { app.player.toggle(); return }
    val list = songs.filterNot { com.ipodemu.library.HomeShelves.isNew(it) }.distinctBy { it.path }
    if (list.isNotEmpty()) app.player.play(list, 0, null, title, from = "home")
}

/** Songs by the artists of "Artists on repeat", mixed. */
internal fun repeatSongs(app: App, artists: List<String>): List<Track> =
    app.library.songs().filter { t -> artists.any { t.artist.contains(it, ignoreCase = true) } }.shuffled().take(100)

/** What the Radio shelf's Play starts: your live stations when you have any, else the row's first station with songs. Its name and what plays. */
internal suspend fun radioShelf(app: App, mine: List<LiveRadio.Station>, seeds: List<String>): Pair<String, List<Track>>? {
    val web = FlacieWebClient(app.prefs).available
    if (mine.isNotEmpty()) return "DAB radio" to mine.map { LiveRadio.asTrack(it, if (web) app.prefs.flacieWebUrl else "") }
    val cache = radioCache(app)
    return withContext(Dispatchers.Default) {
        seeds.firstNotNullOfOrNull { q ->
            val st = (cache.peek(q) ?: cache.get(q))?.stations?.firstOrNull() ?: RadioStations.fromLibrary(q, app.library.tracks) ?: return@firstNotNullOfOrNull null
            val songs = st.songs.mapNotNull { s -> app.library.findSong(s.title, s.artist) ?: if (web) com.ipodemu.library.TapToEar.track(app.prefs.flacieWebUrl, s.artist, s.title, "", s.durationMs) else null }
            if (songs.isEmpty()) null else st.name to songs
        }
    }
}
