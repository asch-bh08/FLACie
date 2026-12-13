package com.ipodemu.player

import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.ipodemu.library.FlacieWebClient
import com.ipodemu.library.LiveRadio
import com.ipodemu.library.RadioStations
import com.ipodemu.library.TapToEar
import com.ipodemu.library.Track
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.withContext

/** A steady colour per name, the web's Radio.Hue: the same station always gets the same cover. */
internal fun radioHue(s: String): Float { var h = 0; for (c in s.lowercase()) h = (h * 31 + c.code) % 360; return h.toFloat() }

/** A station's cover (the canvas's page 3): a soft glow of one colour, a RADIO tag, the name big at the bottom. */
@Composable
internal fun RadioCover(name: String, modifier: Modifier = Modifier, big: Boolean = false) {
    val h = radioHue(name)
    Box(modifier.aspectRatio(1f).clip(RoundedCornerShape(16.dp)).background(Brush.radialGradient(
        0f to Color.hsl(h, .85f, .62f), .38f to Color.hsl(h, .70f, .34f), .82f to Color.hsl(h, .40f, .09f), radius = if (big) 700f else 420f,
        center = androidx.compose.ui.geometry.Offset(if (big) 200f else 120f, if (big) 170f else 100f)))) {
        Box(Modifier.padding(10.dp).clip(RoundedCornerShape(6.dp)).background(Color(0x5C000000)).padding(horizontal = 7.dp, vertical = 3.dp)) {
            MonoLabel("RADIO", size = 10f, color = Color.White)
        }
        RText(name, Modifier.align(Alignment.BottomStart).padding(12.dp), color = Color.White, size = if (big) 28f else 18f, weight = FontWeight.ExtraBold, maxLines = 3)
    }
}

/** The stations offered: the library's most common genres and artists first, then a few themes for anyone (the web's Radio.razor Seeds). */
internal fun radioSeeds(songs: List<Track>): List<Triple<String, String, String>> = buildList {
    songs.filter { it.genre.isNotEmpty() }.groupBy { it.genre.lowercase() }.entries.sortedByDescending { it.value.size }.take(3)
        .forEach { (_, g) -> val n = g[0].genre; add(Triple(n, cap(n) + " Radio", "From your $n and more like it")) }
    songs.filter { it.artist.isNotEmpty() }.groupBy { it.artist.lowercase() }.entries.sortedByDescending { it.value.size }.take(3)
        .forEach { (_, g) -> val n = g[0].artist; add(Triple(n, "$n Radio", "$n and artists like them")) }
    for ((q, why) in listOf("GTA 6" to "The game's stations, as fans list them", "Film soundtracks" to "Big film scores and songs", "Workout" to "Fast songs for the gym", "Chill" to "Slow and easy"))
        if (none { it.first.equals(q, true) }) add(Triple(q, "$q Radio", why))
}
private fun cap(s: String) = s.split(' ').filter { it.isNotEmpty() }.joinToString(" ") { it.replaceFirstChar(Char::uppercase) }

private val countries = listOf("" to "Everywhere", "GB" to "United Kingdom", "US" to "United States", "IE" to "Ireland", "CA" to "Canada", "AU" to "Australia",
    "FR" to "France", "DE" to "Germany", "ES" to "Spain", "IT" to "Italy", "NL" to "Netherlands", "JP" to "Japan", "BR" to "Brazil", "IN" to "India", "JM" to "Jamaica", "NG" to "Nigeria")

