package com.ipodemu.player

import kotlinx.coroutines.launch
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
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.offset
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
import com.ipodemu.library.RadioArt
import com.ipodemu.library.RadioStationCache
import com.ipodemu.library.RadioStations
import com.ipodemu.library.TapToEar
import com.ipodemu.library.Track
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.withContext

/** A steady colour per name, the web's Radio.Hue: the same station always gets the same cover. */
internal fun radioHue(s: String): Float { var h = 0; for (c in s.lowercase()) h = (h * 31 + c.code) % 360; return h.toFloat() }

/** The name's size on a radio cover with [room] dp for it: [usual], or smaller when its [longest] word would not stand on one line; never under 11. */
internal fun radioNameSp(longest: Int, room: Float, usual: Float, fontScale: Float): Float = (room / (longest.coerceAtLeast(1) * .62f * fontScale)).coerceIn(11f, usual)

/**
 * A station's cover (the canvas's page 3): a 2x2 of its songs' real covers (owner, 13 Dec: "…"), one cover when
 * fewer are known, else a glow with the radio mark; the MIX tag (3w4: DAB radio is the real stations), the name big at the bottom.
 */
@Composable
internal fun RadioCover(name: String, modifier: Modifier = Modifier, big: Boolean = false, covers: List<String> = emptyList(), label: String = "MIX") {
    val h = radioHue(name)
    Box(modifier.aspectRatio(1f).clip(RoundedCornerShape(16.dp))) {
        when {
            covers.size >= 4 -> Column(Modifier.fillMaxSize()) {
                for (r in 0..1) Row(Modifier.fillMaxWidth().weight(1f)) {
                    for (c in 0..1) ArtImage(covers[r * 2 + c], Modifier.weight(1f).fillMaxHeight(), thumb = true, corner = 0.dp)
                }
            }
            covers.isNotEmpty() -> ArtImage(covers[0], Modifier.fillMaxSize(), thumb = !big, corner = 0.dp)
            else -> {
                // no songs known yet (or Live radio): a glow and the radio mark, never a plain fill
                Box(Modifier.fillMaxSize().background(Brush.radialGradient(
                    0f to Color.hsl(h, .85f, .62f), .38f to Color.hsl(h, .70f, .34f), .82f to Color.hsl(h, .40f, .09f), radius = if (big) 700f else 420f,
                    center = androidx.compose.ui.geometry.Offset(if (big) 200f else 120f, if (big) 170f else 100f))))
                GlyphIcon(Glyph.RADIO, Modifier.align(Alignment.Center).offset(y = (-14).dp).fillMaxSize(.3f), Color.White.copy(alpha = .82f))
            }
        }
        // the name stays readable over any cover
        if (covers.isNotEmpty()) Box(Modifier.fillMaxSize().background(Brush.verticalGradient(0f to Color(0x33000000), .4f to Color.Transparent, 1f to Color(0xD9000000))))
        Box(Modifier.padding(10.dp).clip(RoundedCornerShape(6.dp)).background(Color(0x5C000000)).padding(horizontal = 7.dp, vertical = 3.dp)) {
            MonoLabel(label, size = 11f, color = Color.White)
        }
        // no word is broken over two lines ("soundtrac ks" with big letters): then the name is as big as its longest word still stands on one (26 Dec)
        val longest = remember(name) { name.split(' ').maxOf { it.length } }; val usual = if (big) 28f else 18f
        val scale = androidx.compose.ui.platform.LocalDensity.current.fontScale
        if (longest * usual * scale < if (big) 280f else 126f) RText(name, Modifier.align(Alignment.BottomStart).padding(12.dp), color = Color.White, size = usual, weight = FontWeight.ExtraBold, maxLines = 3)
        else androidx.compose.foundation.layout.BoxWithConstraints(Modifier.matchParentSize().padding(12.dp), contentAlignment = Alignment.BottomStart) {
            RText(name, color = Color.White, size = radioNameSp(longest, maxWidth.value, usual, scale), weight = FontWeight.ExtraBold, maxLines = 3)
        }
    }
}

@Volatile private var stationCache: RadioStationCache? = null

/** The phone's copy of each station's last answer (owner, 13 Dec: stations open at once). */
internal fun radioCache(app: com.ipodemu.App): RadioStationCache =
    stationCache ?: synchronized(RadioStationCache::class) { stationCache ?: RadioStationCache(java.io.File(app.cacheDir, "radio")).also { stationCache = it } }

