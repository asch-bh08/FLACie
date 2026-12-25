package com.ipodemu.player

import androidx.compose.foundation.background
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.ui.layout.boundsInWindow
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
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
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.ipodemu.library.shortWord
import com.ipodemu.library.hiRes
import com.ipodemu.library.AudioFacts
import com.ipodemu.library.FlacieWebClient
import com.ipodemu.library.Group
import com.ipodemu.library.SearchRank
import com.ipodemu.library.Track
import com.ipodemu.library.matchKey
import com.ipodemu.library.sortKey
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.withContext

private val EXPLORE_SORTS = mapOf(
    "Songs" to listOf("az" to "Title A–Z", "za" to "Title Z–A", "artist" to "Artist", "new" to "Recently added", "year" to "Newest year", "oldest" to "Oldest year", "long" to "Longest"),
    "Albums" to listOf("az" to "Name A–Z", "za" to "Name Z–A", "artist" to "Artist", "new" to "Recently added", "year" to "Newest year", "oldest" to "Oldest year", "long" to "Most songs"),
    "Artists" to listOf("az" to "Name A–Z", "za" to "Name Z–A", "long" to "Most songs"),
    "Genres" to listOf("az" to "Name A–Z", "za" to "Name Z–A", "long" to "Most songs"),
)