/** Radio (owner, 12 Dec, queue 0s), the web's /radio: themed stations and real live stations, near you first, with filters. A full page. */
@Composable
fun RadioScreen(nav: PlayerNav, snap: PlayerSnap) {
    val app = LocalApp.current
    val sc = LocalScheme.current
    val seeds = remember(app.library.tracks.size) { radioSeeds(app.library.tracks) }
    var make by remember { mutableStateOf("") }
    var country by remember { mutableStateOf(java.util.Locale.getDefault().country.uppercase()) }
    var tag by remember { mutableStateOf("") }
    var find by remember { mutableStateOf("") }
    var live by remember { mutableStateOf<List<LiveRadio.Station>?>(null) }
    var failed by remember { mutableStateOf(false) }
    var shown by remember { mutableIntStateOf(30) }
    LaunchedEffect(country, tag, find) {
        live = null; failed = false; shown = 30
        if (find.isNotEmpty()) delay(400)
        live = try { withContext(Dispatchers.IO) { LiveRadio.fetch(country, tag, find.trim()) } } catch (_: Exception) { failed = true; emptyList() }
    }
    FramePage(nav, "Radio") {
        LazyColumn(Modifier.fillMaxSize(), contentPadding = androidx.compose.foundation.layout.PaddingValues(start = 16.dp, end = 16.dp, top = 8.dp, bottom = 140.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)) {
            item("make") {
                Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(KitTokens.glassFill).border(1.dp, KitTokens.glassRim, RoundedCornerShape(14.dp))
                    .padding(horizontal = 14.dp, vertical = 12.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    GlyphIcon(Glyph.SEARCH, Modifier.size(18.dp), sc.onBgDim)
                    Box(Modifier.weight(1f)) {
                        if (make.isEmpty()) RText("Make a station: a game, a film, a genre, an artist", color = sc.onBgDim, size = 15f, maxLines = 2)
                        BasicTextField(make, { make = it }, Modifier.fillMaxWidth().semantics { contentDescription = "Make a station" }, singleLine = true,
                            textStyle = TextStyle(color = sc.onBg, fontSize = 16.sp), cursorBrush = SolidColor(sc.accent),
                            keyboardOptions = KeyboardOptions(imeAction = ImeAction.Go), keyboardActions = KeyboardActions(onGo = { if (make.isNotBlank()) nav.push(Screen.RadioStation(make.trim())) }))
                    }
                    if (make.isNotBlank()) SmallButton("Make", { nav.push(Screen.RadioStation(make.trim())) })
                }
            }
            item("st-h") { Column { KitTxt("Stations", KitStyle.SECTION, ipod = 20f, weight = FontWeight.Bold); KitTxt("Endless mixes built from every big playlist for it, plus your library. Every song once.", KitStyle.SMALL, ipod = 13f, color = sc.onBgDim, maxLines = 3) } }
            // two to a row, as the web's phone width
            items(seeds.chunked(2), key = { "seeds-" + it[0].first }) { pair ->
                Row(horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                    for ((q, name, why) in pair) {
                        var pressed by remember { mutableStateOf(false) }
                        val sc2 by animateFloatAsState(if (pressed) .94f else 1f, spring(dampingRatio = Spring.DampingRatioMediumBouncy), label = "tile")
                        Column(Modifier.weight(1f).graphicsLayer { scaleX = sc2; scaleY = sc2 }.clip(RoundedCornerShape(16.dp))
                            .semantics { contentDescription = name }.clickable { pressed = true; nav.push(Screen.RadioStation(q)) }, verticalArrangement = Arrangement.spacedBy(4.dp)) {
                            RadioCover(name, Modifier.fillMaxWidth())
                            KitTxt(name, KitStyle.BODY, ipod = 14f, weight = FontWeight.Bold, maxLines = 2)
                            KitTxt(why, KitStyle.SMALL, ipod = 12f, color = sc.onBgDim, maxLines = 2)
                        }
                    }
                    if (pair.size == 1) Box(Modifier.weight(1f))
                }
            }
            item("live-h") { Column(Modifier.padding(top = 12.dp)) { KitTxt("Live radio", KitStyle.SECTION, ipod = 20f, weight = FontWeight.Bold); KitTxt("Real stations, on air now" + if (country.isNotEmpty()) ", near you first." else ".", KitStyle.SMALL, ipod = 13f, color = sc.onBgDim, maxLines = 2) } }
            item("country") {
                Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    val list = if (countries.any { it.first == country }) countries else listOf(country to country) + countries
                    for ((code, cname) in list) DesignChip(cname, code == country, { country = code })
                }
            }
            item("genres") {
                Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    DesignChip("All", tag.isEmpty(), { tag = "" })
                    for (g in LiveRadio.genres) DesignChip(cap(g), tag == g, { tag = g })
                }
            }
            item("find") {
                Box(Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(KitTokens.glassFill).border(1.dp, KitTokens.glassRim, RoundedCornerShape(12.dp)).padding(12.dp)) {
                    if (find.isEmpty()) RText("Find a station", color = sc.onBgDim, size = 15f)
                    BasicTextField(find, { find = it }, Modifier.fillMaxWidth().semantics { contentDescription = "Find a station" }, singleLine = true,
                        textStyle = TextStyle(color = sc.onBg, fontSize = 16.sp), cursorBrush = SolidColor(sc.accent))
                }
            }
            val l = live
            if (l == null) item("busy") { KitTxt("Finding stations…", KitStyle.SMALL, ipod = 13f, color = sc.onBgDim) }
            else if (l.isEmpty()) item("none") { KitTxt(if (failed) "The station list didn't answer. Check the connection and try again." else "No stations found" + (if (tag.isNotEmpty()) " for ${cap(tag)}" else "") + if (country.isNotEmpty()) " here. Try Everywhere." else ".", KitStyle.BODY, ipod = 15f, color = sc.onBgDim, maxLines = 3) }
            else {
                items(l.take(shown), key = { "live-" + it.id }) { st ->
                    val t = remember(st.id) { LiveRadio.asTrack(st) }
                    val on = snap.track?.path == t.path
                    Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(if (on) sc.accent.copy(alpha = .16f) else Color.Transparent)
                        .semantics { contentDescription = "Play ${st.name}" }.clickable { app.player.play(listOf(t), 0, context = "Live radio") }.padding(horizontal = 8.dp, vertical = 8.dp),
                        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        Box(Modifier.size(46.dp).clip(RoundedCornerShape(12.dp)).background(Brush.radialGradient(listOf(Color.hsl(radioHue(st.name), .8f, .58f), Color.hsl(radioHue(st.name), .55f, .22f)))),
                            contentAlignment = Alignment.Center) { RText(st.name.firstOrNull { it.isLetterOrDigit() }?.uppercase() ?: "", color = Color.White, size = 18f, weight = FontWeight.ExtraBold) }
                        Column(Modifier.weight(1f)) {
                            KitTxt(st.name, KitStyle.BODY, ipod = 15f, weight = FontWeight.SemiBold, maxLines = 2)
                            KitTxt(listOf(st.country, st.tags.take(3).joinToString(", "), st.quality).filter { it.isNotEmpty() }.joinToString(" · "), KitStyle.SMALL, ipod = 12f, color = sc.onBgDim, maxLines = 2)
                        }
                        if (on) MonoLabel("ON AIR", size = 11f, color = sc.accent) else GlyphIcon(Glyph.PLAY, Modifier.size(20.dp), sc.onBgDim)
                    }
                }
                if (l.size > shown) item("more") { SmallButton("Show more stations", { shown += 30 }) }
            }
        }
    }
}