/** A station's songs as cover keys for [RadioCover]: the library's own cover where it has the song, else the catalog's. */
internal fun stationCovers(app: com.ipodemu.App, songs: List<RadioStations.Song>): List<String> =
    RadioArt.collage(RadioArt.songCovers(songs) { app.library.findSong(it.title, it.artist) })

/** A tile's covers before its station is opened: the station kept on the phone, else the library's own songs for that search (owner, 13 Dec). */
@Composable
internal fun rememberStationCovers(query: String): List<String> {
    val app = LocalApp.current
    var covers by remember(query) { mutableStateOf(radioCache(app).peek(query)?.stations?.firstOrNull()?.let { stationCovers(app, it.songs) } ?: emptyList()) }
    LaunchedEffect(query, app.library.tracks.size) {
        val found = withContext(Dispatchers.IO) {
            val songs = radioCache(app).get(query)?.stations?.firstOrNull()?.songs ?: RadioStations.fromLibrary(query, app.library.tracks, take = 40)?.songs.orEmpty()
            stationCovers(app, songs)
        }
        if (found.isNotEmpty()) covers = found
    }
    return covers
}

/** The stations offered: the library's most common genres and artists first, then a few themes for anyone (the web's Radio.razor Seeds). */
internal fun radioSeeds(songs: List<Track>): List<Triple<String, String, String>> = buildList {
    songs.filter { it.genre.isNotEmpty() }.groupBy { it.genre.lowercase() }.entries.sortedByDescending { it.value.size }.take(3)
        .forEach { (_, g) -> val n = g[0].genre; add(Triple(n, cap(n) + " Radio", "From your $n and more like it")) }
    songs.filter { it.artist.isNotEmpty() && !it.artist.contains("various", ignoreCase = true) }.groupBy { it.artist.lowercase() }.entries.sortedByDescending { it.value.size }.take(3)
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
    val ask = remember { nav.radioAsk.also { nav.radioAsk = null } }
    val sc = LocalScheme.current
    val seeds = remember(app.library.tracks.size) { radioSeeds(app.library.tracks) }
    var country by remember { mutableStateOf(java.util.Locale.getDefault().country.uppercase()) }
    var tag by remember { mutableStateOf("") }
    var find by remember { mutableStateOf("") }
    var live by remember { mutableStateOf<List<LiveRadio.Station>?>(null) }
    var failed by remember { mutableStateOf(false) }
    var shown by remember { mutableIntStateOf(30) }
    val web = remember { FlacieWebClient(app.prefs) }
    LaunchedEffect(country, tag, find) {
        live = null; failed = false; shown = 30
        if (find.isNotEmpty()) delay(400)
        // through the server when there is one: it then knows the stations and plays them for the phone, and says the song on air (owner, 13 Dec);
        // the directory itself when there isn't (or the server didn't answer)
        val found = try { withContext(Dispatchers.IO) { if (web.available) web.radioLive(country, tag, find.trim()).takeIf { it.isNotEmpty() } else null } } catch (_: Exception) { null }
        live = found ?: loading { LiveRadio.fetch(country, tag, find.trim()) }.getOrElse { failed = true; emptyList() }
        live?.let(LiveRadio::remember)
    }
    // local radio for a region (owner, 13 Dec: "…"): picked, or found from the phone's rough area
    val radioPrefs = remember { app.getSharedPreferences("radio", 0) }
    var regions by remember { mutableStateOf<List<String>>(emptyList()) }
    var region by remember { mutableStateOf(radioPrefs.getString("region", "") ?: "") }
    var local by remember { mutableStateOf<List<LiveRadio.Station>?>(null) }
    var locating by remember { mutableStateOf(false) }
    LaunchedEffect(country) { regions = if (web.available) try { withContext(Dispatchers.IO) { web.radioRegions(country).first } } catch (_: Exception) { emptyList() } else emptyList() }
    LaunchedEffect(country, region) {
        local = null
        if (region.isNotEmpty() && web.available) local = try { withContext(Dispatchers.IO) { web.radioLocal(country, region) } } catch (_: Exception) { emptyList() }
        local?.let(LiveRadio::remember)
    }
    val scope = androidx.compose.runtime.rememberCoroutineScope()
    fun pickRegion(r: String) { region = r; radioPrefs.edit().putString("region", r).apply() }
    fun findArea() {
        locating = true
        scope.launch {
            val lm = app.getSystemService(android.content.Context.LOCATION_SERVICE) as android.location.LocationManager
            val at = try { lm.getLastKnownLocation(android.location.LocationManager.NETWORK_PROVIDER) ?: lm.getLastKnownLocation(android.location.LocationManager.PASSIVE_PROVIDER) } catch (_: SecurityException) { null }
            val near = at?.let { l -> try { withContext(Dispatchers.IO) { web.radioRegions(country, l.latitude, l.longitude).second } } catch (_: Exception) { null } }
            if (near != null) pickRegion(near) else app.ui.say("Couldn't tell your area. Pick it from the list.")
            locating = false
        }
    }
    val askWhere = androidx.activity.compose.rememberLauncherForActivityResult(androidx.activity.result.contract.ActivityResultContracts.RequestPermission()) { ok ->
        if (ok) findArea() else app.ui.say("Pick your area from the list")
    }
    // Your stations: the phone's copy at once, the server's behind it
    LaunchedEffect(Unit) { SavedStations.load(app) }
    // the stations you go back to most (owner, 14 Dec: "…"), from the server
    LaunchedEffect(Unit) { FrequentStations.load(app) }
    val frequent = FrequentStations.list
    val own = rememberStations()
    // a station plays like a radio: the list it is in becomes the queue, so Next and Previous change station (owner, 13 Dec)
    fun playStation(list: List<LiveRadio.Station>, st: LiveRadio.Station) {
        val url = if (web.available) app.prefs.flacieWebUrl else ""
        val tracks = list.map { LiveRadio.asTrack(it, url) }
        app.player.play(tracks, list.indexOfFirst { it.id == st.id }.coerceAtLeast(0), context = "DAB radio")
    }
    // the country's most listened stations, kept apart from Browse all so a genre picked there doesn't change them
    var popular by remember { mutableStateOf<List<LiveRadio.Station>?>(null) }
    // the station lists step up as the web's: Show more, Show even more, Show all N (owner, 14 Dec: "…")
    var popShown by remember(popular) { mutableStateOf(14) }
    var locShown by remember(local) { mutableStateOf(12) }
    var listsAgain by remember { mutableStateOf(0) }
    LaunchedEffect(country, listsAgain) {
        popular = null
        val found = try { withContext(Dispatchers.IO) { if (web.available) web.radioLive(country, "", "").takeIf { it.isNotEmpty() } else null } } catch (_: Exception) { null }
        popular = found ?: try { withContext(Dispatchers.IO) { LiveRadio.fetch(country, "", "") } } catch (_: Exception) { emptyList() }
        popular?.let(LiveRadio::remember)
    }
    // the stations on the dial: yours, the ones you play most, local ones, then the popular ones, and one found further down that plays
    val places = remember { HashMap<String, Int>() }
    val dial = remember(SavedStations.list, frequent, local, popular, snap.track?.path) {
        val l = SavedStations.list + frequent + local.orEmpty().take(12) + popular.orEmpty().take(40) + listOfNotNull(app.player.current?.takeIf(LiveRadio::isLive)?.let(LiveRadio::stationOf))
        if (l.isEmpty() && popular == null) null else Dial.keepPlaces(l, places)
    }
    // two big cards to a row, as the web's phone width
    fun androidx.compose.foundation.lazy.LazyListScope.cards(key: String, list: List<LiveRadio.Station>, from: List<LiveRadio.Station>) =
        items(list.distinctBy { it.id }.chunked(2), key = { key + it.first().id }) { pair ->
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                for (st in pair) PopularStationCard(st, snap, Modifier.weight(1f)) { playStation(from, st) }
                if (pair.size == 1) Box(Modifier.weight(1f))
            }
        }
    fun androidx.compose.foundation.lazy.LazyListScope.head(key: String, title: String, sub: String? = null) =
        item(key) { Column(Modifier.padding(top = 12.dp)) { Section(title, maxLines = 2); if (sub != null) KitTxt(sub, KitStyle.SMALL, ipod = 13f, color = sc.onBgDim, maxLines = 3) } }
    // Radio reworked (queue 1c9, night of 13-14 Dec; the web's /radio the same): one box finds a live station or makes a mix; then your stations,
    // local radio, popular near you, mixes for you, and everything else under Browse all. Every earlier control is kept.
    androidx.compose.runtime.DisposableEffect(Unit) { onDispose { nav.glowHue = null } }
    FramePage(nav, "Radio") {
        LazyColumn(Modifier.fillMaxSize(), contentPadding = androidx.compose.foundation.layout.PaddingValues(start = 16.dp, end = 16.dp, top = 8.dp, bottom = 140.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)) {
            item("find") {
                Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(KitTokens.glassFill).border(1.dp, KitTokens.glassRim, RoundedCornerShape(14.dp))
                    .padding(horizontal = 14.dp, vertical = 12.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    GlyphIcon(Glyph.SEARCH, Modifier.size(18.dp), sc.onBgDim)
                    Box(Modifier.weight(1f)) {
                        if (find.isEmpty()) RText("Find a station or make a mix", color = sc.onBgDim, size = 15f, maxLines = 2)
                        BasicTextField(find, { find = it }, Modifier.fillMaxWidth().semantics { contentDescription = "Find a station or make a mix" }, singleLine = true,
                            textStyle = TextStyle(fontFamily = LocalStyle.current.font, color = sc.onBg, fontSize = 16.sp), cursorBrush = SolidColor(sc.accent),
                            keyboardOptions = KeyboardOptions(imeAction = ImeAction.Go), keyboardActions = KeyboardActions(onGo = {
                                val l = live
                                if (l != null && l.isNotEmpty()) playStation(l, l[0]) else if (find.isNotBlank()) nav.push(Screen.RadioStation(find.trim()))
                            }))
                    }
                }
            }
            val l = live
            if (find.isNotBlank()) {
                // while searching, only the results: the live stations called that, then a mix made from it (owner, 13 Dec: "…")
                head("found-h", "Stations for “${find.trim()}”")
                if (l == null) item("busy") { ShapeRows("Finding stations", rows = 6) }
                else if (l.isEmpty()) item("none") { KitTxt(if (failed) "The station list didn't answer. Check the connection and try again." else "No DAB stations called “${find.trim()}”" + if (country.isNotEmpty()) " here. Try Everywhere." else ".", KitStyle.BODY, ipod = 15f, color = sc.onBgDim, maxLines = 3) }
                else cards("found-", l.take(shown), l)
                head("make-h", "Make a mix")
                item("make") {
                    val q = find.trim()
                    Row(Modifier.lively().fillMaxWidth().clickable { nav.push(Screen.RadioStation(q)) }.semantics { contentDescription = "$q Radio" }, horizontalArrangement = Arrangement.spacedBy(14.dp), verticalAlignment = Alignment.CenterVertically) {
                        RadioCover("$q Radio", Modifier.size(96.dp), covers = rememberStationCovers(q))
                        Column(Modifier.weight(1f)) {
                            KitTxt("$q Radio", KitStyle.BODY, ipod = 15f, weight = FontWeight.Bold, maxLines = 2)
                            KitTxt("An endless mix of “$q”, every song once", KitStyle.SMALL, ipod = 12f, color = sc.onBgDim, maxLines = 2)
                        }
                    }
                }
                return@LazyColumn
            }
            // the tuner (4i4, 24 Dec): pick a kind, turn the dial, and the station under the needle plays. Everything the page had stands under it
            item("tune") { RadioTune(dial, own, seeds, places.entries.firstOrNull { it.value == 0 }?.key, snap, onHue = { nav.glowHue = it }, ask = ask) { listsAgain++ } }
            // FLACie's own live stations (owner, 16 Dec, 1v1): the ones people are on first
            if (!own.isNullOrEmpty()) {
                item("own-h") { Row(Modifier.fillMaxWidth().padding(top = 12.dp), verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Section("Live stations", maxLines = 2)
                        KitTxt("Your library, always on. Everyone hears the same second.", KitStyle.SMALL, ipod = 13f, color = sc.onBgDim, maxLines = 3)
                    }
                    SmallButton("See all ${own.size}", { nav.push(Screen.Stations) })
                } }
                item("own") { StationRow(own, nav) }
            }
            val saved = SavedStations.list
            if (saved.isNotEmpty()) {
                head("saved-h", "Your stations", "DAB stations you saved. Next and Previous change between them.")
                cards("saved-", saved, saved)
            }
            if (frequent.isNotEmpty()) {
                head("freq-h", "Frequently played", null)
                cards("freq-", frequent, frequent)
            }
            // local radio for a region (owner, 13 Dec: "…")
            if (regions.isNotEmpty()) {
                head("local-h", "Local radio" + if (region.isNotEmpty()) " · $region" else "", if (region.isEmpty()) "Pick your area, or tap Near me, for the stations where you live." else null)
                item("regions") {
                    Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        DesignChip(if (locating) "Finding…" else "Near me", false, {
                            if (androidx.core.content.ContextCompat.checkSelfPermission(app, android.Manifest.permission.ACCESS_COARSE_LOCATION) == android.content.pm.PackageManager.PERMISSION_GRANTED) findArea()
                            else askWhere.launch(android.Manifest.permission.ACCESS_COARSE_LOCATION)
                        })
                        for (r in regions) DesignChip(r, r == region, { pickRegion(if (r == region) "" else r) })
                    }
                }
                val loc = local
                if (region.isNotEmpty() && loc != null) {
                    if (loc.isEmpty()) item("local-none") { KitTxt("No local stations listed for $region yet.", KitStyle.SMALL, ipod = 13f, color = sc.onBgDim) }
                    else {
                        cards("loc-", loc.take(locShown), loc)
                        com.ipodemu.library.ListSteps.label(locShown, loc.size)?.let { w -> item("loc-more") {
                            Box(Modifier.fillMaxWidth().padding(vertical = 4.dp), contentAlignment = Alignment.Center) { SmallButton(w, { locShown = com.ipodemu.library.ListSteps.next(locShown, loc.size).first }) } } }
                    }
                }
            }
            // (owner, 13 Dec: "…")
            head("pop-h", "Popular" + if (country.isNotEmpty()) " near you" else "", "DAB radio: the real stations, on air now.")
            val pop = popular
            if (pop == null) item("pop-busy") { ShapeRows("Finding stations", rows = 4) }
            else if (pop.isEmpty()) item("pop-none") { Column(verticalArrangement = Arrangement.spacedBy(8.dp)) { KitTxt("The station list didn't answer.", KitStyle.SMALL, ipod = 13f, color = sc.onBgDim); SmallButton("Try again", { listsAgain++ }) } }
            else {
                cards("pop-", pop.take(popShown), pop)
                com.ipodemu.library.ListSteps.label(popShown, pop.size)?.let { w -> item("pop-more") {
                    Box(Modifier.fillMaxWidth().padding(vertical = 4.dp), contentAlignment = Alignment.Center) { SmallButton(w, { popShown = com.ipodemu.library.ListSteps.next(popShown, pop.size).first }) } } }
            }
            head("st-h", "Mixes for you", "Endless mixes built from every big playlist for it, plus your library. Every song once.")
            // two to a row, as the web's phone width
            items(seeds.distinctBy { it.first }.chunked(2), key = { "seeds-" + it[0].first }) { pair ->
                Row(horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                    for ((q, name, why) in pair) {
                        Column(Modifier.weight(1f).lively()
                            .semantics { contentDescription = name }.clickable { nav.push(Screen.RadioStation(q)) }, verticalArrangement = Arrangement.spacedBy(4.dp)) {
                            RadioCover(name, Modifier.fillMaxWidth(), covers = rememberStationCovers(q))
                            KitTxt(name, KitStyle.BODY, ipod = 14f, weight = FontWeight.Bold, maxLines = 2)
                            KitTxt(why, KitStyle.SMALL, ipod = 12f, color = sc.onBgDim, maxLines = 2)
                        }
                    }
                    if (pair.size == 1) Box(Modifier.weight(1f))
                }
            }
            head("live-h", "Browse all", "Every DAB station, by country and kind of music.")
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
            if (l == null) item("busy") { ShapeRows("Finding stations", rows = 6) }
            else if (l.isEmpty()) item("none") { KitTxt(if (failed) "The station list didn't answer. Check the connection and try again." else "No stations found" + (if (tag.isNotEmpty()) " for ${cap(tag)}" else "") + if (country.isNotEmpty()) " here. Try Everywhere." else ".", KitStyle.BODY, ipod = 15f, color = sc.onBgDim, maxLines = 3) }
            else {
                items(l.distinctBy { it.id }.take(shown), key = { "live-" + it.id }) { st -> LiveStationRow(st, snap, { playStation(l, st) }) }
                if (l.size > shown) item("more") { SmallButton("Show more stations", { shown += 30 }) }
            }
        }
    }
}