private val DEPTHS = listOf("16" to "16-bit", "24" to "24-bit", "32" to "32-bit")
private val RATES = listOf("lo" to "Below 44.1 kHz", "44" to "44.1 kHz", "48" to "48 kHz", "88" to "88.2 kHz", "96" to "96 kHz", "176" to "176.4 kHz", "192" to "192 kHz and up")
private val CODECS = listOf("flac" to "FLAC", "alac" to "ALAC (Apple Lossless)", "wav" to "WAV / PCM", "aiff" to "AIFF", "ape" to "APE", "wv" to "WavPack", "dsd" to "DSD", "mp3" to "MP3", "aac" to "AAC / M4A", "ogg" to "Ogg Vorbis", "opus" to "Opus", "wma" to "WMA")
private val KBPS = listOf(
    "128" to "128 kbps or lower", "192" to "129 to 192 kbps", "256" to "193 to 256 kbps", "320" to "257 to 320 kbps", "700" to "321 to 700 kbps", "900" to "701 to 900 kbps",
    "1000" to "901 to 1,000 kbps", "1500" to "1,001 to 1,500 kbps", "2000" to "1,501 to 2,000 kbps", "3000" to "2,001 to 3,000 kbps", "4000" to "3,001 to 4,000 kbps",
    "5000" to "4,001 to 5,000 kbps", "max" to "Above 5,000 kbps",
)
/** Explore: the library cut five ways (songs, albums, artists, genres, charts) with a text filter, A to Z, genre, decade, lossless or lossy and a sort. */
@Composable
fun ExploreScreen(nav: PlayerNav, snap: PlayerSnap) {
    LocalLibRev.current
    AudioFacts.version
    val app = LocalApp.current
    val sc = LocalScheme.current
    val lib = app.library
    var tab by rememberSaveable { mutableStateOf("Songs") }
    LaunchedEffect(app.ui.exploreTab) { app.ui.exploreTab?.let { tab = it; app.ui.exploreTab = null } }
    var query by rememberSaveable { mutableStateOf("") }
    var letter by rememberSaveable { mutableStateOf("") }
    var genre by rememberSaveable { mutableStateOf("") }
    var decade by rememberSaveable { mutableStateOf("") }
    var quality by rememberSaveable { mutableStateOf("") }
    var depth by rememberSaveable { mutableStateOf("") }
    var rate by rememberSaveable { mutableStateOf("") }
    var codec by rememberSaveable { mutableStateOf("") }
    var kbps by rememberSaveable { mutableStateOf("") }
    var sort by rememberSaveable { mutableStateOf("az") }
    val shortScreen = androidx.compose.ui.platform.LocalConfiguration.current.screenHeightDp < 500
    val sorts = EXPLORE_SORTS[tab]
    if (sorts != null && sorts.none { it.first == sort }) sort = "az"
    val libRev = LocalLibRev.current
    // the genre and decade lists (and the ten biggest genres, for the chips) are worked out in the background, not on the main thread
    val choices by androidx.compose.runtime.produceState(Triple(emptyList<String>(), emptyList<String>(), emptyList<String>()), libRev) {
        value = withContext(Dispatchers.Default) {
            val songs = lib.songs()
            val gs = songs.filter { it.genre.isNotBlank() }.groupBy { it.genre.trim().lowercase() }.filter { it.value.size >= 3 }.map { it.value.first().genre.trim() }.sortedBy { it.lowercase() }
            Triple(gs, songs.map { decadeOf(it.year) }.filter { it.isNotEmpty() }.distinct().sortedDescending(), ExploreChips.topGenres(songs, gs))
        }
    }
    // the Filters panel is open (the web's: one-tap chips, the exact specs one tap further in)
    var filtersOpen by rememberSaveable { mutableStateOf(false) }
    val q = ExploreQuery(tab, query, letter, genre, decade, quality, depth, rate, codec, kbps, sort)
    val filtering = q.filtering
    val clearFilters = { letter = ""; genre = ""; decade = ""; quality = ""; depth = ""; rate = ""; codec = ""; kbps = "" }
    // the filtered and sorted list is worked out on a background thread (10 000 songs on the main thread froze the screen on every keystroke
    // or filter change); the previous list stays up until the new one is ready, and typing waits for a short pause
    val result by androidx.compose.runtime.produceState<ExploreResult?>(
        if (tab == "Songs" && !filtering && sort == "az") lib.songs().let { ExploreResult("Songs", it, emptyList(), false, it.size) } else null,
        tab, query, letter, genre, decade, quality, depth, rate, codec, kbps, sort, libRev, AudioFacts.version,
    ) {
        if (tab == "Charts") return@produceState
        if (query.isNotBlank()) delay(150)
        value = withContext(Dispatchers.Default) { ExploreEngine.run(q, lib.songs(), { lib.albums() }, { lib.artists() }, { lib.genres() }) }
    }
    val r = result?.takeIf { it.tab == tab }
    // a fresh sign-in whose first songs are still on their way is no empty library (25 Dec)
    val first = rememberFirstWait()

    // a picker sheet for one choice (More genres, and each of the exact specs)
    fun pick(title: String, subtitle: String?, options: List<Pair<String, String>>, current: String, set: (String) -> Unit) {
        nav.sheet = SheetSpec(title, subtitle, options.map { (id, label) -> SheetItem(label, if (id == current) Glyph.CHECK else Glyph.LIST) { set(id) } })
    }
    val pendingNote = if (AudioFacts.pending > 0) "Still reading ${AudioFacts.pending} songs on the server" else null
    fun qualityName(q: String) = when (q) { "lossless" -> "Lossless"; "lossy" -> "Lossy"; "hires" -> "Hi-Res"; else -> "Any" }
    // the exact specs, one tap further in, as the web's Custom audio specs (and the first letter on a short screen, which has no rail)
    fun openSpecs() {
        nav.sheet = SheetSpec("Custom audio specs", null, (listOf(SheetItem("Starts with · " + (if (letter.isEmpty()) "Any" else letter), Glyph.LIST) { pick("Starts with", null, listOf("" to "Any", "#" to "#") + ('A'..'Z').map { it.toString() to it.toString() }, letter) { letter = it } })) + listOf(
            SheetItem("Codec · " + (CODECS.firstOrNull { it.first == codec }?.second ?: "Any"), Glyph.NOTE) { pick("Codec", pendingNote, listOf("" to "Any") + CODECS, codec) { codec = it } },
            SheetItem("Bit rate · " + (KBPS.firstOrNull { it.first == kbps }?.second ?: "Any"), Glyph.INFO) { pick("Bit rate", pendingNote, listOf("" to "Any") + KBPS, kbps) { kbps = it } },
            SheetItem("Bit depth · " + (DEPTHS.firstOrNull { it.first == depth }?.second ?: "Any"), Glyph.INFO) { pick("Bit depth", pendingNote, listOf("" to "Any") + DEPTHS, depth) { depth = it } },
            SheetItem("Sample rate · " + (RATES.firstOrNull { it.first == rate }?.second ?: "Any"), Glyph.INFO) { pick("Sample rate", pendingNote, listOf("" to "Any") + RATES, rate) { rate = it } },
        ))
    }
    val activeFilters = listOf(genre, decade, quality, depth, rate, codec, kbps).count { it.isNotEmpty() }

    Column(Modifier.fillMaxSize()) {
        // a short screen (the RG Rotate is 360 dp tall): no title bar, so the header leaves room for the list; Favorites moves into the row of views
        if (!shortScreen) ModernTopBar("Explore", null) { IconAction(Glyph.HEART, "Liked songs and sources", { nav.push(Screen.Sources) }) }
        // the five views, as one quiet row
        Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 4.dp), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
            // design I: the tabs are outlined chips, the open one filled (as on the web's Explore); they share the width, never cut at the edge
            val modern = LocalStyle.current.modern
            val tabs = listOf("Songs", "Albums", "Artists", "Genres", "Charts")
            if (modern) TabChips(tabs, tab, { tab = it }, Modifier.weight(1f))
            else Row(Modifier.weight(1f).horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) { for (t in tabs) GlossPill(t, { tab = t }, primary = tab == t, height = 38.dp) }
            if (shortScreen) IconAction(Glyph.HEART, "Liked songs and sources", { nav.push(Screen.Sources) })
        }
        if (tab == "Charts") { ChartsPanel(nav, snap); return@Column }
        // one line: the filter box, Filters (with how many are on) and Sort
        Row(Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, top = 12.dp, bottom = 8.dp), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
            // (a 360 dp phone cut "Search so…": just "Search" there, 2 Dec walk)
            SearchPill(query, { query = it }, if (androidx.compose.ui.platform.LocalConfiguration.current.screenWidthDp < 380) "Search" else when (tab) { "Songs" -> "Search songs"; "Albums" -> "Search albums"; "Artists" -> "Search artists"; else -> "Search genres" }, Modifier.weight(1f), height = 46.dp, trailing = {
                if (query.isNotEmpty()) Box(Modifier.lively().size(32.dp).clip(RoundedCornerShape(16.dp)).semantics { contentDescription = "Clear search" }.clickable { query = "" }, contentAlignment = Alignment.Center) { GlyphIcon(Glyph.CLOSE, Modifier.size(14.dp), sc.onBgDim) }
            })
            // under 340 dp the word made the search box 43 dp wide, too narrow to tap or type in (fit check, 21 Dec): the icon alone there, lit dot when any are on
            if (androidx.compose.ui.platform.LocalConfiguration.current.screenWidthDp < 340)
                IconAction(if (filtersOpen) Glyph.CLOSE else Glyph.LIST, if (activeFilters > 0) "Filters, $activeFilters on" else "Filters", { filtersOpen = !filtersOpen }, size = 46.dp, dot = activeFilters > 0)
            else GlossPill(if (activeFilters > 0) "Filters · $activeFilters" else "Filters", { filtersOpen = !filtersOpen }, icon = if (filtersOpen) Glyph.CLOSE else Glyph.LIST, primary = activeFilters > 0 || filtersOpen, height = 46.dp)
            IconAction(Glyph.DOWN, "Sort: " + (sorts?.firstOrNull { it.first == sort }?.second ?: ""), {
                nav.sheet = SheetSpec("Sort", null, (sorts ?: emptyList()).map { (id, label) -> SheetItem(label, if (id == sort) Glyph.CHECK else Glyph.LIST) { sort = id } })
            }, size = 46.dp)
        }
        if (filtersOpen) {
            // one row each, as the web's: a tap puts it on, the same tap takes it off
            val spec = AudioSpec(quality, depth, rate, codec)
            ChipRow("Quality") {
                for (c in ExploreChips.QUALITY) DesignChip(c.text, c.on(spec), { c.tap(spec).let { quality = it.quality; depth = it.depth; rate = it.rate; codec = it.codec } })
            }
            if (choices.second.isNotEmpty()) ChipRow("Decade") { for (d in choices.second) DesignChip(d, decade == d, { decade = if (decade == d) "" else d }) }
            if (choices.first.isNotEmpty()) ChipRow("Genre") {
                for (g in choices.third) DesignChip(g, genre.equals(g, ignoreCase = true), { genre = if (genre.equals(g, ignoreCase = true)) "" else g })
                // a genre picked from the rest shows as on beside them, so it is clear why the list is short
                if (genre.isNotEmpty() && choices.third.none { it.equals(genre, ignoreCase = true) }) DesignChip(genre, true, { genre = "" })
                if (choices.first.size > choices.third.size) DesignChip("More genres", false, { pick("Genre", null, listOf("" to "Any") + choices.first.map { it to it }, genre) { genre = it } }, icon = Glyph.DOWN)
            }
            val specs = ExploreChips.specCount(codec, kbps, depth, rate)
            ChipRow(null) {
                DesignChip(if (specs > 0) "Custom audio specs ($specs)" else "Custom audio specs", specs > 0, { openSpecs() }, icon = Glyph.DOWN)
            }
        }
        // "Did you mean ...?" as the web's (parity list 1j): the corrected spelling is a button that searches it
        val didYouMean = remember(r) {
            if (r?.fuzzy != true) "" else com.ipodemu.library.SearchRank.suggest(com.ipodemu.library.SearchRank.words(query),
                r.songs.ifEmpty { r.groups.flatMap { it.tracks } }.take(300).map { arrayOf(it.title, it.artist, it.album) })
        }
        if (r?.fuzzy == true && query.isNotBlank()) {
            if (didYouMean.isEmpty()) KitTxt("No exact match for “${query.trim()}”, so these are the closest.", KitStyle.SMALL, ipod = 13f, modifier = Modifier.padding(horizontal = 16.dp, vertical = 2.dp), color = sc.accent)
            else Column(Modifier.padding(horizontal = 16.dp, vertical = 2.dp)) {
                KitTxt("No exact match for “${query.trim()}”.", KitStyle.SMALL, ipod = 13f, color = sc.onBgDim)
                KitTxt("Did you mean “$didYouMean”?", KitStyle.SMALL, ipod = 14f, color = sc.accent, weight = FontWeight.SemiBold,
                    modifier = Modifier.lively().padding(top = 2.dp).clip(RoundedCornerShape(8.dp)).clickable { query = didYouMean }.padding(vertical = 6.dp))
            }
        }
        // what is on, each one tappable to turn off (only shown when something is)
        // (16 dp above: the row sat 4 dp under Custom audio specs and their touch areas overlapped, 2 Dec walk; 12 still touched)
        if (activeFilters > 0 || letter.isNotEmpty()) Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).padding(start = 16.dp, end = 16.dp, top = 16.dp, bottom = 4.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            if (letter.isNotEmpty()) GlossPill("Letter $letter", { letter = "" }, icon = Glyph.CLOSE, height = 32.dp)
            if (genre.isNotEmpty()) GlossPill(genre, { genre = "" }, icon = Glyph.CLOSE, height = 32.dp)
            if (decade.isNotEmpty()) GlossPill(decade, { decade = "" }, icon = Glyph.CLOSE, height = 32.dp)
            if (quality.isNotEmpty()) GlossPill(qualityName(quality), { quality = "" }, icon = Glyph.CLOSE, height = 32.dp)
            if (depth.isNotEmpty()) GlossPill(DEPTHS.firstOrNull { it.first == depth }?.second ?: depth, { depth = "" }, icon = Glyph.CLOSE, height = 32.dp)
            if (rate.isNotEmpty()) GlossPill(RATES.firstOrNull { it.first == rate }?.second ?: rate, { rate = "" }, icon = Glyph.CLOSE, height = 32.dp)
            if (codec.isNotEmpty()) GlossPill(CODECS.firstOrNull { it.first == codec }?.second ?: codec, { codec = "" }, icon = Glyph.CLOSE, height = 32.dp)
            if (kbps.isNotEmpty()) GlossPill(KBPS.firstOrNull { it.first == kbps }?.second ?: kbps, { kbps = "" }, icon = Glyph.CLOSE, height = 32.dp)
            // one tap drops the lot, at the end of the row (the web's Clear all)
            GlossPill("Clear all", { clearFilters() }, height = 32.dp)
        }
        var boxBottom by remember { mutableStateOf(Float.NaN) }
        androidx.compose.foundation.layout.BoxWithConstraints(Modifier.fillMaxSize().onGloballyPositioned { boxBottom = it.boundsInWindow().bottom }) {
        // the first-letter index: a slim rail down the right edge, over the list. Only where each letter gets 14 dp: on a short screen, or with the
        // filters open, 28 letters were squeezed too small to hit (2 Dec walk), and there the letter is picked under Custom audio specs instead
        // it stops above the floating DJ button (52 dp in the corner), which covered X, Y and Z (fit check, 20 Dec)
        // and wherever the button really is: on a wide screen it sits higher, over the mini bar (DjSpot)
        val railFoot = maxOf(76.dp, if (DjSpot.top.isNaN() || boxBottom.isNaN()) 0.dp else with(androidx.compose.ui.platform.LocalDensity.current) { (boxBottom - DjSpot.top).toDp() } + 8.dp)
        val rail = !shortScreen && maxHeight - railFoot + 12.dp >= 14.dp * 28
        if (rail) Column(
            Modifier.align(Alignment.CenterEnd).padding(end = 4.dp, top = 8.dp, bottom = railFoot).fillMaxHeight().width(24.dp).clip(RoundedCornerShape(12.dp)).background(Color(0x99111114)).padding(vertical = 4.dp),
            horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.SpaceBetween,
        ) {
            for (l in listOf("") + listOf("#") + ('A'..'Z').map { it.toString() }) {
                val on = letter == l
                Box(Modifier.weight(1f).lively().fillMaxWidth().background(if (on) sc.accent else Color.Transparent, RoundedCornerShape(6.dp)).clickable { letter = if (on) "" else l }, contentAlignment = Alignment.Center) {
                    Txt(if (l.isEmpty()) "All" else l, size = if (l.isEmpty()) 8.5f else 10.5f, weight = FontWeight.ExtraBold, color = if (on) Color.White else sc.onBgDim)
                }
            }
        }
        Box(Modifier.fillMaxSize().padding(end = if (rail) 32.dp else 0.dp)) {
        if (r != null) when (tab) {
            "Songs" -> {
                val list = r.songs
                // "Playing from Songs" in the queue, as on the web
                androidx.compose.runtime.DisposableEffect(Unit) { nav.playContext = "Songs"; onDispose { if (nav.playContext == "Songs") nav.playContext = null } }
                if (ListLoad.of(list.isEmpty(), filtering, app.library.loaded && first == null) == ListLoad.PLACEHOLDERS) FirstWait(first ?: com.ipodemu.library.FirstSongs.LOADING)
                else if (list.isEmpty()) (if (filtering) EmptyState("Nothing matches these filters.", detail = "Try fewer, or start again with everything.", glyph = Glyph.SEARCH, action = "Clear filters", onAction = clearFilters) else EmptyState("No songs yet"))
                else SongList(list, nav, snap, showArt = true, header = {
                    Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp), horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
                        GlossPill("Shuffle", { app.player.play(list, list.indices.random(), true) }, icon = Glyph.SHUFFLE, primary = true, height = 34.dp)
                        KitTxt(if (filtering) "${list.size} of ${r.total} songs" else songCount(list.size), KitStyle.SMALL, ipod = 13f, modifier = Modifier.weight(1f), color = sc.onBgDim, align = androidx.compose.ui.text.style.TextAlign.End)
                    }
                })
            }
            "Albums" -> if (ListLoad.of(r.groups.isEmpty(), filtering, app.library.loaded && first == null) == ListLoad.PLACEHOLDERS) FirstWait(first ?: com.ipodemu.library.FirstSongs.LOADING) else if (r.groups.isEmpty()) (if (filtering) EmptyState("Nothing matches these filters.", detail = "Try fewer, or start again with everything.", glyph = Glyph.SEARCH, action = "Clear filters", onAction = clearFilters) else EmptyState("No albums yet")) else AlbumGrid(r.groups, nav)
            "Artists" -> if (ListLoad.of(r.groups.isEmpty(), filtering, app.library.loaded && first == null) == ListLoad.PLACEHOLDERS) FirstWait(first ?: com.ipodemu.library.FirstSongs.LOADING) else if (r.groups.isEmpty()) (if (filtering) EmptyState("Nothing matches these filters.", detail = "Try fewer, or start again with everything.", glyph = Glyph.SEARCH, action = "Clear filters", onAction = clearFilters) else EmptyState("No artists yet")) else GroupList(r.groups, nav, circle = true) { Screen.Detail(DetailKind.ARTIST, it.name) }
            else -> if (ListLoad.of(r.groups.isEmpty(), filtering, app.library.loaded && first == null) == ListLoad.PLACEHOLDERS) FirstWait(first ?: com.ipodemu.library.FirstSongs.LOADING) else if (r.groups.isEmpty()) (if (filtering) EmptyState("Nothing matches these filters.", detail = "Try fewer, or start again with everything.", glyph = Glyph.SEARCH, action = "Clear filters", onAction = clearFilters) else EmptyState("None of your songs have a genre tag yet.", detail = "Songs show up here once their files say what genre they are.", action = "Browse songs", onAction = { tab = "Songs" })) else GroupList(r.groups, nav, circle = false) { Screen.Detail(DetailKind.GENRE, it.name) }
        }
        }
    }
}
}