/** One themed station, the web's /radio/station/{search} (canvas page 3): cover, Play, Save as playlist, Only songs I have, Coming up. */
@Composable
fun RadioStationScreen(screen: Screen.RadioStation, nav: PlayerNav, snap: PlayerSnap) {
    val app = LocalApp.current
    val sc = LocalScheme.current
    val web = remember { FlacieWebClient(app.prefs) }
    var stations by remember(screen.query) { mutableStateOf<List<RadioStations.Station>?>(null) }
    var pick by remember(screen.query) { mutableIntStateOf(0) }
    LaunchedEffect(screen.query) {
        val fromServer = if (web.available) try { withContext(Dispatchers.IO) { web.radioStations(screen.query) } } catch (_: Exception) { emptyList() } else emptyList()
        stations = fromServer.ifEmpty { listOfNotNull(RadioStations.fromLibrary(screen.query, app.library.tracks)) }
    }
    val st = stations?.getOrNull(pick)
    FramePage(nav, st?.name ?: "Radio") {
        val list = stations
        if (list == null) { Box(Modifier.fillMaxSize().padding(24.dp)) { KitTxt("Making the station…", KitStyle.BODY, ipod = 15f, color = sc.onBgDim) }; return@FramePage }
        if (st == null) { Box(Modifier.fillMaxSize().padding(24.dp)) { KitTxt("No station for “${screen.query}” yet. Nothing in your library matches it and no playlists were found for it.", KitStyle.BODY, ipod = 15f, color = sc.onBgDim, maxLines = 4) }; return@FramePage }
        fun queue(onlyMine: Boolean): List<Track> = st.songs.mapNotNull { s ->
            app.library.findSong(s.title, s.artist) ?: if (onlyMine || !web.available) null else TapToEar.track(app.prefs.flacieWebUrl, s.artist, s.title, "", s.durationMs)
        }
        val have = remember(st.id) { st.songs.count { app.library.findSong(it.title, it.artist) != null } }
        val playing = snap.playing && app.player.contextName == st.name
        LazyColumn(Modifier.fillMaxSize(), contentPadding = androidx.compose.foundation.layout.PaddingValues(start = 16.dp, end = 16.dp, top = 8.dp, bottom = 140.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)) {
            item("head") {
                var shownIn by remember { mutableStateOf(false) }
                LaunchedEffect(Unit) { shownIn = true }
                val s by animateFloatAsState(if (shownIn) 1f else .82f, spring(dampingRatio = Spring.DampingRatioMediumBouncy, stiffness = Spring.StiffnessLow), label = "cover")
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    RadioCover(st.name, Modifier.width(220.dp).graphicsLayer { scaleX = s; scaleY = s; rotationZ = (1f - s) * -20f }, big = true)
                    MonoLabel("RADIO STATION · NEVER ENDS", size = 11f, color = sc.onBgDim)
                    SerifTitle(st.name, maxLines = 3)
                    KitTxt((if (st.lists > 0) "From ${st.lists} playlists" else "From your library") + ", ${st.songs.size} songs. Every song once.", KitStyle.SMALL, ipod = 13f, color = sc.onBgDim, maxLines = 4)
                    Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        SmallButton(if (playing) "Playing" else "Play", { queue(false).takeIf { it.isNotEmpty() }?.let { app.player.play(it, 0, context = st.name) } }, selected = true, icon = if (playing) Glyph.WAVE else Glyph.PLAY)
                        if (have > 0) SmallButton("Only songs I have", { queue(true).takeIf { it.isNotEmpty() }?.let { app.player.play(it, 0, context = st.name) } }, icon = Glyph.CHECK)
                    }
                    if (list.size > 1) Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        list.forEachIndexed { i, o -> DesignChip(o.name, i == pick, { pick = i }) }
                    }
                    MonoLabel("COMING UP", size = 11f, color = sc.onBgDim, modifier = Modifier.padding(top = 8.dp))
                }
            }
            items(st.songs.take(40), key = { "s-" + it.title + "|" + it.artist }) { s ->
                val mine = remember(s) { app.library.findSong(s.title, s.artist) }
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    if (mine != null) ArtImage(mine.artKey, Modifier.size(44.dp), thumb = true, corner = 8.dp)
                    else Box(Modifier.size(44.dp).clip(RoundedCornerShape(8.dp)).background(Brush.radialGradient(listOf(Color.hsl(radioHue(s.artist), .8f, .58f), Color.hsl(radioHue(s.artist), .55f, .22f)))))
                    Column(Modifier.weight(1f)) {
                        KitTxt(s.title, KitStyle.BODY, ipod = 15f, weight = FontWeight.SemiBold, maxLines = 2)
                        KitTxt(s.artist, KitStyle.SMALL, ipod = 12f, color = sc.onBgDim, maxLines = 2)
                    }
                    // the library mark of every row (0r): a round tick in the format's colour; a streamed song has none
                    if (mine != null) libraryMarkColour(mine)?.let { c -> Box(Modifier.size(16.dp).clip(androidx.compose.foundation.shape.CircleShape).background(c).semantics { contentDescription = "In your library" }, contentAlignment = Alignment.Center) { GlyphIcon(Glyph.CHECK, Modifier.size(10.dp), Color(0xFF0F1014)) } }
                }
            }
        }
    }
}

@Composable
private fun RText(text: String, modifier: Modifier = Modifier, color: Color, size: Float, weight: FontWeight = FontWeight.Normal, maxLines: Int = 1) =
    androidx.compose.foundation.text.BasicText(text, modifier, style = TextStyle(color = color, fontSize = size.sp, fontWeight = weight), maxLines = maxLines)