/** A popular live station as a big square card: its logo large on a glow of its colour, its name and country under it; ON AIR while it plays. */
@Composable
internal fun PopularStationCard(st: LiveRadio.Station, snap: PlayerSnap, modifier: Modifier, onPlay: () -> Unit) {
    val sc = LocalScheme.current
    val on = stationOn(snap.track, snap.breakOn)?.let { LiveRadio.isLive(it) && (LiveRadio.idOf(it.path) == st.id || it.path == st.url) } == true
    Column(modifier.lively().semantics { contentDescription = "Play ${st.name}" }.clickable { onPlay() }, verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Box(Modifier.fillMaxWidth().aspectRatio(1f).clip(RoundedCornerShape(16.dp))
            .background(Brush.radialGradient(listOf(Color.hsl(radioHue(st.name), .7f, .5f), Color.hsl(radioHue(st.name), .5f, .14f)))), contentAlignment = Alignment.Center) {
            RText(st.name.firstOrNull { it.isLetterOrDigit() }?.uppercase() ?: "", color = Color.White.copy(alpha = .6f), size = 48f, weight = FontWeight.ExtraBold)
            if (st.favicon.isNotEmpty()) RemoteArtImage(st.favicon, Modifier.fillMaxWidth(.62f).aspectRatio(1f), corner = 12.dp)
            if (on) Box(Modifier.align(Alignment.TopStart).padding(8.dp)) { LiveTag() }
        }
        KitTxt(st.name, KitStyle.BODY, ipod = 14f, weight = FontWeight.Bold, maxLines = 2)
        KitTxt(listOf(st.country, st.tags.firstOrNull() ?: "").filter { it.isNotEmpty() }.joinToString(" · "), KitStyle.SMALL, ipod = 12f, color = sc.onBgDim, maxLines = 2)
    }
}