/** A row of the Filters panel: its mono label over chips that wrap when they do not fit. */
@OptIn(androidx.compose.foundation.layout.ExperimentalLayoutApi::class)
@Composable
private fun ChipRow(label: String?, content: @Composable () -> Unit) = Column(Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, top = if (label == null) 12.dp else 0.dp)) {
    // (a row with no label, Custom audio specs, sat 8 dp under the genres: 12 dp, the scale's gap between groups; 2 Dec walk)
    // the label over its chips, and the chips wrap onto a second line instead of running off the edge (owner, 1 Dec: "…";
    // the sideways row cut "CD quality" and the last genre in half)
    if (label != null) MonoLabel(label, Modifier.padding(top = 4.dp, bottom = 4.dp))
    androidx.compose.foundation.layout.FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) { content() }
}

/** The charts the server reads (Top Songs, Pop, Hip-Hop…): play the ones you have, download the ones you don't. */
@Composable
private fun ChartsPanel(nav: PlayerNav, snap: PlayerSnap) {
    val app = LocalApp.current
    val sc = LocalScheme.current
    val web = remember { FlacieWebClient(app.prefs) }
    if (!web.available) {
        EmptyState("Charts come from FLACie Web. Open FLACie Web in a browser, signed in to the same Jellyfin account, and this phone finds it by itself.")
        return
    }
    var charts by remember { mutableStateOf<List<Pair<Int, String>>>(emptyList()) }
    var current by rememberSaveable { mutableStateOf(0) }
    var songs by remember { mutableStateOf<List<FlacieWebClient.ChartSong>?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var again by remember { mutableStateOf(0) }   // Try again: what is missing is asked for once more
    LaunchedEffect(again) { if (charts.isEmpty()) loading { web.settings().available }.onSuccess { charts = it } }
    LaunchedEffect(current, again) {
        songs = null; error = null
        loading { web.chart(current) }.onSuccess { songs = it }.onFailure { error = it.message ?: "" }
    }
    val libRev = LocalLibRev.current
    val owned = remember(libRev) { app.library.songs().associateBy { it.matchKey } }   // (each song's key worked out once: Track.matchKey)
    Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).padding(horizontal = 16.dp, vertical = 12.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        for ((id, name) in charts) GlossPill(name, { current = id }, primary = current == id, height = 34.dp)
    }
    val list = songs
    when {
        error != null -> EmptyState("Couldn't load the chart", detail = error!!.ifEmpty { null }, action = "Try again", onAction = { again++ })
        list == null -> EmptyState("Loading the chart…")
        list.isEmpty() -> EmptyState("The chart couldn't be loaded right now", action = "Try again", onAction = { again++ })
        else -> {
            val have = list.count { owned.containsKey(matchKey(it.title, it.artist)) }
            LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(bottom = 24.dp)) {
                item { KitTxt("$have of ${list.size} are in your library", KitStyle.SMALL, ipod = 13f, modifier = Modifier.padding(horizontal = 16.dp, vertical = 8.dp), color = sc.onBgDim) }
                itemsIndexed(list, key = { i, _ -> i }) { _, s ->
                    val mine = owned[matchKey(s.title, s.artist)]
                    val status = app.library.downloads[app.library.songKey(s.artist, s.title)]
                    val tagKey = matchKey(s.title, s.artist)
                    val minePath = mine?.let { com.ipodemu.library.DownloadTags.cloudAdded(it) }
                    val mineCloud = mine?.let { com.ipodemu.library.DownloadTags.isCloud(it) } == true
                    val tagged = isTagged(tagKey, minePath, mineCloud)
                    IpodRow({ if (mine != null) { app.player.play(listOf(mine), 0, null) } else app.library.downloadAndStream(s.artist, s.title, "", 0, null) { app.player.play(listOf(it), 0, null) } }, height = if (tagged) 74.dp else 58.dp,
                        leading = { Box(Modifier.width(34.dp), contentAlignment = Alignment.Center) { KitTxt("${s.rank}", KitStyle.BODY, ipod = 15f, color = sc.onBgDim, weight = FontWeight.Bold) } },
                        trailing = { KitTxt(if (mine != null) "Play" else status?.let { it.shortWord() } ?: "Get", KitStyle.SMALL, ipod = 13f, color = sc.accent) }) { _ ->
                        Column {
                            KitTxt(s.title, KitStyle.BODY, ipod = 16f, weight = FontWeight.Medium); KitTxt(s.artist, KitStyle.SMALL, ipod = 13f, color = sc.onBgDim)
                            if (tagged) DownloadTagLine(tagKey, minePath, cloud = mineCloud)
                        }
                    }
                }
            }
        }
    }
}