/** A live station's row: its mark, name, country, tags and quality; ON AIR while it plays; ☆/★ saves it to Your stations (owner, 13 Dec). */
@Composable
private fun LiveStationRow(st: LiveRadio.Station, snap: PlayerSnap, onPlay: () -> Unit) {
    val sc = LocalScheme.current
    // the station playing, whether it plays through the server or from its own address
    val on = stationOn(snap.track, snap.breakOn)?.let { LiveRadio.isLive(it) && (LiveRadio.idOf(it.path) == st.id || it.path == st.url) } == true
    Row(Modifier.lively().fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(if (on) sc.accent.copy(alpha = .16f) else Color.Transparent)
        .semantics { contentDescription = "Play ${st.name}" }.clickable { onPlay() }.padding(start = 8.dp, top = 4.dp, bottom = 4.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        Box(Modifier.size(46.dp).clip(RoundedCornerShape(12.dp)).background(Brush.radialGradient(listOf(Color.hsl(radioHue(st.name), .8f, .58f), Color.hsl(radioHue(st.name), .55f, .22f)))),
            contentAlignment = Alignment.Center) { RText(st.name.firstOrNull { it.isLetterOrDigit() }?.uppercase() ?: "", color = Color.White, size = 18f, weight = FontWeight.ExtraBold) }
        Column(Modifier.weight(1f)) {
            KitTxt(st.name, KitStyle.BODY, ipod = 15f, weight = FontWeight.SemiBold, maxLines = 2)
            KitTxt(listOf(st.country, st.tags.take(3).joinToString(", "), st.quality).filter { it.isNotEmpty() }.joinToString(" · "), KitStyle.SMALL, ipod = 12f, color = sc.onBgDim, maxLines = 2)
        }
        if (on) MonoLabel("ON AIR", size = 11f, color = sc.accent) else GlyphIcon(Glyph.PLAY, Modifier.size(20.dp), sc.onBgDim)
        StationStar(st, sc.onBgDim)
    }
}

/** Every song of [st] in its order, each once: the library's file, else [other] finds it (one catalog, 4l0); with no connection [other] is null and what is saved plays. */
internal fun radioQueue(st: RadioStations.Station?, other: ((RadioStations.Song) -> Track?)? = null, find: (String, String) -> Track?): List<Track> =
    st?.songs.orEmpty().mapNotNull { find(it.title, it.artist) ?: other?.invoke(it) }.distinctBy { it.path }
/** How a song that is no file here plays: through FLACie Web; null without it or without a connection. */
internal fun otherSongs(app: com.ipodemu.App): ((RadioStations.Song) -> Track?)? =
    if (!FlacieWebClient(app.prefs).available || !app.player.online()) null else { s -> TapToEar.track(app.prefs.flacieWebUrl, s.artist, s.title, "", s.durationMs) }

private var radioAsk: kotlinx.coroutines.Job? = null

/** "Start a radio" plays at once, as on the web (it opened the station's page, 23 Dec, 4d7): the station kept on the phone, else the server's, else one made
 *  from the library, so it also works without a connection. Every song of it plays (4l0). A second tap replaces the first. */
internal fun startRadio(app: com.ipodemu.App, from: String, name: String, playAs: String? = null) {
    app.ui.say("Starting a radio from “$name”…")
    radioAsk?.cancel()
    radioAsk = kotlinx.coroutines.CoroutineScope(Dispatchers.Main.immediate).launch {
        val (st, queue) = withContext(Dispatchers.IO) {
            val cache = radioCache(app); val web = FlacieWebClient(app.prefs); val other = withContext(Dispatchers.Main.immediate) { otherSongs(app) }
            fun songs(s: RadioStations.Station?) = s to radioQueue(s, other) { t, a -> app.library.findSong(t, a) }
            val kept = cache.get(from)
            val fresh = if (kept != null && cache.fresh(kept)) kept.stations
                else (if (web.available) try { web.radioStations(from) } catch (e: kotlinx.coroutines.CancellationException) { throw e } catch (_: Exception) { emptyList() } else emptyList())
                    .also { if (it.isNotEmpty()) cache.put(from, it) }.ifEmpty { kept?.stations.orEmpty() }
            songs(fresh.firstOrNull()).takeIf { it.second.isNotEmpty() } ?: songs(RadioStations.fromLibrary(from, app.library.tracks))
        }
        if (queue.isEmpty()) app.ui.say("No radio for “$name” yet", warn = true)
        else { app.player.play(queue, 0, context = playAs ?: st!!.name); app.ui.say("Radio from “$name”") }
    }
}

/** One themed station, the web's /radio/station/{search} (canvas page 3): cover, Play, Coming up. One catalog (4l0): nothing on it says where a song comes from. */
@OptIn(androidx.compose.foundation.layout.ExperimentalLayoutApi::class)
@Composable
fun RadioStationScreen(screen: Screen.RadioStation, nav: PlayerNav, snap: PlayerSnap) {
    val app = LocalApp.current
    val sc = LocalScheme.current
    val web = remember { FlacieWebClient(app.prefs) }
    val cache = remember { radioCache(app) }
    // the last answer kept on the phone shows at once and is refreshed behind it; only the very first open waits (owner, 13 Dec)
    var stations by remember(screen.query) { mutableStateOf(cache.peek(screen.query)?.stations) }
    var pick by remember(screen.query) { mutableIntStateOf(0) }
    LaunchedEffect(screen.query) {
        val kept = cache.peek(screen.query) ?: withContext(Dispatchers.IO) { cache.get(screen.query) }
        if (kept != null && stations == null) stations = kept.stations
        if (kept != null && cache.fresh(kept)) return@LaunchedEffect
        val fromServer = if (web.available) try { withContext(Dispatchers.IO) { web.radioStations(screen.query) } } catch (_: Exception) { emptyList() } else emptyList()
        if (fromServer.isNotEmpty()) { withContext(Dispatchers.IO) { cache.put(screen.query, fromServer) }; stations = fromServer }
        else if (stations == null) stations = withContext(Dispatchers.Default) { listOfNotNull(RadioStations.fromLibrary(screen.query, app.library.tracks)) }
    }
    val st = stations?.let { it.getOrNull(pick) ?: it.firstOrNull() }
    FramePage(nav, st?.name ?: "Radio") {
        val list = stations
        if (list == null) {
            // the very first open: the page's shape while the station is made
            Column(Modifier.fillMaxSize().padding(top = 8.dp)) {
                Box(Modifier.padding(horizontal = 16.dp).size(220.dp).clip(RoundedCornerShape(16.dp)).background(sc.onBg.copy(alpha = .09f)))
                LoadingRows("Making the mix…")
            }
            return@FramePage
        }
        if (st == null) { Box(Modifier.fillMaxSize().padding(24.dp)) { KitTxt("No mix for “${screen.query}” yet. No songs or playlists were found for it.", KitStyle.BODY, ipod = 15f, color = sc.onBgDim, maxLines = 4) }; return@FramePage }
        fun pairs(): List<Pair<RadioStations.Song, Track>> { val other = otherSongs(app); return st.songs.mapNotNull { s -> (app.library.findSong(s.title, s.artist) ?: other?.invoke(s))?.let { s to it } } }
        // a tap on a song plays the station from that song on
        fun playFrom(s: RadioStations.Song) {
            val all = pairs()
            val i = all.indexOfFirst { it.first == s }
            if (i < 0) { app.ui.say("“${s.title}” needs a connection to play"); return }
            app.player.play(all.map { it.second }, i, context = st.name)
        }
        val headCovers = remember(st, app.library.tracks.size) { stationCovers(app, st.songs) }
        BackdropArt(nav, headCovers.firstOrNull())
        val playing = snap.playing && app.player.contextName == st.name
        // three first, then Show more, as every list inside a page and as the web (1f5); a song listed twice is one row (queue 1f0)
        val coming = remember(st) { st.songs.distinctBy { it.title.lowercase() + "|" + it.artist.lowercase() } }
        var picked by androidx.compose.runtime.saveable.rememberSaveable(st.id) { mutableStateOf(0) }
        val comingShown = minOf(coming.size, if (picked > 0) picked else com.ipodemu.library.ListSteps.first(coming.size))
        // full width: the song rows are the app's own (search's), which carry their own side padding
        LazyColumn(Modifier.fillMaxSize(), contentPadding = androidx.compose.foundation.layout.PaddingValues(top = 8.dp, bottom = 140.dp),
            verticalArrangement = Arrangement.spacedBy(2.dp)) {
            item("head") {
                var shownIn by remember { mutableStateOf(false) }
                LaunchedEffect(Unit) { shownIn = true }
                val s by animateFloatAsState(if (shownIn) 1f else .82f, spring(dampingRatio = Spring.DampingRatioMediumBouncy, stiffness = Spring.StiffnessLow), label = "cover")
                Column(Modifier.padding(horizontal = 16.dp).padding(bottom = 8.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    RadioCover(st.name, Modifier.width(220.dp).graphicsLayer { scaleX = s; scaleY = s; rotationZ = (1f - s) * -20f }, big = true, covers = headCovers)
                    SerifTitle(st.name, maxLines = 3)
                    KitTxt((if (st.lists == 1) "From 1 playlist, " else if (st.lists > 1) "From ${st.lists} playlists, " else "") + songCount(st.songs.size) + "." + " A mix is only yours: every song once.", KitStyle.SMALL, ipod = 13f, color = sc.onBgDim, maxLines = 6)
                    // (they wrap: at 320 dp with big text the second one was cut at the side)
                    androidx.compose.foundation.layout.FlowRow(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        SmallButton(if (playing) "Playing" else "Play", { pairs().map { it.second }.let { if (it.isEmpty()) app.ui.say("This mix needs a connection to play") else app.player.play(it, 0, context = st.name) } }, selected = true, icon = if (playing) Glyph.WAVE else Glyph.PLAY)
                    }
                    if (list.size > 1) Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        list.forEachIndexed { i, o -> DesignChip(o.name, i == pick, { pick = i }) }
                    }
                    MonoLabel("COMING UP", size = 11f, color = sc.onBgDim, modifier = Modifier.padding(top = 8.dp))
                }
            }
            // the app's own song row for every song (cover, heart, length, menu), file here or not: a radio mix is one catalog (4l0)
            items(coming.take(comingShown), key = { "s-" + it.title.lowercase() + "|" + it.artist.lowercase() }) { s ->
                val song = remember(s, app.library.tracks.size) { app.library.findSong(s.title, s.artist) ?: com.ipodemu.library.TapToEar.track(app.prefs.flacieWebUrl, s.artist, s.title, "", s.durationMs) }
                TrackRow(song, nav, snap, onPlay = { playFrom(s) }, kind = "Song", owned = true, plain = true)
            }
            com.ipodemu.library.ListSteps.label(comingShown, coming.size)?.let { w -> item("coming-more") {
                Box(Modifier.fillMaxWidth().padding(vertical = 4.dp), contentAlignment = Alignment.Center) { SmallButton(w, { picked = com.ipodemu.library.ListSteps.next(comingShown, coming.size).first }) }
            } }
        }
    }
}

@Composable
private fun RText(text: String, modifier: Modifier = Modifier, color: Color, size: Float, weight: FontWeight = FontWeight.Normal, maxLines: Int = 1) =
    androidx.compose.foundation.text.BasicText(text, modifier, style = TextStyle(fontFamily = LocalStyle.current.font, color = color, fontSize = size.sp, fontWeight = weight), maxLines = maxLines)
