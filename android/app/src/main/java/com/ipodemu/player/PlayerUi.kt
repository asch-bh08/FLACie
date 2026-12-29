package com.ipodemu.player

import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion

import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clipToBounds

import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.graphics.toArgb
import kotlinx.coroutines.launch
import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.togetherWith
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.ui.layout.onPlaced
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.animation.core.tween
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.layout.wrapContentHeight
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.windowInsetsTopHeight
import androidx.compose.foundation.layout.ime
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.grid.itemsIndexed as gridItemsIndexed
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.State
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.input.nestedscroll.nestedScroll
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.focus.focusProperties
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.draw.drawBehind
import androidx.compose.animation.animateContentSize
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.ui.zIndex
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.boundsInWindow
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.ipodemu.App
import com.ipodemu.Prefs
import com.ipodemu.library.shortWord
import com.ipodemu.library.Group
import com.ipodemu.library.RatingStore
import com.ipodemu.library.Track
import com.ipodemu.library.hiRes
import com.ipodemu.library.AudioFacts
import com.ipodemu.library.matchKey
import com.ipodemu.library.sortKey
import com.ipodemu.library.songKey
import com.ipodemu.library.normTitle
import com.ipodemu.library.primaryArtist
import com.ipodemu.playback.PlayerController
import com.ipodemu.theme.Themes
import kotlinx.coroutines.Dispatchers
import com.ipodemu.library.WebCatalog
import com.ipodemu.library.DownloadStage
import com.ipodemu.library.DownloadStatus
import kotlinx.coroutines.async
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.collectLatest
import androidx.compose.ui.composed
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.isActive
import kotlinx.coroutines.withContext
import kotlinx.coroutines.launch

// ---- navigation state ---------------------------------------------------------------------------------------------

enum class LibKind(val title: String) {
    SONGS("Songs"), ALBUMS("Albums"), ARTISTS("Artists"), PLAYLISTS("Playlists"), GENRES("Genres"), MEMOS("Voice memos"),
    JELLYFIN("Jellyfin"), PLEX("Plex"), NAS("NAS only"),
}

enum class DetailKind { ALBUM, ARTIST, FOLDER, USER, GENRE, FAVORITES, RECENT, MIX, DOWNLOADS }

sealed interface Screen {
    data object Home : Screen
    data class Lib(val kind: LibKind) : Screen
    data class Detail(val kind: DetailKind, val id: String = "") : Screen
    /** A hand-made playlist's own edit page: its songs to reorder, download or remove, and its name (owner, 26 Nov). */
    data class EditPlaylist(val id: String) : Screen
    /** A ready-made playlist from FLACie Web (owner, 2 Nov): its id, and its name to show while it loads. */
    data class Made(val id: String, val name: String) : Screen
    /** The songs behind a FLACie share link (4l7): the link, and its name to show while it is read (SharedPageUi.kt). */
    data class Shared(val link: String, val name: String) : Screen
    /** A song from the online catalog, before it is downloaded (owner, 6 Nov): its big cover, full title, artist, album, year and length, and its other versions. */
    data class CatalogSong(val song: com.ipodemu.library.WebCatalog.Song, val versions: List<com.ipodemu.library.WebCatalog.Song>) : Screen
    /** An album the library lacks, from the catalogue: its page, downloaded only from its button (owner, 6 Nov: a tap downloaded it). */
    data class CatalogAlbum(val album: com.ipodemu.library.WebCatalog.Album) : Screen
    data object Search : Screen
    data object Queue : Screen
    data object Settings : Screen
    data object Dashboard : Screen
    /** Settings > About > Licences (privacy = false) or Privacy (privacy = true): LegalUi.kt. */
    data class Legal(val privacy: Boolean) : Screen
    data object Offline : Screen
    /** The songs kept on the phone for playing without signal ("Downloads"), as against Settings > Offline and storage. */
    data object Downloads : Screen
    data object Music : Screen
    /** Modern theme's Library tab. */
    data object Library : Screen
    /** Favorites, recents and every source (Jellyfin, Plex, NAS, voice memos): what the Library tab used to list. */
    data object Sources : Screen
    // ONE APP 1k: these were overlays outside the player (no tab bar, no mini player, each its own header); now Standard pages of the frame
    data object Devices : Screen
    data object Jam : Screen
    /** Together (2h0): invites waiting, what you are on with Invite, a jam and live stations; [invite] opens the people list at once (from More). */
    data class Together(val invite: Boolean = false) : Screen
    data object Account : Screen
    /** The download log (what the server fetched), as against [Downloads], the songs kept on the phone. */
    data object DownloadLog : Screen
    data object Headphones : Screen
    data object Import : Screen
    /** One import's songs and how far each got (the web's "This playlist's downloads"). */
    data class ImportSongs(val id: String) : Screen
    /** Radio (owner, 12 Dec, queue 0s): themed stations and live radio; one station made for a search. */
    data object Radio : Screen
    data class RadioStation(val query: String) : Screen
    /** A Home shelf in full (owner, 20 Dec, 3f8: "…"): a shelf's id, or "mixes" / "artists". */
    data class HomeAll(val id: String) : Screen
    /** FLACie's own live stations (owner, 16 Dec, 1v1). */
    data object Stations : Screen
}

/** A sheet: its title, a line under it and its rows. A song's sheet (owner, 28 Nov: one More on both apps) also has [art], the cover whose colours it wears,
 *  and [tiles], the things done most as tiles over the rows. */
class SheetSpec(val title: String, val subtitle: String?, val items: List<SheetItem>, val art: String? = null, val tiles: List<SheetItem> = emptyList(),
    /** what the iPod skins list instead (their sheet is untouched: one flat list, as before) */
    val classic: List<SheetItem>? = null,
    /** the title's icon in the "popups" look (the web's DJ pop-up has its headset beside "DJ") */
    val icon: Glyph? = null,
    /** a panel of its own controls instead of rows (the DJ panel): drawn under the title in the sheet's colours */
    val body: (@androidx.compose.runtime.Composable androidx.compose.foundation.layout.ColumnScope.(SheetColours) -> Unit)? = null,
    /** its own controls hold the title too (Make a version: the big cover first, then the name) */
    val bare: Boolean = false) {
    /** Whose cover colours the sheet: its own song's, and the same for a menu opened from it; none: the song playing (owner, 15 Dec, 1o1). */
    var colourOf: String? = art?.takeIf { it.isNotEmpty() }
    /** The ⋯ menu of a song, an album, a playlist, an artist or a station: it starts with its buttons, no cover and no name over them; a screen reader is told
     *  what it is for (4n6). A sheet with an [art] is one. */
    var menu: Boolean = art != null
    val spoken: String get() = if (menu) "More for $title" else title
    /** One step back, with a ‹ before the title and by the phone's Back; none: Back closes it (4d7). */
    var back: (() -> Unit)? = null
    /** A few small buttons side by side under the rows (a playlist's To top, Up, Down, Remove), and the filled last row that holds the rest (4d7). */
    var bar: List<SheetItem> = emptyList(); var more: SheetItem? = null
}

/** Liked songs: Play, Shuffle, Save offline and More, no Radio or Share (owner, 21 Dec, 3l5: the mockup). */
/** A page's radio, in its ⋯ with what it does (3m2), the same words as the web's. */
object PageRadio { const val LABEL = "Start a radio"; const val WHAT = "Plays songs like these from your library, on and on" }

/** What kind of page it is: "Album · 2017", "Playlist", "Liked songs" (3m0, the web's). Shown as its icon in the line of facts under the title,
 *  never as small words over it (owner, 21 Dec, 3n5); the words are what a screen reader says. */
object PageKind {
    fun glyph(kind: String): Glyph = when {
        kind.startsWith("Album") -> Glyph.ALBUM
        kind.startsWith("Artist") -> Glyph.ARTIST
        kind == "Liked songs" -> Glyph.HEART_FILLED
        kind == "History" -> Glyph.CLOCK
        kind.startsWith("New in") -> Glyph.DOWNLOADED
        kind == "Genre" || kind == "Mix" || kind == "Made for you" -> Glyph.NOTE
        else -> Glyph.LIST
    }
    /** A short fact stays on one line, "59 min" never as "59" and "min" (big text, 24 Dec): the line breaks between facts. A long one still wraps. */
    fun whole(facts: String): String = facts.split(" · ").joinToString(" · ") { if (it.length <= 14) it.replace(' ', '\u00a0') else it }
    /** The facts with what the kind adds to them (where a playlist is from), once: an album's year is in its facts already. */
    fun facts(kind: String, facts: String): String {
        val more = kind.substringAfter(" · ", "")
        return if (more.isEmpty() || facts.split(" · ").any { it == more }) facts else listOf(facts, more).filter { it.isNotEmpty() }.joinToString(" · ")
    }
    fun label(kind: DetailKind, year: Int): String = when (kind) {
        DetailKind.ALBUM -> if (year > 0) "Album · $year" else "Album"; DetailKind.ARTIST -> "Artist"; DetailKind.GENRE -> "Genre"
        DetailKind.FOLDER -> "Playlist"; DetailKind.USER -> "Playlist"
        DetailKind.FAVORITES -> "Liked songs"; DetailKind.RECENT -> "History"; DetailKind.DOWNLOADS -> "New in your library"; DetailKind.MIX -> "Mix"
    }
}

object LikedPage { fun plain(kind: DetailKind) = kind == DetailKind.FAVORITES }

class PlayerNav {
    val stack = mutableStateListOf<Screen>(Screen.Home)
    val top: Screen get() = stack.last()
    /** The tab just tapped, lit before its page is there (4l1); null once it is. */
    var asked by mutableStateOf<Tab?>(null)
    /** The profile button was tapped while the pages slide past each other: when (uptime); the arriving page's button opens its menu ([AccountAsk], 3t8). */
    var accountAskAt by androidx.compose.runtime.mutableLongStateOf(0L)
    /** The kind of radio the Radio page is opened for (the Library's two tiles), taken by the page as it opens; null: the kind that plays. */
    internal var radioAsk: DialKind? = null
    var nowPlaying by mutableStateOf(false)
    /** Where the bar (or the chip, or Home's card) that opened Now Playing was, in the root: the player grows out of it and shrinks back into it
     *  (owner, 13 Dec, motion pick 1B; openNowPlayingFrom). Kept between openings: the bar comes back to the same place. */
    var npFrom: androidx.compose.ui.geometry.Rect? = null
    /** The bar itself, while it is on screen: where Now Playing goes when it is pulled down, wherever it was opened from. */
    val npBar = Spot()
    /** A finger pulling Now Playing down: how far into the bar it is (0 open, 1 in the bar), and whether it is being pulled at all ([NpPull]). */
    var npPull by mutableFloatStateOf(0f)
    var npPulling by mutableStateOf(false)
    /** Which cover opened Now Playing (a row's or a card's id, see sharedCoverFrom); null = the mini player's. */
    var coverFrom by mutableStateOf<String?>(null)
    /** That cover on its way into the big one, or back (SharedCover.kt). */
    val trip = CoverTrip()
    /** Which grounds lie under another one and need no painting (Grounds.kt). */
    val grounds = Grounds()
    /** The list the screen on top is showing (a playlist, an album...): what a play from it reports as "Playing from". */
    var playContext: String? = null
    /** For a playlist page: (its [playContext], the playlist's DJ key), so a play from its songs carries the playlist's DJ switch. Only used while the name still matches. */
    var playContextId: Pair<String, String>? = null
    /** The page on top is a list somebody put together (a playlist, Liked songs): one song pressed in it leaves the rest as it is (4j7). */
    var playMade = false
    /** Settings opens at this section once (the Now Playing DJ button's long press opens "dj"). */
    var settingsSection: String? = null
    var sheet by mutableStateOf<SheetSpec?>(null)
    /** True while the design I player is on screen: it shows [sheet] in its own style. */
    var designSheets by mutableStateOf(false)
    var nameDialog by mutableStateOf<((String) -> Unit)?>(null)
    /** Set (to the current name) when the name dialog is renaming something, so it says "Rename playlist" / "Save" with the name filled in. */
    var nameDialogRename by mutableStateOf<String?>(null)
    /** Cover whose colours should tint the background (set by detail screens); null = the playing track's cover. */
    var overrideArt by mutableStateOf<String?>(null)
    /** The colour a page without a cover glows in, as a hue (Radio: the station under the needle, 4k7). */
    var glowHue by mutableStateOf<Float?>(null)
    /** The colours of the cover of the page on screen (null: it has none of its own), for the bar and the chip (3u8). */
    internal var pageLook by mutableStateOf<SleeveColours?>(null)
    /** What the page on screen wears (null: the fixed colour), for its buttons and its menus (3u8). AppRoot sets it. */
    internal var worn by mutableStateOf<ThemeColour.Look?>(null)

    fun push(s: Screen) { if (stack.lastOrNull() != s) stack.add(s) }
    /** The queue was opened from the full-screen player: going back from it returns there, not to the screen under it. */
    var queueFromPlayer = false
    fun openQueueFromPlayer() { nowPlaying = false; queueFromPlayer = true; push(Screen.Queue) }
    fun pop(): Boolean {
        if (stack.size <= 1) return false
        val gone = stack.removeAt(stack.lastIndex)
        if (gone == Screen.Queue && queueFromPlayer) { queueFromPlayer = false; coverFrom = null; nowPlaying = true }
        return true
    }
    fun home() { queueFromPlayer = false; while (stack.size > 1) stack.removeAt(stack.lastIndex) }
}

/** What the player is doing, as one immutable snapshot for composition. [dj]: the AI DJ for this queue, on or off; null when it can't work here (no FLACie Web or no Jellyfin sign-in). */
@androidx.compose.runtime.Immutable
data class PlayerSnap(val track: Track?, val playing: Boolean, val shuffle: Boolean, val repeat: Int, val index: Int, val count: Int, val rev: Int = 0, val speed: Float = 1f, val sleep: com.ipodemu.playback.SleepMode = com.ipodemu.playback.SleepMode.OFF, val dj: Boolean? = null,
                      /** The DJ's words while it talks (Captions), or null. */
                      val djCaption: String? = null,
                      /** [PlayerController.plays]: a new pick brings a closed mini bar back. */
                      val plays: Int = 0,
                      /** The line now: weak or none is shown on Now Playing and the mini bar ([SignalLine]). */
                      val signal: com.ipodemu.playback.SignalState = com.ipodemu.playback.SignalState.ONLINE,
                      /** The station whose adverts the playing song covers ([PlayerController.breakOn]), whether its music is back, and the station heard while still on adverts. */
                      val breakOn: Track? = null, val breakEnding: Boolean = false, val advertsOn: Track? = null)

@Composable
fun rememberSnap(player: PlayerController, prefs: Prefs): PlayerSnap {
    val lib = LocalApp.current.library
    var tick by remember { mutableIntStateOf(0) }
    DisposableEffect(player) { val d = player.observe { tick++ }; onDispose { d() } }
    @Suppress("UNUSED_EXPRESSION") tick
    // live radio: the song on air is the title, artist and cover everywhere the playing song shows (owner, 13 Dec); the station's name stays in origTitle
    val cur = player.current
    val shown = if (cur != null && com.ipodemu.library.LiveRadio.isLive(cur) && player.onAirPath == cur.path) com.ipodemu.library.LiveRadio.display(cur, player.onAir) { ti, ar -> lib.findSong(ti, ar) }.let { com.ipodemu.library.LiveRadio.withStandIn(it, cur) }
        else cur?.let { com.ipodemu.library.LiveRadio.withStandIn(it) }
    return PlayerSnap(shown, player.wantsToPlay, prefs.shuffle, prefs.repeat, player.queueIndex, player.queue.size, player.queueRev, player.speed, player.sleepMode,
        if (player.djAvailable) player.djOn else null, player.djCaption, player.plays, player.signal(), player.breakOn, player.breakEnding, player.advertsOn)
}

@Composable
fun rememberPosition(player: PlayerController, active: Boolean): State<Long> {
    val pos = remember { mutableLongStateOf(player.positionMs) }
    SeenEffect(active) {
        pos.longValue = player.positionMs
        // paused: a slower re-read, so a seek made while paused still moves the bar and the time
        while (isActive) { pos.longValue = player.positionMs; delay(if (active) 250 else 500) }
    }
    return pos
}

fun fmtTime(ms: Long): String {
    val s = (ms / 1000).coerceAtLeast(0)
    val h = s / 3600
    // String.format is slow on Android (a Formatter and a Locale lookup per call) and a song list formats one time per row
    fun two(n: Long) = if (n < 10) "0$n" else "$n"
    return if (h > 0) "$h:" + two(s % 3600 / 60) + ":" + two(s % 60) else "" + (s / 60) + ":" + two(s % 60)
}

fun songCount(n: Int) = if (n == 1) "1 song" else "$n songs"

// ---- host ---------------------------------------------------------------------------------------------------------

/** Bumps whenever the library changes (scan progress, rescans) so lists and counts refresh. */
val LocalLibRev = androidx.compose.runtime.compositionLocalOf { 0 }

@Composable
fun rememberLibRev(lib: com.ipodemu.library.Library): Int {
    var rev by remember { mutableIntStateOf(0) }
    DisposableEffect(lib) { val d = lib.observe { rev++ }; onDispose { d() } }
    return rev
}

/**
 * A number that moves only when the library's songs or albums really change, not on every change the library reports: each download's progress
 * reports one too, and work keyed on [rememberLibRev] (the Search page's maps of every song) ran on every tick of it, so the app crawled at a few
 * frames a second while a song downloaded (owner, 6 Dec). Read [libRev] so the caller looks again when the library reports a change.
 */
@Composable
fun rememberLibData(lib: com.ipodemu.library.Library, libRev: Int): Int {
    val seen = remember { LibSeen() }
    @Suppress("UNUSED_EXPRESSION") libRev
    val s = lib.songs(); val a = lib.albums()
    if (seen.songs !== s || seen.albums !== a) { seen.songs = s; seen.albums = a; seen.rev++ }
    return seen.rev
}

class LibSeen { var songs: Any? = null; var albums: Any? = null; var rev = 0 }

/** The Search page's maps of the whole library, worked out off the main thread once per real library change ([rememberLibData]). */
private class SearchOwned(
    val songs: Map<String, Track> = emptyMap(),
    val albums: Map<String, com.ipodemu.library.Group> = emptyMap(),
    val versions: Map<String, List<Track>> = emptyMap(),
    val filters: com.ipodemu.library.ListFilters? = null,
)


@Composable
fun PlayerHost(nav: PlayerNav) {
    val app = LocalApp.current
    val snap = rememberSnap(app.player, app.prefs)
    val sc = LocalScheme.current
    val ui = app.ui
    ui.rev

    BackHandler(enabled = !ui.pickerOpen && (nav.sheet != null || nav.nameDialog != null)) { nav.sheet = null; nav.nameDialog = null; nav.nameDialogRename = null }
    BackHandler(enabled = !ui.pickerOpen && nav.sheet == null && nav.nameDialog == null && nav.nowPlaying) { nav.nowPlaying = false }
    BackHandler(enabled = !ui.pickerOpen && nav.sheet == null && nav.nameDialog == null && !nav.nowPlaying && nav.stack.size > 1) { nav.pop() }

    LaunchedEffect(nav.top) { WheelFocus.last = null }
    // ONE APP 1k: Devices, Jam, Account, the download log and the headphone test are Standard pages of the frame. Everything that opened them
    // (ui.devicesOpen = true ...) still does: the flag puts the page on the stack (the player closes for it), and leaving the page clears the flag
    if (!ui.ipodTheme) {
        val pages = listOf(Screen.Devices to { ui.devicesOpen }, Screen.Jam to { ui.jamOpen }, Screen.Account to { ui.accountOpen },
            Screen.DownloadLog to { ui.downloadsOpen }, Screen.Headphones to { ui.headphonesOpen }, Screen.Import to { ui.importOpen })
        LaunchedEffect(nav) {
            androidx.compose.runtime.snapshotFlow { pages.map { it.second() } }.collect { open ->
                pages.forEachIndexed { i, (s, _) ->
                    if (open[i]) { if (nav.stack.lastOrNull() != s) { nav.nowPlaying = false; if (s == Screen.Devices) nav.selectTab(Tab.DEVICES) else PageTypes.open(nav.stack, s) } }
                    else if (nav.stack.lastOrNull() == s) PageTypes.close(nav.stack, s)
                }
            }
        }
        LaunchedEffect(nav) {
            androidx.compose.runtime.snapshotFlow { nav.stack.toList() }.collect { now ->
                if (ui.devicesOpen && Screen.Devices !in now) ui.devicesOpen = false
                if (ui.jamOpen && Screen.Jam !in now) ui.jamOpen = false
                if (ui.accountOpen && Screen.Account !in now) ui.accountOpen = false
                if (ui.downloadsOpen && Screen.DownloadLog !in now) ui.downloadsOpen = false
                if (ui.headphonesOpen && Screen.Headphones !in now) ui.headphonesOpen = false
                if (ui.importOpen && Screen.Import !in now) ui.importOpen = false
            }
        }
    }
    // the other devices' state, so the remote bar knows when something starts or stops elsewhere (quicker while one is showing)
    SeenEffect(app.connect.available) {
        while (app.connect.available) {
            // (also while the live link is down: a plain request often gets through then, and without one the strip went on counting for a device long gone, 3k1)
            app.connect.loadSessions(); delay(if (app.connect.remoteNow() != null) 3_000 else 8_000)
        }
    }
    // a playlist link shared to FLACie: show Playlists, whose link box takes it (NewPlaylistRow)
    LaunchedEffect(ui.openDownloadsRequest) { if (ui.openDownloadsRequest > 0 && ui.isAdmin) { nav.nowPlaying = false; nav.push(Screen.Downloads) } }
    LaunchedEffect(ui.sharedLinkRequest) { if (ui.sharedLinkRequest > 0) { nav.nowPlaying = false; nav.push(Screen.Lib(LibKind.PLAYLISTS)) } }
    LaunchedEffect(ui.nowPlayingRequest) { if (ui.nowPlayingRequest > 0 && app.player.hasQueue) { nav.coverFrom = null; nav.nowPlaying = true } }
    // the app shortcuts (S2: Ask the DJ, Search, Favourites) and What's this song?'s "Search for it" open their place here
    LaunchedEffect(ui.openRequest) {
        val what = ui.openRequest ?: return@LaunchedEffect
        ui.openRequest = null
        when (what) {
            com.ipodemu.UiState.OPEN_SEARCH -> { nav.nowPlaying = false; nav.sheet = null; if (ui.ipodTheme) nav.push(Screen.Search) else nav.selectTab(Tab.SEARCH) }
            com.ipodemu.UiState.OPEN_FAVOURITES -> { nav.nowPlaying = false; nav.sheet = null; nav.push(Screen.Detail(DetailKind.FAVORITES)) }
            com.ipodemu.UiState.OPEN_DJ -> nav.sheet = djPanelSheet(app, nav)
        }
    }
    val libRev = rememberLibRev(app.library)
    // the Library's covers are looked for ahead of its first opening, off the main thread and once the start is over (4l1): the page finds them ready
    LaunchedEffect(libRev, app.userData.favorites.size, app.userData.recents.firstOrNull(), app.userData.downloads.size) {
        kotlinx.coroutines.delay(1500)
        kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.Default) { runCatching { LibPics.kept(app, libRev) } }
    }

    androidx.compose.runtime.CompositionLocalProvider(LocalLibRev provides libRev) {
    var backDrag by remember { mutableFloatStateOf(0f) }
    val sb = if (LocalHardware.current) 2 else app.prefs.swipeBack   // device view: MENU on the wheel is the only back
    // not on Now Playing: its seek bar starts inside the edge zone on phones, so dragging the knob closed the player
    val backEnabled = sb != 2 && nav.sheet == null && nav.nameDialog == null && !nav.nowPlaying && nav.stack.size > 1
    val edgePx = with(androidx.compose.ui.platform.LocalDensity.current) { 22.dp.toPx() }
    // Now Playing: edge only, or dragging the seek bar / swiping the cover counted as "back"
    val swipeZone = if (sb == 1 || nav.nowPlaying || app.prefs.swipeRowRight != 0) edgePx else 1e9f // iPhone-style: swipe right anywhere goes back (Now Playing keeps the edge, its cover swipes skip tracks)
    // Now Playing opening, 0 -> 1 (owner, 13 Dec, motion pick 1B): it grows out of the bar on the mockup's curve while the page behind sinks, blurs
    // and dims; closing is the reverse. One transition, so the player stays until it has shrunk back into the bar. Instant with Animations off
    val npT = androidx.compose.animation.core.updateTransition(nav.nowPlaying, label = "nowPlaying")
    val npP = npT.animateFloat({
        if (!Tweaks.motion || nav.npPulling) androidx.compose.animation.core.snap() else tween(if (targetState) NpReveal.OPEN_MS else NpReveal.CLOSE_MS, easing = OpenEase)
    }, label = "npOpen") { if (it) 1f else 0f }
    // pulled down by hand the page behind comes back with the finger; the pull is over once the player has gone
    val npOpen = remember(npP) { androidx.compose.runtime.derivedStateOf { npP.value * (1f - nav.npPull).coerceIn(0f, 1f) } }
    androidx.compose.runtime.SideEffect { nav.trip.p = npP; nav.trip.pulled = { nav.npPulling || nav.npPull > 0f } }
    val npStill = remember(npP) { androidx.compose.runtime.derivedStateOf { npOpen.value == 0f && backDrag == 0f } }
    val npWhole = remember(npP) { androidx.compose.runtime.derivedStateOf { npT.currentState && npT.targetState && npP.value == 1f && nav.npPull == 0f && !nav.npPulling && backDrag == 0f } }
    androidx.compose.runtime.SideEffect { nav.grounds.rests = npStill; nav.grounds.open = npWhole }
    LaunchedEffect(npT.currentState, npT.targetState) { if (!npT.currentState && !npT.targetState) { nav.npPull = 0f; nav.npPulling = false } }
    Box(
        // every touch-down is noted, so a menu opened by a ⋯ unfolds from that button (pick 3B)
        Modifier.fillMaxSize().onGloballyPositioned { nav.grounds.placed(it) }.recordTaps().edgeSwipeBack(backEnabled, swipeZone, { backDrag = it }) { if (nav.nowPlaying) nav.nowPlaying = false else nav.pop() },
    ) {
        val modern = LocalStyle.current.modern
        androidx.compose.runtime.SideEffect { Lively.modern = modern }
        // the iPod theme has no tabs: its stack must always start at Home (a Modern tab root like Settings would make Back exit)
        if (!modern && nav.stack.first() != Screen.Home) androidx.compose.runtime.SideEffect { if (nav.stack.first() != Screen.Home) nav.stack.add(0, Screen.Home) }
        // and the reverse on switching to Modern: a tab screen pushed on top of Home becomes its own tab root, so the nav highlights it
        if (modern && nav.stack.size > 1 && Tab.entries.any { it.root == nav.top }) androidx.compose.runtime.SideEffect { Tab.entries.firstOrNull { it.root == nav.top }?.let { nav.selectTab(it) } }
        BackHandler(enabled = modern && !ui.pickerOpen && nav.sheet == null && nav.nameDialog == null && !nav.nowPlaying && nav.stack.size == 1 && nav.top != Screen.Home) { nav.selectTab(Tab.HOME) }
        // what is covered (Now Playing, a menu, a dialog) must not take D-pad focus: Down used to walk into the page underneath
        BoxWithConstraints(Modifier.fillMaxSize().focusProperties { canFocus = !(nav.nowPlaying || nav.sheet != null || nav.nameDialog != null) }) {
        // Modern: a rail on landscape and square screens (the RG Rotate), the tab bar when held upright, tablets and the open Fold too (as the web)
        val rail = modern && NavRailRule.useRail(maxWidth.value, maxHeight.value)
        // under the full player the pages and the tab bar are hidden from screen readers too (TalkBack reached the covered tab bar, the walk saw it
        // as five unnamed buttons under Now Playing's slots, 2 Dec)
        Row(Modifier.fillMaxSize().npSink(npOpen, { nav.grounds.playerCovers }) { npT.currentState != npT.targetState }.spot(nav.trip.page).then(if (nav.nowPlaying) Modifier.clearAndSetSemantics { } else Modifier)) {
        if (rail) NavRail(nav)
        // behind the player bar: the page's own colour, as the tab bar under it (it showed the plain dark as a band round the bar, owner 18 Dec, 2h3)
        val plainFoot = modern && !rail
        androidx.compose.runtime.SideEffect { nav.grounds.framed = plainFoot }
        Column(Modifier.weight(1f).fillMaxHeight().graphicsLayer { translationX = if (nav.nowPlaying) 0f else backDrag }
            .then(if (plainFoot) Modifier.pageGround { if (nav.grounds.still && nav.grounds.pageCovers(nav.top)) androidx.compose.ui.geometry.Rect(0f, 0f, size.width, nav.grounds.pages.height.toFloat()) else null } else Modifier)) {
            Box(Modifier.weight(1f).onSizeChanged { nav.grounds.pages = it }.onPlaced { Lively.foot = it.rootRect().bottom; ChipPullTarget.width = it.size.width.toFloat() }) {
                // going from one tab to another the pages slide past each other, the way the tabs are laid out (owner, 17 Dec, pick 3A; the web's moves.js):
                // the page left stays on screen until it has gone. Every other change as before:
                // the incoming screen only moves (the old one is not kept composed, so it stays cheap): deeper slides in, a tab cross-fades
                // with a small rise, Back fades in because the swipe-back drag already moved the page (PageMove, as the web's pages)
                val depth = nav.stack.size
                val stateHolder = androidx.compose.runtime.saveable.rememberSaveableStateHolder()
                // a page that was left forgets its place: opened again it began half way down, without its cover and its buttons (24 Dec, 4e9)
                val kept = androidx.compose.runtime.saveable.rememberSaveable { ArrayList<String>() }
                val open = nav.stack.toList()
                LaunchedEffect(open) {
                    PageKeep.gone(kept, open).forEach { stateHolder.removeState(it); kept.remove(it) }
                    PageKeep.key(open.size, open.last()).let { if (it !in kept) kept.add(it) }
                }
                val lastDepth = remember { androidx.compose.runtime.mutableIntStateOf(depth) }
                val move = PageMove.of(Tweaks.motion, lastDepth.intValue, depth, sameTop = false)
                androidx.compose.runtime.SideEffect { lastDepth.intValue = depth }
                val tabs = remember { TabSlide() }
                val slide = tabs.to(nav.top, modern && Lively.on && move == PageMove.TAB)
                LaunchedEffect(slide) { if (slide.way != 0) { slide.at.animateTo(1f, tween(500, easing = OutEase)); tabs.done(slide) } }
                for (shown in listOfNotNull(tabs.leaving, nav.top)) androidx.compose.runtime.key(shown) {
                    val leaving = shown != nav.top
                    val start = remember { if (slide.way != 0) PageMove.NONE.start else move.start }
                    // a page come back to keeps its rows still (pick 4A: they cascade only on its first appearance)
                    val back = remember { move == PageMove.BACK }
                    val p = remember { androidx.compose.animation.core.Animatable(if (start == PageMove.NONE.start) 1f else 0f) }
                    LaunchedEffect(Unit) { if (p.value < 1f) p.animateTo(1f, pageSpring()) }
                    if (!leaving) androidx.compose.runtime.SideEffect { nav.grounds.way = p; nav.grounds.slide = slide; nav.grounds.tabs = tabs }
                    Box(Modifier.fillMaxSize().graphicsLayer {
                        val left = 1f - p.value
                        translationX = left * start.slide0 * size.width + (if (leaving) -slide.at.value else 1f - slide.at.value) * slide.way * size.width
                        translationY = left * start.rise0 * density
                        alpha = start.alpha0 + (1f - start.alpha0) * p.value
                        // fades each drawing as it is drawn instead of the whole page into a full-screen buffer first (the buffer cost ~48 MB, 10 Nov)
                        compositingStrategy = androidx.compose.ui.graphics.CompositingStrategy.ModulateAlpha
                    }) {
                        // each screen on the back stack keeps its saved state (a list's scroll position), so Back returns to the same place in it
                        val key = PageKeep.key(nav.stack.size, shown)
                        androidx.compose.runtime.CompositionLocalProvider(LocalPageBack provides back, LocalPageLeaving provides leaving, LocalGroundOf provides shown) { stateHolder.SaveableStateProvider(key) { ScreenContent(shown, nav, snap) } }
                        // the song's chip at the top right while no header shows it (the page scrolled, or one without it, as Settings and Search)
                        if (modern && !leaving) PinnedChip(snap, nav, Modifier.align(Alignment.TopEnd).statusBarsPadding().padding(top = 14.dp, end = 12.dp))
                    }
                }
                AccountCatcher(sliding = tabs.leaving != null, nav, Modifier.align(Alignment.TopEnd).statusBarsPadding())
            }
            // music playing on another of this user's devices while this phone is quiet: a remote bar instead (Spotify Connect style)
            // only WHICH device (not its moving position) is read here, so the poll every few seconds does not recompose the whole screen
            val remoteId by remember { androidx.compose.runtime.derivedStateOf { app.connect.remoteNow()?.id } }
            // while typing, the keyboard covers the bars below but their room was still kept: on a short phone (an S22 with display zoom up) the
            // results were cut off half way down an empty band. They step aside until the keyboard goes.
            val typing = androidx.compose.foundation.layout.WindowInsets.ime.getBottom(androidx.compose.ui.platform.LocalDensity.current) > 0
            // what is downloading, above the mini player, wherever you are (owner, 1 Nov: it took ten menus to find out)
            // no "…" bar above the player: the page gets the room, downloads are on the Downloads page (owner, 15 Dec, queue 1o5)
            // what the DJ is doing after a press of the mic (as the web's DJ bar): listening, what it heard, thinking
            if (!typing && !nav.nowPlaying && !LocalHardware.current) DjStatusBar()
            if (typing) Unit
            else if (remoteId != null && !snap.playing && !nav.nowPlaying && modern && !LocalHardware.current) {
                AnimatedVisibility(remember { androidx.compose.animation.core.MutableTransitionState(false).apply { targetState = true } }, enter = slideInVertically(androidx.compose.animation.core.spring(0.8f, 380f)) { it } + androidx.compose.animation.fadeIn(tween(160))) { RemoteMiniPlayer(remoteId!!) }
            } else {
                // a pick of another song brings a bar closed with its ✕ back (a restart does too: miniTucked is not saved)
                val firstPlays = remember { snap.plays }
                LaunchedEffect(snap.plays) { if (snap.plays != firstPlays) app.ui.tuckMini(false) }
                val docked = modern && MiniDock.docked(app.ui.miniTucked, app.ui.miniCoverOnly)
                val showMini = snap.track != null && (!nav.nowPlaying || nav.npPulling) && (modern || nav.top != Screen.Home) && !LocalHardware.current && (!modern || MiniDock.barShows(app.ui.miniTucked, app.ui.miniCoverOnly, nav.npPulling))
                val miniState = remember { androidx.compose.animation.core.MutableTransitionState(false) }
                // the bar folds down into the cover in the tabs (its ✕) and grows back out of it; otherwise it slides up and fades as before
                val dockMove = remember { androidx.compose.runtime.mutableStateOf(false) }
                // Now Playing growing out of the bar or shrinking back into it (pick 1B): the bar fades out under it, and back in as it lands
                val npMove = remember { androidx.compose.runtime.mutableStateOf(false) }
                if (miniState.targetState != showMini) {
                    dockMove.value = docked || (miniState.currentState == false && app.ui.miniTuckedOnce)
                    npMove.value = Tweaks.motion && npT.currentState != npT.targetState
                    miniState.targetState = showMini
                }
                // toward the chip at the top right (it was the tab bar's middle)
                val toDock = androidx.compose.ui.graphics.TransformOrigin(0.94f, -9f)
                val enter = if (nav.npPulling) androidx.compose.animation.EnterTransition.None
                    else if (npMove.value) androidx.compose.animation.fadeIn(tween(200, NpReveal.CLOSE_MS - 200))
                    else if (dockMove.value && Tweaks.motion) androidx.compose.animation.scaleIn(androidx.compose.animation.core.spring(0.62f, 420f), initialScale = .12f, transformOrigin = toDock) + androidx.compose.animation.fadeIn(tween(140))
                    else slideInVertically(androidx.compose.animation.core.spring(0.8f, 380f)) { it } + androidx.compose.animation.fadeIn(tween(160))
                val exit = if (npMove.value) fadeOut(tween(120))
                    // (carried there by the finger, it is the chip already and only fades under the real one)
                    else if (dockMove.value && BarDrag.landed) fadeOut(tween(110))
                    else if (dockMove.value && Tweaks.motion) androidx.compose.animation.scaleOut(tween(260, easing = androidx.compose.animation.core.FastOutLinearInEasing), targetScale = .1f, transformOrigin = toDock) + fadeOut(tween(220, 60))
                    else fadeOut(tween(160))
                // the bar slides up from the bottom the first time a song starts (and when coming back from the full player); it fades out as the full player opens, the cover flies on
                AnimatedVisibility(miniState, enter = enter, exit = exit) {
                    snap.track?.let { MiniPlayer(snap, nav) }
                }
            }
            if (modern && !rail && !typing) BottomNav(nav)
        }
        }
        }
        // a cover flying from its card to the album page it opened, or home again (pick 2B)
        CoverFlightLayer()
        SparkLayer(LocalScheme.current.accent)
        ChipPullLayer(snap)
        SiftLayer()
        NpScrim(npOpen) { nav.grounds.playerCovers }
        // the full player grows out of the bar that was tapped (pick 1B: npReveal; it was a slide up from the bottom) and its cover flies into the
        // big one (sharedCover); closing shrinks it back into the bar. Nothing of its own moves in or out: npP is the whole of it
        npT.AnimatedVisibility(
            { it },
            enter = androidx.compose.animation.EnterTransition.None,
            exit = androidx.compose.animation.ExitTransition.None,
        ) {
            // (with nothing of its own moving, AnimatedVisibility took the player away the moment it closed: this keeps it until it has shrunk into the bar, CoverTripTest)
            transition.animateFloat({ if (!Tweaks.motion || nav.npPulling) androidx.compose.animation.core.snap() else tween(NpReveal.CLOSE_MS) }, label = "npStays") { if (it == androidx.compose.animation.EnterExitState.PostExit) 0f else 1f }
            Box(Modifier.npReveal(npP, { nav.npPull }) { if (nav.npPulling) nav.npBar.rect() ?: nav.npFrom else nav.npFrom }.graphicsLayer { translationX = backDrag }.focusProperties { canFocus = nav.sheet == null && nav.nameDialog == null }) {
            androidx.compose.runtime.CompositionLocalProvider(LocalPlayerNav provides nav) { NowPlayingScreen(snap, nav) }
        } }
        NpCoverLayer(nav.trip, snap.track?.artKey, moving = npT.currentState != npT.targetState || npT.isRunning)
        PressWhileClosing({ npT.currentState && !npT.targetState }) { nav.npBar.rect() ?: nav.npFrom }
        // the DJ helper (2g5): its button above the bar on every page, its light over the pages and Now Playing
        // (above another device's strip too: with no song on this phone it lay on the strip's Next, 22 Dec 3k1)
        val strip by remember { androidx.compose.runtime.derivedStateOf { app.connect.remoteNow() != null } }
        if (modern && !AudioFoot.busy) Box(Modifier.padding(bottom = AudioFoot.lift)) { DjHelperLayer(nav, barUp = snap.track != null || strip) }
        // the full-screen player draws its menus in design I itself (LivingSleeve.DesignSheet)
        if (!(nav.nowPlaying && nav.designSheets)) nav.sheet?.let { s -> ActionSheet(s.title, s.subtitle, s.classic ?: (s.tiles + s.items), spec = s) { nav.sheet = null } }
        nav.nameDialog?.let { done -> NameDialog(done, nav.nameDialogRename) { nav.nameDialog = null; nav.nameDialogRename = null } }
    }
    }
}

private fun docked0(app: com.ipodemu.App, modern: Boolean, rail: Boolean) = modern && !rail && MiniDock.docked(app.ui.miniTucked, app.ui.miniCoverOnly)

@Composable
private fun ScreenContent(screen: Screen, nav: PlayerNav, snap: PlayerSnap) {
    when (screen) {
        Screen.Home -> HomeScreen(nav, snap)
        is Screen.Lib -> LibraryScreen(screen.kind, nav, snap)
        is Screen.Detail -> DetailScreen(screen, nav, snap)
        is Screen.EditPlaylist -> EditPlaylistScreen(screen.id, nav, snap)
        is Screen.Made -> MadeScreen(screen, nav, snap)
        is Screen.Shared -> SharedScreen(screen, nav, snap)
        // found online: its cover's colour as an album in the library wears it, the marks and Play too (1o6, 25 Dec)
        is Screen.CatalogSong -> CoverColouredIf(LocalStyle.current.modern, screen.song.artUrl) { CatalogSongScreen(screen, nav, snap) }
        is Screen.CatalogAlbum -> CoverColouredIf(LocalStyle.current.modern, screen.album.artUrl) { CatalogAlbumScreen(screen, nav, snap) }
        Screen.Search -> SearchScreen(nav, snap)
        Screen.Queue -> QueueScreen(nav, snap)
        Screen.Settings -> SettingsScreen(nav)
        Screen.Dashboard -> SettingsScreen(nav, dashboard = true)
        is Screen.Legal -> if (screen.privacy) LegalScreen(nav, "Privacy", LegalDocs.PRIVACY) else LegalScreen(nav, "Licences", LegalDocs.LICENCES)
        Screen.Offline -> OfflineScreen(nav)
        Screen.Downloads -> DownloadsScreen(nav)
        Screen.Music -> MusicMenu(nav)
        Screen.Library -> ExploreScreen(nav, snap)
        Screen.Sources -> LibraryHome(nav)
        Screen.Devices -> DevicesScreen()
        Screen.Jam -> JamScreen()
        is Screen.Together -> TogetherScreen(nav, screen.invite)
        Screen.Account -> AccountScreen()
        Screen.DownloadLog -> DownloadsScreen()
        Screen.Headphones -> HeadphoneTestScreen()
        Screen.Import -> ImportScreen()
        is Screen.ImportSongs -> ImportSongsScreen(screen.id)
        Screen.Radio -> RadioScreen(nav, snap)
        is Screen.RadioStation -> RadioStationScreen(screen, nav, snap)
        is Screen.HomeAll -> HomeAllScreen(screen.id, nav)
        Screen.Stations -> StationsScreen(nav)
    }
}

// ---- shared pieces ------------------------------------------------------------------------------------------------

/** iPod-OS style title bar: glossy Back pill on the left, centred bold title, actions on the right. */
@Composable
fun TopBar(title: String, nav: PlayerNav?, showBack: Boolean, actions: @Composable () -> Unit = {}) {
    if (LocalStyle.current.modern) { ModernTopBar(title, if (showBack && nav != null && nav.stack.size > 1) ({ nav.pop() }) else null, actions); return }
    val sc = LocalScheme.current
    Box(
        Modifier.fillMaxWidth().height(52.dp)
            .background(Brush.verticalGradient(listOf(Color(0x33FFFFFF), Color(0x0FFFFFFF)))),
    ) {
        if (showBack && nav != null) GlossPill("Back", { nav.pop() }, Modifier.align(Alignment.CenterStart).padding(start = 12.dp), icon = Glyph.BACK, height = 32.dp)
        KitTxt(title, KitStyle.BODY, ipod = 17f, modifier = Modifier.align(Alignment.Center).padding(horizontal = 96.dp), weight = FontWeight.Bold, align = TextAlign.Center)
        Row(Modifier.align(Alignment.CenterEnd).padding(end = 12.dp), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) { actions() }
        Box(Modifier.align(Alignment.BottomCenter).fillMaxWidth().height(1.dp).background(sc.onBg.copy(alpha = .14f)))
    }
}

/** A small ring turning: the only sign a tapped song is still being found (search, owner 10 Dec night). Slower with motion off. */
@Composable
internal fun TinySpin(modifier: Modifier, color: Color) {
    val turn by androidx.compose.animation.core.rememberInfiniteTransition(label = "spin").animateFloat(0f, 360f,
        androidx.compose.animation.core.infiniteRepeatable(tween(if (Tweaks.motion) 800 else 2400, easing = androidx.compose.animation.core.LinearEasing)), label = "turn")
    androidx.compose.foundation.Canvas(modifier.graphicsLayer { rotationZ = turn }) {
        drawArc(color, 0f, 270f, false, style = androidx.compose.ui.graphics.drawscope.Stroke(2.dp.toPx(), cap = androidx.compose.ui.graphics.StrokeCap.Round))
    }
}

/** mark B's green (the web's .own-tick, #4ee0a1) */
private val OwnGreen = Color(0xFF4EE0A1)

/** The library mark's colour (owner, 12 Dec, option 6: a round tick on the cover's corner in the format's colour, the web's "FLAC ✓" pill colours from
 *  the shared tokens): Hi-Res gold, lossless the page's [theme] colour (4s6), lossy blue; null for a song that is not in the library (streamed). */
internal fun libraryMarkColour(t: Track, theme: Color): Color? {
    if (t.source == com.ipodemu.library.TrackSource.CLOUD) return null
    if (t.hiRes) return KitTokens.fmtHiRes
    val facts = AudioFacts.of(t)
    val lossless = facts?.lossless ?: (t.filePath.ifEmpty { t.path }.substringAfterLast('.', "").lowercase() in setOf("flac", "alac", "wav", "aiff", "aif", "ape", "wv", "dsf", "dff"))
    return if (lossless) theme else KitTokens.fmtLossy
}

@Composable
fun TrackRow(
    t: Track, nav: PlayerNav, snap: PlayerSnap, onPlay: () -> Unit, modifier: Modifier = Modifier,
    showArt: Boolean = true, index: Int? = null, sheetExtra: List<SheetItem> = emptyList(), sheetExtraFor: ((Track) -> List<SheetItem>)? = null,
    picked: Boolean? = null, onPick: (() -> Unit)? = null, kind: String? = null,
    /** Search's one list (owner, 10 Dec: "…"; mark B): a small green tick on the cover and "…" first
     *  in the line under the title, as on the web */
    owned: Boolean = false,
    /** false: no length and no menu button (a playlist's Edit mode puts its own buttons there) */
    showMenu: Boolean = true,
) {
    val app = LocalApp.current
    val sc = LocalScheme.current
    val fav by app.userData.favState(t)   // per-track state: a favourite toggle recomposes only this row
    val hiRes = remember(t, AudioFacts.version) { t.hiRes }   // not worked out again on every recomposition while scrolling
    // the web's label: the codec, Hi-Res, and a tick only when kept on this phone (owner, 13 Dec, 1b6/1b9)
    val fmtLabel = rememberRowLabel(t)
    val isCurrent = snap.track?.path == t.path
    val rCode = app.prefs.swipeRowRight; val lCode = app.prefs.swipeRowLeft
    // built once per (track, favourite, settings): stable objects keep the row's pointer handlers from restarting
    val hw = LocalHardware.current   // the faithful device view has no swipe shortcuts
    // a narrow screen (a phone, or the 480 dp wide RG Rotate with its 80 dp rail): the badges would leave the title room for 7 letters, so the source badge goes and Hi-Res moves under the title
    val cfg = androidx.compose.ui.platform.LocalConfiguration.current
    // (by the list's own width: in a side column of an unfolded Fold the screen is wide but the row is not, 2e0)
    val room = LocalRowRoom.current
    val narrow = RowRoom.narrow(room, cfg.screenWidthDp)
    // big text on a narrow phone: the time steps aside so the title keeps its room (ListFit; it is in the song's menu and on Now Playing)
    val showTime = RowRoom.keepsTime(room) && ListFit.showTime(RowRoom.width(room, cfg.screenWidthDp).toFloat(), cfg.fontScale)
    // a download tag (running, recently finished, failed, or "New download" for a Cloud song past the hour) takes a third line under the artist;
    // the "New download" marker is left to the row's own badge where that is shown
    // the source tag on every song, one source or several (owner, 5 Dec: "…"):
    // at the right on a wide screen, small before the artist on a phone
    val badgeShown = Tweaks.badges
    // a playlist's page (PlaylistLookUi.kt): fewer, calmer tags, the download state as a pill, the playing row tinted
    val look = LocalPlaylistLook.current
    // a full page (0z, owner 12 Dec: "…"): the heart, + and ⋯ are 24 dp icons in 48 dp taps, long names wrap
    val full = LocalFullPage.current
    val tapDp = if (full) FullPage.ROW_TAP.dp else 44.dp; val iconDp = if (full) FullPage.ROW_ICON.dp else 18.dp
    // the 48 dp taps take more of the row: there the time steps aside sooner, so the name keeps its room (it is in the song's menu and on Now Playing)
    val timeRoom = !full || FullPage.rowTime(RowRoom.width(room, cfg.screenWidthDp).toFloat(), cfg.fontScale)
    // a song that is no file here is just a song: its row says nothing about that, as the web's (4l0)
    @Suppress("NAME_SHADOWING") val owned = owned || com.ipodemu.library.TapToEar.byName(t)
    val cloud = t.source == com.ipodemu.library.TrackSource.CLOUD
    // an album's song that is no file here: once it can be heard its row says what it streams as (4l8)
    val coming = index != null && com.ipodemu.library.TapToEar.byName(t)
    val heard = if (coming) rememberHeard(t.title, t.artist, albumHearing, t.path) else null
    // on an album's page a song whose file is in looks like every other one: no Streaming badge, no "Recently downloaded" (4l8); a download that runs still says so
    val quiet = LocalQuietCloud.current
    val tagged = !coming && isTagged(t, showNew = !quiet && !badgeShown && look == null, showRecent = !quiet)
    val offlineDim = snap.signal == com.ipodemu.playback.SignalState.OFFLINE && !remember(t.path, snap.signal) { app.player.onPhone(t) }
    val right = remember(t, fav, rCode, hw) { if (hw) null else swipeAction(rCode, app, t, fav) }
    val left = remember(t, fav, lCode, hw) { if (hw) null else swipeAction(lCode, app, t, fav) }
    SwipeRow(right = right, left = left, modifier = modifier) {
    val focus = androidx.compose.ui.platform.LocalFocusManager.current
    // tapping the song that is already playing opens the player (or resumes it) instead of starting it over; any tap puts the keyboard away
    val keyboard = androidx.compose.ui.platform.LocalSoftwareKeyboardController.current
    val tap = { focus.clearFocus(); keyboard?.hide(); if (picked != null && onPick != null) onPick() else if (isCurrent) { if (!snap.playing) app.player.toggle(); nav.openFromCover("row:" + t.path) } else onPlay() }
    IpodRow(onClick = tap, onLong = { openTrackSheet(app, nav, t, sheetExtra + (sheetExtraFor?.invoke(t) ?: emptyList())) }, height = if (tagged) (if (look != null) 80.dp else 74.dp) else if (look != null) 60.dp else 56.dp,
        // the playing song lit in every list (item 23): a playlist with a look uses its cover's colour, every other list (album, Favourites,
        // search, Explore) the accent
        modifier = Modifier.playlistNowRow(look, isCurrent).then(if (look == null && isCurrent) Modifier.clip(RoundedCornerShape(16.dp)).background(sc.accent.copy(alpha = .14f)) else Modifier)
            // no signal: a song that isn't on the phone is dimmed (as Spotify greys it); a tap still queues it, it plays when the signal is back
            .then(if (offlineDim) Modifier.alpha(KitTokens.DISABLED) else Modifier),
        leading = {
            // choosing several songs: the cover stays, with a tick on it (an album's numbered list gets the tick alone)
            if (picked != null && showArt) Box(Modifier.size(42.dp)) {
                LocalCoversSeen.current?.get(com.ipodemu.library.MixedResults.recordingKey(t.title, t.artist))?.let { RemoteArtImage(it, Modifier.fillMaxSize(), corner = 8.dp) } ?:
                ArtImage(t.artKey, Modifier.fillMaxSize().flungIn(), thumb = true, corner = 8.dp)
                PickTick(picked, Modifier.align(Alignment.BottomEnd))
            } else if (picked != null) Box(Modifier.size(42.dp).clip(CircleShape).background(if (picked) sc.accent else Color(0x22FFFFFF)).semantics { stateDescription = if (picked) "Selected" else "Not selected" }, contentAlignment = Alignment.Center) {
                GlyphIcon(if (picked) Glyph.CHECK else Glyph.PLUS, Modifier.size(20.dp), if (picked) Color.Black else sc.onBg)
            } else if (showArt) Box(Modifier.size(42.dp)) {
                LocalCoversSeen.current?.get(com.ipodemu.library.MixedResults.recordingKey(t.title, t.artist))?.let { RemoteArtImage(it, Modifier.fillMaxSize().sharedCoverFrom("row:" + t.path, nav, 8.dp), corner = 8.dp) } ?:
                ArtImage(t.artKey, Modifier.fillMaxSize().flungIn().sharedCoverFrom("row:" + t.path, nav, 8.dp), thumb = true, corner = 8.dp)
                if (isCurrent) Box(Modifier.fillMaxSize().background(Color(0x66000000)), contentAlignment = Alignment.Center) {
                    EqualizerBars(Modifier.size(22.dp), snap.playing, Color.White)
                }
                // the tick only for a song kept on this phone, in its format's colour (owner, 13 Dec, 1b6: "…"); the label says the codec
                val mark = remember(t, AudioFacts.version, app.offline.stateRev, sc.accent) { libraryMarkColour(t, sc.accent)?.takeIf { app.offline.stateOf(t.path) == com.ipodemu.library.offline.OfflineState.DONE } }
                if (mark != null) Box(Modifier.align(Alignment.BottomEnd).offset(4.dp, 4.dp).size(18.dp).clip(CircleShape).background(sc.bottom).padding(2.dp)
                    .clip(CircleShape).background(mark).semantics { contentDescription = "Downloaded" }, contentAlignment = Alignment.Center) {
                    GlyphIcon(Glyph.CHECK, Modifier.size(10.dp), Color(0xFF0F1014))
                }
            } else if (index != null) {
                Box(Modifier.width(30.dp), contentAlignment = Alignment.Center) {
                    if (isCurrent) EqualizerBars(Modifier.size(18.dp), snap.playing, sc.accent) else if (LocalStyle.current.modern) MonoLabel("$index", size = 13f, upper = false) else KitTxt("$index", KitStyle.SMALL, ipod = 14f, color = sc.onBgDim)
                }
            }
        },
        trailing = {
            // (the 48 dp taps of a full page sit side by side: their own room is the gap)
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(if (full) 0.dp else 8.dp)) {
                // on the phone for listening without signal (a dim mark while it is still on its way)
                DownloadedMark(t.path, 15.dp)
                // the heart and the small rounded "+" on every row, as the web's (owner, 12 Dec, 0r: mark, time, heart, +, ⋯)
                if (!LocalNoHearts.current && showMenu) Box(Modifier.lively(sparks = true).size(tapDp).semantics { contentDescription = if (fav) "Remove from liked songs" else "Add to liked songs" }
                    .clickable(null, RoundShade) { app.userData.toggleFavorite(t) }, contentAlignment = Alignment.Center) {
                    GlyphIcon(if (fav) Glyph.HEART_FILLED else Glyph.HEART, Modifier.size(iconDp), if (fav) sc.accent else rowDim())
                } else if (fav && !LocalNoHearts.current) GlyphIcon(Glyph.HEART_FILLED, Modifier.size(18.dp), sc.accent)
                val timed = t.durationMs > 0 && showTime && timeRoom && showMenu
                // (the tags and the time keep their gap on a full page too, whose taps bring their own room: on a tablet they stood against each other, 23 Dec)
                if (!narrow || timed) Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                if (look != null) {
                    // only what says something: Hi-Res, and Streaming (a song not filed into the library yet); a phone puts them before the artist
                    // search is one catalog (owner, 11 Dec): a row marked "…" has no "Jellyfin" chip
                    // beside Jellyfin's mark the label and the mark share a colour (4p4, 4p5)
                    val byMark = KitTags.besideMark(hiRes)
                    if (!narrow && Tweaks.badges) { fmtLabel?.let { PlTag(it, if (hiRes) TagKind.HIRES else TagKind.PLAIN, tone = byMark.takeIf { !owned && t.source == com.ipodemu.library.TrackSource.JELLYFIN }) }; if (!owned) { if (cloud) PlTag(com.ipodemu.library.SourceLabel.badge(t.source), TagKind.CLOUD) else SourceBadge(t.source, mark = byMark) } }
                } else {
                    if (hiRes && !narrow) HiResBadge()
                    if (!narrow && !owned && !(quiet && cloud)) SourceBadge(t.source, mark = KitTags.besideMark(hiRes))
                }
                // times are DM Mono in design I, so the columns of digits line up
                if (timed) { val d = remember(t.durationMs) { fmtTime(t.durationMs) }; if (LocalStyle.current.modern) MonoLabel(d, size = 13f, color = rowDim(), upper = false) else KitTxt(d, KitStyle.SMALL, ipod = 13f, color = rowDim()) }
                }
                // no "+" on the row since 21 Dec (owner, 3l2: "mockup verison"): adding to a playlist is in the ⋯ sheet
                val moreLabel = remember(t.title) { "More options for ${t.title}" }
                Row(horizontalArrangement = Arrangement.spacedBy(0.dp), verticalAlignment = Alignment.CenterVertically) {
                if (showMenu) Box(Modifier.lively().size(if (full) tapDp else 44.dp).semantics { contentDescription = moreLabel }.clickable(null, RoundShade) { openTrackSheet(app, nav, t, sheetExtra + (sheetExtraFor?.invoke(t) ?: emptyList())) }, contentAlignment = Alignment.Center) {
                    GlyphIcon(Glyph.MORE, Modifier.size(if (full) iconDp else 22.dp), rowDim())
                }
                }
            }
        },
    ) { hi ->
        Column {
            // a long title wraps onto a second line, as the web's rows, rather than rolling sideways: caught mid-roll it read as cut and jumbled
            // (owner, 14 Dec, a shot of Home's Up next: "…"); the artist line drops the album when it won't fit
            KitTxt(t.title, KitStyle.BODY, ipod = 16f, color = if (hi) Color.White else if (isCurrent) sc.accent else sc.onBg, weight = if (isCurrent) FontWeight.Bold else FontWeight.Medium, maxLines = 2)
            // search rows say what they are first ("Song · …"), as on the web (owner, 7 Nov: "…")
            // too long for the row even a little smaller: the album goes whole and the artist stays (owner, 7 Dec: artist names were cut with "…")
            // (asked again when the row gets another width: a phone unfolded or turned kept the album away from the rows it had shown small, 23 Dec)
            val rowWidth = RowRoom.width(room, cfg.screenWidthDp)
            var dropAlbum by remember(t.path, kind, rowWidth, cfg.fontScale) { mutableStateOf(false) }
            val sub = remember(t.artist, t.album, kind, dropAlbum) { NoCut.songLine(kind, t.artist, t.album, dropAlbum) }
            val tooLong = remember(t.path, kind, rowWidth, cfg.fontScale) { { dropAlbum = true } }
            val lead = look != null && narrow && Tweaks.badges
            if (heard != null) { val said = com.ipodemu.library.TapToEar.rowLabel(heard); KitTxt(if (narrow || sub.isEmpty()) said else "$said · $sub", KitStyle.SMALL, ipod = 13f, color = if (hi) Color(0xDDFFFFFF) else StreamingInk) }
            else if (owned) { if (sub.isNotEmpty()) KitTxt(sub, KitStyle.SMALL, ipod = 13f, color = if (hi) Color(0xDDFFFFFF) else sc.onBgDim, onTooLong = tooLong) }
            else if (lead) Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                fmtLabel?.let { PlTag(it, if (hiRes) TagKind.HIRES else TagKind.PLAIN, small = true) }
                // the library's own source (Jellyfin) is the usual case and says nothing on a narrow row: it cut the artist short (owner, 13 Dec)
                if (cloud) PlTag(com.ipodemu.library.SourceLabel.badge(t.source), TagKind.CLOUD, small = true) else if (t.source != com.ipodemu.library.TrackSource.JELLYFIN) SourceBadge(t.source, compact = true)
                if (sub.isNotEmpty()) KitTxt(sub, KitStyle.SMALL, ipod = 13f, modifier = Modifier.weight(1f), color = if (hi) Color(0xDDFFFFFF) else sc.onBgDim, onTooLong = tooLong)
            } else if (look == null && narrow && Tweaks.badges) Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                if (hiRes) HiResBadge(compact = true)
                if (t.source != com.ipodemu.library.TrackSource.JELLYFIN && !(quiet && cloud)) SourceBadge(t.source, compact = true)
                if (sub.isNotEmpty()) KitTxt(sub, KitStyle.SMALL, ipod = 13f, modifier = Modifier.weight(1f), color = if (hi) Color(0xDDFFFFFF) else sc.onBgDim, onTooLong = tooLong)
            } else if (look == null && narrow && hiRes) Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                HiResBadge(compact = true)
                if (sub.isNotEmpty()) KitTxt(sub, KitStyle.SMALL, ipod = 13f, modifier = Modifier.weight(1f), color = if (hi) Color(0xDDFFFFFF) else sc.onBgDim, onTooLong = tooLong)
            } else if (sub.isNotEmpty()) KitTxt(sub, KitStyle.SMALL, ipod = 13f, color = if (hi) Color(0xDDFFFFFF) else sc.onBgDim, onTooLong = tooLong)
            if (tagged) DownloadTagLine(t, hi = hi, showNew = !badgeShown && look == null, pill = look != null)
        }
    }
    }
}

/** Colours match ipodsync's Listen page (.pill.src-*) so the two apps read as one system. */
private fun sourceColor(s: com.ipodemu.library.TrackSource): Color = when (s) {
    com.ipodemu.library.TrackSource.LOCAL -> Color(0xFF4EE0A1)
    com.ipodemu.library.TrackSource.IPOD -> Color(0xFF8B6BFF)
    com.ipodemu.library.TrackSource.JELLYFIN -> Color(0xFFFF6FAE)
    com.ipodemu.library.TrackSource.PLEX -> Color(0xFFE5A00D)
    com.ipodemu.library.TrackSource.NAS -> Color(0xFF5FB8E0)
    com.ipodemu.library.TrackSource.CLOUD -> Color(0xFF6DB3FF)   // the web's .badge.cloud text (blue)
}
/** The badge background: a tint of its own colour, except the new-download badge, which is the web's #14261c. */
private fun sourceBack(s: com.ipodemu.library.TrackSource, color: Color): Color =
    if (s == com.ipodemu.library.TrackSource.CLOUD) Color(0xFF12233B) else color.copy(alpha = 0.16f)

@Composable
private fun SourceBadge(source: com.ipodemu.library.TrackSource, compact: Boolean = false, mark: StatusTone = StatusTone.ACCENT) {
    if (!Tweaks.badges) return
    // Jellyfin by its mark alone (4n2), in the colour of the quality beside it (4p5)
    if (source == com.ipodemu.library.TrackSource.JELLYFIN) { JellyfinTag(mark, compact); return }
    val color = sourceColor(source)
    Box(Modifier.clip(RoundedCornerShape(50)).background(sourceBack(source, color)).padding(horizontal = if (compact) 5.dp else 7.dp, vertical = if (compact) 2.dp else 4.dp)) {
        val sp = if (compact) 10f else 11f
        KitTxt(com.ipodemu.library.SourceLabel.badge(source), KitStyle.SMALL, ipod = sp, color = color, weight = FontWeight.SemiBold, maxLines = 1)
    }
}

private fun swipeAction(code: Int, app: App, t: Track, fav: Boolean): SwipeAction? = when (code) {
    1 -> SwipeAction("Play next", Glyph.QUEUE, { Color(0xFF2A5FB0) }) { app.player.addNext(t); app.ui.say("“${t.title}” plays next") }
    2 -> SwipeAction(if (fav) "Remove from liked songs" else "Add to liked songs", if (fav) Glyph.CLOSE else Glyph.HEART_FILLED, { Color(0xFFD9427A) }) { app.userData.toggleFavorite(t) }
    3 -> SwipeAction("Add to queue", Glyph.PLUS, { Color(0xFF2A5FB0) }) { app.player.addToQueue(t); app.ui.say("Added “${t.title}” to the queue") }
    else -> null
}

/** Song info (3l5, as the web's): the file's facts, the name with what it is under it. */
internal fun songInfoSheet(t: Track): SheetSpec {
    val facts = SongFacts.of(t.album, t.year, t.durationMs, t.path, t.size, t.genre)
    // each fact with its value beside it, as the web's: only the names were drawn, no values at all (23 Dec). The iPod skins' list has one line a row
    return SheetSpec("Song info", t.title, facts.map { (k, v) -> SheetItem(k, Glyph.INFO, detail = v) {}.also { it.fact = true } }, classic = facts.map { (k, v) -> SheetItem("$k: $v", Glyph.INFO) {} }).also { it.colourOf = t.artKey }
}

/** What Song info lists, the same words as the web's (SongMenu.razor): album (year), length, format, size, genre. */
object SongFacts {
    fun of(album: String, year: Int, durationMs: Long, path: String, size: Long, genre: String): List<Pair<String, String>> = buildList {
        if (album.isNotEmpty()) add("Album" to album + if (year > 0) " ($year)" else "")
        val sec = durationMs / 1000
        add("Length" to if (sec >= 3600) "%d:%02d:%02d".format(sec / 3600, sec / 60 % 60, sec % 60) else "%d:%02d".format(sec / 60, sec % 60))
        path.substringAfterLast('.', "").takeIf { it.length in 2..5 && !it.contains('/') }?.let { add("Format" to it.uppercase()) }
        if (size > 0) add("Size" to "%.1f MB".format(size / 1048576.0))
        if (genre.isNotEmpty()) add("Genre" to genre)
    }
}

/** The song a song menu is about: on a live station the song on air (the library's own copy where there is one), null while the station has named none (as the web's). */
internal fun menuSong(app: App, t: Track): Track? {
    if (!com.ipodemu.library.LiveRadio.isLive(t)) return t
    val on = app.player.onAir?.takeIf { app.player.onAirPath == t.path && it.title.isNotBlank() && it.artist.isNotBlank() } ?: return null
    return app.library.findSong(on.title, on.artist) ?: catalogStub(app, on.artist, on.title, "", 0)
}

/** The one song menu, wherever a song's ⋯ is (4n6): a list's row, Up next, Now Playing. Only what belongs to the place is added: [extra] (a playlist's or the
 *  queue's moves) and [place], a row that opens the player's own options. */
fun openTrackSheet(app: App, nav: PlayerNav, t0: Track, extra: List<SheetItem> = emptyList(), place: SheetItem? = null) {
    val t = menuSong(app, t0)
    if (t == null) {   // a station that has not said what it plays: only what belongs to the place
        if (place != null) place.onClick() else nav.sheet = SheetSpec(t0.title, null, emptyList(), art = t0.artKey ?: "").also { it.bar = SongMenuShort.bar(extra) }
        return
    }
    val away = t.path.startsWith("catalog:")   // on air, and not in the library: nothing to queue or to send
    // the everyday choices first, in words, and the rarer ones one tap further in (owner, 7 Nov: "…"); as on the web
    val ud = app.userData
    // the four done most as tiles over the rows, as Now Playing's More and the web's song menu (owner, 28 Nov: "ONE APP")
    val tiles = ArrayList<SheetItem>()
    tiles += SheetItem("Play next", Glyph.NEXT) { app.player.addNext(t); app.ui.say("“${t.title}” plays next") }.also { it.enabled = !away }
    tiles += SheetItem("Add to queue", Glyph.QUEUE) { app.player.addToQueue(t); app.ui.say("Added “${t.title}” to the queue") }.also { it.enabled = !away }
    val items = ArrayList<SheetItem>()
    tiles += SheetItem(if (ud.isFavorite(t)) "Remove from liked songs" else "Add to liked songs", if (ud.isFavorite(t)) Glyph.HEART_FILLED else Glyph.HEART, selected = ud.isFavorite(t)) { val was = ud.isFavorite(t); if (away) heartCatalog(app, t.artist, t.title, t.album, t.durationMs) else ud.toggleFavorite(t); app.ui.say(if (was) "Removed “${t.title}” from liked songs" else "Added “${t.title}” to liked songs") }
    tiles += SheetItem("Add to playlist", Glyph.PLUS) { nav.sheet = playlistPicker(app, nav, t0) }
    // under the web's labels (GO TO, SHARE AND SAVE, FOR YOU AND THE DJ, MORE), so the long list reads in parts
    val G = SongMenuGroups
    if (t.isMusic && t.artist.isNotEmpty()) items += SheetItem("Go to artist", Glyph.ARTIST, group = G.GO_TO) { nav.nowPlaying = false; nav.push(Screen.Detail(DetailKind.ARTIST, t.albumArtist.ifEmpty { t.artist })) }
    if (t.isMusic && t.album.isNotEmpty()) items += SheetItem("Go to album", Glyph.ALBUM, group = G.GO_TO) { nav.nowPlaying = false; nav.push(Screen.Detail(DetailKind.ALBUM, t.albumKey)) }
    // the mockup's last two rows (owner, 21 Dec, 3l5), as on the web: a radio from this song's artist, and what the file is
    if (t.isMusic && t.artist.isNotEmpty()) items += SheetItem("Start a radio from this", Glyph.RADIO, group = G.GO_TO) { startRadio(app, com.ipodemu.library.primaryArtist(t.albumArtist.ifEmpty { t.artist }), t.title) }
    items += SheetItem("Song info", Glyph.INFO, group = G.GO_TO) { nav.sheet = songInfoSheet(t) }
    if (t.isMusic && !away) items += SheetItem("Share", Glyph.SHARE, group = G.SHARE_AND_SAVE) { shareTrack(app, t) }
    if (t.source == com.ipodemu.library.TrackSource.JELLYFIN && !away) {
        val off = app.offline.entry(t.path)
        if (off == null) items += SheetItem("Save offline", Glyph.DOWNLOADED, group = G.SHARE_AND_SAVE, detail = "Keep a copy on this phone, to play with no signal") { askQuality(app, nav, 1) { k -> val n = app.offline.enqueue(listOf(t), com.ipodemu.library.offline.OfflineReason.MANUAL, want = k); app.ui.say(if (n > 0) "Saving “${t.title}” offline" else "Already offline") } }
        else items += SheetItem(when (off.state) { com.ipodemu.library.offline.OfflineState.DONE -> "Remove from offline"; com.ipodemu.library.offline.OfflineState.FAILED -> "Save again"; else -> "Stop saving" }, if (off.state == com.ipodemu.library.offline.OfflineState.FAILED) Glyph.DOWN else Glyph.CLOSE, group = G.SHARE_AND_SAVE) {
            if (off.state == com.ipodemu.library.offline.OfflineState.FAILED) app.offline.enqueue(listOf(t), com.ipodemu.library.offline.OfflineReason.MANUAL) else app.offline.remove(t.path)
        }
    }
    items += extra.filter { it.group != G.MORE && it.enabled }   // (this list is the iPod skins' too: only what can be done)
    if (t.isMusic) items += SheetItem("Not for me", Glyph.CLOSE, group = G.FOR_YOU) {
        nav.sheet = SheetSpec("Not for me", t.title, listOf(
            SheetItem("Less like this", Glyph.MORE) { app.listened(com.ipodemu.library.ListenKind.LESS_LIKE_THIS, t); app.ui.say("Fewer songs like “${t.title}”") },
            SheetItem("Never pick this song", Glyph.CLOSE) { thumbsDown(app, t) },
        ))
    }
    // the iPod skins keep their list as it was: the four first (favourite last), then the rows, More… one tap further in
    val more = SheetItem("More", Glyph.MORE) { nav.sheet = trackMoreSheet(app, nav, t) }
    val classic = listOf(SheetItem("Play next", Glyph.PLAY, onClick = tiles[0].onClick), tiles[1], tiles[3], tiles[2]) + items + extra.filter { it.group == G.MORE } + more
    // short first (4d7, picked 23 Dec: C; the web's SongMenu.razor): the seven everyday actions, then More for this song with everything else, a step further
    val again = { openTrackSheet(app, nav, t0, extra, place) }
    val liked = ud.isFavorite(t)
    val rows = listOf(SheetItem(if (liked) "Liked" else "Like", if (liked) Glyph.HEART_FILLED else Glyph.HEART, onClick = tiles[2].onClick)) + SongMenuShort.everyday(items) + listOfNotNull(place)
    val rate = SheetItem("Rate", Glyph.STAR) { }.also { it.stars = ud.rating(t); it.onStars = { n -> ud.setRating(t, n) } }
    val rest = SongMenuShort.rest(items.filter { it.group != null } + rate + trackMoreSheet(app, nav, t).items + extra.filter { it.group == G.MORE })
    nav.sheet = SheetSpec(t.title, listOf(t.artist, t.album).filter { it.isNotEmpty() }.joinToString(" · ").ifEmpty { null }, rows, art = t.artKey ?: "", tiles = tiles.take(2) + SongMenuShort.step(nav, tiles[3], t.artKey, again), classic = classic).also { s ->   // (Play next, Add to queue and Add to playlist big, side by side: 4h8, 4i1)
        s.bar = SongMenuShort.bar(extra)
        s.more = SheetItem(SongMenuShort.MORE, Glyph.MORE, detail = SongMenuShort.what(rest)) { openTrackMore(nav, t, rest, again) }.also { it.opens = true }
    }
}

/** The song menu's second step (4d7): everything that is not done every day; what a row there opens comes back here. */
private fun openTrackMore(nav: PlayerNav, t: Track, rest: List<SheetItem>, back: () -> Unit) {
    val again = { openTrackMore(nav, t, rest, back) }
    nav.sheet = SheetSpec(SongMenuShort.MORE, t.title, rest.map { if (SongMenuShort.opens(it.label)) SongMenuShort.step(nav, it, t.artKey, again) else it }).also { it.back = back; it.colourOf = t.artKey }
}

/** More… on a song menu (the web's is the same four, in the same order): Rate…, The DJ and this song…, ✦ Hi-Res version…, Fix the match…. */
private fun trackMoreSheet(app: App, nav: PlayerNav, t: Track): SheetSpec {
    val items = ArrayList<SheetItem>()
    items += SheetItem("Rate", Glyph.STAR, group = SongMenuGroups.FOR_YOU) { nav.sheet = ratingSheet(app, t) }
    if (djSongAvailable(app, t)) items += SheetItem("The DJ and this song", Glyph.DJ, group = SongMenuGroups.FOR_YOU) { nav.sheet = djSongSheet(app, t) }
    if (hiResAllowed(app, t)) items += SheetItem("✦ Hi-Res version", Glyph.DOWNLOAD, group = SongMenuGroups.MORE) { nav.sheet = hiResAsk(app, t) }
    if (RemixUi.available(app, t)) items += SheetItem("Make a version", Glyph.EQ, group = SongMenuGroups.MORE) { RemixUi.open(app, nav, t) }
    if (t.isMusic) items += SheetItem("Fix the match", Glyph.SEARCH, group = SongMenuGroups.MORE) { musicBrainzSheet(app, nav, t) }
    return SheetSpec(t.title, "More", items)
}

/** The DJ's choice for a song is kept on the account by title and artist, so it needs a DJ and a name to key on. */
internal fun djSongAvailable(app: App, t: Track) = t.isMusic && app.player.djAvailable && com.ipodemu.playback.DjRules.songKey(t.title, t.artist).isNotEmpty()

/** The DJ's choice for this song, the one in force ticked. */
internal fun djSongSheet(app: App, t: Track): SheetSpec {
    val items = ArrayList<SheetItem>()
    for ((label, choice, on) in com.ipodemu.playback.DjRules.songMenu(app.player.djSettings, t.title, t.artist))
        items += SheetItem(label, Glyph.DJ, selected = on, group = "DJ") {
            app.player.setDjSong(t.title, t.artist, choice) { app.ui.say("Couldn't save the DJ choice: $it") }
            app.ui.say(when (choice) { true -> "The DJ will always introduce “${t.title}”"; false -> "The DJ won't talk over “${t.title}”"; null -> "The DJ treats “${t.title}” as usual" })
        }
    return SheetSpec("The DJ and this song", t.title, items)
}

/** Administrators only: a Hi-Res copy of a song already in the library (saved beside it; nothing is downloaded instead if none exists). */
internal fun hiResAllowed(app: App, t: Track) = app.ui.isAdmin && t.isMusic && app.prefs.slskdUrl.isNotBlank() && app.prefs.slskdApiKey.isNotBlank() && app.prefs.fileMoverUrl.isNotBlank() && !t.path.contains("[Hi-Res]", ignoreCase = true)

internal fun hiResAsk(app: App, t: Track): SheetSpec { lateinit var ask: SheetSpec; ask = SheetSpec("Get a Hi-Res copy?", "Hi-Res files are 2 to 5 times bigger (roughly 40 to 200 MB). It is saved next to this one. If no Hi-Res copy exists, nothing is changed.", listOf(
    SheetItem("Get Hi-Res", Glyph.DOWNLOAD) { app.library.requestDownload(t.artist, t.title, t.album, t.durationMs, hiRes = true, fallbackToNormal = false) },
    SheetItem("Cancel", Glyph.CLOSE) { ask.back?.invoke() },   // back to the menu it came from (4d7), else just closed
)); return ask }

/**
 * The person does not want this song: the server is told (Autoplay and Home stop suggesting it), it leaves Up next and Autoplay's list, and if
 * it is playing the next song starts (with nothing after it, the player stops).
 */
internal fun thumbsDown(app: App, t: Track) {
    app.listened(com.ipodemu.library.ListenKind.THUMB_DOWN, t)
    app.autoplay.dislike(t)
    hideOnHome(t)
    app.player.thumbsDown(t)
    app.ui.say("“${t.title}” won't be picked for you again")
}

internal fun playlistPicker(app: App, nav: PlayerNav, t0: Track): SheetSpec {
    // on live radio it is the song on air that goes in (your copy, else it is fetched), never the station (owner, 16 Dec, 1t9; as the web)
    var t = t0
    if (com.ipodemu.library.LiveRadio.isLive(t0)) {
        val on = app.player.onAir?.takeIf { app.player.onAirPath == t0.path && it.title.isNotBlank() && it.artist.isNotBlank() }
            ?: return SheetSpec("Add to playlist", "The station hasn't named a song, so there's nothing to add yet.", emptyList())
        t = app.library.findSong(on.title, on.artist) ?: catalogStub(app, on.artist, on.title, "", 0).also { app.library.requestDownload(on.artist, on.title, "", 0) }
    }
    val ud = app.userData
    val items = ArrayList<SheetItem>()
    // on the kit (owner, 26 Nov: the old list was outdated): New playlist first, then each playlist as a list row with its cover and its size;
    // one that already has the song says so and is ticked
    items += SheetItem("New playlist", Glyph.PLUS, tile = true) { nav.nameDialog = { name -> val p = ud.createPlaylist(name, t.path); app.ui.say("Added “${t.title}” to $name", "Undo") { ud.removeFromPlaylist(p.id, t.path) } } }
    com.ipodemu.library.SharedWithYou.editable(shownPlaylists(app)).forEach { p ->
        // the cover from the first few songs only: this list is built on the tap that opens it
        val cover = com.ipodemu.playback.BrowseTree.playlistCover(p.paths.asSequence().take(8).mapNotNull { app.library.resolve(it, ud.meta[it]) }.toList())
        val has = t.path in p.paths
        items += SheetItem(p.name, Glyph.LIST, selected = has, tile = true, art = cover, detail = if (p.paths.size == 1) "1 song" else "${p.paths.size} songs") {
            if (p.paths.any { it == t.path || app.library.resolve(it, ud.meta[it])?.let { r -> r.matchKey == t.matchKey } == true }) app.ui.say("“${t.title}” is already in ${p.name}", warn = true)
            else { ud.addToPlaylist(p.id, t.path); app.ui.say("Added “${t.title}” to ${p.name}", "Undo") { ud.removeFromPlaylist(p.id, t.path); app.ui.say("Removed “${t.title}” from ${p.name}") } }
        }
    }
    return SheetSpec("Add to playlist", t.title, items)
}

@Composable
internal fun NameDialog(onDone: (String) -> Unit, renaming: String?, onDismiss: () -> Unit) {
    val sc = LocalScheme.current
    var text by remember { mutableStateOf(renaming ?: "") }
    val fr = remember { FocusRequester() }
    LaunchedEffect(Unit) { try { fr.requestFocus() } catch (_: Exception) {} }
    // a short screen with the keyboard up leaves about 180 dp: the dialog sits at the top, is tighter, and scrolls, so Cancel and Create are never hidden behind the keyboard
    val shortScreen = androidx.compose.ui.platform.LocalConfiguration.current.screenHeightDp < 500
    val pop = rememberPopMove(onDismiss)
    @Suppress("NAME_SHADOWING") val onDismiss = pop.close
    // once: the box takes a moment to go, and a second press made a second playlist (4s8)
    val saved = remember { booleanArrayOf(false) }
    fun save() { if (text.isNotBlank() && !saved[0]) { saved[0] = true; onDone(text.trim()); onDismiss() } }
    BackHandler { onDismiss() }
    Box(Modifier.fillMaxSize().drawBehind { drawRect(Color.Black.copy(alpha = .67f * pop.u.value)) }.imePadding().pointerInput(Unit) { detectTapGestures { onDismiss() } }, contentAlignment = if (shortScreen) Alignment.TopCenter else Alignment.Center) {
        Column(
            Modifier.padding(if (shortScreen) 12.dp else 24.dp).fillMaxWidth().unfold("name", pop.u, up = false).clip(RoundedCornerShape(20.dp)).background(sc.top.mix(Color.Black, .4f))
                .pointerInput(Unit) { detectTapGestures { } }.verticalScroll(rememberScrollState()).padding(if (shortScreen) 14.dp else 20.dp),
            verticalArrangement = Arrangement.spacedBy(if (shortScreen) 8.dp else 14.dp),
        ) {
            Txt(if (renaming != null) "Rename playlist" else "New playlist", size = if (shortScreen) 18f else 20f, weight = FontWeight.Bold)
            BasicTextField(
                text, { text = com.ipodemu.library.PlaylistNames.typed(text, it) }, singleLine = true, cursorBrush = SolidColor(sc.accent),
                textStyle = TextStyle(fontFamily = DesignFonts.sans, color = sc.onBg, fontSize = 16.sp),
                keyboardOptions = androidx.compose.foundation.text.KeyboardOptions(capitalization = androidx.compose.ui.text.input.KeyboardCapitalization.Words, imeAction = androidx.compose.ui.text.input.ImeAction.Done),
                keyboardActions = androidx.compose.foundation.text.KeyboardActions(onDone = { save() }),
                modifier = Modifier.fillMaxWidth().focusRequester(fr).clip(RoundedCornerShape(12.dp)).background(Color(0x22FFFFFF)).padding(if (shortScreen) 10.dp else 14.dp),
            )
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp), modifier = Modifier.align(Alignment.End)) {
                GlossPill("Cancel", onDismiss)
                GlossPill(if (renaming != null) "Save" else "Create", { save() }, primary = true)
            }
        }
    }
}

/** Sets the background tint to a cover while this composable is on screen. */
@Composable
fun BackdropArt(nav: PlayerNav, artKey: String?) {
    DisposableEffect(artKey) { nav.overrideArt = artKey; onDispose { if (nav.overrideArt == artKey) nav.overrideArt = null } }
}

/** A page with its cover's main colour as the accent, on the app's plain dark ground with the page's glow at the top (3j9 and 3u8, 22 Dec, as
 *  the web's: the cover colours Play, the marks and what is on). */
@Composable
fun CoverColoured(art: String?, content: @Composable () -> Unit) {
    val base = LocalScheme.current
    // a cover with no colour of its own to give, or none yet (loading, offline): the page wears what the app does (3u9)
    val cols = rememberPageColours(art)
    val ms = if (Tweaks.motion) 400 else 0
    val main = androidx.compose.animation.animateColorAsState(Color(cols.main), androidx.compose.animation.core.tween(ms), label = "pageMain")
    val tone = androidx.compose.animation.animateColorAsState(Color(cols.tone), androidx.compose.animation.core.tween(ms), label = "pageTone")
    val scheme = remember(main, tone, base) {
        Scheme(mutableStateOf(Palette.bg), mutableStateOf(Palette.bg), main, mutableStateOf(base.onBg), mutableStateOf(base.onBgDim),
            androidx.compose.runtime.derivedStateOf { androidx.compose.ui.graphics.lerp(tone.value, Color.White, .10f) }, mutableStateOf(base.cardBorder), true)
    }
    Box(Modifier.fillMaxSize().ownGround().pageGround()) {
        androidx.compose.runtime.CompositionLocalProvider(LocalScheme provides scheme) { content() }
    }
}

/** [CoverColoured] when [on], else the page as it is. */
@Composable
fun CoverColouredIf(on: Boolean, art: String?, content: @Composable () -> Unit) { if (on) CoverColoured(art, content) else content() }

// ---- home ---------------------------------------------------------------------------------------------------------

/**
 * Home in Now Playing's colours (owner, 2 Dec, two screenshots side by side: "…"): the playing (else the last)
 * cover's wash behind the page, its main colour as the accent (Shuffle all, the picked cover's ring, Play) and its tone for the cards, the very
 * palette the full player takes, so Home and Now Playing look like one app instead of a black page with pink buttons beside a coloured one.
 */
/** Where Home's colour has faded into the plain dark (3c6): under the 128 dp greeting, half the dial down (the dial is about as wide as the screen),
 *  and never lower than six tenths of the page, so its foot round the player bar is always the plain dark (3c5). Pure, unit-tested. */
object HomeBackdrop {
    fun darkAt(widthPx: Float, heightPx: Float, density: Float): Float = minOf(128f * density + widthPx / 2f, heightPx * .6f)
}

@Composable
private fun HomeScreen(nav: PlayerNav, snap: PlayerSnap) {
    if (LocalHardware.current || !LocalStyle.current.modern) { HomeScreenBody(nav, snap); return }
    val app = LocalApp.current
    // the chosen cover, the big one in the half circle: the song playing or played last until another is picked (22 Dec, 3z7). Home wears its colours and has the
    // picture itself behind the top. A live station's logo is no cover: then the song played last
    val lastArt = app.userData.recents.firstOrNull()?.let { k -> app.library.byPath()[k]?.artKey }
    val picture = (app.ui.homePickArt ?: snap.track?.artKey)?.takeIf { com.ipodemu.library.LiveRadio.standIn(it) == null } ?: lastArt
    val p = rememberSleevePalette(picture)
    val base = LocalScheme.current
    val top = p.tone
    // the page's own colour below the fade is the plain dark (3c6), so what is painted "in the page's colour" on Home matches it
    val scheme = remember(p, base) {
        Scheme(top, mutableStateOf(Palette.bg), p.main, mutableStateOf(base.onBg), mutableStateOf(androidx.compose.ui.graphics.lerp(base.onBgDim, base.onBg, .5f)),   // (the quiet words stand on the picture: a step nearer white)
            androidx.compose.runtime.derivedStateOf { androidx.compose.ui.graphics.lerp(p.tone.value, Color.White, .10f) }, mutableStateOf(base.cardBorder), true)
    }
    // the plain dark page of every other tab with the cover's colour fading in at the top, gone by the dial's middle (owner, 20 Dec, 3c6: "…"; it was the cover's colour all the way down, with its picture behind the greeting)
    // (up under the status bar too: it began under it, in a line)
    val bar = androidx.compose.foundation.layout.WindowInsets.statusBars.getTop(androidx.compose.ui.platform.LocalDensity.current).toFloat()
    Box(Modifier.fillMaxSize().ownGround().drawBehind {
        Grounds.painted += (size.width * size.height).toLong()
        drawFade(top.value, Palette.bg, endY = HomeBackdrop.darkAt(size.width, size.height, density), startY = -bar)
    }) {
        androidx.compose.runtime.CompositionLocalProvider(LocalScheme provides scheme) {
            HomeScreenBody(nav, snap, picture)
            // typing in Home's box: a dropdown over Home, as Spotify's (owner, 3 Dec: "…"); Home stays under it
            if (app.ui.homeSearching) HomeSearchDrop(nav)
        }
    }
}

@Composable
private fun HomeScreenBody(nav: PlayerNav, snap: PlayerSnap, picture: String? = null) {
    if (LocalHardware.current) { HardwareHome(nav, snap); return }
    val app = LocalApp.current
    val sc = LocalScheme.current
    val lib = app.library
    val libRev = LocalLibRev.current
    // everything Home works out from the library moves with its songs and albums, not with every tick of a download (as Search, 6 Dec): the shelves, artists and
    // covers were all made again at each one, and several times as the app opened (4i2, 25 Dec)
    val homeData = rememberLibData(lib, libRev)
    val online = rememberOnline()
    val webThere = remember(libRev) { com.ipodemu.library.FlacieWebClient(app.prefs).available }
    val hour = seenEvery(60_000L) { System.currentTimeMillis() / 3_600_000L }.value
    val recentsKey = app.userData.recents.firstOrNull()
    // the shelves are worked out in the background (they shuffle and sort the whole library several times: that on the main thread was the stutter
    // when scrolling Home and when coming back to it after playing something) and kept, so the last ones show at once
    // the shelves of the last run are on disk (HomeSnapshot): a cold start draws Home from them at once
    var home by remember { androidx.compose.runtime.mutableStateOf(HomeCache.last ?: app.homeSnapshot?.let { HomeData(it.shelves, it.moods) }) }
    // shelves already on screen never change under the person's thumb (they used to swap two or three times as the app opened: saved, phone, server):
    // newer ones are kept and show the next time Home opens
    // newer shelves get their covers now (disk and memory), so the next Home shows them at once instead of loading them in (owner, 9 Nov)
    fun offer(d: HomeData) {
        HomeCache.last = d; if (home == null) home = d
        try { app.art.keepReady(com.ipodemu.library.HomeSnapshot.coverKeys(com.ipodemu.library.HomeSnapshot.Data(d.shelves, d.moods))) } catch (_: Exception) {}
    }
    // (loaded, online and the server's address are keys of their own: a first try that could not be made yet is made then)
    val libLoaded = lib.loaded
    LaunchedEffect(homeData, libLoaded, online, webThere, hour, recentsKey) {
        // ...and works them out again only once the whole library has loaded, not after every step of loading it (each pass shuffles and sorts all of it)
        if (home != null && !lib.loaded) return@LaunchedEffect
        // a burst of library changes (each merge notifies) restarts this effect: only the last one builds
        if (home != null) delay(300)
        val d = kotlinx.coroutines.withContext(Dispatchers.Default) {
            try { com.ipodemu.Boot.span("HomeShelves.build") { HomeData(com.ipodemu.library.HomeShelves.build(lib, app.userData, System.currentTimeMillis(), com.ipodemu.library.TasteData.jf, com.ipodemu.library.TasteData.hits), com.ipodemu.library.HomeShelves.moodsAvailable(lib)) } } catch (e: Exception) { android.util.Log.w("FLACie", "Home shelves failed", e); null }
        }
        // the server's engine knows the whole listening log: its song shelves replace the phone's own when it answers (no signal or an error: the phone's stay).
        // With FLACie Web set up the phone's own picks are never shown first, not even for a moment, nor saved as the next start's Home: Quick picks
        // come from one place per account, the same on the web and the phone (owner, 12 Dec, queue 0y: "…")
        val web = com.ipodemu.library.FlacieWebClient(app.prefs)
        suspend fun keepLocal() { if (d != null) {
            offer(d)
            if (d.shelves.isNotEmpty()) kotlinx.coroutines.withContext(Dispatchers.IO) {
                try { com.ipodemu.library.HomeSnapshot.write(java.io.File(app.filesDir, "home.json"), com.ipodemu.library.HomeSnapshot.Data(d.shelves, d.moods)) } catch (_: Exception) {}
            }
        } }
        if (!web.available) keepLocal()
        val served = web.available && d != null && run {
            val server = kotlinx.coroutines.withContext(Dispatchers.IO) { try { web.recommendHome() } catch (e: Exception) { android.util.Log.w("FLACie", "server Home failed: ${e.message}"); null } }
            val mixed = server?.let { sv -> kotlinx.coroutines.withContext(Dispatchers.Default) { try { com.ipodemu.library.HomeShelves.fromServer(sv, { p -> lib.resolve(p.path ?: "", p.title to p.artist) }, d!!.shelves) { a -> serverAlbum(lib, a) } } catch (_: Exception) { null } } }
            if (mixed != null) {
                val d3 = HomeData(mixed, d!!.moods); offer(d3)
                kotlinx.coroutines.withContext(Dispatchers.IO) { try { com.ipodemu.library.HomeSnapshot.write(java.io.File(app.filesDir, "home.json"), com.ipodemu.library.HomeSnapshot.Data(d3.shelves, d3.moods)) } catch (_: Exception) {} }
            }
            mixed != null
        }
        if (served) return@LaunchedEffect
        if (web.available) keepLocal()   // the server did not answer: the phone's own, as before
        // then, once an hour, learn from Jellyfin's play counts and the artists' best-known songs, and build the shelves again with them
        val before = com.ipodemu.library.TasteData.hits.size + com.ipodemu.library.TasteData.jf.size
        kotlinx.coroutines.withContext(Dispatchers.IO) { com.ipodemu.library.TasteData.refresh(app, lib) }
        if (com.ipodemu.library.TasteData.hits.size + com.ipodemu.library.TasteData.jf.size != before) {
            val d2 = kotlinx.coroutines.withContext(Dispatchers.Default) {
                try { HomeData(com.ipodemu.library.HomeShelves.build(lib, app.userData, System.currentTimeMillis(), com.ipodemu.library.TasteData.jf, com.ipodemu.library.TasteData.hits), com.ipodemu.library.HomeShelves.moodsAvailable(lib)) } catch (e: Exception) { android.util.Log.w("FLACie", "Home shelves failed", e); null }
            }
            if (d2 != null) offer(d2)
        }
    }
    val gone = HomeCache.gone.toSet()
    val shelves = (home?.shelves ?: emptyList()).let { l -> if (gone.isEmpty()) l else l.map { sh -> if (sh.tracks.none { it.matchKey in gone }) sh else com.ipodemu.library.HomeShelf(sh.id, sh.title, sh.subtitle, sh.tracks.filter { it.matchKey !in gone }, sh.albums) } }
    androidx.compose.runtime.SideEffect { com.ipodemu.Boot.once(if (shelves.isNotEmpty()) "home: shelves drawn" else "home: first composition (no shelves yet)") }
    val moodList = home?.moods ?: emptyList()
    var mood by remember { androidx.compose.runtime.mutableStateOf<String?>(null) }
    app.userData.rev
    app.ui.rev
    val clock by seenEvery(15_000L) { java.text.SimpleDateFormat("h:mm a", java.util.Locale.getDefault()).format(java.util.Date()) }
    // checked while Home is open: every minute, every 15 s while it is down
    var webDown by remember { mutableStateOf(false) }
    val homeCtx = androidx.compose.ui.platform.LocalContext.current
    LaunchedEffect(online) { webDown = false }
    val reach = remember(online) { com.ipodemu.library.WebReach() }
    SeenEffect(online) {
        if (!online) return@SeenEffect
        val web = com.ipodemu.library.FlacieWebClient(com.ipodemu.App.of(homeCtx).prefs)
        if (!web.available) return@SeenEffect
        while (true) {
            webDown = reach.seen(withContext(Dispatchers.IO) { web.reachable() })
            kotlinx.coroutines.delay(if (webDown) 15_000L else 60_000L)
        }
    }
    val waiting = rememberFirstWait(online)
    // the chips and the first shelves come in with a short rise as Home opens (as the web's page does), not again on scrolling
    val entrance = rememberEntrance()
    // Artists on repeat and the mood covers: worked out once per library or history change, not on every redraw of the list (it froze the app, 12 Nov)
    val historyRev = app.userData.rev
    // (off the main thread: the ranking reads the whole library, as the web's HomeBuilder.TopArtists does)
    // (these lists by their value, not "by": a row that asked the newest list for a tile of the one before stopped the app, 24 Dec; FitLintTest keeps it)
    val reps = androidx.compose.runtime.produceState(emptyList<Pair<String, String?>>(), homeData, historyRev) {
        value = kotlinx.coroutines.withContext(Dispatchers.Default) { repeatArtists(app, lib) }
    }.value
    // a few covers from each mood's own songs, for its card
    // (off the main thread: a mood's songs come from the whole library, and doing that on the main thread froze Home once already)
    // the For You mixes (Daily Mix 1-3, Suggested, On Repeat, Rediscover, Discover, genre and decade mixes: library/Recommend.kt), back on Home as a row
    // of covers (owner, 19-20 Dec, 3d3: "…"); worked out off the main thread, as they read the whole library
    val forYou = androidx.compose.runtime.produceState(emptyList<com.ipodemu.library.Mix>(), homeData, historyRev, online, webThere) {
        value = kotlinx.coroutines.withContext(Dispatchers.IO) { try { com.ipodemu.library.DayMixes.today(app) } catch (_: Exception) { emptyList() } }
    }.value
    val moodCovers by androidx.compose.runtime.produceState(emptyMap<String, List<String>>(), homeData, moodList) {
        value = kotlinx.coroutines.withContext(Dispatchers.Default) { moodList.associateWith { m -> com.ipodemu.library.HomeShelves.moodTracks(lib, m).mapNotNull { it.artKey }.distinct().take(3) } }
    }
    Column(Modifier.fillMaxSize()) {
        val modern = LocalStyle.current.modern
        if (!modern) TopBar(if (app.prefs.timeInTitle) clock else "FLACie", nav, showBack = false) {
            TopAction(Glyph.SEARCH, "Search") { nav.push(Screen.Search) }
            TopAction(Glyph.GEAR, "Settings") { nav.push(Screen.Settings) }
        }
        // (no glow drawn over the list: it sat still while the list scrolled and left a red patch with an edge: owner, 12 Nov "hard bars")
        // its next few items are built before they are scrolled to (3g0)
        val homeList = rememberAheadListState()
        val homeScope = androidx.compose.runtime.rememberCoroutineScope()
        Box(Modifier.fillMaxSize()) {
        if (modern) HomeCover(picture, homeList)
        LazyColumn(Modifier.fillMaxSize(), state = homeList, contentPadding = PaddingValues(bottom = 24.dp)) {
            if (modern) item(key = "hero", contentType = "hero") { HomeHero(nav) { AccountAction() } }
            if (!online) item { OfflineChip(Modifier.padding(horizontal = 16.dp, vertical = 8.dp)) }
            // the internet is fine but FLACie Web doesn't answer: the web's own words (parity list, 15 Dec)
            else if (webDown) item { OfflineChip(Modifier.padding(horizontal = 16.dp, vertical = 8.dp), text = "Can't reach FLACie. Still trying…") }
            // Jellyfin dropped this sign-in: say so, with the way out (the web's Home panel)
            if (app.account.refused) item(key = "refused") {
                Column(Modifier.padding(horizontal = 16.dp, vertical = 8.dp).fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(sc.card).padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    Body("Jellyfin didn't accept your sign-in any more, so your music can't load.", maxLines = 4)
                    GlossPill("Sign in again", { app.account.signOut(); app.ui.setLogin("") }, primary = true, height = 40.dp)
                }
            }
            // no song yet after signing in: what it waits for, and that it is still trying when the server is slow (3w6, as on the web)
            waiting?.let { w -> item(key = "first-songs") { FirstWait(w) } }
            // the first visit: where things are, once (as on the web); Got it puts it away for good
            if (modern && !welcomed(app).value) item(key = "welcome") { WelcomeCard { welcomed(app).value = true; app.prefs.welcomed = true } }
            // the first run for a server's admin (item 39, the web's AdminGuide): the setup, step by step, until Done
            if (modern && app.ui.isAdmin && !app.ui.guest) item(key = "adminGuide") { AdminGuideCard(nav) }
            if (!modern) item { NowPlayingCard(snap, nav) { val s = lib.songs(); if (s.isNotEmpty()) { app.player.shuffleAll(s) } } }
            if (com.ipodemu.PermissionPlan.showMediaNotice(app.ui.loginMode, app.ui.mediaAccess)) item { MediaAccessNotice(Modifier.padding(horizontal = 16.dp, vertical = 8.dp)) }
            // design I: Favourites, Recent, Downloads, Recently added and the moods as outlined chips (the chosen mood filled); Shuffle all is in the hero
            // the chips wrap onto more lines rather than run off the right edge (owner, 9 Nov: nothing may hang off the screen; "Offline music" was
            // cut in half at the edge of a phone). Each chip has its own 6 dp above and below, so the lines need no extra gap
            // the moods as colourful tiles (owner, 11 Nov: "Home B"), two to a row with the first one wide; a tile again goes back to everything. As on the web
            // Quick picks first (owner, 12 Nov: "…"): one press plays. As on the web
            // Quick picks and the playlists on one infinity sign (owner, 3 Dec: mockup 23, the two half circles before it): the chosen one big in the
            // middle, its first songs under it; Home takes its colours. A tap only chooses; Play or a song row plays
            val lists = shownPlaylists(app); val by0 = lib.byPath()
            val qp = if (modern && mood == null) shelves.firstOrNull { it.id == "quick-picks" } else null
            // (nothing played and no playlist yet: no half circle, and the radio strip was missing with it, 25 Dec; the web shows it as soon as there are songs)
            val dialShown = modern && mood == null && (qp != null || lists.isNotEmpty() || shelves.isNotEmpty())
            if (modern && mood == null && !dialShown && lib.tracks.isNotEmpty()) item(key = "radio-strip") { if (!LocalHardware.current) OnAirStrip(nav, snap, Modifier.padding(start = 16.dp, end = 16.dp, bottom = 12.dp).entranceRise(entrance, 1)) }
            if (dialShown) item(key = "infinity", contentType = "infinity") {
                KeepBuilt()   // the dial and its songs: a flick back up finds them there
                val nowPath = snap.track?.path
                val songsOf = remember(homeData) { lib.songs() }
                // worked out once per library, history or playlist change, not on every redraw (Home redraws as the song plays: resolving the
                // playlists' covers each time froze a slow phone)
                val picks = remember(qp, homeData, nowPath) { com.ipodemu.library.QuickPicks.forDial((qp?.tracks ?: emptyList()).filterNot { com.ipodemu.library.HomeShelves.isNew(it) }).map { t ->   // (the strong ones, however many: owner 7-8 Dec, no hard caps but not 22)
                    InfinityItem(t.path, t.artKey, t.title, t.artist, play = { playShelf(app, qp!!.tracks, t, qp.title) },
                        rows = { songsOf.filter { it.album == t.album && it.album.isNotBlank() && (it.albumArtist.ifEmpty { it.artist } == t.albumArtist.ifEmpty { t.artist }) }.sortedWith(compareBy({ it.discNo }, { it.trackNo })).ifEmpty { listOf(t) } },
                        open = { nav.push(Screen.Detail(DetailKind.ALBUM, t.albumKey)) }, now = t.path == nowPath, first = { t },
                        shuffle = { val all = qp!!.tracks.filterNot { com.ipodemu.library.HomeShelves.isNew(it) }; if (all.isNotEmpty()) app.player.shuffleAll(all) })
                } }
                val pls = remember(lists.size, lists.firstOrNull()?.id, homeData, app.userData.rev) { lists.take(40).map { pl ->
                    val ts = pl.paths.asSequence().take(8).mapNotNull { by0[it] ?: lib.resolve(it, app.userData.meta[it]) }.toList()
                    InfinityItem(pl.id, ts.firstNotNullOfOrNull { it.artKey }, pl.name, "${pl.paths.size} ${if (pl.paths.size == 1) "song" else "songs"}",
                        play = { val all = pl.paths.mapNotNull { by0[it] ?: lib.resolve(it, app.userData.meta[it]) }; if (all.isNotEmpty()) playShelf(app, all, all.first(), pl.name) },
                        rows = { pl.paths.mapNotNull { by0[it] ?: lib.resolve(it, app.userData.meta[it]) } },
                        open = { nav.push(Screen.Detail(DetailKind.USER, pl.id)) },
                        shuffle = { val all = pl.paths.mapNotNull { by0[it] ?: lib.resolve(it, app.userData.meta[it]) }; if (all.isNotEmpty()) app.player.shuffleAll(all) })
                } }
                // the new top (owner, 12 Dec, 0t): Playlists | Quick picks, the pick in the dial's centre, its songs or the queue under it
                Box(Modifier.onPlaced { HomeCoverSpot.item = it }.entranceRise(entrance, 1)) { Column {
                    val strip = !LocalHardware.current; val under = Dial.stripUnder(androidx.compose.ui.platform.LocalConfiguration.current.screenHeightDp)
                    if (strip && !under) OnAirStrip(nav, snap, Modifier.padding(start = 16.dp, end = 16.dp, bottom = 12.dp))
                    HomeTopDial(picks, pls, nav, snap)
                    if (strip && under) OnAirStrip(nav, snap, Modifier.padding(start = 16.dp, end = 16.dp, top = 12.dp))
                } }
            }
            // then the labelled grid of random picks of every kind (0t); a tap makes it the pick and brings the dial back into view
            if (dialShown) homePicks(shelves, moodList, reps, lists) {
                val seen = homeList.layoutInfo.visibleItemsInfo
                val at = seen.firstOrNull { it.key == "infinity" }?.index ?: seen.firstNotNullOfOrNull { HomePicks.dialIndex(it.key, it.index) }
                if (at != null) homeScope.launch { homeList.animateScrollToItem(at) }
            }
            // the For You mixes (owner, 19-20 Dec, 3d3: "…"): right after the dial's pick and the picks grid, drawn as the Radio row's
            // covers (four covers, a MIX label, the name over them) with what each is under it; a tap opens the mix's page, as they used to
            if (modern && mood == null && forYou.isNotEmpty()) {
                item(key = "mix-head", contentType = "shelf-head") {
                    ShelfLine("Mixes for you", "New every day, from what you play", snap.playing && app.player.contextName == "Mixes for you", { nav.push(Screen.HomeAll(HomeAll.MIXES)) }) { playWholeShelf(app, "Mixes for you", forYou.flatMap { it.tracks }) }
                }
                item(key = "mix-row", contentType = "mix-row") {
                    SideRow(Modifier.entranceRise(entrance, 1), contentPadding = PaddingValues(horizontal = 12.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        items(forYou.size, key = { "mix-" + forYou[it].id }) { i ->
                            val m = forYou[i]
                            val covers = remember(m.id, m.tracks.size) { m.tracks.asSequence().mapNotNull { it.artKey }.distinct().take(4).toList().let { if (it.size in 2..3) it.take(1) else it } }
                            Column(Modifier.lively().width(140.dp).riseIn(delayMs = i * 55, riseDp = 18f).clip(RoundedCornerShape(16.dp))
                                .semantics(mergeDescendants = true) { contentDescription = m.title + ", " + m.subtitle }
                                .clickable { nav.push(Screen.Detail(DetailKind.MIX, m.id)) }) {
                                RadioCover(m.title, Modifier.fillMaxWidth(), covers = covers, label = "MIX")
                                // (6 dp under it: the card's round corner cut the foot off the second line's first letter, 3r7)
                                KitTxt(m.subtitle, KitStyle.SMALL, ipod = 12f, modifier = Modifier.padding(start = 4.dp, end = 4.dp, top = 6.dp, bottom = 6.dp), color = sc.onBgDim, maxLines = 2)
                            }
                        }
                    }
                }
            }
            // the moods (owner, 12 Nov: "…"): smaller cards in one row that scrolls, each with a fan of covers from its own
            // songs, so you can see what is in it; a card again goes back to everything. As on the web
            if (modern && moodList.isNotEmpty()) {
                item(key = "mood-head", contentType = "shelf-head") { ShelfLine("Browse by mood") }
                item(key = "mood-cards", contentType = "mood-cards") {
                    SideRow(Modifier.entranceRise(entrance, 1), contentPadding = PaddingValues(horizontal = 12.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        items(moodList.size, key = { moodList[it] }) { i ->
                            val m = moodList[i]
                            MoodTile(m, i, mood == m, moodCovers[m].orEmpty(), Modifier.width(190.dp)) { mood = if (mood == m) null else m }
                        }
                    }
                }
            }
            // Radio on Home (owner, 12 Dec, 0s/0t: "…"), as the web's row: station covers, then Live radio; See all opens Radio
            if (modern) {
                item(key = "radio-head", contentType = "shelf-head") {
                    var started by remember { mutableStateOf<String?>(null) }
                    val go = androidx.compose.runtime.rememberCoroutineScope()
                    ShelfLine("Radio", "Endless stations, and DAB radio near you", started != null && snap.playing && app.player.contextName == started, { nav.push(Screen.Radio) }) {
                        if (started != null && app.player.contextName == started && app.player.hasQueue) app.player.toggle()
                        else go.launch {
                            val mine = (SavedStations.list + FrequentStations.list).distinctBy { it.id }.take(6)
                            val r = radioShelf(app, mine, radioSeeds(app.library.tracks).take(5).map { it.first })
                            if (r == null) nav.push(Screen.Radio) else { started = r.first; app.player.play(r.second, 0, context = r.first) }
                        }
                    }
                }
                item(key = "radio-row", contentType = "radio-row") {
                    val seeds = remember(app.library.tracks.size) { radioSeeds(app.library.tracks).take(5) }
                    // your live stations first: saved, then most played (owner, 14 Dec: "…")
                    LaunchedEffect(Unit) { SavedStations.load(app); FrequentStations.load(app) }
                    val mine = (SavedStations.list + FrequentStations.list).distinctBy { it.id }.take(6)
                    // they arrive after the row is drawn, and a row holds on to the card it began with: put back at its start, or they stand out of sight to the left (1g9)
                    val row = androidx.compose.foundation.lazy.rememberLazyListState()
                    var led by androidx.compose.runtime.saveable.rememberSaveable { mutableStateOf("") }   // (only when they arrive: a row you scrolled yourself stays where it is)
                    LaunchedEffect(mine.firstOrNull()?.id) { val first = mine.firstOrNull()?.id?.toString() ?: return@LaunchedEffect; if (first != led) { led = first; if (row.firstVisibleItemIndex <= mine.size) row.scrollToItem(0) } }
                    SideRow(Modifier.entranceRise(entrance, 1), state = row, contentPadding = PaddingValues(horizontal = 12.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        items(mine.size, key = { "mine-" + mine[it].id }, contentType = { "mine" }) { i ->
                            PopularStationCard(mine[i], snap, Modifier.width(140.dp)) {
                                val url = if (com.ipodemu.library.FlacieWebClient(app.prefs).available) app.prefs.flacieWebUrl else ""
                                app.player.play(mine.map { com.ipodemu.library.LiveRadio.asTrack(it, url) }, i, context = "DAB radio")
                            }
                        }
                        items(seeds.size, key = { "radio-" + seeds[it].first }, contentType = { "station" }) { i ->
                            val (q, name, _) = seeds[i]
                            RadioCover(name, Modifier.lively().width(140.dp).clip(RoundedCornerShape(16.dp)).semantics { contentDescription = name }.clickable { nav.push(Screen.RadioStation(q)) }, covers = rememberStationCovers(q))
                        }
                        item(key = "radio-live", contentType = "station") { RadioCover("DAB radio", Modifier.lively().width(140.dp).clip(RoundedCornerShape(16.dp)).semantics { contentDescription = "DAB radio" }.clickable { nav.push(Screen.Radio) }, label = "LIVE") }
                    }
                }
            }
            // the shortcuts in one tidy row of four (owner, 12 Nov: "…"): the moods are the cards above
            if (modern) item(contentType = "shortcuts") {
                Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp).entranceRise(entrance, 1), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    for ((label, glyph, go) in listOfNotNull<Triple<String, Glyph, () -> Unit>>(
                        Triple("Liked songs", Glyph.HEART) { nav.push(Screen.Detail(DetailKind.FAVORITES)) },
                        Triple("Recent", Glyph.CLOCK) { nav.push(Screen.Detail(DetailKind.RECENT)) },
                        if (app.ui.isAdmin) Triple("Offline music", Glyph.DOWNLOADED) { nav.push(Screen.Downloads) } else null,   // admins only (0v)
                        // car mode one tap from Home (owner, 12 Nov: "…")
                        Triple("Car", Glyph.CAR) { app.ui.carOpen = true },
                    )) {
                        // the kit's slot (ONE APP 1a): the same rounded rectangle, icon over word, as Now Playing and the playlist page
                        Slot(label, glyph, go, Modifier.weight(1f))
                    }
                }
            } else item {
                Row(Modifier.horizontalScroll(rememberScrollState()).padding(horizontal = 12.dp, vertical = 4.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    GlossPill("Shuffle all", { val s = lib.songs(); if (s.isNotEmpty()) { app.player.shuffleAll(s) } }, icon = Glyph.SHUFFLE, height = 32.dp)
                    // shuffles what is queued after the song playing; off puts the queue back in order (Shuffle all starts a new shuffled queue)
                    GlossPill(if (snap.shuffle) "Shuffle on" else "Shuffle off", { app.shuffleTap() }, icon = Glyph.SHUFFLE, height = 32.dp, primary = snap.shuffle)
                    GlossPill("Liked songs", { nav.push(Screen.Detail(DetailKind.FAVORITES)) }, icon = Glyph.HEART, height = 32.dp)
                    GlossPill("Recent", { nav.push(Screen.Detail(DetailKind.RECENT)) }, icon = Glyph.CLOCK, height = 32.dp)
                    if (app.ui.isAdmin) GlossPill("Offline music", { nav.push(Screen.Downloads) }, icon = Glyph.DOWNLOADED, height = 32.dp)   // admins only (0v)
                    GlossPill("Recently added", { nav.push(Screen.Detail(DetailKind.DOWNLOADS)) }, icon = Glyph.PLUS, height = 32.dp)
                    moodList.forEach { m -> DesignChip(m, mood == m, { mood = if (mood == m) null else m }) }
                }
            }
            // YT Music style shelves (see library/Recommend.kt); the Daily Mix moves on every hour
            mood?.let { mname ->
                val ts = com.ipodemu.library.HomeShelves.moodTracks(lib, mname)
                // as the web's picked mood (parity list 1j): its name, "New picks each day" under it and Play all, the same head as the other shelves
                item {
                    Row(Modifier.fillMaxWidth().padding(end = 12.dp), verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f)) {
                            SectionHeader(mname, 12.dp)
                            KitTxt("New picks each day", KitStyle.SMALL, ipod = 13f, color = sc.onBgDim, maxLines = 2, modifier = Modifier.padding(start = 12.dp, top = 0.dp, bottom = 8.dp).offset(y = (-6).dp))
                        }
                        if (ts.isNotEmpty()) {
                            if (modern) AccentPlay("Play all") { app.player.play(ts, 0, null, mname, from = "home") }
                            else GlossPill("Play all", { app.player.play(ts, 0, null, mname, from = "home") }, icon = Glyph.PLAY, height = 28.dp)
                        }
                    }
                }
                item {
                    SideRow(contentPadding = PaddingValues(horizontal = 12.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        itemsIndexed(ts) { i, t -> TrackCard(t, Modifier.width(122.dp)) { val (after, at) = com.ipodemu.library.AutoplaySpread.pressed(ts, i, found = true); app.player.play(after, at, null, mname, from = "home") } }
                    }
                }
            }
            // from Home C (owner, 11 Nov): the artists played most as round faces, and the songs that came in last with what they are. As on the web
            if (modern && mood == null) {
                if (reps.isNotEmpty()) {
                    item(key = "repeat-head", contentType = "shelf-head") {
                    ShelfLine("Artists on repeat", "", snap.playing && app.player.contextName == "Artists on repeat", { nav.push(Screen.HomeAll(HomeAll.ARTISTS)) }) { playWholeShelf(app, "Artists on repeat", repeatSongs(app, reps.map { it.first })) }
                }
                    item(key = "repeat", contentType = "repeat") {
                        SideRow(contentPadding = PaddingValues(horizontal = 12.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            items(reps.size) { i ->
                                val (name, art) = reps[i]
                                // the artist playing now has a ring that turns; they pop in one after another (owner, 12 Nov: "alive")
                                val now = snap.track?.let { it.artist.contains(name, ignoreCase = true) || it.albumArtist.equals(name, ignoreCase = true) } == true
                                Column(Modifier.lively().width(84.dp).popIn(Unit).riseIn(delayMs = 120 + i * 60, riseDp = 14f).clickable { nav.push(Screen.Detail(DetailKind.ARTIST, name)) }, horizontalAlignment = Alignment.CenterHorizontally) {
                                    Box(Modifier.size(76.dp).then(if (now) Modifier.turningRing(LocalScheme.current.accent, true) else Modifier.border(2.dp, LocalScheme.current.accent, CircleShape)).padding(4.dp).clip(CircleShape)) { ArtImage(art, Modifier.fillMaxSize(), thumb = true, corner = 38.dp) }
                                    KitTxt(name, KitStyle.SMALL, ipod = 12.5f, modifier = Modifier.padding(top = 8.dp), weight = FontWeight.SemiBold, maxLines = 1)
                                }
                            }
                        }
                    }
                }
            }
            // (Quick picks is drawn at the top on the new Home, above the moods)
            if (mood == null) itemsIndexed(if (modern) shelves.filter { it.id != "quick-picks" } else shelves, key = { _, sh -> sh.id }, contentType = { _, _ -> "shelf" }) { i, sh ->
                // each shelf rises in as it scrolls into view (owner, 12 Nov: "scroll animations"; as the web's), and with Home as it opens
                Column(Modifier.entranceRise(entrance, i + 2).riseIn(key = sh.id, riseDp = 24f)) {
                    if (sh.id == "quick-picks") {
                        Row(Modifier.fillMaxWidth().padding(end = 12.dp), verticalAlignment = Alignment.CenterVertically) {
                            Box(Modifier.weight(1f)) { SectionHeader(sh.title, 12.dp) }
                            if (modern) AccentPlay("Play all") { app.player.play(sh.tracks.filterNot { com.ipodemu.library.HomeShelves.isNew(it) }, 0, null, sh.title, from = "home") } else GlossPill("Play all", { app.player.play(sh.tracks.filterNot { com.ipodemu.library.HomeShelves.isNew(it) }, 0, null, sh.title, from = "home") }, icon = Glyph.PLAY, height = 28.dp)
                        }
                        QuickPicks(sh.tracks, nav) { i -> sh.tracks.getOrNull(i)?.let { playShelf(app, sh.tracks, it, sh.title) } }
                    } else {
                    // as the web's shelf head (parity list 1j): the title, its subtitle under it, and Play all on every song shelf
                    if (modern) ShelfLine(sh.title, sh.subtitle, snap.playing && app.player.contextName == sh.title, { nav.push(Screen.HomeAll(sh.id)) }) { playWholeShelf(app, sh.title, sh.tracks.ifEmpty { sh.albums.flatMap { it.tracks } }) }
                    else Row(Modifier.fillMaxWidth().padding(end = 12.dp), verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f)) {
                            SectionHeader(sh.title, 12.dp)
                            if (sh.subtitle.isNotBlank()) KitTxt(sh.subtitle, KitStyle.SMALL, ipod = 13f, color = sc.onBgDim, maxLines = 2, modifier = Modifier.padding(start = 12.dp, top = 0.dp, bottom = 8.dp).offset(y = (-6).dp))
                        }
                        if (sh.tracks.isNotEmpty()) {
                            GlossPill("Play all", { app.player.play(sh.tracks.filterNot { com.ipodemu.library.HomeShelves.isNew(it) }, 0, null, sh.title, from = "home") }, icon = Glyph.PLAY, height = 28.dp)
                        }
                    }
                    SideRow(contentPadding = PaddingValues(horizontal = 12.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        // keyed by the song, so when the shelf is rebuilt a card stays with its own song and a press lands on the one drawn under the finger
                        if (sh.tracks.isNotEmpty()) items(sh.tracks.distinctBy { it.path }, key = { it.path }) { t -> TrackCard(t, Modifier.width(122.dp)) { playShelf(app, sh.tracks, t, sh.title) } }
                        else items(sh.albums, key = { it.tracks.first().albumKey }) { g -> AlbumCard(g, Modifier.width(122.dp)) { nav.push(Screen.Detail(DetailKind.ALBUM, g.tracks.first().albumKey)) } }
                    }
                }
                    }
            }
            if (!modern) item { SectionHeader("Library") }
            if (!modern) item {
                Column(Modifier.padding(horizontal = 16.dp).clip(RoundedCornerShape(16.dp)).background(sc.card).border(1.dp, sc.cardBorder, RoundedCornerShape(16.dp))) {
                    MenuRow("Playlists", Glyph.LIST, "${shownPlaylists(app).size + shownFolderPlaylists(app).size}") { nav.push(Screen.Lib(LibKind.PLAYLISTS)) }
                    MenuRow("Artists", Glyph.ARTIST, "${lib.artists().size}") { nav.push(Screen.Lib(LibKind.ARTISTS)) }
                    MenuRow("Albums", Glyph.ALBUM, "${lib.albums().size}") { nav.push(Screen.Lib(LibKind.ALBUMS)) }
                    MenuRow("Songs", Glyph.NOTE, "${lib.songs().size}") { nav.push(Screen.Lib(LibKind.SONGS)) }
                    MenuRow("Genres", Glyph.STAR, "${lib.genres().size}") { nav.push(Screen.Lib(LibKind.GENRES)) }
                    MenuRow("Voice memos", Glyph.MIC, "${lib.memos.size}") { nav.push(Screen.Lib(LibKind.MEMOS)) }
                    if (lib.jellyfinTracks.isNotEmpty()) MenuRow("Jellyfin", Glyph.JELLYFIN, "${lib.jellyfinTracks.size}") { nav.push(Screen.Lib(LibKind.JELLYFIN)) }
                    if (lib.plexTracks.isNotEmpty()) MenuRow("Plex", Glyph.PLEX, "${lib.plexTracks.size}") { nav.push(Screen.Lib(LibKind.PLEX)) }
                    lib.nasOnlyTracks().takeIf { it.isNotEmpty() }?.let { n -> MenuRow("NAS only", Glyph.NAS, "${n.size}") { nav.push(Screen.Lib(LibKind.NAS)) } }
                }
            }
        }
        }
    }
}

/** Home's top line: the search box (a tap opens the keyboard, the results show as you type) and the account; the half circle starts right under it
 *  (3r4 and 3s7, 22 Dec). The greeting is said inside the box for a few seconds, so nothing on the page moves for it (4j5). */
@Composable
private fun HomeHero(nav: PlayerNav, account: @Composable () -> Unit) {
    Row(Modifier.fillMaxWidth().padding(start = 12.dp, end = 4.dp, top = 8.dp, bottom = 8.dp), verticalAlignment = Alignment.CenterVertically) {
        HeaderWithChip(Modifier.weight(1f), title = false) { HomeSearchField(nav, Modifier.fillMaxWidth(), greets = true) }
        account()
    }
}

/**
 * Home's search box (owner, 2 Dec: "…"). Typing turns Home into the search results, still on Home
 * ([HomeSearchTakeover]; owner, 3 Dec: "…"); the same query as Search. [focus]: take the keyboard at once
 * (the field moves between the hero and the results' top, and the person is mid-word).
 */
@Composable
private fun HomeSearchField(nav: PlayerNav, modifier: Modifier = Modifier, focus: Boolean = false, greets: Boolean = false, onSubmit: () -> Unit = {}) {
    val app = LocalApp.current
    var typing by remember { mutableStateOf(false) }
    val fr = remember { FocusRequester() }
    if (focus) LaunchedEffect(Unit) { try { fr.requestFocus() } catch (_: Exception) {} }
    // Home that shows its page has an empty box: the word typed in Search stood in it, with nothing found under it (3t5)
    val word = if (greets && !app.ui.homeSearching) "" else app.ui.searchQuery
    var field by remember { mutableStateOf(androidx.compose.ui.text.input.TextFieldValue(word, androidx.compose.ui.text.TextRange(word.length))) }
    if (field.text != word) field = androidx.compose.ui.text.input.TextFieldValue(word, androidx.compose.ui.text.TextRange(word.length))
    val keys = androidx.compose.ui.platform.LocalSoftwareKeyboardController.current
    // the whole pill takes the tap, not only the line of text inside it (owner, 5 Dec: "…": a tap
    // on the icon, or above or below the words, did nothing)
    val pillTap = remember { MutableInteractionSource() }
    Row(
        modifier.helpSpot("search").lively().height(48.dp).clip(RoundedCornerShape(50)).background(Color(0x59000000)).border(1.dp, Color(0x33FFFFFF), RoundedCornerShape(50))
            .clickable(pillTap, indication = null) { try { fr.requestFocus() } catch (_: Exception) { }; keys?.show() }
            .padding(start = 16.dp, end = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        GlyphIcon(Glyph.SEARCH, Modifier.size(18.dp), Color.White.copy(alpha = .8f))
        Box(Modifier.weight(1f).fillMaxHeight().padding(start = 12.dp), contentAlignment = Alignment.CenterStart) {
            // whole words that fit, never cut off (owner, 7 Dec): the long line, then "Search", then nothing as the box narrows beside the song's chip
            if (word.isEmpty()) {
                val hint: @Composable () -> Unit = {
                    androidx.compose.foundation.layout.BoxWithConstraints {
                        val words = if (maxWidth >= 205.dp) "Search songs, albums, artists" else if (maxWidth >= 52.dp) "Search" else ""
                        if (words.isNotEmpty()) KitTxt(words, KitStyle.SMALL, ipod = 14f, color = Color.White.copy(alpha = .7f), maxLines = 1)
                    }
                }
                if (greets && app.ui.loginMode.isNotEmpty()) SearchHello(quiet = typing || app.ui.homeSearching, hint) else hint()
            }
            androidx.compose.foundation.text.BasicTextField(field, { field = it; app.ui.searchQuery = it.text; if (it.text.isNotEmpty()) app.ui.homeSearching = true },
                Modifier.fillMaxWidth().focusRequester(fr).onFocusChanged { typing = it.isFocused }.semantics { contentDescription = "Search" },
                singleLine = true, textStyle = TextStyle(fontFamily = DesignFonts.sans, color = Color.White, fontSize = 15.sp), cursorBrush = androidx.compose.ui.graphics.SolidColor(Color.White),
                keyboardOptions = androidx.compose.foundation.text.KeyboardOptions(imeAction = androidx.compose.ui.text.input.ImeAction.Search),
                // the keyboard's search key opens all the results, as "All results" does (owner, 6 Dec: it only hid the keyboard)
                keyboardActions = androidx.compose.foundation.text.KeyboardActions(onSearch = { keys?.hide(); onSubmit() }))
        }
        if (app.ui.searchQuery.isNotEmpty() || app.ui.homeSearching) IconAction(Glyph.CLOSE, "Clear search", { app.ui.searchQuery = ""; app.ui.homeSearching = false }, size = 36.dp, tint = Color.White.copy(alpha = .8f))
        // What's this song? at the box's end while nothing is typed (owner, 6 Dec), as the web's search box has it beside its mic
        else RecogniseButton(tint = Color.White.copy(alpha = .85f))
    }
}

/**
 * Home's search dropdown (owner, 3 Dec: "…", with Spotify's as the picture): Home dimmed under it, the box at the top, and under
 * the box words to finish the search (past searches), then the best songs (a tap plays), artists and albums with their pictures, and All results,
 * which opens Search. A tap outside or Back closes it; the typed words stay for the next time.
 */
@Composable
private fun HomeSearchDrop(nav: PlayerNav) {
    val app = LocalApp.current
    val sc = LocalScheme.current
    val q = app.ui.searchQuery.trim()
    BackHandler(enabled = nav.sheet == null && !app.ui.pickerOpen) { app.ui.homeSearching = false }
    var songs by remember { mutableStateOf<List<Track>>(emptyList()) }
    var artists by remember { mutableStateOf<List<com.ipodemu.library.Group>>(emptyList()) }
    var albums by remember { mutableStateOf<List<com.ipodemu.library.Group>>(emptyList()) }
    // the online catalog's best song for the words, when the library has no song of that name (owner, 6 Dec: "fancy" showed three songs off albums
    // called Fancy... and not Iggy Azalea's Fancy, which the full Search page had as its top result)
    var web by remember { mutableStateOf<WebCatalog.Song?>(null) }
    var webMore by remember { mutableStateOf<List<WebCatalog.Song>>(emptyList()) }
    val libData = rememberLibData(app.library, LocalLibRev.current)
    // keyed on the library too: a download that lands while the words are there shows up without retyping
    // a web address is a link, never words: no suggestions are searched for it (queue item 3)
    val isLink = com.ipodemu.library.LinkAnswers.linkIn(q) != null
    LaunchedEffect(q, libData) {
        if (q.isEmpty() || isLink) { songs = emptyList(); artists = emptyList(); albums = emptyList(); return@LaunchedEffect }
        delay(120)
        val lib = app.library
        val r = withContext(Dispatchers.Default) {
            val docs = com.ipodemu.library.searchDocs(lib)
            Triple(com.ipodemu.library.AutoplaySpread.oneVersion(com.ipodemu.library.SearchRank.rank(lib.songs(), { docs.song(it) }, q, 8, boost = searchBoost(app))).take(4),
                SearchArtists.matching(lib.artists(), q).take(2),
                com.ipodemu.library.SearchRank.rank(lib.albums(), { docs.album(it) }, q, 2))
        }
        songs = r.first; artists = r.second; albums = r.third
    }
    LaunchedEffect(q) {
        web = null; webMore = emptyList()
        if (q.length < 2 || app.ui.guest || isLink) return@LaunchedEffect
        delay(450)
        val g = withContext(Dispatchers.IO) { try { WebCatalog.songGroups(q) } catch (_: Exception) { emptyList() } }.firstOrNull() ?: return@LaunchedEffect
        g.first.artUrl?.let { RemoteArt.prefetch(app, listOf(it)) }
        web = g.first; webMore = g.second
    }
    // the catalog's song goes first unless the library already has a song of that very name among the rows; one that is in the library plays from it
    val webOwned = remember(web, libData) { web?.let { w -> app.library.findSong(w.title, w.artist) } }
    val webTop = web?.takeIf { w -> songs.none { it.title.equals(w.title, true) } }
    val words = remember(q, songs, artists) {
        (app.prefs.recentSearches.filter { it.startsWith(q, true) && !it.equals(q, true) } +
            songs.take(1).map { (it.title + " " + it.artist).lowercase() } + artists.take(1).map { it.name.lowercase() })
            .filter { !it.equals(q, true) }.distinctBy { it.lowercase() }.take(3)
    }
    fun all() { app.ui.homeSearching = false; if (q.isNotEmpty()) { app.prefs.recentSearches = RecentSearches.add(app.prefs.recentSearches, q); app.account.schedulePush() }; nav.push(Screen.Search) }
    // a pasted link goes straight to its answer (the song or the list), once the typing has paused
    if (isLink) LaunchedEffect(q) { delay(com.ipodemu.library.LinkAnswers.STILL_MS); all() }
    val pop = rememberPopMove { app.ui.homeSearching = false }
    Box(Modifier.fillMaxSize()) {
        Box(Modifier.fillMaxSize().drawBehind { drawRect(Color.Black.copy(alpha = .6f * pop.u.value)) }.clickable(interactionSource = remember { androidx.compose.foundation.interaction.MutableInteractionSource() }, indication = null) { app.ui.homeSearching = false })
        // (above the keyboard, not on under it: its last rows could not be reached while typing, 3t5)
        Column(Modifier.fillMaxWidth().imePadding()) {
            Spacer(Modifier.windowInsetsTopHeight(androidx.compose.foundation.layout.WindowInsets.statusBars))
            Row(Modifier.fillMaxWidth().padding(start = 16.dp, end = 4.dp, top = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                HeaderWithChip(Modifier.weight(1f), title = false) { HomeSearchField(nav, Modifier.fillMaxWidth(), focus = true, onSubmit = { all() }) }
                AccountAction()
            }
            if (q.isNotEmpty()) Column(
                Modifier.padding(horizontal = 12.dp, vertical = 8.dp).fillMaxWidth().heightIn(max = 520.dp).unfold("home-search", pop.u, up = false).clip(RoundedCornerShape(22.dp))
                    .background(androidx.compose.ui.graphics.lerp(sc.bottom, Color.Black, .35f)).border(1.dp, sc.accent.copy(alpha = .22f), RoundedCornerShape(22.dp))
                    .verticalScroll(rememberScrollState()).padding(8.dp),
            ) {
                words.forEach { w -> DropRow({ app.ui.searchQuery = w }, "Search for $w", { Box(Modifier.size(40.dp), contentAlignment = Alignment.Center) { GlyphIcon(Glyph.SEARCH, Modifier.size(18.dp), sc.onBgDim) } }, w, null) }
                webTop?.let { w ->
                    if (webOwned != null) DropRow({ app.ui.homeSearching = false; app.player.play(listOf(webOwned), 0, null, from = "search") }, "Play ${webOwned.title} by ${webOwned.artist}",
                        { ArtImage(webOwned.artKey, Modifier.size(40.dp), thumb = true, corner = 8.dp) }, webOwned.title, "Song · ${webOwned.artist}")
                    else DropRow({ app.ui.homeSearching = false; nav.push(Screen.CatalogSong(w, webMore)) }, "${w.title} by ${w.artist}",
                        { RemoteArtImage(w.artUrl, Modifier.size(40.dp), corner = 8.dp) }, w.title, "Song · ${w.artist}")
                }
                artists.forEach { a -> DropRow({ app.ui.homeSearching = false; nav.push(Screen.Detail(DetailKind.ARTIST, a.name)) }, "Artist ${a.name}", { ArtImage(a.artKey, Modifier.size(40.dp), thumb = true, corner = 20.dp) }, a.name, "Artist") }
                songs.forEach { t -> DropRow({ app.ui.homeSearching = false; app.player.play(listOf(t), 0, null, from = "search") }, "Play ${t.title} by ${t.artist}", { ArtImage(t.artKey, Modifier.size(40.dp), thumb = true, corner = 8.dp) }, t.title, "Song · ${t.artist}") }
                albums.forEach { g -> DropRow({ app.ui.homeSearching = false; nav.push(Screen.Detail(DetailKind.ALBUM, g.tracks.first().albumKey)) }, "Album ${g.name}", { ArtImage(g.artKey, Modifier.size(40.dp), thumb = true, corner = 8.dp) }, g.name, "Album · ${g.tracks.first().albumArtist.ifEmpty { g.tracks.first().artist }}") }
                DropRow({ all() }, "All results for $q", { Box(Modifier.size(40.dp), contentAlignment = Alignment.Center) { GlyphIcon(Glyph.SEARCH, Modifier.size(18.dp), sc.accent) } }, "All results for “$q”", null)
            }
        }
    }
}

/** One row of [HomeSearchDrop]: a picture or icon, a title and a line under it. */
@Composable
private fun DropRow(onClick: () -> Unit, desc: String, lead: @Composable () -> Unit, title: String, sub: String?) {
    val sc = LocalScheme.current
    Row(Modifier.lively().fillMaxWidth().heightIn(min = 56.dp).clip(RoundedCornerShape(14.dp)).clickable(onClick = onClick).semantics { contentDescription = desc }.padding(horizontal = 10.dp, vertical = 6.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        lead()
        Column(Modifier.weight(1f)) {
            KitTxt(title, KitStyle.BODY, ipod = 15f, weight = FontWeight.SemiBold, maxLines = 1)
            if (sub != null) KitTxt(sub, KitStyle.SMALL, ipod = 12.5f, color = sc.onBgDim, maxLines = 1)
        }
    }
}

@Composable
fun SectionHeader(text: String, side: androidx.compose.ui.unit.Dp = 16.dp) {
    // design I: shelf and section titles are serif headings (last word italic); the iPod skins keep their small caps
    if (LocalStyle.current.modern) { Section(text, Modifier.padding(start = side, end = side, top = 24.dp, bottom = if (side < 16.dp) 8.dp else 12.dp)); return }
    KitTxt(text.uppercase(), KitStyle.LABEL, ipod = 12f, modifier = Modifier.padding(start = 16.dp, top = 24.dp, bottom = 8.dp), color = Palette.faint, weight = FontWeight.Bold)
}

@Composable
private fun MenuRow(title: String, g: Glyph, count: String, onClick: () -> Unit) {
    val sc = LocalScheme.current
    IpodRow(onClick, height = 52.dp, leading = { IconTile(g, size = 38.dp) },
        trailing = { Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) { KitTxt(count, KitStyle.SMALL, ipod = 14f, color = sc.onBgDim); GlyphIcon(Glyph.CHEVRON, Modifier.size(18.dp), sc.onBgDim) } }) { hi ->
        // the Jellyfin row is its logo (the tile before it) and the count (4n2)
        if (g == Glyph.JELLYFIN) Box(Modifier.semantics { contentDescription = title })
        else KitTxt(title, KitStyle.BODY, ipod = 17f, color = if (hi) Color.White else sc.onBg, weight = FontWeight.Medium)
    }
}

@Composable
/** [sub]: the line under the name (a playlist's "18 songs", as the web's); null: the album's artist. */
fun AlbumCard(g: Group, modifier: Modifier = Modifier, sub: String? = null, subLines: Int = 1, onClick: () -> Unit) {
    val sc = LocalScheme.current
    val src = remember { Touches() }
    val focused = src.focused
    val spoken = remember(g.name) { g.name + (g.tracks.firstOrNull()?.let { t -> t.albumArtist.ifEmpty { t.artist } }?.takeIf { it.isNotEmpty() }?.let { ", $it" } ?: "") }
    // the cover flies from here to the album page's big one, and home again on Back (owner, 13 Dec, motion pick 2B)
    val cover = rememberSpot()
    Column(modifier.lively().clip(RoundedCornerShape(14.dp)).semantics(mergeDescendants = true) { contentDescription = spoken }.clickable(src, null) { CoverFlights.launch(g.artKey, cover); onClick() }.padding(4.dp)) {
        // rounded covers with a soft shadow, as on the web's new look
        ArtImage(g.artKey, Modifier.fillMaxWidth().aspectRatio(1f).frontInRow().flungIn().spot(cover).coverFlightEnd(g.artKey, home = true).pressLift(src).coverShadow(12.dp, 8.dp).border(if (focused) 3.dp else 0.dp, if (focused) sc.accent else Color.Transparent, RoundedCornerShape(12.dp)), corner = 12.dp)
        KitTxt(g.name, KitStyle.SMALL, ipod = 14f, modifier = Modifier.padding(top = 8.dp), weight = FontWeight.SemiBold)
        KitTxt(sub ?: g.tracks.firstOrNull()?.artist ?: "", KitStyle.SMALL, ipod = 12f, color = sc.onBgDim, maxLines = subLines)
        // (cover cards keep the tag only when there are several sources: under every cover on a shelf it is noise)
        if (LocalApp.current.library.mixedSources) g.tracks.firstOrNull()?.let { Box(Modifier.padding(top = 4.dp)) { SourceBadge(it.source) } }
    }
}

@Composable
internal fun TrackCard(t: Track, modifier: Modifier = Modifier, onClick: () -> Unit) {
    val sc = LocalScheme.current
    val src = remember { Touches() }
    val focused = src.focused
    Column(modifier.lively().clip(RoundedCornerShape(14.dp)).clickable(src, null, onClick = onClick).padding(4.dp)) {
        ArtImage(t.artKey, Modifier.fillMaxWidth().aspectRatio(1f).frontInRow().flungIn().pressLift(src).coverShadow(12.dp, 8.dp).border(if (focused) 3.dp else 0.dp, if (focused) sc.accent else Color.Transparent, RoundedCornerShape(12.dp)), thumb = true, corner = 12.dp)
        KitTxt(t.title, KitStyle.SMALL, ipod = 13f, modifier = Modifier.padding(top = 8.dp), weight = FontWeight.SemiBold)
        KitTxt(t.artist, KitStyle.SMALL, ipod = 12f, color = sc.onBgDim)
        // the song lists' label (codec, Hi-Res, ✓ kept offline), small under the name (3k9)
        val byMark = KitTags.besideMark(t.hiRes)
        val marked = LocalApp.current.library.mixedSources && Tweaks.badges && t.source == com.ipodemu.library.TrackSource.JELLYFIN
        rememberRowLabel(t)?.let { Box(Modifier.padding(top = 4.dp)) { PlTag(it, if (t.hiRes) TagKind.HIRES else TagKind.PLAIN, small = true, tone = byMark.takeIf { marked }) } }
        if (com.ipodemu.library.HomeShelves.isNew(t)) KitTxt("New", KitStyle.SMALL, ipod = 11f, color = sc.accent)
        DownloadTagLine(t, size = 11f, compact = true, showNew = !(Tweaks.badges && LocalApp.current.library.mixedSources))
        if (LocalApp.current.library.mixedSources) Box(Modifier.padding(top = 4.dp)) { SourceBadge(t.source, compact = true, mark = byMark) }
    }
}

// ---- library lists ------------------------------------------------------------------------------------------------

@Composable
private fun LibraryScreen(kind: LibKind, nav: PlayerNav, snap: PlayerSnap) {
    LocalLibRev.current
    val app = LocalApp.current
    val lib = app.library
    app.userData.rev
    Column(Modifier.fillMaxSize()) {
        TopBar(OneLibrary.title(kind), nav, showBack = true) { TopAction(Glyph.SEARCH, "Search") { nav.push(Screen.Search) } }
        // not one song yet, and they are on their way: that is not an empty library ("Nothing here yet" stood here until the server had answered)
        val first = rememberFirstWait()
        if (kind != LibKind.MEMOS && kind != LibKind.PLAYLISTS && lib.tracks.isEmpty() && (first != null || !lib.loaded)) { FirstWait(first ?: com.ipodemu.library.FirstSongs.LOADING); return@Column }
        when (kind) {
            // one library with source tags (ONE APP consolidate): Jellyfin, Plex and NAS open Songs with that source's chip on
            LibKind.SONGS, LibKind.JELLYFIN, LibKind.PLEX, LibKind.NAS -> {
                var sort by androidx.compose.runtime.saveable.rememberSaveable { androidx.compose.runtime.mutableIntStateOf(0) }
                var sourceFilter by androidx.compose.runtime.saveable.rememberSaveable(kind) { androidx.compose.runtime.mutableStateOf(OneLibrary.sourceOf(kind)) }
                val libRev = LocalLibRev.current
                // (sorted again when the songs change, not at each tick of a download; Most played also when the library reports, as it did)
                val allSongs = rememberSorted(lib, app.userData, sort, if (sort == 3) libRev else 0)
                // Offline only: just the songs kept on this phone (they play without a connection)
                var offlineOnly by androidx.compose.runtime.saveable.rememberSaveable { androidx.compose.runtime.mutableStateOf(false) }
                val offlineRev = if (offlineOnly) app.offline.stateRev else 0
                val finder = remember { SongsFinder() }
                var query by androidx.compose.runtime.saveable.rememberSaveable { androidx.compose.runtime.mutableStateOf("") }
                val songs = remember(allSongs, sourceFilter, offlineOnly, offlineRev, query) {
                    val bySource = sourceFilter?.let { f -> allSongs.filter { it.source == f } } ?: allSongs
                    val kept = if (offlineOnly) bySource.filter { app.offline.isDownloaded(it.path) } else bySource
                    finder.match(kept, query)
                }
                // no letter rows between the songs (owner, 13 Dec, 1b7: "…"); the A-Z sort stays
                SongList(songs, nav, snap, showArt = true, sections = 0,
                    header = {
                        if (songs.isNotEmpty()) ShuffleHeader(songs, nav, null) { }
                        // the web's filter card (owner, 13 Dec, 1b7: "…"): search this list, SORT, and Filters (Offline only,
                        // the sources) folded inside it
                        SongsFilterCard(query, { query = it }, SORTS[sort], { sort = (sort + 1) % SORTS.size }, (if (offlineOnly) 1 else 0) + (if (sourceFilter != null) 1 else 0)) {
                            SourceFilterChips(allSongs, sourceFilter) { sourceFilter = it }
                            if (app.offline.doneCount > 0) Row(Modifier.padding(horizontal = 16.dp, vertical = 4.dp)) { DesignChip("Offline only", offlineOnly, { offlineOnly = !offlineOnly }, icon = Glyph.DOWNLOADED) }
                            if (app.offline.doneCount == 0 && allSongs.groupingBy { it.source }.eachCount().size <= 1)
                                KitTxt("No filters yet: Offline only shows once songs are kept on this phone.", KitStyle.SMALL, ipod = 13f, color = LocalScheme.current.onBgDim, modifier = Modifier.padding(horizontal = 16.dp, vertical = 6.dp), maxLines = 3)
                        }
                    },
                    whenEmpty = if (allSongs.isEmpty()) null else ({
                        EmptyState("Nothing matches these filters.", detail = "Try fewer, or start again with everything.", glyph = Glyph.SEARCH, action = "Clear filters", fill = false,
                            onAction = { query = ""; offlineOnly = false; sourceFilter = null })
                    }))
            }
            LibKind.MEMOS -> { val memos = lib.memos; SongList(memos, nav, snap, showArt = false) }
            LibKind.ALBUMS -> AlbumGrid(lib.albums(), nav)
            LibKind.ARTISTS -> GroupList(lib.artists(), nav, circle = true) { Screen.Detail(DetailKind.ARTIST, it.name) }
            LibKind.GENRES -> GroupList(lib.genres(), nav, circle = false) { Screen.Detail(DetailKind.GENRE, it.name) }
            LibKind.PLAYLISTS -> PlaylistsList(nav)
        }
    }
}

@Composable
private fun ShuffleHeader(tracks: List<Track>, nav: PlayerNav, sortLabel: String?, onSort: () -> Unit) {
    val app = LocalApp.current
    // wraps rather than squeezing: on a 360 dp phone Play, Shuffle and the sort pill fill the line, and the count used to be pressed to nothing
    // against the right edge; now it drops to the next line instead (owner, 9 Nov: nothing may hang off or overlap)
    @OptIn(androidx.compose.foundation.layout.ExperimentalLayoutApi::class)
    androidx.compose.foundation.layout.FlowRow(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 12.dp), horizontalArrangement = Arrangement.spacedBy(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        GlossPill("Play", { app.player.play(tracks, 0, null) }, icon = Glyph.PLAY, primary = true)
        GlossPill("Shuffle", { app.player.play(tracks, tracks.indices.random(), true) }, Modifier.align(Alignment.CenterVertically), icon = Glyph.SHUFFLE)
        if (sortLabel != null) GlossPill(sortLabel, onSort, Modifier.align(Alignment.CenterVertically), height = 32.dp)
        KitTxt(songCount(tracks.size), KitStyle.SMALL, ipod = 13f, modifier = Modifier.align(Alignment.CenterVertically).padding(start = 4.dp), color = LocalScheme.current.onBgDim)
    }
}

/** Songs' search box: every word must be in the title, artist or album, in any order, case ignored. Pure, unit-tested (SongsFilterTest). */
object SongsFilter {
    // made once, not per search: a pattern held outside Java's own memory costs 64 KB each time it is built (Track.kt: nonAlnum)
    private val spaces = Regex("\\s+")
    fun match(songs: List<Track>, query: String): List<Track> {
        val words = query.trim().lowercase().split(spaces).filter { it.isNotEmpty() }
        if (words.isEmpty()) return songs
        return songs.filter { t -> val hay = (t.title + " " + t.artist + " " + t.album).lowercase(); words.all { it in hay } }
    }
}

/**
 * [SongsFilter] for one open page (4i2, 25 Dec): each song's text is made once and not again for every letter, and a longer search only looks through what the
 * shorter one found. The answer is always the same as [SongsFilter]'s. With an empty box nothing is kept.
 */
class SongsFinder {
    private var list: List<Track>? = null
    private var hays = arrayOfNulls<String>(0)
    private var words = emptyList<String>()
    private var hits = IntArray(0)
    /** Texts made, and songs looked through by the last search (for the test). */
    var made = 0; private set
    var looked = 0; private set

    fun match(songs: List<Track>, query: String): List<Track> {
        val now = query.trim().lowercase().split(blanks).filter { it.isNotEmpty() }
        if (now.isEmpty()) { list = null; hays = arrayOfNulls(0); words = emptyList(); hits = IntArray(0); return songs }
        val same = list === songs
        if (!same) { list = songs; hays = arrayOfNulls(songs.size) }
        // every word asked before is part of one asked now: only what matched then can match now
        val from = if (same && words.isNotEmpty() && words.all { w -> now.any { w in it } }) hits else IntArray(songs.size) { it }
        looked = from.size
        hits = from.filter { i ->
            val hay = hays[i] ?: songs[i].let { t -> (t.title + " " + t.artist + " " + t.album).lowercase() }.also { hays[i] = it; made++ }
            now.all { it in hay }
        }.toIntArray()
        words = now
        return hits.map { songs[it] }
    }

    private companion object { val blanks = Regex("\\s+") }
}

/** The web's filter card on Songs: a rounded card holding the search field, then SORT and Filters; Filters opens [filters] inside the card. */
@Composable
private fun SongsFilterCard(query: String, onQuery: (String) -> Unit, sortLabel: String, onSort: () -> Unit, on: Int, filters: @Composable () -> Unit) {
    val sc = LocalScheme.current
    var open by androidx.compose.runtime.saveable.rememberSaveable { androidx.compose.runtime.mutableStateOf(false) }
    Column(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 4.dp).clip(RoundedCornerShape(18.dp)).background(sc.onBg.copy(alpha = .05f))
        .border(1.dp, sc.onBg.copy(alpha = .08f), RoundedCornerShape(18.dp)).padding(10.dp).then(Modifier.animateContentSize()), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(sc.onBg.copy(alpha = .06f)).padding(horizontal = 14.dp, vertical = 12.dp),
            verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            GlyphIcon(Glyph.SEARCH, Modifier.size(18.dp), sc.onBgDim)
            Box(Modifier.weight(1f)) {
                if (query.isEmpty()) KitTxt("Search songs by name or artist", KitStyle.SMALL, ipod = 14f, color = sc.onBgDim, maxLines = 2)
                androidx.compose.foundation.text.BasicTextField(query, onQuery, singleLine = true, cursorBrush = androidx.compose.ui.graphics.SolidColor(sc.onBg),
                    textStyle = androidx.compose.ui.text.TextStyle(color = sc.onBg, fontSize = 15.sp, fontFamily = DesignFonts.sans),
                    modifier = Modifier.fillMaxWidth().semantics { contentDescription = "Search songs" })
            }
            if (query.isNotEmpty()) Box(Modifier.lively().size(Kit.touch).clip(CircleShape).clickable { onQuery("") }.semantics { contentDescription = "Clear search" }, contentAlignment = Alignment.Center) {
                GlyphIcon(Glyph.CLOSE, Modifier.size(16.dp), sc.onBgDim)
            }
        }
        @OptIn(androidx.compose.foundation.layout.ExperimentalLayoutApi::class)
        androidx.compose.foundation.layout.FlowRow(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Row(Modifier.align(Alignment.CenterVertically), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                MonoLabel("Sort", size = 11f, color = sc.onBgDim)
                SmallButton(sortLabel, onSort)
            }
            SmallButton(if (on > 0) "Filters · $on" else "Filters", { open = !open }, selected = open, icon = Glyph.LIST)
        }
        if (open) Column(Modifier.fillMaxWidth().padding(top = 2.dp)) { filters() }
    }
}

/** "All / Local / iPod / Jellyfin" chips (with live counts) narrowing the Songs screen to one
 * source -- a pure display filter, same list ipodsync's Listen page shows, chosen (over grouped
 * sections) to match this list's existing pattern of a filter row above a flat, sortable list. */
@Composable
private fun SourceFilterChips(all: List<Track>, current: com.ipodemu.library.TrackSource?, onChange: (com.ipodemu.library.TrackSource?) -> Unit) {
    val counts = remember(all) { all.groupingBy { it.source }.eachCount() }
    if (counts.size <= 1) return   // nothing to filter when everything's from one source
    Row(
        Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).padding(horizontal = 16.dp, vertical = 4.dp),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        @Composable
        fun chip(label: String, value: com.ipodemu.library.TrackSource?, count: Int) {
            // Jellyfin's chip is its mark and the count (4n2); the name is what TalkBack reads
            val mark = Glyph.JELLYFIN.takeIf { value == com.ipodemu.library.TrackSource.JELLYFIN }
            val said = if (mark != null) Modifier.semantics { contentDescription = label } else Modifier
            // design I filters: outlined chips, the chosen one filled
            if (LocalStyle.current.modern) DesignChip(if (mark != null) "$count" else "$label  $count", current == value, { onChange(value) }, said, icon = mark)
            else GlossPill(if (mark != null) "($count)" else "$label ($count)", { onChange(value) }, said, icon = mark, height = 30.dp, primary = current == value)
        }
        chip("All", null, all.size)
        for (s in com.ipodemu.library.TrackSource.entries) {
            val n = counts[s] ?: continue
            chip(com.ipodemu.library.SourceLabel.badge(s), s, n)
        }
    }
}

@Composable
@OptIn(androidx.compose.foundation.ExperimentalFoundationApi::class)
fun SongList(
    tracks: List<Track>, nav: PlayerNav, snap: PlayerSnap, showArt: Boolean, numbered: Boolean = false,
    sheetExtra: List<SheetItem> = emptyList(), sheetExtraFor: ((Track) -> List<SheetItem>)? = null, header: (@Composable () -> Unit)? = null, sections: Int = 0, missing: List<Pair<String, String>> = emptyList(),
    footer: (@Composable () -> Unit)? = null,
    /** Songs the library lacks shown in their place (an album's tracklist; owner, 13 Nov): the row index each one comes before (tracks.size: at the end). */
    missingBefore: Map<Int, List<Pair<String, String>>> = emptyMap(),
    /** How the rows come in as the list opens: a page's usual cascade, or an album's slower rise after its cover has flown in (pick 2B). */
    cascade: Cascade = Cascade.LIST,
    /** The list's scroll, for a full page's sticky bar (FullPageUi.kt). */
    listState: androidx.compose.foundation.lazy.LazyListState = androidx.compose.foundation.lazy.rememberLazyListState(),
    /** Under the header when no song is left: a list with its own search box keeps the box, or there was no way back from a word that matches nothing (25 Dec). */
    whenEmpty: (@Composable () -> Unit)? = null,
) {
    val app = LocalApp.current
    if (whenEmpty == null && tracks.isEmpty() && missing.isEmpty() && missingBefore.isEmpty()) { EmptyState("Nothing here yet"); return }
    // a full page (0z, owner 13 Dec: option C): songs edge to edge, its chips the one set's 32 dp ones
    val full = LocalFullPage.current
    val sc = LocalScheme.current
    // a playlist's page: its rows on glass cards (PlaylistLookUi.kt)
    val look = LocalPlaylistLook.current
    // a song the library lacks looks like any other song: no "Finding" or "Fetch" word, the same ink; it comes down quietly (an album's first songs
    // fetch themselves), and a tap plays it, with the rest of them after it (4l0); with no way to reach it, it is asked for (owner, 15 Dec: "…")
    // an album's missing songs are asked for as they show, three at a time: one that can be heard says so (4l8)
    val hearing = remember { kotlinx.coroutines.sync.Semaphore(3) }
    val missingRow: @Composable (String, String) -> Unit = { t, a ->
        val heard = if (missingBefore.isEmpty()) null else rememberHeard(t, a, hearing)
        IpodRow({
            val from = missing.indexOfFirst { it.first == t && it.second == a }
            val other = otherSongs(app)
            val stream = { (mt, ma): Pair<String, String> -> other?.invoke(com.ipodemu.library.RadioStations.Song(mt, ma, 0)) }
            // an album goes on in its own order, its missing songs in their places
            val (queue, at) = if (other == null) emptyList<Track>() to 0 else if (from >= 0) missing.drop(from).mapNotNull(stream) to 0 else albumWhole(tracks, missingBefore, t to a, stream)
            if (queue.isEmpty()) app.library.requestDownload(a, t, "", 0) else app.player.play(queue, at, context = nav.playContext)
        }, height = 56.dp) {
            Column {
                KitTxt(t, KitStyle.BODY, ipod = 16f, color = sc.onBg, maxLines = if (full) 2 else 1)
                if (heard == null) KitTxt(a, KitStyle.SMALL, ipod = 13f, color = sc.onBgDim, maxLines = 1)
                else Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    PlTag(com.ipodemu.library.TapToEar.rowLabel(heard), TagKind.CLOUD, small = true)
                    KitTxt(a, KitStyle.SMALL, ipod = 13f, modifier = Modifier.weight(1f), color = sc.onBgDim, maxLines = 1)
                }
            }
        }
    }
    // choosing several songs: Select in a song's sheet starts it; a tap then ticks a row; the bar at the bottom acts on them all (as on the web)
    var chosen by remember(tracks) { mutableStateOf<Set<Int>?>(null) }
    // a playlist in Edit mode: the playlist's id (rows get move, download and remove buttons)
    androidx.activity.compose.BackHandler(enabled = chosen != null) { chosen = null }
    // the first rows rise in one after another as the list opens (the web's j-row), and just appear when scrolled to later
    val entrance = rememberEntrance()
    val row: @Composable (Int, Track) -> Unit = { i, t ->
        val c = chosen
        Box((if (LocalFullPage.current) Modifier.landsSong(entrance, i) else Modifier.entranceRise(entrance, i, cascade)).tipsIn(i)) {
        TrackRow(t, nav, snap, showArt = showArt, index = if (numbered) i + 1 else null, sheetExtra = sheetExtra + SheetItem("Select songs", Glyph.CHECK, group = SongMenuGroups.MORE) { chosen = setOf(i) }, sheetExtraFor = sheetExtraFor, onPlay = {
            val (after, at) = com.ipodemu.library.AutoplaySpread.pressed(tracks, i, found = !nav.playMade)
            app.player.play(after, at, null, nav.playContext, nav.playContextId?.takeIf { it.first == nav.playContext }?.second)
        }, picked = c?.contains(i), onPick = c?.let { cur -> { chosen = if (i in cur) cur - i else cur + i } })
        }
    }
    Box(Modifier.fillMaxSize()) {
    val groups = remember(tracks, sections) { if (sections > 0) tracks.withIndex().groupBy { letterOf(sortKey(if (sections == 2) it.value.artist.ifEmpty { "#" } else it.value.title)) } else emptyMap() }
    // the songs the list came to rest on can sound at once (4r7)
    LaunchedEffect(tracks, listState) {
        androidx.compose.runtime.snapshotFlow { if (listState.isScrollInProgress) emptyList() else listState.layoutInfo.visibleItemsInfo.map { it.key } }.collectLatest { keys ->
            if (keys.isEmpty()) return@collectLatest
            kotlinx.coroutines.delay(com.ipodemu.playback.RowsReady.REST_MS); app.player.warmRows(com.ipodemu.playback.RowsReady.seen(keys, tracks) { it.path })
        }
    }
    LazyColumn(Modifier.fillMaxSize(), state = listState, contentPadding = PaddingValues(bottom = 24.dp)) {
        if (header != null) item(contentType = "header") { header() }
        // a plain button to start choosing (the song's menu has Select too), so ticking songs to download or queue is easy to find
        // not on a playlist's page: its Edit button and each song's menu cover it, and the row cost a line of songs (owner, 26 Nov)
        if (chosen == null && tracks.size > 1 && look == null) item(contentType = "select") {
            Row(Modifier.padding(horizontal = 16.dp, vertical = 2.dp)) { if (full) PageChip("Select", false, { chosen = emptySet() }, icon = Glyph.CHECK) else DesignChip("Select", false, { chosen = emptySet() }, icon = Glyph.CHECK) }
        }
        if (sections > 0) {
            groups.forEach { (l, list) ->
                stickyHeader(key = "h$l", contentType = "letter") { LetterHeader(l) }
                items(list, key = { "${it.index}${it.value.path}" }, contentType = { "song" }) { row(it.index, it.value) }
            }
        } else {
            // (an album's missing songs come by themselves as it opens: no button for them, 1o0)
            // a playlist's songs sit on one card, as on the web (PlaylistLookUi.kt)
            itemsIndexed(tracks, key = { i, t -> "$i${t.path}" }, contentType = { _, _ -> "song" }) { i, t ->
                Column(if (look != null && !full) Modifier.playlistCardRow(i, tracks.size, look) else Modifier) { missingBefore[i]?.forEach { (mt, ma) -> missingRow(mt, ma) }; row(i, t) }
            }
            missingBefore[tracks.size]?.let { last -> item { Column { last.forEach { (mt, ma) -> missingRow(mt, ma) } } } }
        }
        if (whenEmpty != null && tracks.isEmpty() && missing.isEmpty()) item(contentType = "none") { whenEmpty() }
        else if (tracks.isNotEmpty() || missing.isEmpty()) item { CountFooter(songCount(tracks.size) + totalTime(tracks)) }   // (not "0 songs" over the ones that stream)
        if (missing.isNotEmpty()) {
            item { SectionHeader("More from this playlist") }
            item {
                val getAll = { missing.forEach { (t, a) -> app.library.requestDownload(a, t, "", 0) } }
                Row(Modifier.padding(horizontal = 16.dp, vertical = 4.dp)) { if (full) PageChip("Download all ${missing.size}", false, getAll, icon = Glyph.DOWNLOADED) else GlossPill("Download all ${missing.size}", getAll, icon = Glyph.DOWNLOADED, height = 34.dp) }
            }
            itemsIndexed(missing, key = { i, m -> "m$i${m.first}" }) { i, (t, a) ->
                if (look != null && !full) Box(Modifier.playlistCardRow(i, missing.size, look)) { missingRow(t, a) } else missingRow(t, a)
            }
        }
        if (footer != null) item(contentType = "footer") { footer() }
        if (chosen != null) item { Spacer(Modifier.height(140.dp)) }
    }
    chosen?.let { cur -> SelectBar(cur.sorted().map { tracks[it] }, nav, Modifier.align(Alignment.BottomCenter), allPicked = cur.size == tracks.size, onAll = { chosen = if (cur.size == tracks.size) emptySet() else tracks.indices.toSet() }) { chosen = null } }
    }
}

/** The bar for the songs chosen in a list: Select all, Download N (kept on the phone), Play next, Add to queue, Add to a playlist, Cancel. */
@Composable
private fun SelectBar(songs: List<Track>, nav: PlayerNav, modifier: Modifier, allPicked: Boolean, onAll: () -> Unit, done: () -> Unit) {
    val app = LocalApp.current
    val sc = LocalScheme.current
    fun n(k: Int) = if (k == 1) "1 song" else "$k songs"
    Column(modifier.fillMaxWidth().padding(12.dp).clip(RoundedCornerShape(20.dp)).background(Color(0xFF221D19)).padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        KitTxt("${songs.size} selected", KitStyle.BODY, ipod = 15f, color = sc.onBg, weight = FontWeight.SemiBold)
        // Cancel first, so it is never off the edge of a narrow screen (it was the last chip, out of sight until the row was scrolled); Share as on the web
        Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            DesignChip("Cancel", false, done)
            DesignChip(if (allPicked) "Select none" else "Select all", false, onAll)
            // songs from the server are kept on the phone for listening without signal; the others are already on it
            DesignChip(PickSet.downloadLabel(songs.size), false, {
                if (songs.isEmpty()) return@DesignChip
                askQuality(app, nav, songs.size) { k -> val n = app.offline.keep(songs, com.ipodemu.library.offline.OfflineReason.MANUAL, want = k)
                app.ui.say(if (n > 0) PickSet.summary(n, 0) else "Already on this phone, or not downloadable", warn = n == 0); done() }
            }, icon = Glyph.DOWNLOADED)
            DesignChip("Play next", false, { if (songs.isNotEmpty()) { app.player.addNext(songs); app.ui.say("${n(songs.size)} play next"); done() } })
            DesignChip("Add to queue", false, { if (songs.isNotEmpty()) { app.player.addToQueue(songs); app.ui.say("Added ${n(songs.size)} to the queue"); done() } })
            DesignChip("Add to playlist", false, {
                if (songs.isEmpty()) return@DesignChip
                nav.sheet = SheetSpec("Add ${n(songs.size)} to", null, com.ipodemu.library.SharedWithYou.editable(shownPlaylists(app)).map { pl ->
                    SheetItem(pl.name, Glyph.LIST) { app.userData.addToPlaylist(pl.id, songs.map { it.path }); app.ui.say("Added ${n(songs.size)} to ${pl.name}"); done() }
                })
            })
            DesignChip("Share", false, { if (songs.isNotEmpty()) { shareSongs(app, if (songs.size == 1) "song" else "songs", if (songs.size == 1) songs[0].title else n(songs.size), songs); done() } })
        }
    }
}

@Composable
internal fun AlbumGrid(albums: List<Group>, nav: PlayerNav) {
    if (albums.isEmpty()) { EmptyState("No albums yet"); return }
    // the first covers rise in one after another as the grid opens (the web's .grid > .card), not again on scrolling
    val entrance = rememberEntrance()
    // two columns on any phone (GridFit): a 320 dp phone got one column of 296 dp covers
    BoxWithConstraints(Modifier.fillMaxSize()) {
    LazyVerticalGrid(GridCells.Fixed(GridFit.columns(maxWidth.value)), Modifier.fillMaxSize(), contentPadding = PaddingValues(12.dp, 12.dp, 12.dp, 24.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        gridItemsIndexed(albums, key = { _, g -> g.tracks.first().albumKey }) { i, g ->
            AlbumCard(g, Modifier.entranceRise(entrance, i)) { nav.push(Screen.Detail(DetailKind.ALBUM, g.tracks.first().albumKey)) }
        }
    }
    }
}

@OptIn(androidx.compose.foundation.ExperimentalFoundationApi::class)
@Composable
internal fun GroupList(groups: List<Group>, nav: PlayerNav, circle: Boolean, target: (Group) -> Screen) {
    val sc = LocalScheme.current
    if (groups.isEmpty()) { EmptyState("Nothing here yet"); return }
    val sections = remember(groups) { groups.groupBy { letterOf(sortKey(it.name)) } }
    // artists (round pictures) and genres: the first rows rise in as the list opens, as the songs do
    val entrance = rememberEntrance()
    LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(bottom = 24.dp)) {
        sections.forEach { (l, list) ->
            stickyHeader(key = "h$l", contentType = "letter") { LetterHeader(l) }
            itemsIndexed(list, key = { _, g -> g.name + "|" + (g.tracks.firstOrNull()?.path ?: "") }, contentType = { _, _ -> "group" }) { i, g ->
            Box(Modifier.entranceRise(entrance, i)) {
            IpodRow({ nav.push(target(g)) }, height = 56.dp,
                leading = { ArtImage(g.artKey, Modifier.size(44.dp), thumb = true, corner = 10.dp, circle = circle) },
                // an album (or any group) with every song on the phone carries the downloaded mark
                trailing = { Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) { if (!circle) DownloadedListMark(remember(g) { g.tracks.map { it.path } }); CountChevron(g.tracks.size) } }) { hi ->
                KitTxt(g.name, KitStyle.BODY, ipod = 17f, color = if (hi) Color.White else sc.onBg, weight = FontWeight.Medium)
            }
            }
            }
        }
        item { CountFooter("${groups.size} ${if (circle) "artists" else "items"}") }
    }
}

/**
 * The top of Playlists as on the web (Playlists.razor): a "New playlist name" field with Create beside it, then "Import a playlist", which sends a
 * playlist file to FLACie Web to find and fetch its songs (the Dashboard's import, one tap from here). Without [withField] only the import buttons:
 * the Playlists grid has the name field in its first tile instead (NewPlaylistTile).
 */
@Composable
private fun NewPlaylistRow(nav: PlayerNav, withField: Boolean = true) {
    val app = LocalApp.current
    val sc = LocalScheme.current
    val ctx = androidx.compose.ui.platform.LocalContext.current
    var name by remember { mutableStateOf("") }
    val scope = androidx.compose.runtime.rememberCoroutineScope()
    val web = remember { com.ipodemu.library.FlacieWebClient(app.prefs) }
    val pick = androidx.activity.compose.rememberLauncherForActivityResult(androidx.activity.result.contract.ActivityResultContracts.OpenDocument()) { uri ->
        if (uri != null) scope.launch(Dispatchers.IO) {
            val m = try {
                val file = ctx.contentResolver.query(uri, arrayOf(android.provider.OpenableColumns.DISPLAY_NAME), null, null, null)?.use { if (it.moveToFirst()) it.getString(0) else null } ?: "playlist.txt"
                val j = web.submit(file, ctx.contentResolver.openInputStream(uri)!!.use { it.readBytes() })
                "Sent ${j.file}: ${j.total} songs. The server is fetching them."
            } catch (e: Exception) { e.message ?: "Couldn't send the file" }
            withContext(Dispatchers.Main) { app.ui.say(m) }
        }
    }
    fun create() { val n = name.trim(); if (n.isNotEmpty()) { app.userData.createPlaylist(n); app.ui.say("Made “$n”"); name = "" } }
    Column(Modifier.padding(horizontal = 16.dp, vertical = 8.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        if (withField) Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            androidx.compose.foundation.text.BasicTextField(
                name, { name = com.ipodemu.library.PlaylistNames.typed(name, it) }, singleLine = true,
                textStyle = androidx.compose.ui.text.TextStyle(color = sc.onBg, fontSize = 16.sp, fontFamily = DesignFonts.sans),
                cursorBrush = androidx.compose.ui.graphics.SolidColor(sc.accent),
                keyboardOptions = androidx.compose.foundation.text.KeyboardOptions(imeAction = androidx.compose.ui.text.input.ImeAction.Done),
                keyboardActions = androidx.compose.foundation.text.KeyboardActions(onDone = { create() }),
                modifier = Modifier.weight(1f).height(52.dp).semantics { contentDescription = "New playlist name" },
                decorationBox = { inner ->
                    Box(Modifier.fillMaxSize().clip(RoundedCornerShape(14.dp)).background(Palette.surface).border(1.dp, Palette.line, RoundedCornerShape(14.dp)).padding(horizontal = 16.dp), contentAlignment = Alignment.CenterStart) {
                        if (name.isEmpty()) KitTxt("New playlist name", KitStyle.BODY, ipod = 16f, color = sc.onBgDim)
                        inner()
                    }
                },
            )
            Box(
                Modifier.lively().height(52.dp).faintUnless(name.isNotBlank()).clip(RoundedCornerShape(14.dp)).background(sc.accent)
                    .semantics { contentDescription = "Create" }.clickable(enabled = name.isNotBlank()) { create() }.padding(horizontal = 16.dp),
                contentAlignment = Alignment.Center,
            ) { KitTxt("Create", KitStyle.BODY, ipod = 15f, color = sc.accent.readableInk(), weight = FontWeight.Bold) }
        }
        // a link shared to FLACie (Spotify's or Deezer's Share) opens the link box with it filled in; nothing is imported until Import is pressed
        val shared = app.ui.sharedLink
        var linkOpen by remember { mutableStateOf(shared != null) }
        LaunchedEffect(shared) { if (shared != null) linkOpen = true }
        // the two chips wrap at big text ("Paste a link" ran off a 320 dp phone at font scale 1.5)
        @OptIn(androidx.compose.foundation.layout.ExperimentalLayoutApi::class)
        androidx.compose.foundation.layout.FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            DesignChip("Import a playlist", false, {
                if (web.available) pick.launch(arrayOf("*/*")) else app.ui.say(com.ipodemu.library.LinkImport.NEEDS_WEB, warn = true)
            }, icon = Glyph.DOWNLOAD)
            DesignChip("Paste a link", linkOpen, { linkOpen = !linkOpen })
        }
        if (linkOpen) {
            LinkImportBox(startWith = shared, onStarted = { linkOpen = false })
            LaunchedEffect(shared) { if (shared != null) app.ui.sharedLink = null }
        }
    }
}

/**
 * The first tile of the Playlists grid, as on the web (Playlists.razor: "a new playlist is the first tile, where the playlists are", owner, overhaul
 * 9 Nov): an outlined square with a plus where a cover would be, then the name field as a round pill and Create under it. A tap on the square puts
 * the cursor in the field.
 */
@Composable
private fun NewPlaylistTile() {
    // a small "+ New playlist" button across the top of the grid that opens into the name field and Create (owner, 12 Nov: "…": it was a whole cover-sized tile with a field and a button under it)
    val app = LocalApp.current
    val sc = LocalScheme.current
    var open by remember { mutableStateOf(false) }
    var name by remember { mutableStateOf("") }
    val fr = remember { androidx.compose.ui.focus.FocusRequester() }
    fun create() { val n = name.trim(); if (n.isNotEmpty()) { app.userData.createPlaylist(n); app.ui.say("Made “$n”"); name = ""; open = false } }
    if (!open) {
        Row(
            Modifier.lively().padding(4.dp).height(44.dp).clip(RoundedCornerShape(50)).border(1.dp, sc.onBg.copy(alpha = .28f), RoundedCornerShape(50))
                .helpSpot("new-playlist").semantics { contentDescription = "New playlist"; role = androidx.compose.ui.semantics.Role.Button }.clickable { open = true }.padding(horizontal = 16.dp),
            verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) { GlyphIcon(Glyph.PLUS, Modifier.size(18.dp), sc.onBg); KitTxt("New playlist", KitStyle.SMALL, ipod = 14.5f, weight = FontWeight.SemiBold) }
        return
    }
    LaunchedEffect(Unit) { try { fr.requestFocus() } catch (_: Exception) {} }
    Row(Modifier.fillMaxWidth().padding(4.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        androidx.compose.foundation.text.BasicTextField(
            name, { name = com.ipodemu.library.PlaylistNames.typed(name, it) }, singleLine = true,
            textStyle = androidx.compose.ui.text.TextStyle(color = sc.onBg, fontSize = 15.sp, fontFamily = DesignFonts.sans),
            cursorBrush = androidx.compose.ui.graphics.SolidColor(sc.accent),
            keyboardOptions = androidx.compose.foundation.text.KeyboardOptions(imeAction = androidx.compose.ui.text.input.ImeAction.Done),
            keyboardActions = androidx.compose.foundation.text.KeyboardActions(onDone = { create() }),
            modifier = Modifier.weight(1f).height(44.dp).focusRequester(fr).semantics { contentDescription = "New playlist name" },
            decorationBox = { inner ->
                Box(Modifier.fillMaxSize().clip(RoundedCornerShape(50)).background(Palette.surface).border(1.dp, Palette.line, RoundedCornerShape(50)).padding(horizontal = 16.dp), contentAlignment = Alignment.CenterStart) {
                    if (name.isEmpty()) KitTxt("Playlist name", KitStyle.SMALL, ipod = 14.5f, color = sc.onBgDim)
                    inner()
                }
            },
        )
        Box(
            Modifier.lively().height(44.dp).faintUnless(name.isNotBlank()).clip(RoundedCornerShape(50)).background(sc.accent)
                .semantics { contentDescription = "Create" }.clickable(enabled = name.isNotBlank()) { create() }.padding(horizontal = 16.dp),
            contentAlignment = Alignment.Center,
        ) { KitTxt("Create", KitStyle.SMALL, ipod = 14.5f, color = sc.accent.readableInk(), weight = FontWeight.SemiBold) }
    }
}

/** A playlist in the grid: its cover as a rounded square (a heart for Favourites), the name and the song count; a long press opens its menu. */
@OptIn(androidx.compose.foundation.ExperimentalFoundationApi::class)
@Composable
private fun PlaylistCard(name: String, sub: String, art: String?, modifier: Modifier = Modifier, heart: Boolean = false, onLong: (() -> Unit)? = null,
                         mark: (@Composable () -> Unit)? = null, flight: String? = null, subLines: Int = 1, four: List<String> = emptyList(), onClick: () -> Unit) {
    val sc = LocalScheme.current
    val src = remember { Touches() }
    // [flight]: the playlist page's cover key; this card's cover flies up into the page's collage as an album card's does, and home again on Back (3c8)
    val cover = rememberSpot()
    Column(modifier.pressLift(src).clip(RoundedCornerShape(14.dp)).semantics(mergeDescendants = true) { contentDescription = "$name, $sub" }
        .combinedClickable(src, androidx.compose.foundation.LocalIndication.current, onClick = { if (flight != null) CoverFlights.launch(flight, cover, four); onClick() }, onLongClick = onLong).padding(4.dp)) {
        if (heart) Box(
            Modifier.fillMaxWidth().aspectRatio(1f).coverShadow(12.dp, 8.dp).clip(RoundedCornerShape(12.dp)).background(Brush.linearGradient(listOf(Color(0xFFE5486B), Color(0xFF9E2A4A)))),
            contentAlignment = Alignment.Center,
        ) { GlyphIcon(Glyph.HEART_FILLED, Modifier.fillMaxSize(.34f), Color.White) }
        else ListCover(four, art, Modifier.fillMaxWidth().aspectRatio(1f).spot(cover).then(if (flight != null) Modifier.coverFlightEnd(flight, home = true) else Modifier).coverShadow(12.dp, 8.dp), corner = 12.dp)
        KitTxt(name, KitStyle.SMALL, ipod = 14f, modifier = Modifier.padding(top = 8.dp), weight = FontWeight.SemiBold)
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            KitTxt(sub, KitStyle.SMALL, ipod = 12f, modifier = Modifier.weight(1f, fill = false), color = sc.onBgDim, maxLines = subLines)
            mark?.invoke()
        }
    }
}

/**
 * The "Shared" tag on the cover of a playlist someone shared with you by name (owner, 19-20 Dec, 3d2: "…"), as the web's .pl-shared-tag: the accent pill on a dark glass so it reads over any cover.
 */
@Composable
fun SharedCoverTag(modifier: Modifier = Modifier) {
    StatusTag("Shared", StatusTone.ACCENT, modifier.clip(RoundedCornerShape(50)).background(Color(0xB8000000)).semantics { contentDescription = "Shared with you" })
}

/** "From Dad · 18 songs" for a playlist somebody else made, where FLACie knows who (4k5); [line] as it is for your own. */
fun madeByLine(app: com.ipodemu.App, p: com.ipodemu.library.UserPlaylist?, line: String): String =
    com.ipodemu.library.ListMakers.line(app.listMakers.of(p, app.prefs.accountUserId), line)

/** The heading over the playlists shared with you by name: the title, how many, and one line saying what they are (3d2), as the web's Library and Playlists pages. */
@Composable
fun SharedWithYouHead(count: Int, modifier: Modifier = Modifier) {
    Column(modifier.fillMaxWidth().semantics(mergeDescendants = true) { heading() }, verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            GlyphIcon(Glyph.ARTIST, Modifier.size(20.dp), LocalScheme.current.accent)
            Section("Shared with you", Modifier.weight(1f, fill = false))
            StatusTag(if (count == 1) "1 playlist" else "$count playlists", StatusTone.ACCENT)
        }
        Small("Other people made these and shared them with you. You can play them; only they can change them.", maxLines = 3)
    }
}

/** A playlist's long-press menu: share it with someone on the same Jellyfin, or delete it (asked first). */
internal fun playlistSheet(app: com.ipodemu.App, nav: PlayerNav, p: com.ipodemu.library.UserPlaylist): SheetSpec {
    val ud = app.userData
    // someone else's (Shared with you): theirs to share or delete, so only opening it is offered here
    if (p.theirs) return SheetSpec(p.name, songCount(p.paths.size), listOf(SheetItem("Open", Glyph.LIST) { nav.push(Screen.Detail(DetailKind.USER, p.id)) })).also { it.menu = true }
    return SheetSpec(p.name, songCount(p.paths.size), listOfNotNull(
        // share the Jellyfin copy with someone else on the same server (it then shows in their Jellyfin and FLACie)
        SheetItem("Share", Glyph.SHARE) { app.ui.sharingPlaylist = p.id },
        SheetItem("Delete playlist", Glyph.CLOSE) {
            nav.sheet = SheetSpec("Delete “${p.name}”?", if (p.jfId != null) "It is also deleted from your account" else null, listOf(
                SheetItem("Delete", Glyph.CLOSE) { ud.deletePlaylist(p.id) }, SheetItem("Keep it", Glyph.CHECK) {}))
        },
    )).also { it.menu = true }
}

/**
 * Playlists in design I as a grid of covers, as on the web: the New playlist tile first, then Favourites, your playlists and the folder playlists.
 * The import buttons stay above the grid. The cards rise in one after another as the page opens.
 */
@Composable
private fun PlaylistsGrid(nav: PlayerNav) {
    val app = LocalApp.current
    val ud = app.userData
    ud.rev
    val lib = app.library
    val entrance = rememberEntrance()
    Column(Modifier.fillMaxSize()) {
        NewPlaylistRow(nav, withField = false)
        // two columns on any phone (GridFit): a 320 dp phone had one column, the New playlist tile alone filling the screen
        BoxWithConstraints(Modifier.fillMaxWidth().weight(1f)) {
        LazyVerticalGrid(GridCells.Fixed(GridFit.columns(maxWidth.value)), Modifier.fillMaxSize().helpSpot("playlists"), contentPadding = PaddingValues(12.dp, 4.dp, 12.dp, 24.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            item(key = "new", span = { androidx.compose.foundation.lazy.grid.GridItemSpan(maxLineSpan) }) { Box(Modifier.entranceRise(entrance, 0)) { NewPlaylistTile() } }
            item(key = "favs") {
                PlaylistCard("Liked songs", songCount(ud.favorites.size), null, Modifier.entranceRise(entrance, 1), heart = true) { nav.push(Screen.Detail(DetailKind.FAVORITES)) }
            }
            // none of the person's own yet: the web's words (Playlists.razor's EmptyState)
            if (shownPlaylists(app).isEmpty() && shownFolderPlaylists(app).isEmpty()) item(key = "empty", span = { androidx.compose.foundation.lazy.grid.GridItemSpan(maxLineSpan) }) {
                EmptyState("No playlists yet.", glyph = Glyph.LIST, fill = false,
                    detail = "Name one in the first tile, choose several songs and add them to a new one, or save what is playing from Up next.")
            }
            // yours (your own and the public ones), then "Shared with you": someone shared these with you by name (owner, 18 Dec, 2g2: "…"; 19-20 Dec, 3d2: "…")
            val groups = com.ipodemu.library.SharedWithYou.split(shownPlaylists(app))
            gridItemsIndexed(groups.mine, key = { _, p -> p.id }) { i, p -> PlaylistTile(nav, p, Modifier.glide(this@gridItemsIndexed).entranceRise(entrance, i + 2)) }
            if (groups.shared.isNotEmpty()) {
                item(key = "shared-head", span = { androidx.compose.foundation.lazy.grid.GridItemSpan(maxLineSpan) }) {
                    SharedWithYouHead(groups.shared.size, Modifier.helpSpot("shared-with-you").padding(start = 4.dp, end = 4.dp, top = 16.dp, bottom = 4.dp))
                }
                gridItemsIndexed(groups.shared, key = { _, p -> p.id }) { i, p ->
                    Box(Modifier.glide(this@gridItemsIndexed).entranceRise(entrance, groups.mine.size + i + 2)) {
                        PlaylistTile(nav, p, Modifier)
                        SharedCoverTag(Modifier.align(Alignment.TopStart).padding(start = 12.dp, top = 12.dp))
                    }
                }
            }
            items(shownFolderPlaylists(app), key = { "f" + it.name + "|" + (it.tracks.firstOrNull()?.path ?: "") }) { g ->
                PlaylistCard(g.name, songCount(g.tracks.size), g.artKey, four = remember(g) { com.ipodemu.library.SearchLayout.listCovers(g.tracks) }, mark = { DownloadedListMark(remember(g) { g.tracks.map { it.path } }) }) { nav.push(Screen.Detail(DetailKind.FOLDER, g.name)) }
            }
        }
        }
    }
}

@Composable
private fun PlaylistTile(nav: PlayerNav, p: com.ipodemu.library.UserPlaylist, modifier: Modifier) {
    val app = LocalApp.current; val lib = app.library; val ud = app.userData
    val by = lib.byPath()
    val keys = p.paths.asSequence().take(20).mapNotNull { (by[it] ?: lib.resolve(it, ud.meta[it]))?.artKey }.toList()
    // a cover already on disk, else one a server can supply; a local key with no file behind it shows nothing
    val first = keys.firstOrNull { app.art.has(it) } ?: keys.firstOrNull { it.startsWith("jf") || it.startsWith("px") || com.ipodemu.library.Library.fromWeb(it) }
    // the flight carries the page's own cover key (its first song's), so the page's collage claims it
    val pageArt = remember(p.id, p.paths.size) { ud.visiblePaths(p.id).asSequence().mapNotNull { (by[it] ?: lib.resolve(it, ud.meta[it]))?.artKey }.firstOrNull() }
    PlaylistCard(p.name, madeByLine(app, p, songCount(p.paths.size)), first, modifier, subLines = if (p.theirs) 2 else 1, four = rememberListCovers(p), onLong = { nav.sheet = playlistSheet(app, nav, p) },
        mark = { DownloadedListMark(p.paths) }, flight = pageArt) { nav.push(Screen.Detail(DetailKind.USER, p.id)) }
}

@Composable
private fun PlaylistsList(nav: PlayerNav) {
    if (LocalStyle.current.modern) { PlaylistsGrid(nav); return }
    val app = LocalApp.current
    val sc = LocalScheme.current
    val ud = app.userData
    ud.rev
    val lib = app.library
    LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(bottom = 24.dp)) {
        item {
            if (LocalStyle.current.modern) NewPlaylistRow(nav)
            else IpodRow({ nav.nameDialog = { ud.createPlaylist(it) } }, height = 52.dp, leading = { IconTile(Glyph.PLUS, size = 44.dp) }) { hi ->
                KitTxt("New playlist", KitStyle.BODY, ipod = 16f, color = if (hi) Color.White else sc.accent, weight = FontWeight.Medium)
            }
        }
        item {
            val favs = ud.favorites.size
            IpodRow({ nav.push(Screen.Detail(DetailKind.FAVORITES)) }, height = 56.dp, leading = { IconTile(Glyph.HEART_FILLED, size = 44.dp, tint = Color(0xFFE5486B)) },
                trailing = { CountChevron(favs) }) { hi ->
                KitTxt("Liked songs", KitStyle.BODY, ipod = 17f, color = if (hi) Color.White else sc.onBg, weight = FontWeight.Medium)
            }
        }
        items(shownPlaylists(app), key = { it.id }) { p ->
            val by = lib.byPath()
            val keys = p.paths.asSequence().take(20).mapNotNull { (by[it] ?: lib.resolve(it, ud.meta[it]))?.artKey }.toList()
            // a cover already on disk, else one a server can supply; a local key with no file behind it shows nothing
            val first = keys.firstOrNull { app.art.has(it) } ?: keys.firstOrNull { it.startsWith("jf") || it.startsWith("px") || com.ipodemu.library.Library.fromWeb(it) }
            IpodRow({ nav.push(Screen.Detail(DetailKind.USER, p.id)) },
                onLong = { nav.sheet = playlistSheet(app, nav, p) },
                height = 56.dp, leading = { ArtImage(first, Modifier.size(44.dp), thumb = true, corner = 10.dp) },
                trailing = { Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) { DownloadedListMark(p.paths); CountChevron(p.paths.size) } }) { hi ->
                KitTxt(p.name, KitStyle.BODY, ipod = 17f, color = if (hi) Color.White else sc.onBg, weight = FontWeight.Medium)
            }
        }
        items(shownFolderPlaylists(app), key = { "f" + it.name + "|" + (it.tracks.firstOrNull()?.path ?: "") }) { g ->
            IpodRow({ nav.push(Screen.Detail(DetailKind.FOLDER, g.name)) }, height = 56.dp,
                leading = { ArtImage(g.artKey, Modifier.size(44.dp), thumb = true, corner = 10.dp) },
                trailing = { Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) { DownloadedListMark(remember(g) { g.tracks.map { it.path } }); CountChevron(g.tracks.size) } }) { hi ->
                KitTxt(g.name, KitStyle.BODY, ipod = 17f, color = if (hi) Color.White else sc.onBg, weight = FontWeight.Medium)
            }
        }
    }
}

/** What an empty list shows: the list itself, grey placeholders while the library is still loading, or "nothing here" once it has loaded (or a filter matches nothing). */
enum class ListLoad {
    LIST, PLACEHOLDERS, EMPTY;
    companion object { fun of(empty: Boolean, filtering: Boolean, loaded: Boolean) = if (!empty) LIST else if (!filtering && !loaded) PLACEHOLDERS else EMPTY }
}

/** What is said while a fresh sign-in has not brought one song yet ([com.ipodemu.library.FirstSongs]), or null: one answer for Home and every list of the library. */
@Composable
internal fun rememberFirstWait(online: Boolean = rememberOnline()): String? {
    val app = LocalApp.current; val lib = app.library
    val signedIn = app.prefs.jellyfinUrl.isNotBlank() && app.prefs.jellyfinApiKey.isNotBlank() && !app.account.refused
    fun words() = com.ipodemu.library.FirstSongs.words(lib.tracks.size, signedIn && online, lib.jellyfinAnswered, lib.firstLoadFailed,
        lib.firstAskedAt.let { if (it > 0) android.os.SystemClock.elapsedRealtime() - it else 0L })
    // (its first value is worked out at once: a list that opened empty said "Nothing here yet" for a frame)
    val said by androidx.compose.runtime.produceState(words(), LocalLibRev.current, signedIn, online) {
        while (true) { value = words(); if (value != com.ipodemu.library.FirstSongs.LOADING) break; delay(1_000) }
    }
    return said
}

/** The first songs are on their way: grey rows under the circle of covers, or in words that the server is slow, with Try again (3w6; the lists too since 25 Dec, 8F). */
@Composable
internal fun FirstWait(words: String) {
    val lib = LocalApp.current.library
    if (words == com.ipodemu.library.FirstSongs.LOADING) LoadingRows(words)
    else Column(Modifier.padding(horizontal = 16.dp, vertical = 16.dp).semantics { liveRegion = androidx.compose.ui.semantics.LiveRegionMode.Polite },
        verticalArrangement = Arrangement.spacedBy(12.dp)) { Body(words, maxLines = 6); GlossPill("Try again", { lib.tryFirstSongsAgain() }, height = 40.dp) }
}

/** Grey shapes where song rows will be, while the library loads (the web's Skeleton.razor): still, never shimmering, with the words for TalkBack. */
@Composable
fun LoadingRows(text: String = "Loading your library…") {
    val sc = LocalScheme.current
    Column(Modifier.fillMaxSize().padding(horizontal = 16.dp, vertical = 12.dp).semantics(mergeDescendants = true) { contentDescription = text }, verticalArrangement = Arrangement.spacedBy(16.dp)) {
        KitTxt(text.uppercase(), KitStyle.LABEL, ipod = 11f, color = sc.onBgDim)
        // over the shapes a circle of covers spins and, as the songs come, throws them into their places (owner, 17 Dec, 1y4 1F)
        if (LocalStyle.current.modern) {
            WaitingDial(Modifier.align(Alignment.CenterHorizontally).size(130.dp))
            androidx.compose.runtime.DisposableEffect(Unit) { onDispose { Flung.gone() } }
        }
        repeat(8) { ShapeRow(sc.onBg, true) }
    }
}

/** The rows of a list that is on its way, as grey shapes from the first frame: a wait of more than 0.4 s is noticed, and a word alone says nothing of what comes
 *  (4r9). [text] is for TalkBack only. Still, as [LoadingRows]; [covers] false: a list with numbers, as an album's songs. */
@Composable
fun ShapeRows(text: String, modifier: Modifier = Modifier, rows: Int = 8, covers: Boolean = true) {
    Column(modifier.fillMaxWidth().shapesFor(text), verticalArrangement = Arrangement.spacedBy(16.dp)) { repeat(rows) { ShapeRow(LocalScheme.current.onBg, covers) } }
}

/** As [ShapeRows], for a page of covers two beside each other. */
@Composable
fun ShapeTiles(text: String, modifier: Modifier = Modifier, rows: Int = 3) {
    val shade = LocalScheme.current.onBg.copy(alpha = .09f)
    Column(modifier.fillMaxWidth().shapesFor(text), verticalArrangement = Arrangement.spacedBy(16.dp)) {
        repeat(rows) {
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                repeat(2) {
                    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Box(Modifier.fillMaxWidth().aspectRatio(1f).clip(RoundedCornerShape(14.dp)).background(shade))
                        Box(Modifier.fillMaxWidth(.7f).height(11.dp).clip(RoundedCornerShape(6.dp)).background(shade))
                    }
                }
            }
        }
    }
}

private fun Modifier.shapesFor(text: String) = semantics(mergeDescendants = true) { contentDescription = text }

@Composable
private fun ShapeRow(ink: Color, covers: Boolean) {
    val shade = ink.copy(alpha = .09f)
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(16.dp)) {
        Box(Modifier.size(if (covers) 44.dp else 20.dp).clip(RoundedCornerShape(if (covers) 10.dp else 6.dp)).background(shade))
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Box(Modifier.fillMaxWidth(.62f).height(11.dp).clip(RoundedCornerShape(6.dp)).background(shade))
            Box(Modifier.fillMaxWidth(.38f).height(11.dp).clip(RoundedCornerShape(6.dp)).background(shade.copy(alpha = .06f)))
        }
    }
}

// (EmptyState is the kit's now: Kit.kt)

// ---- detail pages -------------------------------------------------------------------------------------------------

/** The contents of a [DetailScreen], kept between redraws. */
private class DetailPage { var filled = false; var title = ""; var subtitle = ""; var art: String? = null; var tracks: List<Track> = emptyList(); var userId: String? = null }

@Composable
private fun DetailScreen(d: Screen.Detail, nav: PlayerNav, snap: PlayerSnap) {
    LocalLibRev.current
    val app = LocalApp.current
    val lib = app.library
    val ud = app.userData
    ud.rev
    val libRev = LocalLibRev.current
    val by = lib.byPath()
    // what the page shows is worked out once per change of the library, the playlists or the downloads, not on every redraw (the page redraws with the
    // player; an album page searched every album each time)
    // (a song that starts changes the history, which only Recently played shows; an album is the library's alone)
    val listsRev = if (d.kind == DetailKind.RECENT) ud.rev else ud.listsRev
    val page = remember(d.kind, d.id, libRev, listsRev) { DetailPage() }
    var title by page::title; var subtitle by page::subtitle; var art by page::art
    // (the mixes Home shows, there at once; opened some other way they are worked out off the main thread. An open mix stays as it is)
    val mix = if (d.kind == DetailKind.MIX) androidx.compose.runtime.produceState(remember(d.id) { com.ipodemu.library.DayMixes.have(app).firstOrNull { it.id == d.id } }, d.id, libRev) {
        if (value?.id != d.id) value = kotlinx.coroutines.withContext(Dispatchers.IO) { try { com.ipodemu.library.DayMixes.today(app).firstOrNull { it.id == d.id } } catch (_: Exception) { null } }
    }.value?.takeIf { it.id == d.id } else null
    var tracks by page::tracks
    var userId by page::userId
    // a hand-made playlist's songs, worked out once per change of the library or the playlists (not on every redraw), with the ones this library hasn't got
    val userSongs = remember(d.kind, d.id, libRev, listsRev) {
        val pl = if (d.kind == DetailKind.USER) ud.playlists.firstOrNull { it.id == d.id } else null
        if (pl == null) emptyList<Track>() to emptyList<Pair<String, String>>()
        else ud.visiblePaths(pl.id).mapNotNull { p -> lib.resolve(p, ud.meta[p]) } to
            (if (lib.loaded) pl.paths.filter { lib.resolve(it, ud.meta[it]) == null }.mapNotNull { ud.meta[it] }.filter { it.first.isNotBlank() } else emptyList())
    }
    // (a mix still being worked out fills its page when it is there, not with nothing before)
    if (!page.filled && !(d.kind == DetailKind.MIX && mix == null)) { page.filled = true; when (d.kind) {
        DetailKind.ALBUM -> lib.albums().firstOrNull { it.tracks.firstOrNull()?.albumKey == d.id }?.let { title = it.name; tracks = com.ipodemu.library.onceEach(it.tracks); art = it.artKey; subtitle = it.tracks.firstOrNull()?.artist ?: "" }
        DetailKind.ARTIST -> lib.artists().firstOrNull { it.name == d.id }?.let { title = it.name; tracks = it.tracks; art = it.artKey }
        DetailKind.GENRE -> lib.genres().firstOrNull { it.name == d.id }?.let { title = it.name; tracks = it.tracks; art = it.artKey }
        DetailKind.FOLDER -> lib.playlists().firstOrNull { it.name == d.id }?.let { title = it.name; tracks = it.tracks; art = it.artKey }
        DetailKind.USER -> ud.playlists.firstOrNull { it.id == d.id }?.let { title = it.name; tracks = userSongs.first; art = tracks.firstNotNullOfOrNull { t -> t.artKey }; userId = it.id }
        DetailKind.FAVORITES -> { title = "Liked songs"; tracks = ud.favorites.mapNotNull { lib.resolve(it, ud.meta[it]) }.distinctBy { it.path }; art = tracks.firstNotNullOfOrNull { it.artKey } }
        DetailKind.RECENT -> { title = "Recently played"; tracks = ud.recents.mapNotNull { by[it] ?: lib.resolve(it, ud.meta[it]) }; art = tracks.firstNotNullOfOrNull { it.artKey } }
        DetailKind.DOWNLOADS -> { title = "Recently added"; tracks = recentDownloads(app); art = tracks.firstNotNullOfOrNull { it.artKey } }
        DetailKind.MIX -> mix?.let { title = it.title; subtitle = it.subtitle; tracks = it.tracks; art = it.artKey }
    } }
    BackdropArt(nav, art)
    // the small mono label over the serif title (design I), saying what kind of page this is
    // each kind says what it is (owner, 21 Dec, 3m0: albums, playlists, artists and Liked songs easy to tell apart; the web's .page-kind)
    val kindLabel = PageKind.label(d.kind, tracks.firstOrNull()?.year ?: 0)
    val total = tracks.sumOf { it.durationMs }
    // the web's facts line: the year (an album's), how many songs, how long, and the file formats in it ("2020 · 8 songs · 16 min · FLAC / MP3")
    val info = if (d.kind == DetailKind.ARTIST) DetailFacts.artist(tracks.map { it.albumKey }.distinct().size, tracks.size, total)
        else DetailFacts.line(if (d.kind == DetailKind.ALBUM) tracks.firstOrNull()?.year ?: 0 else 0, tracks.size + if (d.kind == DetailKind.USER) userSongs.second.size else 0, total,
            if (d.kind == DetailKind.ALBUM) tracks.map { it.filePath.ifEmpty { it.path } } else emptyList())
        .let { if (userId != null) madeByLine(app, ud.playlists.firstOrNull { p -> p.id == userId }, it) else it }
    // a hand-made playlist's key for the DJ's per-playlist switch: its Jellyfin id when it is mirrored there (the web and Windows know it by that), else the app's own
    val djKey = userId?.let { id -> ud.playlists.firstOrNull { it.id == id }?.let { it.jfId ?: it.id } }
    androidx.compose.runtime.DisposableEffect(title, djKey) {
        nav.playMade = d.kind == DetailKind.USER || d.kind == DetailKind.FAVORITES || d.kind == DetailKind.FOLDER
        nav.playContext = title.ifEmpty { null }; nav.playContextId = djKey?.let { title to it }
        onDispose { if (nav.playContext == title) { nav.playContext = null; nav.playMade = false }; if (nav.playContextId?.first == title) nav.playContextId = null }
    }
    val extra = if (userId != null) listOf(SheetItem("Remove from playlist", Glyph.CLOSE) { }) else emptyList()
    // an album: the songs of its catalog tracklist that this library lacks, greyed with Download (owner, 13 Nov: Random Access Memories showed 3 of
    // 13), and opening it asks for them (as a playlist someone looks at does); the web's Album page
    val albumMissing by androidx.compose.runtime.produceState(emptyList<com.ipodemu.library.WebCatalog.Song>(), d.id, tracks.size) {
        if (d.kind != DetailKind.ALBUM || tracks.isEmpty()) return@produceState
        var own = true
        value = withContext(Dispatchers.IO) {
            try {
                val head = tracks[0]; val artist = head.albumArtist.ifEmpty { head.artist }
                val (songs, its) = com.ipodemu.library.WebCatalog.songsOf(artist, head.album, tracks.map { it.title })
                own = its
                val have = tracks.map { normTitle(com.ipodemu.library.WebCatalog.baseTitle(it.title)) }.toHashSet()
                songs.filter { normTitle(com.ipodemu.library.WebCatalog.baseTitle(it.title)) !in have }
            } catch (e: Exception) { emptyList() }
        }
        // (not a compilation's: those play, and Download asks for them, as on the web)
        if (own && value.isNotEmpty() && app.library.downloadsConfigured() && com.ipodemu.library.AlbumAutoFetch.first(d.id))
            value.take(com.ipodemu.library.AlbumAutoFetch.MAX).forEach { c -> app.library.requestDownload(c.artist, c.title, tracks[0].album, 0, list = true) }
    }
    val missing = if (userId != null) userSongs.second else emptyList()
    // each missing song before the first song here with a later place on the album (disc, then track), else at the end
    // the whole album, in order: a song that is no file here is just a song, with its number, its length, its heart and its menu, and it plays (4l0, as on the web).
    // With no way to reach them the missing ones stay rows of their own that ask for the song
    val whole = remember(albumMissing, tracks) { if (albumMissing.isEmpty()) tracks else otherSongs(app)?.let { other -> wholeAlbum(tracks, albumMissing, other) } ?: tracks }
    val missingBefore = remember(albumMissing, tracks, whole) { if (whole !== tracks) emptyMap() else missingPlaces(tracks, albumMissing) }
    val facts = if (whole === tracks) info else DetailFacts.line(tracks.firstOrNull()?.year ?: 0, whole.size, whole.sumOf { it.durationMs }, tracks.map { it.filePath.ifEmpty { it.path } })
    // kept here, outside the list, so the cover and title rise in once as the page opens and not again when scrolled back to
    val entrance = rememberEntrance()
    // opened by a cover that is flying in: the songs rise in after it, slower and further, one after another (owner, 13 Dec, motion pick 2B)
    val rows = remember { if (d.kind == DetailKind.ALBUM && CoverFlights.flying(art, back = false)) Cascade.AFTER_FLIGHT else Cascade.LIST }
    // a playlist and Favourites in the web's playlist look (PlaylistLookUi.kt): covers on the rows (the songs come from many albums), a card, calm tags
    val listLook = LocalStyle.current.modern && (d.kind == DetailKind.USER || d.kind == DetailKind.FOLDER || d.kind == DetailKind.FAVORITES)
    val look = if (listLook) rememberPlaylistLook(art) else null
    androidx.compose.runtime.CompositionLocalProvider(LocalPlaylistLook provides look, LocalNoHearts provides (d.kind == DetailKind.FAVORITES), LocalQuietCloud provides (d.kind == DetailKind.ALBUM)) {
    // albums and artists in their cover's colours too, as playlists (owner, 15 Dec: "…")
    CoverColouredIf(LocalStyle.current.modern, art) {
        val heroPage = LocalStyle.current.modern && (d.kind == DetailKind.ALBUM || d.kind == DetailKind.ARTIST || d.kind == DetailKind.USER || d.kind == DetailKind.FOLDER || listLook)
        // 0z, option C (owner, 13 Dec: "…"; 12 Dec: "…"): an album, an artist
        // or a playlist with songs is one full page on an upright phone, its cover edge to edge and a sticky bar of its own instead of the top bar.
        // A playlist follows Settings > New looks > Playlist page (off: the card as before); two panes and the iPod skins keep their pages
        val cfgD = androidx.compose.ui.platform.LocalConfiguration.current
        val fullPage = LocalStyle.current.modern && !DetailFit.twoPane(cfgD.screenWidthDp.toFloat(), cfgD.screenHeightDp.toFloat()) &&
            (d.kind == DetailKind.ALBUM || d.kind == DetailKind.ARTIST || ((d.kind == DetailKind.USER || d.kind == DetailKind.FOLDER || d.kind == DetailKind.FAVORITES) && Looks.on("playlist"))) &&   // favourites: the new playlist page too (1b7)
            !(tracks.isEmpty() && missing.isEmpty() && missingBefore.isEmpty())
        // side by side on a wide screen: the covers lie across the top of an album or a playlist, behind the bar and both columns (4a5)
        androidx.compose.foundation.layout.Box(Modifier.fillMaxSize()) {
        if (!fullPage && LocalStyle.current.modern && DetailFit.twoPane(cfgD.screenWidthDp.toFloat(), cfgD.screenHeightDp.toFloat()) && FullPage.roomy(cfgD.screenWidthDp.toFloat()))
            CoverBand(bandCovers(d.kind, art, tracks, listLook), FullPage.bandHeight(cfgD.screenHeightDp.toFloat()).dp, songsOver = true) { 0 }
        // Liked songs: the big cover behind both columns (4e0), and behind the bar: drawn under it, it began with an edge and cut the account's circle in half (23 Dec)
        if (!fullPage && d.kind == DetailKind.FAVORITES && look != null && tracks.isNotEmpty() && DetailFit.twoPane(cfgD.screenWidthDp.toFloat(), cfgD.screenHeightDp.toFloat())) PageCover(art, Color(look.colours.main)) { 0 }
        Column(Modifier.fillMaxSize()) {
        // (its name stands large in the page itself: said once, as on an album; an empty page has only the bar to say it)
        if (!fullPage) TopBar(if (heroPage || LocalStyle.current.modern && !(tracks.isEmpty() && missing.isEmpty() && missingBefore.isEmpty())) "" else title.ifEmpty { "Playlist" }, nav, showBack = true)
        if (tracks.isEmpty() && missing.isEmpty() && missingBefore.isEmpty()) {
            // an emptied playlist keeps its Play / Rename / Delete buttons (the only way to rename or delete it from its own page)
            if (userId != null) Column(Modifier.padding(16.dp).verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(16.dp)) { DetailHeader(art, title, subtitle, facts, tracks, nav, userId, kindLabel, djKey, since = entrance, whole = whole) }
            // the web's words and buttons (parity list 1j: the phone's were one flat line)
            val songsPage = { nav.push(Screen.Lib(LibKind.SONGS)) }
            Box(Modifier.weight(1f).fillMaxWidth()) { when (d.kind) {
                DetailKind.FAVORITES -> EmptyState("No liked songs yet.", glyph = Glyph.HEART, detail = "Tap the heart beside any song and it waits for you here.", action = "Browse songs", onAction = songsPage)
                DetailKind.RECENT -> EmptyState("Nothing played yet.", detail = "Songs you play show up here.", action = "Browse songs", onAction = songsPage)
                DetailKind.DOWNLOADS -> EmptyState("Nothing new yet.", detail = "Search for something you don't have and it shows up here once it's in your library.", action = "Search", onAction = { nav.push(Screen.Search) })
                DetailKind.ARTIST -> EmptyState("This artist couldn't be found.", action = "All artists", onAction = { nav.push(Screen.Lib(LibKind.ARTISTS)) })
                DetailKind.ALBUM -> EmptyState("This album couldn't be found.", action = "All albums", onAction = { nav.push(Screen.Lib(LibKind.ALBUMS)) })
                DetailKind.GENRE -> EmptyState("No songs with this genre.", action = "All genres", onAction = { nav.push(Screen.Lib(LibKind.GENRES)) })
                // somebody else's: only they can add to it (4k5, as the web's)
                else -> if (ud.playlists.firstOrNull { it.id == userId }?.theirs == true) EmptyState("Nothing in this playlist yet.", glyph = Glyph.LIST,
                    detail = "Songs ${app.listMakers.of(ud.playlists.firstOrNull { it.id == userId }, app.prefs.accountUserId) ?: "its maker"} adds show up here by themselves.")
                else EmptyState("Nothing in this playlist yet.", glyph = Glyph.LIST, detail = "Use the ⋯ menu on any song and pick “Add to playlist”.", action = "Find songs to add", onAction = songsPage)
            } }
            return@Column
        }
        // "Recommended songs" below the songs, only on the person's own playlists (PlaylistRecsUi.kt)
        val recs: (@Composable () -> Unit)? = userId?.takeIf { d.kind == DetailKind.USER && !isTheirs(app, it) }?.let { id -> @Composable { PlaylistRecsSection(id, tracks, title) } }
        BoxWithConstraints(Modifier.fillMaxSize()) {
            // two panes from 560 dp (a landscape phone beside the rail), the header's column scrolling: it was cut off at the bottom (DetailFit)
            val wide = DetailFit.twoPane(maxWidth.value, maxHeight.value)
            if (fullPage) {
                DetailFullPage(d.kind, art, title, subtitle, facts, tracks, nav, snap, userId, kindLabel, djKey, entrance, listLook, missing, missingBefore, recs, rows, userSongs.second.size, whole)
            } else if (wide) {
                Row(Modifier.fillMaxSize()) {
                    Column(Modifier.width(DetailFit.sideWidth(this@BoxWithConstraints.maxWidth.value, FullPage.big(cfgD.screenWidthDp.toFloat(), cfgD.screenHeightDp.toFloat())).dp).fillMaxHeight().verticalScroll(rememberScrollState()).padding(16.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {
                        DetailHeader(art, title, subtitle, facts, tracks, nav, userId, kindLabel, djKey, since = entrance, whole = whole)
                        if (d.kind == DetailKind.ARTIST) ArtistAlbums(title, tracks, nav)
                    }
                    SongList(whole, nav, snap, showArt = listLook, numbered = !listLook, sheetExtraFor = userId?.let { id -> { t: Track -> playlistSongItems(app, id, t) } }, missing = missing, missingBefore = missingBefore, footer = recs, cascade = rows)
                }
            } else {
                SongList(whole, nav, snap, showArt = listLook, numbered = !listLook, sheetExtraFor = userId?.let { id -> { t: Track -> playlistSongItems(app, id, t) } }, missing = missing, missingBefore = missingBefore, footer = recs, cascade = rows, header = {
                    // the card sits right under the top bar (owner, 26 Nov: wasted space above it)
                    Column(Modifier.padding(start = 16.dp, end = 16.dp, top = if (look != null) 0.dp else 16.dp, bottom = if (look != null) 0.dp else 12.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {   // (no gap under a playlist's card: the songs continue it, one card, owner 2 Dec)
                        DetailHeader(art, title, subtitle, facts, tracks, nav, userId, kindLabel, djKey, since = entrance, whole = whole)
                        if (d.kind == DetailKind.ARTIST) ArtistAlbums(title, tracks, nav)
                    }
                })
            }
        }
    }
    }
    }
    }
}


/** Liked songs' Shuffle and what its More holds, the same upright and beside the songs (4h7): the playlist page without the playlist parts, so no Radio and no Share (3l5). */
private fun likedActions(app: App, nav: PlayerNav, tracks: List<Track>, title: String, djKey: String?): List<PageAction> = buildList {
    add(PageAction("Shuffle", Glyph.SHUFFLE) { app.player.play(tracks, tracks.indices.random(), true, title, djKey) })
    if (app.offline.keepStatus(tracks).kind != com.ipodemu.library.offline.KeepStatus.Kind.UNAVAILABLE) add(PageAction("Save offline", Glyph.DOWNLOADED) {
        askQuality(app, nav, tracks.size) { k -> val n = app.offline.keep(tracks, com.ipodemu.library.offline.OfflineReason.MANUAL, want = k); app.ui.say(if (n > 0) "Saving ${com.ipodemu.library.offline.OfflineMath.songs(n)} offline" else "Already offline") }
    })
    if (tracks.isEmpty()) return@buildList
    add(PageAction("Play next", Glyph.NEXT) { app.player.addNext(tracks); app.ui.say(if (tracks.size == 1) "1 song plays next" else "${tracks.size} songs play next") })
    add(PageAction("Add to queue", Glyph.QUEUE) { app.player.addToQueue(tracks); app.ui.say("Added “$title” to the queue") })
    // asked first, with Undo, as the web's (1b7)
    add(PageAction("Clear all", Glyph.CLOSE) {
        nav.sheet = SheetSpec("Clear all liked songs?", "${com.ipodemu.library.offline.OfflineMath.songs(tracks.size)}. Every device you're signed in on follows.", listOf(
            SheetItem("Clear all", Glyph.CLOSE) {
                val was = app.userData.clearFavorites()
                app.ui.say("Cleared ${was.size} liked songs", "Undo") { app.userData.restoreFavorites(was) }
            },
            SheetItem("Keep them", Glyph.CHECK) { },
        ))
    })
}

/** What a page can do: Shuffle, Share and the rest, and what is only in its More. The same upright and beside the songs (there the header had buttons of its own, 24 Dec). */
@Composable
private fun pageActions(kind: DetailKind, title: String, tracks: List<Track>, nav: PlayerNav, userId: String?, djKey: String?, whole: List<Track> = tracks): Pair<List<PageAction>, List<SheetItem>> {
    LocalPageActions.current?.let { return it }
    val app = LocalApp.current
    val isList = kind == DetailKind.USER || kind == DetailKind.FOLDER
    val listId = userId ?: "folder:$title"
    val keep = app.offline.keepStatus(tracks)   // reads the downloads' revision: the download button follows them
    val canKeep = keep.kind != com.ipodemu.library.offline.KeepStatus.Kind.UNAVAILABLE
    // the import that made this playlist, when one did (FLACie Web knows)
    val importId by androidx.compose.runtime.produceState<String?>(null, userId) {
        val web = com.ipodemu.library.FlacieWebClient(app.prefs)
        value = if (kind != DetailKind.USER || userId == null || !web.available) null
            else try { kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO) { web.jobs() }.sortedByDescending { it.createdMs }.firstOrNull { userId in it.playlists }?.id } catch (_: Exception) { null }
    }
    val actions = if (LikedPage.plain(kind)) likedActions(app, nav, tracks, title, djKey) else buildList {
        // Play is the list in order and Shuffle is shuffled, whatever the shuffle switch was (two buttons, two meanings)
        add(PageAction("Shuffle", Glyph.SHUFFLE) { app.player.play(whole, whole.indices.random(), true, title, djKey) })
        // Radio is in ⋯ with what it does under it (owner, 21 Dec, 3m2: "…")
        // a playlist's download options (owner, 6 Dec: "…"); an album's keep-offline button with its progress
        if (isList && canKeep) add(PageAction("Save offline", if (keep.kind == com.ipodemu.library.offline.KeepStatus.Kind.DONE) Glyph.CHECK else Glyph.DOWNLOADED, on = app.offline.isKept(listId)) {
            nav.sheet = downloadOptions(app, nav, tracks, listId, title)
        })
        else if (kind == DetailKind.ALBUM && canKeep) add(PageAction("Save offline", Glyph.DOWNLOADED) {
            askQuality(app, nav, tracks.size) { k -> val n = app.offline.keep(tracks, com.ipodemu.library.offline.OfflineReason.MANUAL, want = k); app.ui.say(if (n > 0) "Saving ${com.ipodemu.library.offline.OfflineMath.songs(n)} offline" else "Already offline") }
        })
        // its own page, so it is plain you are editing (owner, 26 Nov)
        if (kind == DetailKind.USER && userId != null && !isTheirs(app, userId)) add(PageAction("Edit", Glyph.PENCIL) { nav.push(Screen.EditPlaylist(userId)) })
        // your own playlist: Make public and people (2d1); anything else: a link
        add(PageAction("Share", Glyph.SHARE) { sharePlaylistOrLink(app, userId.takeIf { kind == DetailKind.USER }, title, whole) })
        // an imported playlist: what came in and what is still to come, as the web's button
        importId?.let { id -> add(PageAction("This playlist's downloads", Glyph.IMPORT) { nav.push(Screen.ImportSongs(id)) }) }
        // in More, as the web's card: Play next and Add to queue for the whole page
        if (whole.isNotEmpty()) {
            add(PageAction("Play next", Glyph.NEXT) { app.player.addNext(whole); app.ui.say(if (whole.size == 1) "1 song plays next" else "${whole.size} songs play next") })
            add(PageAction("Add to queue", Glyph.QUEUE) { app.player.addToQueue(whole); app.ui.say("Added “$title” to the queue") })
        }
    }
    val radioFrom = if (kind == DetailKind.ARTIST) title else tracks.firstOrNull()?.let { com.ipodemu.library.primaryArtist(it.albumArtist.ifEmpty { it.artist }) }
    val dj = rememberPlaylistDj(djKey ?: "")
    val more = listOfNotNull(
        // the DJ on this playlist, its word says its state (in More as on the web, 3j9); keeping new songs is in Save offline
        if (userId != null && djKey != null && app.player.djAvailable) SheetItem(dj.label, Glyph.DJ, selected = dj.on != null) { dj.tap() } else null,
        if (!LikedPage.plain(kind) && !radioFrom.isNullOrBlank()) SheetItem(PageRadio.LABEL, Glyph.RADIO, detail = PageRadio.WHAT) { startRadio(app, radioFrom, title) } else null,
        // somebody else's has no Edit page to delete it on: it only goes from this person's own Library
        if (kind == DetailKind.USER && userId != null && isTheirs(app, userId)) takeOff(app, nav, title, userId) else null,
        if (isList && app.ui.isAdmin) SheetItem("Downloads and storage", Glyph.GEAR) { nav.push(Screen.Downloads) } else null)   // admins only (0v)
    return actions to more
}

/**
 * 0z option C on the phone (owner, 13 Dec; FullPageUi.kt): the cover edge to edge, the name, one facts line (a playlist's four stat tiles are this
 * line now), then Play and the round buttons in one row; what does not fit is in the bar's ⋯. Every action the old header had is still here:
 * Play, Shuffle, Download (a playlist's download options, an album's keep offline), Edit, Share, the DJ, an album's artist, an artist's albums,
 * and the songs' list keeps Select, Fetch all, the missing songs and Recommended songs.
 */
@Composable
private fun DetailFullPage(
    kind: DetailKind, art: String?, title: String, subtitle: String, info: String, tracks: List<Track>, nav: PlayerNav, snap: PlayerSnap, userId: String?,
    kindLabel: String, djKey: String?, since: Long, listLook: Boolean, missing: List<Pair<String, String>>, missingBefore: Map<Int, List<Pair<String, String>>>,
    recs: (@Composable () -> Unit)?, cascade: Cascade, notHere: Int,
    /** What the list shows and Play and Shuffle play: an album whole, also the songs that are no file here (4l0). */
    whole: List<Track> = tracks,
) {
    val app = LocalApp.current
    val cols = rememberPageColours(art)
    val isList = kind == DetailKind.USER || kind == DetailKind.FOLDER
    val (actions, more) = pageActions(kind, title, tracks, nav, userId, djKey, whole)
    val mosaic = remember(tracks, isList) { if (isList || kind == DetailKind.FAVORITES) com.ipodemu.library.SearchLayout.listCovers(tracks) else emptyList() }
    val facts = remember(tracks, info, isList, notHere) {
        if (!isList) info
        else FullPage.statsLine(tracks.size + notHere, tracks.sumOf { it.durationMs })   // every song of the list counts, file here or not (4l0)
    }
    // an album's artist opens the artist page, as the web's link under the title (parity list 1j)
    val artistName = remember(tracks, kind) { if (kind == DetailKind.ALBUM) tracks.firstOrNull()?.let { it.albumArtist.ifEmpty { it.artist } }?.takeIf { n -> app.library.artists().any { it.name == n } } else null }
    FullPageScaffold(
        art, title, kindLabel, nav, since, Color(cols.main), Color(DesignColour.readableOn(cols.main)), rememberPagePlay(whole, title, djKey, snap),
        // an album's cover, and a playlist's (its four-cover square or its one cover), land the cover flying in from the card that opened them (3c8)
        actions, more, round = kind == DetailKind.ARTIST, liked = kind == DetailKind.FAVORITES, coverMod = if (kind == DetailKind.ALBUM || kind == DetailKind.USER) Modifier.albumHeaderCover(art, nav, if (kind == DetailKind.USER) mosaic else emptyList()) else Modifier, mosaic = mosaic,
        band = bandCovers(kind, art, tracks, listLook), roomier = kind == DetailKind.ALBUM || isList, fold = kind == DetailKind.ALBUM || isList,
        under = {
            if (kind == DetailKind.ALBUM && subtitle.isNotEmpty()) Body(subtitle, weight = FontWeight.Bold, maxLines = 2,
                modifier = if (artistName != null) Modifier.lively().clip(RoundedCornerShape(2.dp)).clickable { nav.push(Screen.Detail(DetailKind.ARTIST, artistName)) } else Modifier)
            KindFacts(kindLabel, if (isList && userId != null) madeByLine(app, app.userData.playlists.firstOrNull { it.id == userId }, facts) else facts, size = 13f, upper = false, maxLines = 3, mono = false)
        },
        after = if (kind == DetailKind.ARTIST) ({ ArtistAlbums(title, tracks, nav) }) else null,
    ) { header, state ->
        SongList(whole, nav, snap, showArt = listLook, numbered = !listLook, sheetExtraFor = userId?.let { id -> { t: Track -> playlistSongItems(app, id, t) } },
            missing = missing, missingBefore = missingBefore, footer = recs, cascade = cascade, header = header, listState = state)
    }
}

/** The covers that lie across the top of a page (4a5): an album's one, a playlist's one or four; none for an artist or Liked songs. */
internal fun bandCovers(kind: DetailKind, art: String?, tracks: List<Track>, listLook: Boolean): List<String> = when {
    kind == DetailKind.ALBUM -> listOfNotNull(art)
    listLook && (kind == DetailKind.USER || kind == DetailKind.FOLDER) -> com.ipodemu.library.SearchLayout.listCovers(tracks).ifEmpty { listOfNotNull(art) }
    else -> emptyList()
}

/** The artist's albums as a sideways row of covers, as the web artist page's Albums grid (parity list 1j: the phone's page was only songs). */
@Composable
private fun ArtistAlbums(artist: String, tracks: List<Track>, nav: PlayerNav) {
    val app = LocalApp.current
    val albums = remember(tracks) { val keys = tracks.map { it.albumKey }.toHashSet(); app.library.albums().filter { it.tracks.first().albumKey in keys } }
    // "Lists with <artist> in", as the web artist page and phone search (lists the server has already read)
    var featuring by remember(artist) { mutableStateOf<List<com.ipodemu.library.MadeLists.Summary>>(emptyList()) }
    LaunchedEffect(artist) {
        if (app.ui.guest || artist.isBlank()) return@LaunchedEffect
        val c = com.ipodemu.library.FlacieWebClient(app.prefs)
        if (c.available) featuring = withContext(Dispatchers.IO) { try { c.featuring(artist) } catch (e: Exception) { emptyList() } }
    }
    Column {
        if (albums.isNotEmpty()) {
            Section("Albums", Modifier.padding(top = 4.dp, bottom = 8.dp))
            LazyRow(horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                items(albums, key = { it.tracks.first().albumKey }) { g -> AlbumCard(g, Modifier.width(132.dp)) { nav.push(Screen.Detail(DetailKind.ALBUM, g.tracks.first().albumKey)) } }
            }
        }
        if (featuring.isNotEmpty()) {
            Section("Lists with $artist in", Modifier.padding(top = 16.dp, bottom = 8.dp), maxLines = 2)
            ListRow(featuring, nav) {}
        }
    }
}

/** A song from the online catalog before it is downloaded (owner, 6 Nov): the big cover, its whole title, artist, album, year and length, Download (or Play
 *  once it is here), and its other versions, each opening its own page. Nothing downloads until Download is pressed. */
@Composable
private fun CatalogSongScreen(d: Screen.CatalogSong, nav: PlayerNav, snap: PlayerSnap) {
    // it wears its cover's colour the way an album of the library does (3u8): [CatalogSongPage] reads the scheme from inside
    CoverColouredIf(LocalStyle.current.modern, d.song.artUrl) { CatalogSongPage(d, nav, snap) }
}

@Composable
private fun CatalogSongPage(d: Screen.CatalogSong, nav: PlayerNav, snap: PlayerSnap) {
    val app = LocalApp.current
    val sc = LocalScheme.current
    val s = d.song
    BackdropArt(nav, s.artUrl)
    val libRev = rememberLibRev(app.library)
    val owned = remember(libRev) { app.library.findSong(s.title, s.artist) }
    val status = remember(libRev) { app.library.downloads[app.library.songKey(s.artist, s.title)] }
    var year by remember(s) { mutableStateOf(s.year) }
    LaunchedEffect(s, owned == null) { if (owned == null) app.library.streamAhead(com.ipodemu.library.Library.StreamRow(s.artist, s.title, s.durationMs)) }   // its Play starts at once (4r7)
    LaunchedEffect(s) { if (year.isBlank()) year = withContext(Dispatchers.IO) { try { WebCatalog.yearOf(s) } catch (_: Exception) { "" } } }
    Column(Modifier.fillMaxSize()) {
        TopBar("", nav, showBack = true)
        LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(bottom = 24.dp)) {
            item(key = "head") {
                Column(Modifier.fillMaxWidth().padding(horizontal = 24.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    // on its side the cover leaves Download on the first screen (DetailFit); the whole title, up to three lines
                    val cfg = androidx.compose.ui.platform.LocalConfiguration.current
                    RemoteArtImage(s.artUrl, Modifier.cappedWidth(.8f, DetailFit.coverCap(cfg.screenWidthDp.toFloat(), cfg.screenHeightDp.toFloat(), 340f).dp).aspectRatio(1f), corner = 18.dp)
                    KitTxt(s.title, KitStyle.SECTION, ipod = 22f, modifier = Modifier.padding(top = 12.dp), color = sc.onBg, weight = FontWeight.Bold, maxLines = 3, align = androidx.compose.ui.text.style.TextAlign.Center)
                    KitTxt(s.artist, KitStyle.BODY, ipod = 16f, color = sc.onBg, maxLines = 2, align = androidx.compose.ui.text.style.TextAlign.Center)
                    val facts = listOfNotNull(s.album.ifBlank { null }, year.ifBlank { null }, if (s.durationMs > 0) "%d:%02d".format(s.durationMs / 60000, s.durationMs / 1000 % 60) else null)
                    if (facts.isNotEmpty()) KitTxt(facts.joinToString(" · "), KitStyle.SMALL, ipod = 14f, color = sc.onBgDim, align = androidx.compose.ui.text.style.TextAlign.Center)
                    val busy = status != null && status.stage != DownloadStage.DONE && status.stage != DownloadStage.FAILED
                    Box(Modifier.padding(top = 8.dp)) {
                        when {
                            owned != null -> GlossPill("Play", { app.player.play(listOf(owned), 0, null, from = "search") }, primary = true, height = 40.dp)
                            busy -> KitTxt(com.ipodemu.library.DownloadTags.runningText(com.ipodemu.library.DownloadTags.stageText(status!!.stage, status.message)), KitStyle.SMALL, ipod = 14f, color = sc.onBgDim)
                            else -> GlossPill(if (status?.stage == DownloadStage.FAILED) "Try again" else "Download", {
                                app.library.downloadAndStream(s.artist, s.title, s.album, s.durationMs, s.artUrl) { app.player.play(listOf(it), 0, null) }; app.ui.say("Getting “${s.title}”…")
                            }, icon = Glyph.DOWNLOADED, primary = true, height = 40.dp)
                        }
                    }
                }
            }
            if (d.versions.isNotEmpty()) {
                item { SectionHeader("Other versions") }
                items(d.versions, key = { "v" + it.artist + it.title + it.album }) { v ->
                    val vOwned = remember(libRev, v) { app.library.findSong(v.title, v.artist) }
                    val vStatus = app.library.downloads[app.library.songKey(v.artist, v.title)]
                    WebRow(v.title, "${v.artist} · ${v.album}", v.artUrl, vOwned, vStatus,
                        onPlay = { vOwned?.let { app.player.play(listOf(it), 0, null, from = "search") } },
                        onDownload = { app.library.downloadAndStream(v.artist, v.title, v.album, v.durationMs, v.artUrl) { app.player.play(listOf(it), 0, null) }; app.ui.say("Getting “${v.title}”…") },
                        onOpen = { nav.push(Screen.CatalogSong(v, listOf(s) + d.versions.filter { it != v })) })
                }
            }
        }
    }
}

@Composable
private fun CatalogAlbumScreen(d: Screen.CatalogAlbum, nav: PlayerNav, snap: PlayerSnap) {
    // it wears its cover's colour the way an album of the library does (3u8): [CatalogAlbumPage] reads the scheme from inside
    CoverColouredIf(LocalStyle.current.modern, d.album.artUrl) { CatalogAlbumPage(d, nav, snap) }
}

@Composable
private fun CatalogAlbumPage(d: Screen.CatalogAlbum, nav: PlayerNav, snap: PlayerSnap) {
    val app = LocalApp.current
    val sc = LocalScheme.current
    val a = d.album
    BackdropArt(nav, a.artUrl)
    val libRev = rememberLibRev(app.library)
    val status = remember(libRev) { app.library.downloads[app.library.albumKey(a)] }
    var tracks by remember(a.id) { mutableStateOf<List<WebCatalog.Song>?>(null) }
    var year by remember(a.id) { mutableStateOf(a.year) }
    LaunchedEffect(a.id) {
        tracks = withContext(Dispatchers.IO) { try { WebCatalog.tracks(a) } catch (_: Exception) { emptyList() } }
        // the catalogue leaves some albums' year out: its first song's year then
        if (year.isBlank()) tracks?.firstOrNull()?.let { s -> year = withContext(Dispatchers.IO) { try { s.year.ifBlank { WebCatalog.yearOf(s) } } catch (_: Exception) { "" } } }
    }
    // one catalog (4l0, 3h9): the same page as an album of the library, its songs with their number, length, heart and menu, and each plays with the album around it.
    // Without a way to reach them (no connection, no FLACie Web) it stays the plain page below
    val songs = remember(tracks, libRev) { otherSongs(app)?.let { other -> onlineAlbum(a, tracks.orEmpty(), { t, by -> app.library.findSong(t, by) }, other) } }
    if (LocalStyle.current.modern && songs != null && (tracks == null || songs.isNotEmpty())) { OnlineAlbumPage(a, songs, tracks == null, year, nav, snap); return }
    Column(Modifier.fillMaxSize()) {
        TopBar("", nav, showBack = true)
        LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(bottom = 24.dp)) {
            item(key = "head") {
                Column(Modifier.fillMaxWidth().padding(horizontal = 24.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    val cfg = androidx.compose.ui.platform.LocalConfiguration.current
                    RemoteArtImage(a.artUrl, Modifier.cappedWidth(.8f, DetailFit.coverCap(cfg.screenWidthDp.toFloat(), cfg.screenHeightDp.toFloat(), 340f).dp).aspectRatio(1f), corner = 18.dp)
                    KitTxt(a.cleanTitle, KitStyle.SECTION, ipod = 22f, modifier = Modifier.padding(top = 12.dp), color = sc.onBg, weight = FontWeight.Bold, maxLines = 3, align = androidx.compose.ui.text.style.TextAlign.Center)
                    KitTxt(a.artist, KitStyle.BODY, ipod = 16f, color = sc.onBg, maxLines = 2, align = androidx.compose.ui.text.style.TextAlign.Center)
                    val n = tracks?.size?.takeIf { it > 0 } ?: a.trackCount
                    KitTxt(listOfNotNull(a.kind, year.ifBlank { null }, if (n > 0) "$n song${if (n == 1) "" else "s"}" else null).joinToString(" · "), KitStyle.SMALL, ipod = 14f, color = sc.onBgDim)
                    val busy = status != null && status.stage != DownloadStage.DONE && status.stage != DownloadStage.FAILED
                    // once its songs are in the library it says so and plays them (owner, 10 Dec: it still offered Download after the download)
                    val owned = remember(tracks, libRev) { tracks.orEmpty().mapNotNull { app.library.findSong(it.title, it.artist) }.distinctBy { it.path } }
                    Box(Modifier.padding(top = 8.dp)) {
                        if (busy) KitTxt(status!!.message, KitStyle.SMALL, ipod = 14f, color = sc.onBgDim)
                        else if (owned.isNotEmpty()) GlossPill("Play", { app.player.play(owned, 0, context = a.cleanTitle); nav.nowPlaying = true }, icon = Glyph.PLAY, primary = true, height = 40.dp)
                        // Play (owner, 10 Dec: no download buttons): its first song streams at once, the album is saved as it plays
                        else GlossPill("Play", {
                            app.library.requestAlbum(a)
                            tracks?.firstOrNull()?.let { f -> app.library.downloadAndStream(f.artist, f.title, a.cleanTitle, f.durationMs, a.artUrl) { t -> app.player.play(listOf(t), 0, context = a.cleanTitle); nav.nowPlaying = true } }
                        }, Modifier.semantics { contentDescription = "Play ${a.kind.lowercase()}" }, icon = Glyph.PLAY, primary = true, height = 40.dp)
                    }
                }
            }
            val list = tracks
            if (list == null) item { ShapeRows("Loading the songs", Modifier.padding(horizontal = 16.dp, vertical = 20.dp), covers = false) }
            // the web's words when the catalogue gave no songs (parity list), not an empty Songs heading
            else if (list.isEmpty()) item { KitTxt("The catalogue didn't list this album's songs.", KitStyle.SMALL, ipod = 14f, modifier = Modifier.padding(24.dp), color = sc.onBgDim) }
            else {
                item { SectionHeader("Songs") }
                items(list, key = { "t" + it.trackNo + it.discNo + it.title }) { s ->
                    // each song opens its own page (with its own Download), never downloads from a tap; one already in the library plays
                    val mine = remember(libRev) { app.library.findSong(s.title, s.artist) }
                    IpodRow({ if (mine != null) app.player.play(listOf(mine), 0, context = a.cleanTitle) else nav.push(Screen.CatalogSong(s, emptyList())) }) {
                        Column(Modifier.padding(horizontal = 16.dp)) {
                            KitTxt(s.title, KitStyle.BODY, ipod = 15f, color = sc.onBg, maxLines = 1)
                            if (s.durationMs > 0) KitTxt("%d:%02d".format(s.durationMs / 60000, s.durationMs / 1000 % 60), KitStyle.LABEL, ipod = 12f, color = sc.onBgDim)
                        }
                    }
                }
            }
        }
    }
}

/** An album of the catalogue in the album page's own look: [songs] in order, [loading] while its list is still on its way. */
@Composable
private fun OnlineAlbumPage(a: WebCatalog.Album, songs: List<Track>, loading: Boolean, year: String, nav: PlayerNav, snap: PlayerSnap) {
    val app = LocalApp.current
    val title = a.cleanTitle
    androidx.compose.runtime.DisposableEffect(title) {
        nav.playContext = title.ifEmpty { null }; nav.playContextId = null
        onDispose { if (nav.playContext == title) nav.playContext = null }
    }
    // the album is saved as it plays, as before (10 Dec); one the library has whole is not asked for again
    val on = snap.track?.path?.let { p -> app.player.contextName == title && songs.any { it.path == p } } == true
    LaunchedEffect(on) { if (on && songs.any { it.source == com.ipodemu.library.TrackSource.CLOUD }) app.library.requestAlbum(a) }
    val y = year.take(4).toIntOrNull() ?: 0
    val facts = DetailFacts.line(y, if (loading) a.trackCount else songs.size, songs.sumOf { it.durationMs }, emptyList())
    val kind = PageKind.label(DetailKind.ALBUM, y)
    val since = rememberEntrance()
    val busy: (@Composable () -> Unit)? = if (loading) ({ ShapeRows("Loading the songs", Modifier.padding(horizontal = 16.dp, vertical = 20.dp), covers = false) }) else null
    BoxWithConstraints(Modifier.fillMaxSize()) {
        val w = maxWidth.value; val h = maxHeight.value
        if (!DetailFit.twoPane(w, h)) DetailFullPage(DetailKind.ALBUM, a.artUrl, title, a.artist, facts, songs, nav, snap, null, kind, null, since, false, emptyList(), emptyMap(), busy, Cascade.LIST, 0)
        else Column(Modifier.fillMaxSize()) {
            TopBar("", nav, showBack = true)
            Row(Modifier.fillMaxSize()) {
                Column(Modifier.width(DetailFit.sideWidth(w, FullPage.big(w, h)).dp).fillMaxHeight().verticalScroll(rememberScrollState()).padding(16.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {
                    DetailHeader(a.artUrl, title, a.artist, facts, songs, nav, null, kind, null, since = since)
                }
                SongList(songs, nav, snap, showArt = false, numbered = true, footer = busy)
            }
        }
    }
}

/** An album of the catalogue as songs that play: one the library has is that file, any other is reached by name; all with their place and the album's name. */
internal fun onlineAlbum(a: WebCatalog.Album, list: List<WebCatalog.Song>, mine: (String, String) -> Track?, other: (com.ipodemu.library.RadioStations.Song) -> Track?): List<Track> =
    list.mapNotNull { s -> mine(s.title, s.artist) ?: other(com.ipodemu.library.RadioStations.Song(s.title, s.artist, s.durationMs))
        ?.copy(album = a.cleanTitle, albumArtist = a.artist, trackNo = s.trackNo, discNo = s.discNo, artKey = com.ipodemu.library.CoverLookup.key(s.artist, a.cleanTitle, s.title)) }.distinctBy { it.path }

/** A ready-made playlist (owner, 2 Nov): its songs as this phone has them, Play, Shuffle and "…". */
@Composable
private fun MadeScreen(d: Screen.Made, nav: PlayerNav, snap: PlayerSnap) {
    val app = LocalApp.current
    val lib = app.library
    val libRev = rememberLibRev(lib)
    var full by remember(d.id) { mutableStateOf(com.ipodemu.library.MadeLists.opened[d.id]) }
    var failed by remember(d.id) { mutableStateOf(false) }
    var saving by remember(d.id) { mutableStateOf(false) }
    val madeScope = androidx.compose.runtime.rememberCoroutineScope()
    var added by remember(d.id) { mutableStateOf(d.id in com.ipodemu.library.MadeLists.saved) }
    LaunchedEffect(d.id) {
        val web = com.ipodemu.library.FlacieWebClient(app.prefs)
        try { full = withContext(Dispatchers.IO) { web.made(d.id) }.also { com.ipodemu.library.MadeLists.opened[d.id] = it }; failed = false }
        catch (e: Exception) { android.util.Log.w("FLACie", "made list failed: ${e.message}"); failed = full == null }
    }
    val outside = com.ipodemu.library.MadeLists.isOutside(d.id)
    val online = rememberOnline()
    // a list from outside (Spotify's, Deezer's...) whole and in its order, as the web's (4x8): a song that is no file here plays like the rest; with no way to reach
    // it, it keeps its row at the list's end
    val tracks = remember(full, libRev, online) {
        val other = if (outside) otherSongs(app) else null
        com.ipodemu.library.MadeLists.whole(full?.tracks.orEmpty(), { p -> lib.resolve(p.path ?: "", p.title to p.artist) }, { p -> other?.invoke(com.ipodemu.library.RadioStations.Song(p.title, p.artist, p.durationMs)) })
    }
    val missing = remember(full, libRev, online) { if (outside && otherSongs(app) != null) emptyList() else full?.let { f -> com.ipodemu.library.MadeLists.missing(f) { p -> lib.resolve(p.path ?: "", p.title to p.artist) != null } } ?: emptyList() }
    val art = tracks.firstNotNullOfOrNull { it.artKey }
    BackdropArt(nav, art)
    val title = full?.name ?: d.name
    val info = DetailFacts.line(0, tracks.size, tracks.sumOf { it.durationMs }, emptyList())
    val kindWord = if (outside) "Playlist" else "Made for you"
    val addChip: @Composable () -> Unit = {
        DesignChip(if (added) "Added to my playlists" else if (saving) "Adding…" else "Add to my playlists", added, {
            if (!added && !saving) {
                saving = true
                madeScope.launch {
                    try {
                        withContext(Dispatchers.IO) { com.ipodemu.library.FlacieWebClient(app.prefs).saveMade(d.id) }
                        com.ipodemu.library.MadeLists.saved.add(d.id); added = true
                        // the server wrote it to the account; a sync brings it into the phone's playlists, as an import does
                        app.account.sync()
                        app.ui.say("Added “$title” to your playlists")
                    } catch (e: Exception) { app.ui.say(com.ipodemu.library.FriendlyError.of(e, "Couldn't add the playlist"), warn = true) }
                    saving = false
                }
            }
        }, icon = if (added) Glyph.CHECK else Glyph.PLUS)
    }
    // on an upright phone the cover lies behind the top and folds into the bar, as every list page's (4x6)
    val cfg = androidx.compose.ui.platform.LocalConfiguration.current
    if (LocalStyle.current.modern && !DetailFit.twoPane(cfg.screenWidthDp.toFloat(), cfg.screenHeightDp.toFloat()) && tracks.isNotEmpty()) {
        CoverColoured(art) {
            val cols = rememberPageColours(art)
            val since = rememberEntrance()
            val (actions, more) = pageActions(DetailKind.MIX, title, tracks, nav, null, null)
                FullPageScaffold(art, title, kindWord, nav, since, Color(cols.main), Color(DesignColour.readableOn(cols.main)), rememberPagePlay(tracks, title, null, snap), actions, more, fold = true,
                    under = {
                        full?.subtitle?.takeIf { it.isNotEmpty() }?.let { Body(it, weight = FontWeight.Bold, maxLines = 2) }
                        KindFacts(kindWord, info, size = 13f, upper = false, maxLines = 3, mono = false)
                        addChip()
                    },
                ) { header, state -> SongList(tracks, nav, snap, showArt = false, numbered = true, missing = missing, header = header, listState = state) }
        }
        return
    }
    Column(Modifier.fillMaxSize()) {
        TopBar(if (LocalStyle.current.modern) "" else title, nav, showBack = true)
        if (tracks.isEmpty() && missing.isEmpty()) {
            if (!failed && full == null) ShapeRows("Loading the playlist", Modifier.weight(1f).padding(horizontal = 16.dp, vertical = 20.dp))
            else Box(Modifier.weight(1f).fillMaxWidth()) { EmptyState(if (failed) "Couldn't load this playlist. Check the connection and try again" else "None of this playlist's songs are on this phone yet") }
            return@Column
        }
        SongList(tracks, nav, snap, showArt = false, numbered = true, missing = missing, header = {
            Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {
                DetailHeader(art, title, full?.subtitle.orEmpty(), info, tracks, nav, null, kindWord, null)
                addChip()
            }
        })
    }
}

/** The detail pages whose quiet actions are a row of kit slots (design I). */
private val SLOT_ROW_KINDS = setOf("Album", "Artist", "Genre")
/** Whether a page's label is of this kind: an album with a year is "Album · 1980", and beside its songs it had lost Share, Keep offline and the way to its artist (24 Dec). */
internal fun isKind(label: String, kind: String) = label == kind || label.startsWith("$kind ·")

@Composable
internal fun DetailHeader(art: String?, title: String, line1: String, line2: String, tracks: List<Track>, nav: PlayerNav, playlistId: String? = null, kind: String = "", djKey: String? = null, since: Long = 0L, whole: List<Track> = tracks) {
    val app = LocalApp.current
    val sc = LocalScheme.current
    // a playlist and Favourites: the web's playlist hero (PlaylistLookUi.kt)
    LocalPlaylistLook.current?.let { look -> PlaylistHeader(look, art, title, line2, tracks, nav, playlistId, kind, djKey, since); return }
    if (LocalStyle.current.modern) {
        // design I (the web's detail-album): the cover large with a soft shadow, a DM Mono kind label, the serif title with its last word in
        // italics, the artist, a mono facts line, then Play in the cover's colour and Shuffle tinted with its tone
        val cols = rememberPageColours(art)
        // on its side the cover is small, so Play and Shuffle are on the first screen; the title stays under 50 sp as drawn (DetailFit)
        val cfg = androidx.compose.ui.platform.LocalConfiguration.current
        // upright, Recently played, a genre and a mix have the small cover beside the name, as an album and the web have (3s1)
        val upright = !DetailFit.twoPane(cfg.screenWidthDp.toFloat(), cfg.screenHeightDp.toFloat())
        val cap = DetailFit.sideCover(cfg.screenWidthDp.toFloat(), cfg.screenHeightDp.toFloat()).let { if (upright) minOf(it, cfg.screenWidthDp * .36f) else it }
        // a tablet's side column has room for more (4a4)
        val big = FullPage.big(cfg.screenWidthDp.toFloat(), cfg.screenHeightDp.toFloat()) && kind != "Artist" && kind != "Liked songs"
        // an artist gets a round picture, as on the web; everything else the rounded square cover. The cover, the words and the buttons rise in
        // one after another as the page opens ([since]: when it opened; 0 leaves them still)
        // the cover is Play, as on the upright page (4e9)
        val play = rememberPagePlay(whole, title, djKey, rememberSnap(app.player, app.prefs))
        // Liked songs: the heart, Play and two of its songs' covers, four squares in a square (4i6)
        val picture = @Composable { if (kind == "Liked songs" && tracks.isNotEmpty()) LikedFour(remember(tracks) { com.ipodemu.library.SearchLayout.listCovers(tracks) }, art, Color(cols.main), Color(DesignColour.readableOn(cols.main)), play.on, play.press,
            Modifier.entranceRise(since, 0).cappedWidth(.7f, cap.dp).aspectRatio(1f))
        else PlayCover(title, Color(cols.main), Color(DesignColour.readableOn(cols.main)), play.on, play.press.takeIf { tracks.isNotEmpty() }, FullPage.disc(cap)) {
        if (kind == "Artist") ArtImage(art, Modifier.entranceRise(since, 0).cappedWidth(.62f, (cap * .87f).dp).aspectRatio(1f).coverShadow(200.dp, 18.dp), corner = 200.dp, circle = true)
        else if (kind == "Liked songs") Box(Modifier.entranceRise(since, 0).cappedWidth(.7f, cap.dp).aspectRatio(1f).coverShadow(22.dp, 18.dp).clip(RoundedCornerShape(22.dp))) { LikedHeart(Modifier.fillMaxSize()) }
        // the cover tapped on a card flies onto this one (pick 2B)
        else ArtImage(art, Modifier.entranceRise(since, 0).cappedWidth(if (big) .86f else .7f, cap.dp).aspectRatio(1f).albumHeaderCover(art, nav).coverShadow(22.dp, 18.dp), corner = 22.dp)
        } }
        val words = @Composable { m: Modifier -> Column(m.entranceRise(since, 2), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            SerifTitle(title, size = DetailFit.titleSp(title.length > SleeveText.LONG_TITLE, cfg.fontScale, big).let { if (DetailFit.lowSide(cfg.screenWidthDp.toFloat(), cfg.screenHeightDp.toFloat())) minOf(it, 26f) else it }, maxLines = 3)
            // an album's artist opens the artist page, as the web's link under the title (parity list 1j)
            val artistName = remember(tracks, kind) { if (isKind(kind, "Album")) tracks.firstOrNull()?.let { it.albumArtist.ifEmpty { it.artist } }?.takeIf { n -> app.library.artists().any { it.name == n } } else null }
            if (line1.isNotEmpty()) Body(line1, weight = FontWeight.Bold, maxLines = 2,
                modifier = if (artistName != null) Modifier.lively().clip(RoundedCornerShape(2.dp)).clickable { nav.push(Screen.Detail(DetailKind.ARTIST, artistName)) } else Modifier)
            KindFacts(kind, line2, Modifier.padding(top = 2.dp), size = 13f, upper = false, maxLines = 3, mono = false)   // the letters of the upright page (24 Dec, 4e9)
        } }
        // on a phone on its side the name stands beside the cover, as on the upright page: under it the buttons went half under the playing bar (24 Dec, 4e9)
        if (upright || DetailFit.lowSide(cfg.screenWidthDp.toFloat(), cfg.screenHeightDp.toFloat())) Row(Modifier.fillMaxWidth(), verticalAlignment = if (upright) Alignment.CenterVertically else Alignment.Top, horizontalArrangement = Arrangement.spacedBy(12.dp)) { picture(); words(Modifier.weight(1f)) }
        else { picture(); words(Modifier) }
        // an album and an artist have the upright page's three icons, Shuffle, Share and More (Keep offline, Play next, Radio and the rest are in More)
        val page = if (isKind(kind, "Album")) DetailKind.ALBUM else if (kind == "Artist") DetailKind.ARTIST else null
        if (page != null && tracks.isNotEmpty()) { val (actions, more) = pageActions(page, title, tracks, nav, null, djKey, whole)
            PageIcons(title, kind, art, actions, more, nav, since, Modifier.fillMaxWidth().offset(x = (-13).dp)) }
        // Shuffle and Share as quiet icons under the name (4e9); Shuffle is shuffled, whatever the shuffle switch was
        else if (tracks.isNotEmpty()) Row(Modifier.fillMaxWidth().entranceRise(since, 4).offset(x = (-13).dp), horizontalArrangement = Arrangement.spacedBy(2.dp)) {
            BoxButton(Glyph.SHUFFLE, "Shuffle", { app.player.play(tracks, tracks.indices.random(), true, title, djKey) })
            if (SLOT_ROW_KINDS.any { isKind(kind, it) }) BoxButton(Glyph.SHARE, "Share", { shareSongs(app, "playlist", title, tracks) })
        }
    } else {
    Row(horizontalArrangement = Arrangement.spacedBy(16.dp), verticalAlignment = Alignment.CenterVertically) {
        ArtImage(art, Modifier.size(104.dp).albumHeaderCover(art, nav), corner = 12.dp)
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            KitTxt(title, KitStyle.SECTION, ipod = 20f, weight = FontWeight.Bold, maxLines = 2)
            if (line1.isNotEmpty()) KitTxt(line1, KitStyle.SMALL, ipod = 13f, color = sc.onBgDim)
            if (line2.isNotEmpty()) KitTxt(line2, KitStyle.SMALL, ipod = 12f, color = sc.onBgDim)
        }
    }
    // below the art row rather than beside the title, so both buttons fit in the narrow side column of wide layouts; they wrap at big text
    @OptIn(androidx.compose.foundation.layout.ExperimentalLayoutApi::class)
    androidx.compose.foundation.layout.FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        GlossPill("Play", { app.player.play(tracks, 0, false, title, djKey) }, icon = Glyph.PLAY, primary = true, height = 40.dp)
        GlossPill("Shuffle", { app.player.play(tracks, tracks.indices.random(), true, title, djKey) }, Modifier.align(Alignment.CenterVertically), icon = Glyph.SHUFFLE, height = 40.dp)
    }
    }
    // an album or a playlist can be kept on the phone as a whole; a playlist then also keeps itself up to date
    if ((isKind(kind, "Album") && !LocalStyle.current.modern || kind == "Playlist") && tracks.isNotEmpty()) KeepOfflineChip(tracks, nav, if (kind == "Playlist") (playlistId ?: "folder:$title") else null, title)
    // Favourites: Clear all, asked first, with Undo (other devices follow: each removal is recorded)
    if (kind == "Liked songs" && tracks.isNotEmpty()) {
        val app = LocalApp.current
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            DesignChip("Clear all", false, {
                nav.sheet = SheetSpec("Clear all liked songs?", "${com.ipodemu.library.offline.OfflineMath.songs(tracks.size)}. Every device you're signed in on follows.", listOf(
                    SheetItem("Clear all", Glyph.CLOSE) {
                        val was = app.userData.clearFavorites()
                        app.ui.say("Cleared ${was.size} liked songs", "Undo") { app.userData.restoreFavorites(was) }
                    },
                    SheetItem("Keep them", Glyph.CHECK) { },
                ))
            })
        }
    }
    if (playlistId != null) {
        // the playlist's own actions behind one More button (songs have Move and Remove in their menu): Rename used to sit where a second tap on the
        // playlist landed while its page opened, and renamed it by accident (owner, 1 Nov)
        DesignChip("More", false, { nav.sheet = playlistMoreSheet(app, nav, title, playlistId, tracks, withShare = true) }, icon = Glyph.MORE)
        if (djKey != null && app.player.djAvailable) PlaylistDjChip(djKey)
    }
}

/** One of a playlist's quieter buttons with its word under it, sharing the row's width. */
@Composable
private fun androidx.compose.foundation.layout.RowScope.PlTool(word: String, content: @Composable (Modifier) -> Unit) =
    Column(Modifier.weight(1f), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(4.dp)) {
        content(Modifier.fillMaxWidth().heightIn(min = 48.dp))
        KitTxt(word, KitStyle.SMALL, ipod = 11f, weight = FontWeight.SemiBold, color = LocalScheme.current.onBgDim, maxLines = 1)
    }

/** A playlist's download options (owner, 6 Dec: "…"):
 *  keep it on the phone and follow it (new songs come too), save the songs once, take them off the phone, or the downloads page. */
internal fun downloadOptions(app: App, nav: PlayerNav, tracks: List<Track>, listId: String, title: String): SheetSpec {
    val m = app.offline
    val kept = m.isKept(listId)
    val st = m.keepStatus(tracks)
    return SheetSpec("Download “$title”", st.label, listOfNotNull(
        if (!kept) SheetItem("Keep it on this phone (new songs too)", Glyph.DOWNLOADED) {
            askQuality(app, nav, tracks.size) { k -> m.setKept(listId, true); val n = m.keep(tracks, com.ipodemu.library.offline.OfflineReason.PLAYLIST, want = k)
            app.ui.say(if (n > 0) "Saving ${com.ipodemu.library.offline.OfflineMath.songs(n)}. New songs added to “$title” are saved too" else "Already on this phone"); app.offlineSyncSoon() }
        } else SheetItem("Stop following it (keep what's saved)", Glyph.CHECK) { m.setKept(listId, false); app.ui.say("New songs in “$title” won't be saved") },
        SheetItem("Save these songs once", Glyph.DOWN) { askQuality(app, nav, tracks.size) { k -> val n = m.keep(tracks, com.ipodemu.library.offline.OfflineReason.MANUAL, want = k); app.ui.say(if (n > 0) "Saving ${com.ipodemu.library.offline.OfflineMath.songs(n)}" else "Already on this phone") } },
        SheetItem("Remove them from this phone", Glyph.CLOSE) { m.setKept(listId, false); tracks.forEach { m.remove(it.path) }; app.ui.say("Removed from this phone") },
        if (app.ui.isAdmin) SheetItem("Downloads and storage", Glyph.GEAR) { nav.push(Screen.Downloads) } else null,   // admins only (0v)
    ))
}

private fun takeOff(app: App, nav: PlayerNav, title: String, id: String) = SheetItem("Remove from my Library", Glyph.CLOSE) {
    nav.sheet = SheetSpec("Remove “$title” from your Library?", "Its owner keeps it, and so does everyone else.", listOf(SheetItem("Remove", Glyph.CLOSE) { app.userData.deletePlaylist(id); nav.pop() }, SheetItem("Keep it", Glyph.BACK) {}))
}

/** Share on a playlist: your own opens Make public and the people; somebody else's is theirs to share, so a link to its songs, as on the web (it said "Shared" and nothing was sent; 25 Dec, 2d1). */
private fun sharePlaylistOrLink(app: App, id: String?, title: String, tracks: List<Track>) {
    // (without a Jellyfin account nothing carries it to the others, and the sheet said everyone sees it: the link then)
    if (id != null && app.prefs.hasJellyfinAccount && !isTheirs(app, id)) app.ui.sharingPlaylist = id else shareSongs(app, "playlist", title, tracks)
}

/** A playlist's More: Rename, Remove duplicates, Delete (and Share where the page has no Share button of its own). */
private fun playlistMoreSheet(app: App, nav: PlayerNav, title: String, playlistId: String, tracks: List<Track>, withShare: Boolean) = (if (isTheirs(app, playlistId)) SheetSpec(title, "Playlist", listOfNotNull(
    if (withShare) SheetItem("Share", Glyph.SHARE) { sharePlaylistOrLink(app, playlistId, title, tracks) } else null, takeOff(app, nav, title, playlistId)))
else SheetSpec(title, "Playlist", listOfNotNull(
    if (withShare) SheetItem("Share", Glyph.SHARE) { sharePlaylistOrLink(app, playlistId, title, tracks) } else null,
    // (somebody else's is theirs to rename or tidy, as on the web; Delete stays: it only takes it off this phone)
    if (isTheirs(app, playlistId)) null else SheetItem("Rename", Glyph.NOTE) { nav.nameDialogRename = title; nav.nameDialog = { n -> app.userData.rename(playlistId, n); app.ui.say("Renamed to “$n”") } },
    if (isTheirs(app, playlistId)) null else SheetItem("Remove duplicates", Glyph.CHECK) {
        val ud = app.userData
        val n = ud.removeDuplicates(playlistId) { p -> app.library.resolve(p, ud.meta[p])?.matchKey ?: p }
        app.ui.say(if (n == 0) "No duplicates in this playlist" else "Removed $n duplicate${if (n == 1) "" else "s"}", warn = n == 0)
    },
    SheetItem("Delete playlist", Glyph.CLOSE) { nav.sheet = SheetSpec("Delete “$title”?", null, listOf(SheetItem("Delete", Glyph.CLOSE) { app.userData.deletePlaylist(playlistId); nav.pop() }, SheetItem("Keep it", Glyph.BACK) {})) },
))).also { it.menu = true }

/** A playlist somebody else made (shared with you, or public): its songs and name are not changed from here (they were back, or gone, at the next sync; 1y5). */
private fun isTheirs(app: App, id: String) = app.userData.playlists.any { it.id == id && it.theirs }

/**
 * A playlist's or Favourites' hero, the web's .pl-hero (design-i-playlists.css): a glass card with the cover blurred behind it, the cover, a mono kind label,
 * the serif title, the mono facts, Play and Shuffle as two full pills side by side, then the quieter actions as Now Playing's row of equal slots:
 * Download (kept on the phone), DJ, Share and More on a playlist; Clear all on Favourites.
 */
@Composable
private fun PlaylistHeader(look: PlaylistLook, art: String?, title: String, facts: String, tracks: List<Track>, nav: PlayerNav, playlistId: String?, kind: String, djKey: String?, since: Long) {
    val app = LocalApp.current
    val cfg = androidx.compose.ui.platform.LocalConfiguration.current
    val cap = DetailFit.sideCover(cfg.screenWidthDp.toFloat(), cfg.screenHeightDp.toFloat())
    val isList = kind == "Playlist"
    val listId = playlistId ?: "folder:$title"
    val newLook = Looks.on("playlist")
    // Liked songs beside its songs has the upright page's top (4h7): the name, one line of facts, Shuffle and More without boxes; it had a wide Shuffle and a heart with no words
    val liked = kind == "Liked songs" && newLook
    // ...and so has a playlist (4e9): it kept a bold name, four boxes with words and four numbers, unlike every other page (24 Dec)
    val plain = liked || (isList && newLook)
    PlaylistHeroCard(look, art) {
        // NEW LOOK "playlist" (owner, 3 Dec: "…", the web's): the cover (four of its albums' covers when it has four) big
        // in the middle, the name in the bold sans, four numbers, Play across the card and the rest under it. Off: the small cover beside the name
        // mockup 14, "…" (owner, 4 Dec: "14"): the cover beside the name, Play under the name and the other buttons under Play,
        // then the four numbers across the card; the songs follow straight away
        // sized by the card's own width, not the screen's: on the Fold open the card is a column beside the songs (4 Dec sweep: "PL A..." "Lat e...")
        if (newLook) androidx.compose.foundation.layout.BoxWithConstraints(Modifier.fillMaxWidth()) { val cardW = maxWidth
        Column(Modifier.fillMaxWidth().entranceRise(since, 0), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            val wide = cardW >= 520.dp
            // a very narrow card (the Fold open's side column): the cover big on top and the rest under it; the row wraps by itself
            val big = isList && FullPage.big(cfg.screenWidthDp.toFloat(), cfg.screenHeightDp.toFloat())   // a tablet (4a4)
            val side = when { big -> minOf(cardW - FullPage.PLAY_EDGE.dp, 240.dp, cap.dp); wide -> 180.dp; cardW < 255.dp -> minOf(cardW - FullPage.PLAY_EDGE.dp, 220.dp, if (cfg.screenWidthDp > cfg.screenHeightDp) cap.dp else 220.dp); cardW < 340.dp -> 84.dp; else -> 110.dp }
            val c = look.colours
            // Shuffle alone (Favourites) is a whole row across the card under the cover, not a slot in the name's column (owner, 4 Dec)
            val onlyShuffle = !isList && !(playlistId != null && djKey != null && app.player.djAvailable)
            @OptIn(androidx.compose.foundation.layout.ExperimentalLayoutApi::class)
            androidx.compose.foundation.layout.FlowRow(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(if (wide) 20.dp else 12.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                val mosaic = remember(tracks) { com.ipodemu.library.SearchLayout.listCovers(tracks) }   // as the upright page: two albums make four too (24 Dec, 4e9)
                val play = rememberPagePlay(tracks, title, djKey, rememberSnap(app.player, app.prefs))
                if (kind == "Liked songs" && tracks.isNotEmpty()) LikedFour(mosaic, art, Color(c.main), Color(DesignColour.readableOn(c.main)), play.on, play.press, Modifier.size(side))
                else PlayCover(title, Color(c.main), Color(DesignColour.readableOn(c.main)), play.on, play.press.takeIf { tracks.isNotEmpty() }, FullPage.disc(side.value)) {
                if (kind == "Liked songs") LikedHeart(Modifier.size(side).coverShadow(12.dp, 14.dp).clip(RoundedCornerShape(16.dp)))
                else if (mosaic.size == 4) Column(Modifier.size(side).coverShadow(12.dp, 14.dp).clip(RoundedCornerShape(16.dp)), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    for (r in 0..1) Row(Modifier.weight(1f), horizontalArrangement = Arrangement.spacedBy(2.dp)) {
                        for (k in 0..1) ArtImage(mosaic[r * 2 + k], Modifier.weight(1f).fillMaxHeight(), thumb = true, corner = 0.dp)
                    }
                } else ArtImage(art, Modifier.size(side).coverShadow(12.dp, 14.dp), corner = 16.dp)
                }
                // (on a phone on its side it stays beside the cover, however narrow: under it the buttons went half under the playing bar, 24 Dec)
                Column(Modifier.widthIn(min = if (DetailFit.lowSide(cfg.screenWidthDp.toFloat(), cfg.screenHeightDp.toFloat())) 90.dp else 150.dp).weight(1f), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    if (plain) {
                        SerifTitle(title, size = FullPage.heroTitleSp(title.length > SleeveText.LONG_TITLE, cfg.fontScale, cardW < 340.dp), maxLines = if (liked) 3 else 4)
                        KindFacts(kind, FullPage.statsLine(tracks.size, tracks.sumOf { it.durationMs }), size = 13f, upper = false, maxLines = 3, mono = false)
                    } else {
                    KitTxt(title, KitStyle.BODY, ipod = if (big) (if (title.length > 24) 24f else 32f) else if (title.length > 16 || cardW < 370.dp) 20f else 23f, weight = FontWeight.ExtraBold, maxLines = 2)
                    KindFacts(kind, "")
                    }
                }
            }
            // the page's three icons, under the cover and the name (beside a cover there is no room for three); Shuffle's drawing under the cover's edge
            if (plain && tracks.isNotEmpty()) { val (actions, more) = pageActions(if (liked) DetailKind.FAVORITES else if (playlistId != null) DetailKind.USER else DetailKind.FOLDER, title, tracks, nav, playlistId, djKey)
                PageIcons(title, kind, art, actions, more, nav, since, Modifier.offset(x = -((FullPage.ROUND - 22f) / 2).dp)) }
            // the quieter buttons across the whole card, each with its word under it (owner, 6 Dec: "…"); the Download one opens the download options
            if (tracks.isNotEmpty() && !onlyShuffle && !plain) {
                val toolBg = LocalScheme.current.onBg.copy(alpha = .12f); val toolFg = LocalScheme.current.onBg
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    PlTool("Shuffle") { IconMain(Glyph.SHUFFLE, "Shuffle", toolBg, toolFg, { app.player.play(tracks, tracks.indices.random(), true, title, djKey) }, it) }
                    // Favourites gets Share too (13 Dec plan D2, as the web)
                    if (isList || kind == "Liked songs") PlTool("Share") { IconMain(Glyph.SHARE, "Share", toolBg, toolFg, { shareSongs(app, if (isList) "playlist" else "songs", title, tracks) }, it) }
                    if (kind == "Playlist" && playlistId != null && !isTheirs(app, playlistId)) PlTool("Edit") { IconMain(Glyph.PENCIL, "Edit", toolBg, toolFg, { nav.push(Screen.EditPlaylist(playlistId)) }, it) }
                    // the download options behind ⋯ as "Keep on this phone" (13 Dec plan D2: one ⋯ menu, as the web's)
                    if (isList) PlTool("More") { IconMain(Glyph.MORE, "More", toolBg, toolFg, { nav.sheet = SheetSpec(title, "Playlist", listOfNotNull(
                        SheetItem("Keep on this phone", Glyph.DOWNLOADED) { nav.sheet = downloadOptions(app, nav, tracks, listId, title) },
                        if (app.ui.isAdmin) SheetItem("Downloads and storage", Glyph.GEAR) { nav.push(Screen.Downloads) } else null,   // admins only (0v)
                    )).also { s -> s.menu = true } }, it) }
                    if (playlistId != null && djKey != null && app.player.djAvailable) PlTool("DJ") { PlaylistDjChip(djKey, slot = it, accent = look.accent) }
                }
            }
            if (tracks.isNotEmpty() && onlyShuffle && !plain) IconMain(Glyph.SHUFFLE, "Shuffle", LocalScheme.current.onBg.copy(alpha = .12f), LocalScheme.current.onBg,
                { app.player.play(tracks, tracks.indices.random(), true, title, djKey) }, Modifier.fillMaxWidth().heightIn(min = 48.dp))
            if (plain) { } else if (tracks.isNotEmpty()) {
                val stats = remember(tracks) {
                    val ms = tracks.sumOf { it.durationMs }; val min = (ms / 60_000).toInt()
                    listOf("Songs" to "${tracks.size}", "Length" to (if (min >= 60) "${min / 60} h ${min % 60}" else "$min min"),
                        "Artists" to "${tracks.map { com.ipodemu.library.primaryArtist(it.artist) }.distinct().size}", "Hi-Res" to "${tracks.count { it.hiRes }}")
                }
                // four in a row when the card is wide enough for their words, else two by two (4 Dec sweep: "LENG..." on an S22 and the Fold's cover)
                val perRow = if (cardW >= 400.dp) 4 else 2
                Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    stats.chunked(perRow).forEach { rowStats -> Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        rowStats.forEach { (k, v) ->
                            Row(Modifier.weight(1f).clip(RoundedCornerShape(12.dp)).background(LocalScheme.current.onBg.copy(alpha = .08f)).padding(horizontal = 10.dp, vertical = 8.dp),
                                verticalAlignment = Alignment.CenterVertically) {
                                // the word above its number, so neither is cut however narrow (the Fold open's side column cut "LE... 45 min")
                                Column { KitTxt(k.uppercase(), KitStyle.SMALL, ipod = 10f, weight = FontWeight.Bold, color = LocalScheme.current.onBgDim, maxLines = 1); KitTxt(v, KitStyle.BODY, ipod = 15f, weight = FontWeight.ExtraBold, maxLines = 1) }
                            }
                        }
                    } }
                }
            } else if (facts.isNotEmpty()) MonoLabel(facts, maxLines = 2)
        } }
        // a small cover beside the name, so the first screen shows the songs and not mostly the cover (owner, 26 Nov)
        else Row(Modifier.entranceRise(since, 0), horizontalArrangement = Arrangement.spacedBy(16.dp), verticalAlignment = Alignment.CenterVertically) {
            ArtImage(art, Modifier.size(if (cfg.screenWidthDp >= 600) 160.dp else 104.dp).coverShadow(12.dp, 14.dp), corner = 14.dp)
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                SerifTitle(title, size = minOf(DetailFit.titleSp(title.length > SleeveText.LONG_TITLE, cfg.fontScale), if (title.length > 18) 24f else 30f), maxLines = 3)
                KindFacts(kind, facts, maxLines = 2)
            }
        }
        // Play is the list in order and Shuffle is shuffled, whatever the shuffle switch was (two buttons, two meanings)
        // icons only, with Share and Edit beside them (owner, 28 Nov: "…"), Play the widest; as the web's playlist page
        if (tracks.isNotEmpty() && !newLook) Row(Modifier.entranceRise(since, 4), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            val c = look.colours
            if (!newLook) IconMain(Glyph.PLAY, "Play", Color(c.main), Color(DesignColour.readableOn(c.main)), { app.player.play(tracks, 0, false, title, djKey) }, Modifier.weight(1.6f), iconSize = 30.dp)
            // (the new look: the web DJ pop-up's translucent squares; the old: the cover's tone)
            val toolBg = if (newLook) LocalScheme.current.onBg.copy(alpha = .12f) else Color(c.tone); val toolFg = if (newLook) LocalScheme.current.onBg else Color(c.toneFg)
            IconMain(Glyph.SHUFFLE, "Shuffle", toolBg, toolFg, { app.player.play(tracks, tracks.indices.random(), true, title, djKey) }, Modifier.weight(1f))
            if (isList) IconMain(Glyph.SHARE, "Share", toolBg, toolFg, { sharePlaylistOrLink(app, playlistId.takeIf { kind == "Playlist" }, title, tracks) }, Modifier.weight(1f))
            // its own page, so it is plain you are editing (owner, 26 Nov: "…")
            if (kind == "Playlist" && playlistId != null && !isTheirs(app, playlistId)) IconMain(Glyph.PENCIL, "Edit", toolBg, toolFg, { nav.push(Screen.EditPlaylist(playlistId)) }, Modifier.weight(1f))
            // Save offline and the DJ on the same row (owner, 2 Dec: the offline button sat alone on a row of its own)
            if (isList) KeepOfflineChip(tracks, nav, listId, title, slot = Modifier.weight(1f))
            if (playlistId != null && djKey != null && app.player.djAvailable) PlaylistDjChip(djKey, slot = Modifier.weight(1f), accent = look.accent)
        }
        // what is not obvious keeps its words, on this row (Keep offline, the DJ, More, Clear all)
        Row(Modifier.entranceRise(since, 5), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            // an album or a playlist can be kept on the phone as a whole; a playlist then also keeps itself up to date
            // no More: Rename, Remove duplicates and Delete are on the Edit page (owner, 26 Nov)
            // an empty playlist in the new look: the same quiet More as every other page, not a bar across the card (24 Dec, 4e9)
            if (playlistId != null && plain && tracks.isEmpty()) BoxButton(Glyph.MORE, "More", { nav.sheet = playlistMoreSheet(app, nav, title, playlistId, tracks, withShare = true) }, Modifier.offset(x = -((FullPage.ROUND - 22f) / 2).dp))
            else if (playlistId != null && !(kind == "Playlist" && tracks.isNotEmpty())) ToolSlot("More", Glyph.MORE, { nav.sheet = playlistMoreSheet(app, nav, title, playlistId, tracks, withShare = false) }, Modifier.weight(1f))
            // Favourites: Clear all, asked first, with Undo (other devices follow: each removal is recorded)
            // a quiet word, apart from the icons (owner, 30 Nov: Clear all looked like one of them); still asks first
            if (kind == "Liked songs" && !liked && tracks.isNotEmpty()) Box(Modifier.lively().heightIn(min = 44.dp).clip(RoundedCornerShape(8.dp)).clickable {
                nav.sheet = SheetSpec("Clear all liked songs?", "${com.ipodemu.library.offline.OfflineMath.songs(tracks.size)}. Every device you're signed in on follows.", listOf(
                    SheetItem("Clear all", Glyph.CLOSE) {
                        val was = app.userData.clearFavorites()
                        app.ui.say("Cleared ${was.size} liked songs", "Undo") { app.userData.restoreFavorites(was) }
                    },
                    SheetItem("Keep them", Glyph.CHECK) { },
                ))
            }.semantics { contentDescription = "Clear all liked songs" }.padding(horizontal = 8.dp), contentAlignment = Alignment.Center) {
                KitTxt("Clear all", KitStyle.SMALL, ipod = 13f, color = LocalScheme.current.onBgDim)
            }
        }
        // "Download new songs added" is on the Edit page, with the playlist's other settings
        if (isList && !plain && tracks.isNotEmpty() && playlistId == null) KeepNewSongsSwitch(tracks, listId)
    }
}

/**
 * The AI DJ on this playlist, kept on the server for the account (the web and Windows follow): On (even with the DJ off), Off (quiet here for good,
 * a bedtime list), or Auto (no entry: the DJ's own settings decide). Taps go round Auto, On, Off. [key]: the Jellyfin playlist id, else the app's own.
 */
@Composable
internal fun PlaylistDjChip(key: String, slot: Modifier? = null, accent: Color = LocalScheme.current.accent) {
    val dj = rememberPlaylistDj(key)
    // [slot]: one of a playlist hero's equal slots (PlaylistLookUi.kt), lit in the cover's colour once this playlist has its own On or Off
    if (slot != null) { ToolSlot(dj.label, Glyph.DJ, { dj.tap() }, slot, on = dj.on != null, accent = accent); return }
    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        DesignChip(dj.label, dj.on != null, { dj.tap() }, icon = Glyph.DJ)
    }
}

private class PlaylistDj(val on: Boolean?, val label: String, val tap: () -> Unit)

/** The DJ's switch for one playlist: Auto, On, Off, one step a tap. An empty [key]: none, nothing is asked. */
@Composable
private fun rememberPlaylistDj(key: String): PlaylistDj {
    val app = LocalApp.current
    val scope = androidx.compose.runtime.rememberCoroutineScope()
    val web = remember { com.ipodemu.library.FlacieWebClient(app.prefs) }
    var on by remember(key) { mutableStateOf(app.player.djSettings.playlists[key]) }
    var busy by remember { mutableStateOf(false) }
    // what the server has now (changed on the web, say), not only what this phone saw last
    LaunchedEffect(key) {
        if (key.isEmpty()) return@LaunchedEffect
        val s = try { kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO) { web.djSettings() } } catch (_: Exception) { null } ?: return@LaunchedEffect
        app.player.djSettingsFetched(s); if (!busy) on = s.playlists[key]
    }
    val tap: () -> Unit = {
        if (!busy) {
            val was = on; val next = when (was) { null -> true; true -> false; false -> null }
            on = next; busy = true
            scope.launch {
                try {
                    val s = kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO) { web.setDjPlaylist(key, next) }
                    app.player.djSettingsChanged(s); on = s.playlists[key]
                    app.ui.say(when (on) { true -> "The DJ talks on this playlist"; false -> "The DJ stays quiet on this playlist"; null -> "This playlist follows your DJ settings" })
                } catch (_: Exception) { on = was; app.ui.say("Couldn't reach FLACie Web", warn = true) } finally { busy = false }
            }
        }
    }
    val label = "DJ: " + when (on) { true -> "On"; false -> "Off"; null -> "Auto" }
    return PlaylistDj(on, label, tap)
}

// ---- search -------------------------------------------------------------------------------------------------------

private class Results(val songs: List<Track>, val albums: List<Group>)

/** A tapped song with no stream to play now: what is happening instead, said at once (the download's failure, or that it is being got). */
internal fun sayNoStream(app: App, title: String, st: DownloadStatus?) {
    if (st?.stage == DownloadStage.FAILED) app.ui.say(st.message.ifBlank { "“$title” wouldn't play. Try another." }, warn = true)
    else app.ui.say("Getting “$title”: it plays as soon as it's found")
}

@Composable
private fun LinkResult(url: String, nav: PlayerNav, snap: PlayerSnap) {
    val app = LocalApp.current
    val sc = LocalScheme.current
    // (an album scrolled away over its results and back again is not read again)
    var answer by remember(url) { mutableStateOf<com.ipodemu.library.LinkAnswers.Answer?>(app.ui.linkedList?.takeIf { it.first == url }?.second) }
    var reading by remember(url) { mutableStateOf(answer == null) }
    // no answer at all is not a link that can't be read: said apart, and asked again once the line is back (1d2, 25 Dec)
    var unreached by remember(url) { mutableStateOf(false) }
    val online = rememberOnline()
    LaunchedEffect(url, online) {
        if (answer != null) return@LaunchedEffect
        reading = true; unreached = false
        // an address no music service owns is not sent anywhere: it is answered "couldn't read" at once
        if (!com.ipodemu.library.LinkAnswers.knownService(url) && com.ipodemu.library.LinkAnswers.shareId(url, app.prefs.flacieWebUrl) == null) { reading = false; return@LaunchedEffect }
        // the address may still be coming in: each letter is another address and starts this again
        if (!com.ipodemu.library.LinkAnswers.stoodStill(url, { app.ui.searchQuery })) return@LaunchedEffect
        answer = try { kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO) { com.ipodemu.library.FlacieWebClient(app.prefs).readLink(url) } } catch (e: kotlinx.coroutines.CancellationException) { throw e } catch (_: Exception) { unreached = true; null }
        reading = false
    }
    fun playSong(artist: String, title: String, album: String, ms: Long, art: String?) {
        app.library.findSong(title, artist)?.let { app.player.play(listOf(it), 0, null); return }
        app.library.downloadAndStream(artist, title, album, ms, art) { app.player.play(listOf(it), 0, null) }
    }
    Column(Modifier.fillMaxWidth().padding(vertical = 4.dp)) {
        when (val a = answer) {
            // a normal search for that song, by its name and artist and then its name, as the web (owner, 13 Dec: "…"; 4l2): the song itself comes first with
            // its cover, the library's copy when there is one; an upload is played as it is (SearchScreen's linked)
            is com.ipodemu.library.LinkAnswers.Song -> LaunchedEffect(a) { if (com.ipodemu.library.LinkAnswers.stillHolds(app.ui.searchQuery, url)) { app.ui.linkedSong = a; app.ui.searchQuery = com.ipodemu.library.LinkAnswers.searchFor(a) } }
            is com.ipodemu.library.LinkAnswers.ListOf -> if (com.ipodemu.library.LinkAnswers.shareId(url, app.prefs.flacieWebUrl) != null) LaunchedEffect(a) {
                // a FLACie share link opens as a page of its own, as on the web (4l7)
                if (!com.ipodemu.library.LinkAnswers.stillHolds(app.ui.searchQuery, url)) return@LaunchedEffect
                app.ui.linkedList = url to a; app.ui.searchQuery = ""; nav.push(Screen.Shared(url, a.name))
            } else {
                LaunchedEffect(a) { app.ui.linkedList = url to a }
                Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    Column(Modifier.weight(1f)) {
                        KitTxt(a.name, KitStyle.BODY, ipod = 18f, weight = FontWeight.Bold, maxLines = 3)
                        KitTxt("${a.count} ${if (a.count == 1) "song" else "songs"}", KitStyle.SMALL, ipod = 13f, color = sc.onBgDim)
                    }
                    GlossPill("Play", {
                        val mine = a.tracks.mapNotNull { (ar, ti, _) -> app.library.findSong(ti, ar) }
                        if (mine.isNotEmpty()) app.player.play(mine, 0, null) else a.tracks.firstOrNull()?.let { (ar, ti, al) -> playSong(ar, ti, al, 0, null) }
                    }, height = 36.dp)
                    GlossPill("Import", { pendingImportLink = url; nav.push(Screen.Import) }, height = 36.dp)
                }
                // the songs the library has as its own rows, with their covers (queue item 3, as the web); the rest as catalog rows
                // with results under it (4l2) its first songs, the rest a step at a time as every list
                val rows = a.tracks.take(100)
                var opened by androidx.compose.runtime.saveable.rememberSaveable(url) { mutableStateOf(if (a.search.isEmpty()) rows.size else com.ipodemu.library.ListSteps.first(rows.size)) }
                for ((ar, ti, al) in rows.take(opened)) {
                    val own = app.library.findSong(ti, ar)
                    if (own != null) TrackRow(own, nav, snap, onPlay = { app.player.play(listOf(own), 0, null, from = "search") }, kind = "Song", owned = true)
                    else WebRow(ti, "Song · $ar", null, null, null, onPlay = { playSong(ar, ti, al, 0, null) }, onDownload = { playSong(ar, ti, al, 0, null) })
                }
                com.ipodemu.library.ListSteps.label(opened, rows.size)?.let { w ->
                    ShowMoreRow(0, label = if (w.startsWith("Show all") && a.count > rows.size) "Show even more" else w) { opened = com.ipodemu.library.ListSteps.next(opened, rows.size).first }
                }
            }
            // an artist page, as the web's (parity list 1j): their page when they are in the library, else a search for the name (the catalog's artist results)
            is com.ipodemu.library.LinkAnswers.Artist -> LaunchedEffect(a.name) {
                if (!com.ipodemu.library.LinkAnswers.stillHolds(app.ui.searchQuery, url)) return@LaunchedEffect
                val key = com.ipodemu.library.primaryArtist(a.name).lowercase()
                val mine = app.library.artists().firstOrNull { com.ipodemu.library.primaryArtist(it.name).lowercase() == key }
                if (mine != null) { app.ui.searchQuery = ""; nav.push(Screen.Detail(DetailKind.ARTIST, mine.name)) } else app.ui.searchQuery = a.name
            }
            is com.ipodemu.library.LinkAnswers.Profile -> for ((name, link, n) in a.lists) {
                Row(Modifier.lively().fillMaxWidth().heightIn(min = 52.dp).clickable { app.ui.searchQuery = link }.padding(horizontal = 16.dp, vertical = 6.dp),
                    verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    Column(Modifier.weight(1f)) {
                        KitTxt(name, KitStyle.BODY, ipod = 17f, weight = FontWeight.Bold, maxLines = 3)
                        KitTxt("$n ${if (n == 1) "song" else "songs"}", KitStyle.SMALL, ipod = 13f, color = sc.onBgDim)
                    }
                    GlossPill("Import", { pendingImportLink = link; nav.push(Screen.Import) }, height = 36.dp)
                }
            }
            null -> if (reading) Box(Modifier.fillMaxWidth().padding(24.dp), contentAlignment = Alignment.Center) { TinySpin(Modifier.size(22.dp).semantics { contentDescription = "Reading the link" }, sc.accent) }
                else KitTxt(if (unreached) "Can't reach FLACie Web to read that link. " + (if (online) "Try again in a moment." else "It's read as soon as you're back online.")
                    else "FLACie couldn't read that link. Try the song's name instead.", KitStyle.SMALL, ipod = 14f, color = sc.onBgDim, modifier = Modifier.padding(16.dp))
        }
    }
}

/** The catalogue covers a search has shown, by recording: a row of one of those songs keeps it. Null outside a search. */
private val LocalCoversSeen = androidx.compose.runtime.staticCompositionLocalOf<Map<String, String>?> { null }

@Composable
private fun SearchScreen(nav: PlayerNav, snap: PlayerSnap, embedded: Boolean = false) {
    val appR = LocalApp.current
    // remembered once the person stops typing for a moment
    // the results sift as the letters change (pick 4A)
    androidx.compose.runtime.SideEffect { Sift.query(appR.ui.searchQuery) }
    LaunchedEffect(appR.ui.searchQuery) { val q = appR.ui.searchQuery.trim(); if (q.length >= 2) { delay(2500); appR.prefs.recentSearches = RecentSearches.add(appR.prefs.recentSearches, q); appR.account.schedulePush() } }
    val app = LocalApp.current
    val libRev = rememberLibRev(app.library)
    // the focused text field used to swallow the first Back press; leave the screen straight away
    BackHandler(enabled = !embedded && !app.ui.pickerOpen && nav.sheet == null && nav.nameDialog == null && nav.stack.size > 1) { nav.pop() }
    val sc = LocalScheme.current
    var query by app.ui::searchQuery
    var results by remember { mutableStateOf(Results(emptyList(), emptyList())) }
    var web by remember { mutableStateOf(WebResults(emptyList(), emptyList())) }
    var webLoading by remember { mutableStateOf(false) }
    // "Playlists for you": the ready-made lists matching the query (owner, 2 Nov)
    var made by remember { mutableStateOf<List<com.ipodemu.library.MadeLists.Summary>>(emptyList()) }
    val fr = remember { FocusRequester() }
    val searchFocus = androidx.compose.ui.platform.LocalFocusManager.current
    // no auto-focus: it popped the keyboard, whose first Back press hid it instead of leaving the screen (and trapped controller focus in the field)
    // Keyed on the library too, so a download landing updates the results without retyping (its progress ticks don't: rememberLibData)
    val libData = rememberLibData(app.library, libRev)
    // a web address is a link, never words: nothing is searched for it (queue item 3: the URL searched as text showed junk rows)
    // An album's or a playlist's link is searched by its name once that is read, a song's by its name and artist ([words]) and then by its name alone ([also], 4l2)
    val linkUrl = com.ipodemu.library.LinkAnswers.linkIn(query)
    val listName = app.ui.linkedList?.takeIf { it.first == linkUrl }?.second?.search?.takeIf { it.isNotEmpty() }
    val isLink = linkUrl != null && listName == null
    val words = listName ?: query.trim()
    val link = app.ui.linkedSong?.takeIf { linkUrl == null && com.ipodemu.library.LinkAnswers.searchFor(it) == words }
    val also = link?.let { com.ipodemu.library.LinkAnswers.titleOf(it) }?.takeIf { it != words }.orEmpty()
    // what a person would have typed: the lists, the stations and the suggestions go by it
    val typed = also.ifEmpty { words }
    LaunchedEffect(words, also, isLink, libData) {
        val q = words
        if (q.isEmpty() || isLink) { results = Results(emptyList(), emptyList()); return@LaunchedEffect }
        delay(140)
        results = withContext(Dispatchers.Default) {
            val lib = app.library
            // every word of the query, in any order, anywhere in title + artist + album ("intro xx" finds "The xx - Intro")
            // punctuation-blind: "scream and shout will i am" finds "Scream & Shout" by will.i.am
            // ranked by word: exact > start > inside, title > artist > album, and a typo or two only when little else matches
            val docs = com.ipodemu.library.searchDocs(lib)
            val layout = com.ipodemu.library.SearchLayout
            fun songs(w: String) = com.ipodemu.library.SearchRank.rank(lib.songs(), { docs.song(it) }, w, 150, boost = searchBoost(app))
            fun albums(w: String) = com.ipodemu.library.SearchRank.rank(lib.albums(), { docs.album(it) }, w, 30)
            Results(
                // a song's mixes and versions as one row, the plain one (owner, 13 Nov)
                com.ipodemu.library.AutoplaySpread.oneVersion(layout.once(songs(q), songs(also)) { it.path }),
                layout.once(albums(q), albums(also)) { it.tracks.first().albumKey },
            )
        }
        // the covers of the first results are asked for at once, as rows on screen are, before the rows are drawn
        val art = app.library.art
        (results.songs.take(10).map { it.artKey } + results.albums.take(6).map { it.artKey }).filterNotNull().distinct()
            .forEach { art.prefetch(it, priority = com.ipodemu.library.Priority.VISIBLE) }
    }
    // Songs and albums that aren't owned yet, most popular first (iTunes ranks by popularity, so a hit song comes before
    // anyone else's track with the same name). Debounced longer than the local filter: these are network calls.
    LaunchedEffect(words, also, isLink) {
        val q = words
        // guests have no servers or downloads, so the online catalog has nothing to offer them
        if (q.isEmpty() || app.ui.guest || isLink) { web = WebResults(emptyList(), emptyList()); webLoading = false; return@LaunchedEffect }
        // 250 ms of no typing before asking (was 450: owner, 10 Dec, "…"); the web asks on every keystroke
        delay(250)
        webLoading = true
        // one row a song, its versions under it (owner, 6 Nov: "…")
        val tq = android.os.SystemClock.elapsedRealtime()
        val groups = withContext(Dispatchers.IO) {
            val second = if (also.isEmpty()) null else async { WebCatalog.songGroups(also) }
            com.ipodemu.library.SearchLayout.once(WebCatalog.songGroups(q), second?.await().orEmpty()) { com.ipodemu.library.SearchLayout.copyKey(it.first.title, it.first.artist) }
        }
        android.util.Log.i("FLACieSearch", "catalogue songs for \"$q\": ${groups.size} in ${android.os.SystemClock.elapsedRealtime() - tq} ms (after 250 ms typing pause)")
        val songs = groups.map { it.first }
        val versions = groups.associate { versionKey(it.first) to it.second }
        // their covers start now, before the rows are drawn (owner, 6 Nov: covers came slowly in search)
        RemoteArt.prefetch(app, songs.take(12).mapNotNull { it.artUrl })
        web = WebResults(songs, emptyList(), versions)
        val ta = android.os.SystemClock.elapsedRealtime()
        val albums = withContext(Dispatchers.IO) { com.ipodemu.library.SearchLayout.once(WebCatalog.albumsWithTop(q, songs.firstOrNull()), if (also.isEmpty()) emptyList() else WebCatalog.albums(also)) { it.id } }
        android.util.Log.i("FLACieSearch", "catalogue albums: ${albums.size} in ${android.os.SystemClock.elapsedRealtime() - ta} ms")
        RemoteArt.prefetch(app, albums.take(8).mapNotNull { it.artUrl })
        web = WebResults(songs, albums, versions)
        webLoading = false
    }
    LaunchedEffect(words, also, isLink) {
        val q = words
        if (app.ui.guest || isLink || !com.ipodemu.library.MadeLists.worthAsking(typed)) { made = emptyList(); return@LaunchedEffect }
        val web = com.ipodemu.library.FlacieWebClient(app.prefs)
        if (!web.available) { made = emptyList(); return@LaunchedEffect }
        // the lists saved on FLACie Web first, at once (owner, 9 Nov: not after the online look-up), then the full answer once typing settles
        delay(150)
        val saved = withContext(Dispatchers.IO) { try { web.madeSearch(typed, quick = true) } catch (e: Exception) { emptyList() } }
        if (saved.isNotEmpty()) { made = saved; RemoteArt.prefetch(app, saved.mapNotNull { it.picture }) }
        delay(350)
        val full = withContext(Dispatchers.IO) { try { web.madeSearch(typed) } catch (e: Exception) { android.util.Log.w("FLACie", "made search failed: ${e.message}"); null } }
        if (full != null) made = full
        RemoteArt.prefetch(app, made.mapNotNull { it.picture })
    }
    // SoundCloud's remixes, flips and edits (owner, 6 Dec): under the song for a normal search, leading when the search names a version
    var remixes by remember { mutableStateOf<com.ipodemu.library.FlacieWebClient.Remixes?>(null) }
    val scope2 = androidx.compose.runtime.rememberCoroutineScope()
    LaunchedEffect(words, also, isLink) {
        val q = words
        remixes = null
        if (q.length < 2 || app.ui.guest || isLink) return@LaunchedEffect
        val web = com.ipodemu.library.FlacieWebClient(app.prefs)
        if (!web.available) return@LaunchedEffect
        delay(550)
        val got = withContext(Dispatchers.IO) { try { web.remixes(q) } catch (e: Exception) { null } }
        if (got != null) { remixes = got; RemoteArt.prefetch(app, got.list.take(8).mapNotNull { it.artUrl }) }
    }
    // the next page of SoundCloud's matches when the list nears its end (a real music service's endless results; owner, 10 Dec)
    var remixLoading by remember { mutableStateOf(false) }
    val moreRemixes: () -> Unit = more@{
        val cur = remixes ?: return@more
        if (remixLoading || !cur.more || cur.next > 2000) return@more
        val q = words
        remixLoading = true
        scope2.launch {
            val web = com.ipodemu.library.FlacieWebClient(app.prefs)
            val page = withContext(Dispatchers.IO) { try { web.remixes(q, cur.next) } catch (e: Exception) { null } }
            if (remixes === cur) {
                val seen = cur.list.map { it.url }.toHashSet()
                remixes = if (page == null) com.ipodemu.library.FlacieWebClient.Remixes(cur.asked, cur.list, false, cur.next)
                    else com.ipodemu.library.FlacieWebClient.Remixes(cur.asked, cur.list + page.list.filter { seen.add(it.url) }, page.list.isNotEmpty(), cur.next + 30)
            }
            remixLoading = false
        }
    }
    Column(Modifier.fillMaxSize().imePadding()) {
        // the big title goes while typing, so more results fit above the keyboard
        val imeUp = androidx.compose.foundation.layout.WindowInsets.ime.getBottom(androidx.compose.ui.platform.LocalDensity.current) > 0
        // a short screen (the 360 dp RG Rotate) drops the big title when Search is a tab of its own, so the field and the results get the room
        val shortNoTitle = androidx.compose.ui.platform.LocalConfiguration.current.screenHeightDp < 500 && nav.stack.size <= 1
        // the big title only while nothing is typed: results get the room (owner, 29 Nov: "…")
        val titleShown = !embedded && !shortNoTitle && !imeUp && query.isBlank()
        if (embedded) { /* Home's own box is above */ }
        else if (shortNoTitle) Spacer(Modifier.height(4.dp))
        else if (titleShown) TopBar("Search your music", nav, showBack = true)
        else Spacer(Modifier.windowInsetsTopHeight(androidx.compose.foundation.layout.WindowInsets.statusBars))
        // the kit search field (ONE APP 1b): a rounded pill, r24, 48 tall, surface fill, the mic inside; the web's field is the same
        // with nothing typed it is the big bar (owner, 30 Nov: "…"),
        // as the web's Search; once typing, the usual size so results get the room
        val big = query.isBlank()
        // the title row (with the song's chip) goes while typing or with results: the chip then sits beside the box, sharing the row, never on top of it
        // (owner, 8 Dec: "…")
        if (!embedded) HeaderWithChip(Modifier.padding(16.dp), title = false, chip = !titleShown) { SearchPill(query, { query = it }, "Songs, albums, artists", Modifier, shape = RoundedCornerShape(if (big) 28.dp else 24.dp), background = Kit.surface2, borderColor = Kit.glassRim,
            height = if (big) 60.dp else 48.dp, textSize = if (big) 19f else 16f, onSubmit = { searchFocus.clearFocus() }, trailing = {
                if (query.isNotEmpty()) IconAction(Glyph.CLOSE, "Clear search", { query = "" }, tint = sc.onBgDim, size = 44.dp, iconScale = 0.45f)
                // speak to search; a request to the DJ ("play my pop playlist") is carried out instead
                else Row(verticalAlignment = Alignment.CenterVertically) {
                    // What's this song? beside the mic (owner, 6 Dec; the web's search box has the same)
                    RecogniseButton(tint = sc.onBg)
                    DjMicButton(size = 38.dp, tint = sc.onBg, glass = Color.Transparent, onSearch = { query = it }, touch = 46.dp)
                }
            }) }
        val online = rememberOnline()
        if (!online) OfflineChip(Modifier.padding(start = 16.dp, end = 16.dp, bottom = 8.dp), "Offline: searching only the music on this device")
        val r = results
        val q = words
        // the song a pasted link named, while its own search stands here and the library hasn't got it (1d2): first and big, at once, also when the catalogue doesn't know it
        val linkOwned = remember(link, libRev) { link?.let { app.library.findSong(it.title, it.artist) } }
        val linked = link?.takeIf { linkOwned == null }
        /** The linked upload itself when [s] is it: that very one plays, not the catalogue's song of the same name. */
        fun uploadOf(s: WebCatalog.Song) = linked?.takeIf { it.exact && com.ipodemu.library.SearchLayout.copyKey(it.title, it.artist) == com.ipodemu.library.SearchLayout.copyKey(s.title, s.artist) }
        fun playUpload(u: com.ipodemu.library.LinkAnswers.Song) = app.library.linkAndStream(u.url, u.artist, u.title, u.durationMs, { app.player.play(listOf(it), 0, null) }, { ok -> if (!ok) app.ui.say("That one wouldn't play. Try another.", warn = true) })
        val w = remember(web, q, libRev, linked) {
            val coming = app.library.songsComing()
            if (coming.isEmpty() && linked == null) web
            else WebResults(com.ipodemu.library.SearchLayout.linkFirst(linked, com.ipodemu.library.SearchLayout.onTheirWay(typed, coming, web.songs)), web.albums, web.versions)
        }
        // owned copies of web hits: a song you have plays instead of offering a download
        // a copy per library change, so rows recompose as download progress arrives
        val dl = remember(libRev) { HashMap(app.library.downloads) }
        val names = remember(libData) { com.ipodemu.library.PlaylistHits.Names() }
        var owned by remember { mutableStateOf(SearchOwned()) }
        LaunchedEffect(libData) {
            // needed from the first letter on, so not in the frames the page opens in (4l1)
            if (query.isBlank()) delay(300)
            val songs = app.library.songs(); val albums = app.library.albums(); val artists = app.library.artists(); val paths = app.library.byPath()
            val inLists = shownPlaylists(app).flatMap { it.paths }
            owned = withContext(Dispatchers.Default) {
                // made ready here, not at the first letter: the artists' words and the texts of the playlists' songs
                for (a in artists) a.nameWords
                for (p in inLists) paths[p]?.let { names.hay(it.title); names.hay(it.artist) }
                SearchOwned(songs.associateBy { it.matchKey }, albums.associateBy { ownedAlbumKey(it.tracks.firstOrNull()?.artist.orEmpty(), it.name) },
                    songs.groupBy { it.songKey }.filterValues { it.size > 1 }, com.ipodemu.library.ListFilters.of(songs))
            }
        }
        val ownedSongs = owned.songs
        val ownedAlbums = owned.albums
        val nothingAtAll = made.isEmpty() && r.songs.isEmpty() && r.albums.isEmpty() && w.songs.isEmpty() && w.albums.isEmpty() && !webLoading && link == null
        // Ranked simply: an exact title match beats a prefix match beats a loose contains/artist-only match.
        fun songScore(t: Track) = when {
            t.title.equals(q, true) -> 0
            t.title.startsWith(q, true) -> 1
            t.title.contains(q, true) -> 2
            t.artist.equals(q, true) -> 3
            else -> 4
        }
        val rankedSongs = remember(r.songs, q, linkOwned) { if (link != null) (listOfNotNull(linkOwned) + r.songs).distinctBy { it.path } else r.songs.sortedBy { songScore(it) } }
        // each song's other mixes and versions in the library (search shows one row per song: AutoplaySpread.oneVersion)
        val versionsOf = owned.versions
        val libBest = rankedSongs.firstOrNull()
        // the catalog's song named exactly what was typed beats the library's partial match (owner, 1 Dec, "luxury"); not one the library has
        val boost = remember(libRev) { searchBoost(app) }
        val catTopIdx = remember(q, w.songs, libBest, ownedSongs, linked, linkOwned) {
            if (linked != null) return@remember 0
            if (linkOwned != null) return@remember null
            val own = libBest != null && (boost(libBest) > 0 || (app.userData.plays[libBest.path] ?: 0) > 0)
            com.ipodemu.library.SearchLayout.catalogTop(q, libBest?.title, w.songs.map { it.title }, libraryBestIsOwn = own, catalogArtists = w.songs.map { it.artist }, libraryArtist = libBest?.artist)
                ?.takeIf { ownedSongs[com.ipodemu.library.matchKey(w.songs[it].title, w.songs[it].artist)] == null }
        }
        val catTop = catTopIdx?.let { w.songs[it] }
        val topSong = if (catTop != null) null else libBest
        // F6.3: a search naming an artist is laid out like their page (Top result with their top 5 songs, then Popular, Albums, Singles & EPs, Playlists, similar names)
        val artistTop = remember(q, libData) { if (q.length < 2) null else com.ipodemu.library.SearchRankTop.artist(app.library.artists(), q, app.userData.plays) }
        val artistPage = remember(artistTop, libData) { artistTop?.let { com.ipodemu.library.ArtistPage.of(it, app.library.albums(), app.userData.plays) } }
        val similarArtists = remember(artistTop, libData) { if (artistTop == null) emptyList() else SearchArtists.similar(app.library.artists(), q, artistTop) }
        // "Lists with <artist> in": lists the server has already read that hold the artist's songs
        var featuring by remember(artistTop?.name) { mutableStateOf<List<com.ipodemu.library.MadeLists.Summary>>(emptyList()) }
        LaunchedEffect(artistTop?.name) {
            val name = artistTop?.name ?: return@LaunchedEffect
            if (app.ui.guest) return@LaunchedEffect
            delay(500)
            val c = com.ipodemu.library.FlacieWebClient(app.prefs)
            if (c.available) featuring = withContext(Dispatchers.IO) { try { c.featuring(name) } catch (e: Exception) { emptyList() } }
        }
        val restSongs = if (topSong != null) rankedSongs.drop(1) else rankedSongs
        val byPath = remember(libData) { app.library.byPath() }
        val ownLists = remember(q, libData, app.userData.rev) {
            com.ipodemu.library.PlaylistHits.find(shownPlaylists(app), { it.name }, { pl -> pl.paths.mapNotNull { byPath[it] }.map { com.ipodemu.library.PlaylistHits.Song(it.title, it.artist) } }, typed, names = names)
        }
        // the songs open a step at a time, as every list (owner, 14 Dec, 1f5: "…"); 0 = the first few
        var songsShown by remember(q) { mutableStateOf(0) }
        var albumsExpanded by remember(q) { mutableStateOf(false) }
        var only by remember(q) { mutableStateOf("") }
        // stations named like the search: saved and most played first, then live ones in this phone's country
        var stationHits by remember(q) { mutableStateOf<List<com.ipodemu.library.LiveRadio.Station>>(emptyList()) }
        LaunchedEffect(q) {
            if (typed.length < 2 || app.ui.guest || isLink) return@LaunchedEffect
            delay(400)
            val needle = typed.trim()
            val mine = (SavedStations.list + FrequentStations.list).filter { it.name.contains(needle, ignoreCase = true) }
            val c = com.ipodemu.library.FlacieWebClient(app.prefs)
            val home = java.util.Locale.getDefault().country.uppercase()
            val near = if (c.available && home.isNotEmpty()) withContext(Dispatchers.IO) { try { c.radioLive(home, "", needle) } catch (_: Exception) { emptyList() } }
                .filter { it.countryCode.equals(home, ignoreCase = true) } else emptyList()
            stationHits = (mine + near).distinctBy { it.id }.take(12)
            com.ipodemu.library.LiveRadio.remember(stationHits)
        }
        // the Playlists chip's lists (null while asking) and its genre and decade
        var listGenre by remember { mutableStateOf("") }
        var listDecade by remember { mutableStateOf("") }
        val listFilters = owned.filters ?: com.ipodemu.library.ListFilters(emptyList(), emptyList())
        var allLists by remember(q) { mutableStateOf<List<com.ipodemu.library.MadeLists.Summary>?>(null) }
        val webLists = !app.ui.guest && remember { com.ipodemu.library.FlacieWebClient(app.prefs) }.available
        LaunchedEffect(q, only, listGenre, listDecade) {
            if (only != "playlists" || !com.ipodemu.library.MadeLists.worthAsking(typed)) return@LaunchedEffect
            allLists = null
            delay(250)
            allLists = withContext(Dispatchers.IO) {
                try { com.ipodemu.library.FlacieWebClient(app.prefs).madeSearch(typed, "playlists", listGenre, listDecade) } catch (e: Exception) { android.util.Log.w("FLACie", "playlists filter failed: ${e.message}"); emptyList() }
            }
        }
        // the row keeps its scroll offset by item key; when a new result list arrives (or a download reshuffles it) it could stay scrolled
        // a few pixels, clipping the first card, so it snaps back to the start whenever the first album changes
        val albumRowState = rememberSideListState()
        androidx.compose.runtime.LaunchedEffect(q, w.albums.firstOrNull()?.id) { albumRowState.scrollToItem(0) }
        // Select: tick songs (a long press on one starts it, or the Select button) and Download them all at once. A song in the library is kept on the phone;
        // a catalogue result that is not in the library yet is asked for. Ids: "L" + path for a library song, "W" + artist and title for a catalogue one.
        var picks by remember { mutableStateOf<PickSet?>(null) }
        androidx.activity.compose.BackHandler(enabled = picks != null) { picks = null }
        val libSongs = if ((only == "songs" || picks != null) && topSong != null) listOf(topSong) + restSongs else restSongs
        fun webId(s: WebCatalog.Song) = ownedSongs[com.ipodemu.library.matchKey(s.title, s.artist)]?.let { "L" + it.path } ?: ("W" + s.artist + "|" + s.title)
        val tracksById = remember(libSongs, w.songs, ownedSongs) { HashMap<String, Track>().also { m -> libSongs.forEach { m["L" + it.path] = it }; w.songs.forEach { s -> ownedSongs[com.ipodemu.library.matchKey(s.title, s.artist)]?.let { m["L" + it.path] = it } } } }
        val webById = remember(w.songs) { w.songs.associateBy { "W" + it.artist + "|" + it.title } }
        // tap-to-ear ahead (cold tap, 9 Dec): every song you don't have gets its link found while its row is on screen (three at a time, the
        // newest first) and on a finger going down on its Download; nothing plays until the tap. The web does the same (StreamAhead.cs).
        LaunchedEffect(w.songs, ownedSongs) {
            app.library.streamRows("catalog", w.songs.filter { ownedSongs[com.ipodemu.library.matchKey(it.title, it.artist)] == null }.map { com.ipodemu.library.Library.StreamRow(it.artist, it.title, it.durationMs) })
        }
        androidx.compose.runtime.DisposableEffect(Unit) { onDispose { app.library.streamStop() } }
        val allIds = remember(libSongs, w.songs, ownedSongs) { (w.songs.map { webId(it) } + libSongs.map { "L" + it.path }).distinct() }
        // one catalog song under "More music to download": open its page, Download, or Play once it is in the library; its menu has Hi-Res and Find on YouTube
        // a song shown with the catalogue's cover keeps that cover for as long as this search is up, also once it is filed into the library (owner, 11 Dec, queue 2)
        val coversSeen = remember(q) { HashMap<String, String>() }
        val webSongRow: @Composable (WebCatalog.Song) -> Unit = { s ->
            val owned = ownedSongs[com.ipodemu.library.matchKey(s.title, s.artist)]
            val status = dl[app.library.songKey(s.artist, s.title)]
            val more = w.versions[versionKey(s)].orEmpty()
            s.artUrl?.let { coversSeen.putIfAbsent(com.ipodemu.library.MixedResults.recordingKey(s.title, s.artist), it) }
            // identical copies are folded silently (no "+N versions": owner, 11 Dec ~23:10)
            WebRow(s.title, "Song · ${s.artist}" + (if (s.album.isNotBlank()) " · ${s.album}" else ""), s.artUrl, owned, status,
                onOpen = { searchFocus.clearFocus(); nav.push(Screen.CatalogSong(s, more)) },
                onPlay = { searchFocus.clearFocus(); owned?.let { if (snap.track?.path == it.path) { if (!snap.playing) app.player.toggle(); nav.coverFrom = null; nav.nowPlaying = true } else { app.player.play(listOf(it), 0, null, from = "search") } } },
                // said at once: on a weak signal the row's status can take a while to change, and the tap looked like it did nothing (owner, 1 Nov)
                onDownload = { searchFocus.clearFocus(); uploadOf(s)?.let { playUpload(it) } ?: app.library.downloadAndStream(s.artist, s.title, s.album, s.durationMs, s.artUrl, noStream = { st -> sayNoStream(app, s.title, st) }) { app.player.play(listOf(it), 0, null) } },
                onPress = { app.library.streamDown(com.ipodemu.library.aheadKey(s.artist, s.title)) },
                picked = picks?.contains(webId(s)), onPick = { picks = (picks ?: PickSet()).toggle(webId(s)) },
                // the three-line menu: Download, Hi-Res (administrators, per song, after a confirmation: the files are several times the size), Find on YouTube
                onHiRes = { catalogSongSheet(app, nav, s.artist, s.title, s.album, s.durationMs) },
                hearted = app.userData.favState(catalogStubKey(s.title, s.artist)).value || (owned != null && app.userData.isFavorite(owned)),
                onHeart = { heartCatalog(app, s.artist, s.title, s.album, s.durationMs) },
                onAdd = { addCatalogTo(app, nav, s.artist, s.title, s.album, s.durationMs) })
        }
        if (query.isBlank()) SearchIdle(nav)
        // a link has its own answer below, never the "nothing matches" words or a Download of the address (queue item 3)
        else if (nothingAtAll && stationHits.isEmpty() && linkUrl == null) {   // (a station found was not drawn at all: these words stood in its place, 1g9)
            Column(Modifier.fillMaxSize()) {
                Box(Modifier.weight(1f)) { EmptyState("Nothing matches “$q”.") }
                if (!app.ui.guest) DownloadRequestBar(app, q)
            }
        }
        else Box(Modifier.fillMaxSize()) {
        // owner, 25 Nov ("…"): the web's order and look (SearchLayout). The song
        // asked for first and big, then the library's Songs, Artists, Albums and Playlists, and the catalog last as "…", with its
        // copies of a song the library has folded under one line ("…")
        val artistMode = artistTop != null && artistPage != null && only == "" && picks == null && link == null
        // owner, 26 Nov: the Top result is the best match of any kind; a playlist named like the search ("2026") can be it (first, full width, as on the web)
        val topList = remember(q, ownLists) { ownLists.firstOrNull { com.ipodemu.library.SearchRank.words(it.list.name) == com.ipodemu.library.SearchRank.words(q) && com.ipodemu.library.SearchRank.words(q).isNotEmpty() } }
        val topKind = if (link != null) com.ipodemu.library.SearchLayout.TopKind.SONG else com.ipodemu.library.SearchLayout.pickTop(artistMode, false, topList != null, topSong != null,
            topSong != null && com.ipodemu.library.SearchRank.words(topSong.title) == com.ipodemu.library.SearchRank.words(q))
        val showTop = (topSong != null || topList != null || catTop != null) && only == "" && picks == null && !artistMode
        val asked = remember(q, topSong, link, linkOwned) { if (link != null) linkOwned?.title else com.ipodemu.library.SearchLayout.askedSong(q, topSong?.title) }
        // one list (owner, 10 Dec: "…"): every catalog song,
        // none the library has (its own row is above), then SoundCloud's; it goes on as it is scrolled
        val shownWeb = remember(w.songs, libRev) { w.songs.filter { app.library.findSong(it.title, it.artist) == null } }
        val (webRows, webCopies) = remember(shownWeb, asked) { com.ipodemu.library.SearchLayout.foldCopies(shownWeb, { it.title }, asked) }
        var copiesOpen by remember(q) { mutableStateOf(false) }
        val libArtists = remember(q, libData) { if (q.length < 2) emptyList() else SearchArtists.matching(app.library.artists(), typed) }
        val hasWeb = w.songs.isNotEmpty() || w.albums.isNotEmpty() || webLoading
        val songN = if (only == "songs" || picks != null) libSongs.size else if (songsShown > 0) songsShown else minOf(4, libSongs.size)
        val shownSongs = libSongs.take(songN)
        val versionRows = remember(topSong, shownSongs, versionsOf, only, picks == null, artistMode) {
            if (picks != null || artistMode || (only != "" && only != "songs")) emptyList()
            else com.ipodemu.library.SearchLayout.versions(listOfNotNull(topSong.takeIf { showTop }) + shownSongs, { it.path }, { versionsOf[it.songKey].orEmpty() })
        }
        val versionSection: (androidx.compose.foundation.lazy.LazyListScope, List<Track>) -> Unit = { scope, vers ->
            if (vers.isNotEmpty()) {
                scope.item(key = "versions-h") { SectionHeader("Versions") }
                scope.itemsIndexed(vers, key = { _, v -> "v${v.path}" }) { _, v -> TrackRow(v, nav, snap, onPlay = { app.player.play(listOf(v), 0, null, from = "search") }, kind = "Version", owned = true) }
            }
        }
        val order = com.ipodemu.library.SearchLayout.order(
            top = showTop, songs = libSongs.isNotEmpty() && !artistMode, artists = libArtists.isNotEmpty() && !artistMode, albums = r.albums.isNotEmpty() && !artistMode,
            playlists = ownLists.isNotEmpty() && picks == null, made = picks == null && !artistMode && (made.isNotEmpty() || only == "playlists"),
            download = hasWeb || (!app.ui.guest && only != "playlists"), only = only,
            topKind = topKind, mood = !showTop, versions = versionRows.isNotEmpty(), webAlbums = w.albums.isNotEmpty() && only != "songs")
        // the catalog's songs join the library's in one Songs list on a normal search (not while ticking songs, nor under a kind chip)
        val mixing = only == "" && picks == null && com.ipodemu.library.SearchLayout.Section.SONGS in order
        var pinned by remember(q) { mutableStateOf<List<String>>(emptyList()) }
        // the library's first rows, on screen before the catalog answers, stay where they are when it does (MixedResults' keep)
        if (mixing && (w.songs.isEmpty() || (linked != null && web.songs.isEmpty())) && pinned.isEmpty() && shownSongs.isNotEmpty())
            androidx.compose.runtime.SideEffect { pinned = listOfNotNull(linked).map { "o|" + com.ipodemu.library.MixedResults.recordingKey(it.title, it.artist) + "|" + it.durationMs / 1000 } + shownSongs.take(3).map { "l|" + com.ipodemu.library.MixedResults.recordingKey(it.title, it.artist) + "|" + it.durationMs / 1000 } }
        val rmx = remixes?.takeIf { it.list.isNotEmpty() && picks == null && (only == "" || only == "songs" || only == "downloadable") }
            // under a pasted link they never lead, whatever its song is called: the linked song does
            ?.let { if (link != null && it.asked) com.ipodemu.library.FlacieWebClient.Remixes(false, it.list, it.more, it.next) else it }
        // a normal search: SoundCloud's rows carry on the list, each song once and none shown above (the library's, the catalog's)
        val rmxRows = remember(rmx?.list, w.songs, libRev) {
            val list = rmx?.list.orEmpty()
            if (rmx == null || rmx.asked) list else {
                val shown = w.songs.mapTo(HashSet()) { com.ipodemu.library.matchKey(it.title, it.artist) }
                list.filter { x -> com.ipodemu.library.matchKey(x.title, x.artist).let { k -> shown.add(k) } && app.library.findSong(x.title, x.artist) == null }
            }
        }
        // the remixes' exact uploads are asked ahead the same way, as their own section (RemixSection on the web)
        LaunchedEffect(rmx?.list) { app.library.streamRows("remix", rmx?.list.orEmpty().map { com.ipodemu.library.Library.StreamRow(it.artist, it.title, it.durationMs, it.url) }) }
        val remixSection: (androidx.compose.foundation.lazy.LazyListScope) -> Unit = { scope ->
            if (rmx != null) {
                // every SoundCloud match, each a song that plays on a tap: streamed at once, saved to the library as it plays (owner, 10 Dec)
                // asked for remixes: under their own heading, on top; otherwise no heading, they carry on the song list
                if (rmx.asked) scope.item(key = "rmx-h") { SectionHeader("Remixes") }
                scope.itemsIndexed(rmxRows, key = { _, x -> com.ipodemu.library.aheadItemKey("rmx", com.ipodemu.library.aheadKey(x.artist, x.title, x.url)) }) { i, x ->
                    // five rows from the end: the next page comes
                    if (i >= rmxRows.size - 5 && rmx.more) LaunchedEffect(rmx.list.size) { moreRemixes() }
                    val mins = x.durationMs / 60000; val secs = x.durationMs / 1000 % 60
                    val playIt = {
                        searchFocus.clearFocus()
                        app.library.linkAndStream(x.url, x.artist, x.title, x.durationMs, play = { t -> app.player.play(listOf(t), 0, null, x.title, from = "search") },
                            started = { ok -> if (!ok) app.ui.say("That one wouldn't play. Try another.", warn = true) })
                    }
                    WebRow(x.title, (if (REMIX_WORD.containsMatchIn(x.title)) "Remix · " else "") + x.artist + (if (x.durationMs > 0) " · $mins:${secs.toString().padStart(2, '0')}" else "") + (if (x.genre.isNotBlank()) " · ${x.genre}" else ""), x.artUrl, null, null,
                        onPlay = playIt, onDownload = {
                            searchFocus.clearFocus()
                            // the exact upload plays at once while it downloads (9 Dec)
                            app.library.linkAndStream(x.url, x.artist, x.title, x.durationMs, play = { t -> app.player.play(listOf(t), 0, null, x.title, from = "search") },
                                started = { ok -> if (!ok) app.ui.say("That one wouldn't play. Try another.", warn = true) })
                        }, actionLabel = "Play ${x.title}", onPress = { app.library.streamDown(com.ipodemu.library.aheadKey(x.artist, x.title, x.url)) })
                }
                // a whole page of songs shown already leaves no row to reach: the end of the list asks for the next page itself
                if (rmx.more && rmxRows.size < 5) scope.item(key = "rmx-more") { LaunchedEffect(rmx.list.size) { moreRemixes() } }
            }
        }
        // which ask-ahead rows are on screen, top to bottom (their item keys carry the song: aheadItemKey); a row has to stay 150 ms to count, so
        // a fast fling past asks nothing, as on the web
        val resultsState = androidx.compose.foundation.lazy.rememberLazyListState()
        LaunchedEffect(resultsState) {
            androidx.compose.runtime.snapshotFlow { resultsState.layoutInfo.visibleItemsInfo.mapNotNull { com.ipodemu.library.aheadKeyOfItem(it.key) } }
                .distinctUntilChanged()
                .collectLatest { keys -> delay(150); app.library.streamSeen(keys) }
        }
        // the top result stays at the top (owner, 21 Dec, 3t5): the list held on to the row it was showing, so what came in above it as one typed, or
        // as the catalog answered, was out of sight over the edge. Until a finger scrolls these results they stay at their start; and a finger that
        // scrolls them wants to read them, so the keyboard gets out of the way
        var scrolled by remember(q) { mutableStateOf(false) }
        val typingKeys = androidx.compose.ui.platform.LocalSoftwareKeyboardController.current
        LaunchedEffect(resultsState, q) {
            resultsState.interactionSource.interactions.collect { if (it is androidx.compose.foundation.interaction.DragInteraction.Start) { scrolled = true; typingKeys?.hide() } }
        }
        androidx.compose.runtime.SideEffect {
            if (!scrolled && (resultsState.firstVisibleItemIndex > 0 || resultsState.firstVisibleItemScrollOffset > 0)) resultsState.requestScrollToItem(0)
        }
        LazyColumn(Modifier.fillMaxSize(), state = resultsState, contentPadding = PaddingValues(bottom = if (picks != null) 150.dp else 24.dp)) {
            // a SoundCloud or YouTube song link pasted into search (owner, 8 Nov): FLACie Web gets just that song
            // any music link (owner, 11 Dec): FLACie Web reads it; the song is one normal row, a list shows with Play and Import
            // only the link's answer until its name is known (queue item 3); an album or a playlist then has its results under it (4l2)
            if (linkUrl != null) item(key = "musiclink") { LinkResult(linkUrl, nav, snap) }
            if (isLink) return@LazyColumn
            // the searches to finish what is typed, one sideways row (owner, 12 Dec: "…", Spotify's), as the web's Search page
            val done = com.ipodemu.library.SearchLayout.completions(typed, app.prefs.recentSearches, listOfNotNull(topSong?.let { it.title + " " + it.artist }),
                libArtists.take(1).map { it.name }, w.songs.map { it.title + " " + it.artist })
            // (a linked song without an artist would get its row late, over the song: none then)
            if (picks == null && done.isNotEmpty() && (link == null || link.artist.isNotBlank())) item(key = "completions") {
                Row(Modifier.horizontalScroll(rememberScrollState()).padding(horizontal = 16.dp, vertical = 2.dp).semantics { contentDescription = "Search suggestions" },
                    horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                    done.forEach { c -> DesignChip(c, false, { app.ui.searchQuery = c }, icon = Glyph.SEARCH) }
                }
            }
            // the filter chips in one row, as on the web: All, Songs, Artists, Albums, Playlists, Downloadable (one choice), then Select
            if (picks == null) item(key = "kinds") {
                Row(Modifier.horizontalScroll(rememberScrollState()).padding(horizontal = 16.dp, vertical = 2.dp), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                    for ((k, label) in com.ipodemu.library.SearchLayout.KINDS) {
                        val has = when (k) {
                            "songs" -> topSong != null || w.songs.isNotEmpty()
                            "artists" -> libArtists.isNotEmpty()
                            "albums" -> r.albums.isNotEmpty() || w.albums.isNotEmpty()
                            "playlists" -> webLists || ownLists.isNotEmpty()
                            "downloadable" -> w.songs.isNotEmpty() || w.albums.isNotEmpty()
                            else -> true
                        }
                        if (has || only == k) DesignChip(label, only == k, { only = k })
                    }
                    if (topSong != null || w.songs.isNotEmpty()) DesignChip("Select", false, { picks = PickSet() }, icon = Glyph.CHECK)
                }
            }
            if (artistMode && artistTop != null && artistPage != null) ArtistResults(artistTop, artistPage, made, similarArtists, nav, snap, featuring) { searchFocus.clearFocus() }
            // a search naming the version ("fancy hoodtrap"): the remixes lead
            if (rmx?.asked == true) remixSection(this)
            // live radio in the results (owner, 14 Dec: "…"): your own stations first, then ones in your country; another country's
            // only on Radio with that country picked ("…")
            // Right under the top result (owner, 16 Dec: "…"), as on the web
            val stationsRow: () -> Unit = {
                if (only == "" && stationHits.isNotEmpty()) {
                    item(key = "stations-h") { SectionHeader("Radio stations") }
                    item(key = "stations") {
                        val hits = stationHits   // (one list for the count and the cards: FitLintTest)
                        SideRow(contentPadding = PaddingValues(horizontal = 16.dp), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                            items(hits.size, key = { "st-" + hits[it].id }) { i ->
                                PopularStationCard(hits[i], snap, Modifier.width(140.dp)) {
                                    searchFocus.clearFocus()
                                    val url = if (com.ipodemu.library.FlacieWebClient(app.prefs).available) app.prefs.flacieWebUrl else ""
                                    app.player.play(hits.map { com.ipodemu.library.LiveRadio.asTrack(it, url) }, i, context = "DAB radio")
                                }
                            }
                        }
                    }
                }
            }
            val lead = com.ipodemu.library.SearchLayout.Section.TOP
            if (order.firstOrNull() != lead) stationsRow()
            for (sec in order) { if (sec != lead && order.indexOf(sec) == 1 && order.first() == lead) stationsRow(); when (sec) {
                com.ipodemu.library.SearchLayout.Section.TOP -> if (topKind == com.ipodemu.library.SearchLayout.TopKind.PLAYLIST && topList != null) {
                    item(key = "toplist${topList.list.id}") {
                        val pl = topList.list
                        PlaylistResultCard(pl.name, pl.paths.size, remember(pl.id, libRev) { com.ipodemu.library.SearchLayout.listCovers(pl.paths.asSequence().mapNotNull { byPath[it] }).ifEmpty { listOf(null) } },
                            onOpen = { searchFocus.clearFocus(); nav.push(Screen.Detail(DetailKind.USER, pl.id)) },
                            onPlay = { searchFocus.clearFocus(); val l = pl.paths.mapNotNull { byPath[it] }; if (l.isNotEmpty()) app.player.play(l, 0, null, from = "search") })
                    }
                } else if (catTop != null) {
                    // a song to download as the Top result: the same card's look, the catalog row inside it (Download, its page, its menu)
                    item(key = com.ipodemu.library.aheadItemKey("topweb", com.ipodemu.library.aheadKey(catTop.artist, catTop.title))) {
                        val s = catTop
                        val owned = ownedSongs[com.ipodemu.library.matchKey(s.title, s.artist)]
                        val st = dl[app.library.songKey(s.artist, s.title)]
                        val more = w.versions[versionKey(s)].orEmpty()
                        val line = st?.takeIf { it.stage != DownloadStage.DONE }?.let { x -> if (x.stage == DownloadStage.FAILED) x.message else com.ipodemu.library.DownloadTags.runningText(com.ipodemu.library.DownloadTags.stageText(x.stage, x.message)) }
                            ?: s.album
                        val upload = uploadOf(s)
                        CatalogTopCard(s.title, s.artist, s.artUrl, line,
                            onOpen = { searchFocus.clearFocus(); if (upload != null) playUpload(upload) else nav.push(Screen.CatalogSong(s, more)) },
                            onAct = { searchFocus.clearFocus()
                                if (owned != null) app.player.play(listOf(owned), 0, null, from = "search")
                                else if (upload != null) playUpload(upload)
                                else if (st == null || st.stage == DownloadStage.FAILED) { app.library.downloadAndStream(s.artist, s.title, s.album, s.durationMs, s.artUrl, noStream = { x -> sayNoStream(app, s.title, x) }) { app.player.play(listOf(it), 0, null) } }
                                else nav.push(Screen.CatalogSong(s, more)) },
                            onMore = { searchFocus.clearFocus(); nav.push(Screen.CatalogSong(s, more)) },
                            onPress = { if (owned == null && upload == null) app.library.streamDown(com.ipodemu.library.aheadKey(s.artist, s.title)) })
                    }
                } else if (topSong != null) {
                    item(key = "top${topSong.path}") {
                        BestResultCard(topSong,
                            onPlay = { searchFocus.clearFocus(); if (snap.track?.path == topSong.path) { if (!snap.playing) app.player.toggle(); nav.coverFrom = null; nav.nowPlaying = true } else { app.player.play(listOf(topSong), 0, null, from = "search") } },
                            onMore = { searchFocus.clearFocus(); openTrackSheet(app, nav, topSong) },
                            shownAlbum = remember(topSong.path, w.songs) { com.ipodemu.library.SearchLayout.originalAlbum(topSong, w.songs.map { Triple(it.title, it.artist, it.album) }) })
                    }
                }
                com.ipodemu.library.SearchLayout.Section.SONGS -> {
                    item { SectionHeader("Songs") }
                    // under the Top result: the first few songs, then See all songs (the Songs view), as the web's 50/50 (owner, 12 Dec)
                    val side = showTop && only == "" && picks == null
                    val shown = if (side) libSongs.take(com.ipodemu.library.SearchLayout.SIDE_ROWS) else libSongs.take(songN)
                    if (mixing) {
                        // one list (owner, 10 Dec: "…"): the library's songs and the catalog's
                        // by how well each matches (MixedResults, as the web), the library's marked (mark B); rows already on screen stay put
                        val merged = com.ipodemu.library.MixedResults.merge<Any>(q, shown, webRows,
                            { o -> if (o is Track) Triple(o.title, o.artist, o.album) else (o as com.ipodemu.library.WebCatalog.Song).let { Triple(it.title, it.artist, it.album) } }, pinned,
                            durationMs = { o -> if (o is Track) o.durationMs else (o as com.ipodemu.library.WebCatalog.Song).durationMs }, also = also)
                        itemsIndexed(if (side) merged.take(com.ipodemu.library.SearchLayout.SIDE_ROWS) else merged, key = { i, r -> "m" + r.key }, contentType = { _, r -> if (r.item is Track) "song" else "web" }) { i, r ->
                            val o = r.item
                            if (o is Track) SiftRow(i, Modifier.animateItem().riseFirstTime("s$i${o.path}", i)) { androidx.compose.runtime.CompositionLocalProvider(LocalCoversSeen provides coversSeen) { TrackRow(o, nav, snap, onPlay = { app.player.play(listOf(o), 0, null, from = "search") }, kind = "Song", owned = true) } }
                            else SiftRow(i, Modifier.animateItem().riseFirstTime("m${r.key}", i)) { webSongRow(o as com.ipodemu.library.WebCatalog.Song) }
                        }
                    } else itemsIndexed(shown, key = { _, t -> "s${t.path}" }, contentType = { _, _ -> "song" }) { i, t ->
                        val id = "L" + t.path
                        SiftRow(i, Modifier.animateItem().riseFirstTime("s$i${t.path}", i)) { TrackRow(t, nav, snap, onPlay = { app.player.play(listOf(t), 0, null, from = "search") }, sheetExtra = listOf(SheetItem("Select songs", Glyph.CHECK, group = SongMenuGroups.MORE) { picks = PickSet().toggle(id) }),
                            picked = picks?.contains(id), onPick = { picks = (picks ?: PickSet()).toggle(id) }, kind = "Song", owned = true) }
                    }
                    if (side) item(key = "seeallsongs") { ShowMoreRow(0, label = "See all songs") { only = "songs" } }
                    else if (only != "songs" && picks == null && songN < libSongs.size) com.ipodemu.library.ListSteps.label(songN, libSongs.size)?.let { w ->
                        item(key = "moresongs") { ShowMoreRow(0, label = w) { songsShown = com.ipodemu.library.ListSteps.next(songN, libSongs.size).first } } }
                    // all open: back to the first few, as the web's "Show fewer songs"
                    else if (only != "songs" && picks == null && songsShown > 0 && libSongs.size > 4) item(key = "fewersongs") { ShowMoreRow(0, label = "Show fewer songs") { songsShown = 0 } }
                }
                com.ipodemu.library.SearchLayout.Section.ARTISTS -> {
                    item { SectionHeader("Artists") }
                    item(key = "artists") {
                        SideRow(contentPadding = PaddingValues(horizontal = 16.dp), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                            items(libArtists, key = { "ar" + it.name }) { a ->
                                SearchCover(a.artKey, a.name, "Artist · ${a.tracks.size} ${if (a.tracks.size == 1) "song" else "songs"}", "Open artist ${a.name}", circle = true) {
                                    searchFocus.clearFocus(); nav.push(Screen.Detail(DetailKind.ARTIST, a.name))
                                }
                            }
                        }
                    }
                }
                com.ipodemu.library.SearchLayout.Section.ALBUMS -> {
                    item { SectionHeader("Albums") }
                    item(key = "libalbums") {
                        SideRow(contentPadding = PaddingValues(horizontal = 16.dp), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                            items(r.albums, key = { "b" + it.tracks.first().albumKey }) { g ->
                                SearchCover(g.artKey, g.name, "Album · " + (g.tracks.firstOrNull()?.let { it.albumArtist.ifEmpty { it.artist } } ?: ""), "Open album ${g.name}", shape = ResultShape.ALBUM) {
                                    searchFocus.clearFocus(); nav.push(Screen.Detail(DetailKind.ALBUM, g.tracks.first().albumKey))
                                }
                            }
                        }
                    }
                }
                // the person's own playlists holding what was typed, before anything recommended (owner, 7 Nov: "dreamer" should show the playlists Dreamer is in)
                com.ipodemu.library.SearchLayout.Section.PLAYLISTS -> {
                    item { SectionHeader("Your playlists") }
                    item(key = "ownlists") {
                        SideRow(contentPadding = PaddingValues(horizontal = 16.dp), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                            items(ownLists, key = { "own" + it.list.id }) { h ->
                                val pl = h.list
                                val art = remember(pl.id, libRev) { com.ipodemu.library.SearchLayout.listCovers(pl.paths.asSequence().mapNotNull { byPath[it] }).ifEmpty { listOf(null) } }
                                SearchCover(art.first(), pl.name, "Your playlist · " + (h.holds ?: "${pl.paths.size} ${if (pl.paths.size == 1) "song" else "songs"}"), "Open playlist ${pl.name}", shape = ResultShape.LIST, four = art) {
                                    searchFocus.clearFocus(); nav.push(Screen.Detail(DetailKind.USER, pl.id))
                                }
                            }
                        }
                    }
                }
                com.ipodemu.library.SearchLayout.Section.MADE -> if (only == "playlists") {
                    // the Playlists chip (F26.3, one choice): every list that matches, narrowed by genre and decade as the web's Filters panel does
                    item(key = "listfilters") {
                        Column(Modifier.padding(vertical = 4.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            Row(Modifier.horizontalScroll(rememberScrollState()).padding(horizontal = 16.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                for (g in listFilters.genres) DesignChip(g, listGenre == g, { listGenre = if (listGenre == g) "" else g })
                            }
                            Row(Modifier.horizontalScroll(rememberScrollState()).padding(horizontal = 16.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                for (d in listFilters.decades) DesignChip(d, listDecade == d, { listDecade = if (listDecade == d) "" else d })
                            }
                        }
                    }
                    val shownLists = allLists
                    if (shownLists == null) item { ShapeTiles("Finding playlists", Modifier.padding(16.dp), rows = 2) }
                    else if (shownLists.isEmpty()) item { KitTxt("No playlists for this yet.", KitStyle.SMALL, ipod = 14f, modifier = Modifier.padding(16.dp), color = sc.onBgDim) }
                    // two covers a row
                    else items(shownLists.chunked(2), key = { row -> "pl" + row.first().id }, contentType = { "lists" }) { row ->
                        Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                            for (m in row) ListCard(m, app, nav) { searchFocus.clearFocus() }
                        }
                    }
                } else if (made.isNotEmpty()) {
                    // the web's Search playlists (6 Nov): ours, Spotify's, Deezer's and SoundCloud's
                    item { SectionHeader("Playlists for you") }
                    item(key = "made") { ListRow(made, nav) { searchFocus.clearFocus() } }
                }
                com.ipodemu.library.SearchLayout.Section.WEB_ALBUMS -> {
                    // the catalog's albums right after the library's (owner, 11 Dec: every other kind above the one songs list); one Albums heading
                    if (com.ipodemu.library.SearchLayout.Section.ALBUMS !in order) item { SectionHeader("Albums") }
                    item(key = "walbums") {
                        // the row keeps its scroll offset by item key; it snaps back to the start whenever the first album changes (so no card is clipped)
                        SideRow(state = albumRowState, contentPadding = PaddingValues(horizontal = 16.dp), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                            items(w.albums, key = { it.id }) { a ->
                                val owned = ownedAlbums[ownedAlbumKey(a.artist, a.cleanTitle)]
                                AlbumCard(a, owned != null, dl[app.library.albumKey(a)],
                                    onOpen = { searchFocus.clearFocus(); owned?.let { nav.push(Screen.Detail(DetailKind.ALBUM, it.tracks.first().albumKey)) } ?: nav.push(Screen.CatalogAlbum(a)) },
                                    onDownload = { app.library.requestAlbum(a) })
                            }
                        }
                    }
                }
                com.ipodemu.library.SearchLayout.Section.VERSIONS -> versionSection(this, versionRows)
                com.ipodemu.library.SearchLayout.Section.DOWNLOAD -> {
                    // one list, as on the web: no heading or line between the library's songs and the rest (the catalog's albums are WEB_ALBUMS, above)
                    if (only != "albums") {
                        // mixed into the Songs list above when there is one (owner, 10 Dec)
                        if (!mixing) itemsIndexed(webRows, key = { i, s -> com.ipodemu.library.aheadItemKey("ws$i", com.ipodemu.library.aheadKey(s.artist, s.title)) }, contentType = { _, _ -> "web" }) { i, s -> SiftRow(i, Modifier.animateItem().riseFirstTime("ws$i${s.artist}${s.title}", i)) { webSongRow(s) } }
                        if (webCopies.isNotEmpty()) {
                            item(key = "copies") {
                                KitTxt((if (copiesOpen) "Hide other copies" else "Other versions (${webCopies.size})"), KitStyle.SMALL, ipod = 13f, modifier = Modifier.lively().padding(start = 12.dp, top = 2.dp).heightIn(min = 48.dp)
                                    .clip(RoundedCornerShape(12.dp)).clickable { copiesOpen = !copiesOpen }.padding(horizontal = 12.dp, vertical = 16.dp)
                                    .semantics { role = androidx.compose.ui.semantics.Role.Button }, color = sc.onBgDim, weight = FontWeight.SemiBold)
                            }
                            if (copiesOpen) items(webCopies, key = { s -> com.ipodemu.library.aheadItemKey("wc", com.ipodemu.library.aheadKey(s.artist, s.title)) }, contentType = { "copy" }) { s -> webSongRow(s) }
                        }
                        // then SoundCloud's songs, carrying on the same list
                        if (rmx != null && !rmx.asked) remixSection(this)
                    }
                    // (no "Searching for more…": the rest slots in as it comes; owner, 10 Dec night)
                    if (!webLoading && w.songs.isEmpty() && !app.ui.guest) item { DownloadRequestBar(app, q) }
                }
            } }
            if (order.size == 1 && order.first() == lead) stationsRow()
        }
        picks?.let { p ->
            SearchSelectBar(p.count, p.allOf(allIds), Modifier.align(Alignment.BottomCenter), onCancel = { picks = null }, onAll = { picks = p.selectAllOrNone(allIds) }) {
                val split = PickSet.split(p.asList()) { tracksById[it] }
                val go = { k: Int -> val kept = if (split.keep.isEmpty()) 0 else app.offline.keep(split.keep, com.ipodemu.library.offline.OfflineReason.MANUAL, want = k)
                var asked = 0
                for (id in split.fetch) webById[id]?.let { s -> app.library.requestDownload(s.artist, s.title, s.album, s.durationMs, artUrl = s.artUrl); asked++ }
                app.ui.say(if (kept + asked > 0) PickSet.summary(kept, asked) else "Already on this phone", warn = kept + asked == 0)
                picks = null }
                // songs saved to the phone ask which quality (2e1); fetching the rest for the library has none to pick
                if (split.keep.isEmpty()) go(-1) else askQuality(app, nav, split.keep.size, go)
            }
        }
        }
    }
}

/** Artists whose names also match the search, besides the top one (the small row at the bottom of an artist search). */
object SearchArtists {
    fun similar(artists: List<com.ipodemu.library.Group>, q: String, top: com.ipodemu.library.Group): List<com.ipodemu.library.Group> {
        val words = com.ipodemu.library.SearchRank.words(q)
        if (words.isEmpty()) return emptyList()
        return artists.filter { it.name != top.name && it.nameWords.joinToString("").let { n -> words.all { w -> n.contains(w) } } }
            .sortedByDescending { it.tracks.size }.take(12)
    }

    /** The library's artists named like the search, most songs first (the Artists row, as on the web). */
    fun matching(artists: List<com.ipodemu.library.Group>, q: String): List<com.ipodemu.library.Group> {
        val words = com.ipodemu.library.SearchRank.words(q)
        if (words.isEmpty()) return emptyList()
        return artists.filter { a -> a.nameWords.let { n -> words.all { w -> n.any { it.startsWith(w) } } } }
            .sortedByDescending { it.tracks.size }.take(12)
    }
}

/** The artist search layout: the Top result card, then Albums, Singles & EPs, Playlists and similar names, then one Songs list (owner, 11 Dec). */
private fun androidx.compose.foundation.lazy.LazyListScope.ArtistResults(
    artist: com.ipodemu.library.Group, page: com.ipodemu.library.ArtistPage, made: List<com.ipodemu.library.MadeLists.Summary>,
    similar: List<com.ipodemu.library.Group>, nav: PlayerNav, snap: PlayerSnap, featuring: List<com.ipodemu.library.MadeLists.Summary> = emptyList(), unfocus: () -> Unit,
) {
    item { SectionHeader("Top result") }
    item(key = "artistTop") {
        val app = LocalApp.current
        val sc = LocalScheme.current
        Row(Modifier.lively().fillMaxWidth().padding(horizontal = 16.dp, vertical = 4.dp).clip(RoundedCornerShape(16.dp)).background(sc.accent.copy(alpha = 0.12f))
            .clickable { unfocus(); nav.push(Screen.Detail(DetailKind.ARTIST, artist.name)) }.padding(12.dp)
            .semantics { contentDescription = "Open artist ${artist.name}" }, verticalAlignment = Alignment.CenterVertically) {
            ArtImage(artist.artKey, Modifier.size(64.dp), thumb = true, circle = true)
            Column(Modifier.weight(1f).padding(start = 16.dp)) {
                KitTxt(artist.name, KitStyle.BODY, ipod = 18f, color = sc.onBg, weight = FontWeight.Bold, maxLines = 1)
                KitTxt("Artist · ${artist.tracks.size} ${if (artist.tracks.size == 1) "song" else "songs"}", KitStyle.SMALL, ipod = 13f, color = sc.onBgDim, maxLines = 1)
            }
            IconAction(Glyph.PLAY, "Play ${artist.name}", { unfocus(); app.player.play(artist.tracks, 0, null, from = "search") }, tint = sc.accent, size = 48.dp)
        }
    }
    // owner, 11 Dec 10:40, "hierarchy" (as the web): the Top result on its own, then the albums, singles, playlists and similar artists, then ONE
    // songs list (their top songs, then the popular ones)
    for ((label, rows) in listOf("Albums" to page.albums, "Singles & EPs" to page.singles)) {
        if (rows.isEmpty()) continue
        item { SectionHeader(label) }
        item(key = "a$label") {
            SideRow(contentPadding = PaddingValues(horizontal = 16.dp), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                items(rows, key = { it.tracks.first().albumKey }) { g ->
                    val year = g.tracks.maxOf { it.year }
                    SearchCover(g.artKey, g.name, (if (year > 0) "$year · " else "") + com.ipodemu.library.ArtistPage.kind(g), "Open album ${g.name}", shape = ResultShape.ALBUM) { unfocus(); nav.push(Screen.Detail(DetailKind.ALBUM, g.tracks.first().albumKey)) }
                }
            }
        }
    }
    if (made.isNotEmpty()) {
        item { SectionHeader("Playlists") }
        item(key = "amade") { ListRow(made, nav, unfocus) }
    }
    // "Lists with <artist> in" (F26.2, the web's take on Spotify's Featuring)
    if (featuring.isNotEmpty()) {
        item { SectionHeader("Lists with ${artist.name} in") }
        item(key = "afeaturing") { ListRow(featuring, nav, unfocus) }
    }
    if (similar.isNotEmpty()) {
        item { KitTxt("Other artists with similar names", KitStyle.SMALL, ipod = 13f, modifier = Modifier.padding(start = 16.dp, top = 16.dp, bottom = 4.dp), color = LocalScheme.current.onBgDim) }
        item(key = "asimilar") {
            Row(Modifier.horizontalScroll(rememberScrollState()).padding(horizontal = 16.dp, vertical = 4.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                for (a in similar) DesignChip(a.name, false, { unfocus(); nav.push(Screen.Detail(DetailKind.ARTIST, a.name)) })
            }
        }
    }
    val songs = (page.top + page.popular).distinctBy { it.path }
    if (songs.isNotEmpty()) {
        item { SectionHeader("Songs") }
        itemsIndexed(songs, key = { i, t -> "at$i${t.path}" }) { i, t ->
            val app = LocalApp.current
            TrackRow(t, nav, snap, onPlay = { unfocus(); app.player.play(songs, i, null, from = "search") }, kind = "Song", owned = true)
        }
    }
}

/** A row of playlists as the web's search shows them: our own, Spotify's, Deezer's and SoundCloud's; an outside one shows where it is from. */
@Composable
private fun ListRow(lists: List<com.ipodemu.library.MadeLists.Summary>, nav: PlayerNav, unfocus: () -> Unit) {
    val app = LocalApp.current
    SideRow(contentPadding = PaddingValues(horizontal = 16.dp), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        items(lists, key = { it.id }) { m -> ListCard(m, app, nav, unfocus) }
    }
}

@Composable
private fun ListCard(m: com.ipodemu.library.MadeLists.Summary, app: com.ipodemu.App, nav: PlayerNav, unfocus: () -> Unit) {
    val cover = m.first?.let { f -> app.library.resolve(f.path ?: "", f.title to f.artist)?.artKey }
    val what = if (com.ipodemu.library.MadeLists.isOutside(m.id)) "playlist" else "playlist for you"
    SearchCover(cover, m.name, m.subtitle, "${m.name}, $what. ${m.subtitle}", picture = m.picture, shape = ResultShape.LIST) { unfocus(); nav.push(Screen.Made(m.id, m.name)) }
}

/** Each kind of search result has its own shape (owner, 16 Dec, pick A: "…"): an
 *  artist is a circle, an album a crisp square like its sleeve, a playlist its covers on a little stack of sheets. As the web's. */
private enum class ResultShape { PLAIN, ALBUM, LIST }

/** A playlist's picture: its covers, four as one ([SearchLayout.listCovers]), on a little stack of sheets; an outside list's own [picture] when no song of it is here. */
@Composable
private fun ListPicture(art: List<String?>, picture: String?, size: androidx.compose.ui.unit.Dp) {
    val sc = LocalScheme.current
    val back = androidx.compose.ui.graphics.lerp(Kit.bg, sc.onBg, .18f); val front = androidx.compose.ui.graphics.lerp(Kit.bg, sc.onBg, .34f)
    Box(Modifier.size(size).drawBehind {
        val r = androidx.compose.ui.geometry.CornerRadius(14.dp.toPx())
        drawRoundRect(back, androidx.compose.ui.geometry.Offset(this.size.width * .16f, 0f), androidx.compose.ui.geometry.Size(this.size.width * .68f, 40.dp.toPx()), r)
        drawRoundRect(front, androidx.compose.ui.geometry.Offset(this.size.width * .08f, 5.dp.toPx()), androidx.compose.ui.geometry.Size(this.size.width * .84f, 40.dp.toPx()), r)
    }.padding(top = 10.dp).clip(RoundedCornerShape(16.dp))) {
        if (art.size == 4) Column(Modifier.fillMaxSize()) {
            for (row in art.chunked(2)) Row(Modifier.fillMaxWidth().weight(1f)) { for (k in row) ArtImage(k, Modifier.weight(1f).fillMaxHeight(), thumb = true, corner = 0.dp) }
        }
        else if (art.first() == null && picture != null) RemoteArtImage(picture, Modifier.fillMaxSize(), corner = 16.dp)
        else ArtImage(art.first(), Modifier.fillMaxSize(), corner = 16.dp)
    }
}

/** A square cover with a title and a line under it, for the search rows. */
@Composable
private fun SearchCover(artKey: String?, title: String, sub: String, description: String, picture: String? = null, circle: Boolean = false, shape: ResultShape = ResultShape.PLAIN,
                        four: List<String?>? = null, onClick: () -> Unit) {
    // 112 wide (was 132): three fit across a phone, so a shelf shows more than one and a half (owner, 29 Nov: wasted space)
    Column(Modifier.lively().width(112.dp).clip(RoundedCornerShape(10.dp)).clickable(onClick = onClick).semantics { contentDescription = description }) {
        // an outside list the phone has none of the songs of shows its own picture; an artist is round
        val corner = if (shape == ResultShape.ALBUM) 6.dp else 10.dp
        if (shape == ResultShape.LIST) ListPicture(four ?: listOf(artKey), picture, 112.dp)
        else if (artKey == null && picture != null) RemoteArtImage(picture, Modifier.size(112.dp), corner = corner) else ArtImage(artKey, Modifier.size(112.dp), corner = corner, circle = circle)
        KitTxt(title, KitStyle.SMALL, ipod = 14f, modifier = Modifier.padding(top = 8.dp), weight = FontWeight.SemiBold, maxLines = 2)
        KitTxt(sub, KitStyle.SMALL, ipod = 12f, color = LocalScheme.current.onBgDim, maxLines = 1)
    }
}

/** The tick on a cover while choosing songs: filled when picked, an empty ring when not. */
@Composable
private fun PickTick(picked: Boolean, modifier: Modifier) {
    val sc = LocalScheme.current
    Box(modifier.offset(4.dp, 4.dp).size(24.dp).clip(CircleShape).background(if (picked) sc.accent else Color(0xCC000000)).border(2.dp, if (picked) sc.accent else Color.White, CircleShape)
        .semantics { stateDescription = if (picked) "Selected" else "Not selected" }, contentAlignment = Alignment.Center) {
        if (picked) GlyphIcon(Glyph.CHECK, Modifier.size(14.dp), Color.Black)
    }
}

/** The bar for songs ticked in Search: how many, Select all, and Download N (library songs are kept on the phone, catalogue ones are asked for). */
@Composable
private fun SearchSelectBar(count: Int, allPicked: Boolean, modifier: Modifier, onCancel: () -> Unit, onAll: () -> Unit, onDownload: () -> Unit) {
    val sc = LocalScheme.current
    Column(modifier.fillMaxWidth().padding(12.dp).clip(RoundedCornerShape(20.dp)).background(Color(0xFF221D19)).padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        KitTxt(if (count == 0) "Tap songs to tick them" else "$count selected", KitStyle.BODY, ipod = 15f, color = sc.onBg, weight = FontWeight.SemiBold)
        Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            DesignChip("Cancel", false, onCancel)
            DesignChip(if (allPicked) "Select none" else "Select all", false, onAll)
            if (count > 0) DesignChip(PickSet.downloadLabel(count), true, onDownload, icon = Glyph.DOWNLOADED)
        }
    }
}


/** An album/EP/single in Search's swipeable row: cover with a Download (or progress, or Open) button on it, title, kind and artist. */
@Composable
private fun AlbumCard(a: WebCatalog.Album, owned: Boolean, status: DownloadStatus?, onOpen: () -> Unit, onDownload: () -> Unit) {
    val sc = LocalScheme.current
    val busy = status != null && status.stage != DownloadStage.DONE && status.stage != DownloadStage.FAILED
    val failed = status?.stage == DownloadStage.FAILED
    // a tap opens the album (its page when the library lacks it); only the badge on the cover downloads (owner, 6 Nov: a tap downloaded it)
    Column(Modifier.lively().width(132.dp).clip(RoundedCornerShape(10.dp)).clickable(onClick = onOpen)
        .semantics { contentDescription = "${a.cleanTitle}, ${a.kind} by ${a.artist}" }) {
        Box {
            RemoteArtImage(a.artUrl, Modifier.size(132.dp), corner = 6.dp)
            // 40 dp (it was 32): the one place on the card that downloads, so easy to hit and hard to miss for the cover's own tap
            Box(Modifier.align(Alignment.BottomEnd).lively().padding(4.dp).height(40.dp).widthIn(min = 40.dp).clip(RoundedCornerShape(50))
                .background(if (owned) Color(0xCC000000) else sc.accent).clickable(onClick = { onOpen() })
                .semantics { contentDescription = if (owned) "Open ${a.cleanTitle}" else "Play ${a.cleanTitle}" }.padding(horizontal = 8.dp), contentAlignment = Alignment.Center) {
                when {
                    owned -> KitTxt("Open", KitStyle.SMALL, ipod = 12f, color = Color.White, weight = FontWeight.Medium)
                    // its page plays the album at once (10 Dec: no download buttons)
                    else -> GlyphIcon(Glyph.PLAY, Modifier.size(16.dp), sc.accent.readableInk())
                }
            }
        }
        KitTxt(a.cleanTitle, KitStyle.SMALL, ipod = 14f, modifier = Modifier.padding(top = 8.dp), color = sc.onBg, weight = FontWeight.Medium, maxLines = 1)
        KitTxt("${a.kind} · ${a.artist}", KitStyle.SMALL, ipod = 12f, color = sc.onBgDim, maxLines = 1)
    }
}
/** [versions]: each song's other versions, by [versionKey] (search shows one row a song, as Spotify does). */
private class WebResults(val songs: List<WebCatalog.Song>, val albums: List<WebCatalog.Album>, val versions: Map<String, List<WebCatalog.Song>> = emptyMap())
private fun versionKey(s: WebCatalog.Song) = s.artist + "|" + s.title

// made once, not per album: a pattern held outside Java's own memory costs 64 KB each time it is built (Track.kt: nonAlnum)
private val deluxeWord = Regex("""\s*[(\[](deluxe|expanded|anniversary|remaster)[^)\]]*[)\]]""")
private val epWord = Regex("""\s*-?\s*\b(ep|single)\s*$""")

/** "Espresso", "Espresso EP", "Espresso - Single" and "Espresso (Deluxe)" are one release when checking what's owned. */
private fun ownedAlbumKey(artist: String, album: String) = com.ipodemu.library.primaryArtist(artist) + "|" +
    album.lowercase().replace(deluxeWord, "").replace(epWord, "").filter { it.isLetterOrDigit() }

/**
 * A song or album from the web catalog: cover, title, a second line that turns into live progress while downloading, and
 * one action: Play (or Open) when it's already in the library, otherwise Download, a percentage while it runs, then Play.
 */
/** The three-line menu of a song not in the library (search's catalog rows, a radio station's): Hi-Res (administrators, per song, after a confirmation:
 *  the files are several times the size), Find on YouTube. */
/** A song not in the library, as a favourite or a playlist entry (owner, 13 Dec, 1d3: "…"):
 *  known by its name and artist, so the library's copy takes its place once saved (as the web's Stub). */
internal fun catalogStub(app: App, artist: String, title: String, album: String, durationMs: Long): Track {
    val t = Track(path = "catalog:" + com.ipodemu.library.matchKey(title, artist), title = title, artist = artist, album = album, albumArtist = artist, genre = "",
        trackNo = 0, discNo = 0, durationMs = durationMs, year = 0, isMusic = true, artKey = null, mtime = 0, size = 0, source = com.ipodemu.library.TrackSource.JELLYFIN)
    app.userData.meta.putIfAbsent(t.path, title to artist)
    return t
}

internal fun catalogStubKey(title: String, artist: String) = "catalog:" + com.ipodemu.library.matchKey(title, artist)

/** Hearts a song not in the library and saves it, so the heart fills in when it arrives; one already there is hearted as it is. */
internal fun heartCatalog(app: App, artist: String, title: String, album: String, durationMs: Long) {
    val t = app.library.findSong(title, artist) ?: catalogStub(app, artist, title, album, durationMs)
    val was = app.userData.isFavorite(t)
    app.userData.toggleFavorite(t)
    if (!was && t.path.startsWith("catalog:")) app.library.requestDownload(artist, title, album, durationMs)
}

/** The playlist picker for a song not in the library; the song is saved, and the entry fills in when it arrives. */
internal fun addCatalogTo(app: App, nav: PlayerNav, artist: String, title: String, album: String, durationMs: Long) {
    val t = app.library.findSong(title, artist) ?: catalogStub(app, artist, title, album, durationMs).also { app.library.requestDownload(artist, title, album, durationMs) }
    nav.sheet = playlistPicker(app, nav, t)
}

internal fun catalogSongSheet(app: App, nav: PlayerNav, artist: String, title: String, album: String, durationMs: Long) {
    val items = ArrayList<SheetItem>()
    val stub = app.library.findSong(title, artist) ?: Track(path = "catalog:" + com.ipodemu.library.matchKey(title, artist), title = title, artist = artist, album = album,
        albumArtist = artist, genre = "", trackNo = 0, discNo = 0, durationMs = durationMs, year = 0, isMusic = true, artKey = null, mtime = 0, size = 0, source = com.ipodemu.library.TrackSource.JELLYFIN)
    // the library row's options here too (owner, 13 Dec, 1d3)
    items += SheetItem(if (app.userData.isFavorite(stub)) "Remove from liked songs" else "Add to liked songs", Glyph.HEART, tile = true) { heartCatalog(app, artist, title, album, durationMs) }
    items += SheetItem("Add to playlist", Glyph.PLUS, tile = true) { addCatalogTo(app, nav, artist, title, album, durationMs) }
    // (no Download: a tap plays it and saves it as it plays; owner, 10 Dec night)
    if (app.ui.isAdmin && app.prefs.slskdUrl.isNotBlank() && app.prefs.slskdApiKey.isNotBlank() && app.prefs.fileMoverUrl.isNotBlank()) items += SheetItem("✦ Hi-Res version", Glyph.DOWN) {
        nav.sheet = SheetSpec("Get “$title” in Hi-Res?", "Hi-Res files are 2 to 5 times bigger (roughly 40 to 200 MB). Only “$title” is downloaded, as a separate [Hi-Res] copy. If no Hi-Res copy exists you get the normal quality instead.", listOf(
            SheetItem("Get Hi-Res", Glyph.DOWNLOAD) { app.library.requestDownload(artist, title, album, durationMs, hiRes = true) },
            SheetItem("Cancel", Glyph.CLOSE) { },
        ))
    }
    items += SheetItem("Find on YouTube", Glyph.SEARCH) {
        app.startActivity(android.content.Intent(android.content.Intent.ACTION_VIEW, android.net.Uri.parse("https://www.youtube.com/results?search_query=" + android.net.Uri.encode("$artist $title"))).addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK))
    }
    nav.sheet = SheetSpec(title, artist.ifEmpty { null }, items).also { it.menu = true }
}

/** Runs [action] the moment a finger touches, before the tap completes, leaving the touch to the button under it (cold tap, 9 Dec: the
 *  stream link is asked for on finger-down, about 0.1 s before the tap's own ask). */
private fun Modifier.onFingerDown(action: (() -> Unit)?): Modifier = if (action == null) this else composed {
    val now by androidx.compose.runtime.rememberUpdatedState(action)
    pointerInput(Unit) { awaitEachGesture { awaitFirstDown(requireUnconsumed = false, pass = androidx.compose.ui.input.pointer.PointerEventPass.Initial); now() } }
}

@Composable
internal fun WebRow(title: String, subtitle: String, imageUrl: String?, owned: Track?, status: DownloadStatus?, onPlay: () -> Unit, onDownload: () -> Unit, actionLabel: String = "Play $title", onHiRes: (() -> Unit)? = null,
                   picked: Boolean? = null, onPick: (() -> Unit)? = null,
                   /** A cover key ([ArtImage]) when there is no catalog address: a radio station's songs (owner, 13 Dec) */
                   artKey: String? = null,
                   /** A tap on a song not in the library opens its page; it downloads only from the Download button (owner, 6 Nov). */
                   onOpen: (() -> Unit)? = null,
                   /** A finger went down on Download (before the tap completes): its stream link is asked for now (cold tap, 9 Dec). */
                   onPress: (() -> Unit)? = null,
                   /** The library row's ♡ and + (owner, 13 Dec, 1d3); a narrow phone keeps them in ⋯ only, so the title keeps its room. */
                   hearted: Boolean = false, onHeart: (() -> Unit)? = null, onAdd: (() -> Unit)? = null) {
    val sc = LocalScheme.current
    val busy = status != null && status.stage != DownloadStage.DONE && status.stage != DownloadStage.FAILED
    val failed = status?.stage == DownloadStage.FAILED
    val tagged = owned != null && isTagged(owned)   // a song fetched just now: "Recently downloaded · 5s ago" under the line
    // choosing several songs: a tick in place of the cover, and a tap ticks the row; a long press starts choosing
    // every song plays on a tap (owner, 10 Dec: "…"): one not in the library streams at once and is saved as it plays
    IpodRow({ if (picked != null && onPick != null) onPick() else if (owned != null) onPlay() else if (!busy) onDownload() else if (onOpen != null) onOpen() }, onLong = if (picked == null) onPick else null, height = if (tagged) 76.dp else 60.dp,
        leading = {
            // choosing keeps the cover, with the tick on it (the bare ticks made a cramped list you couldn't tell apart; owner, 1 Nov)
            Box(Modifier.size(48.dp)) {
                if (imageUrl == null && artKey != null) ArtImage(artKey, Modifier.size(48.dp), thumb = true, corner = 8.dp)
                else RemoteArtImage(imageUrl, Modifier.size(48.dp), corner = 8.dp)
                if (picked != null) PickTick(picked, Modifier.align(Alignment.BottomEnd))
            }
        },
        trailing = {
            // a narrow phone or big text: Play and Download as 48 dp icons, so the title keeps its room (SearchFit); the menu is 44 dp (it was 36)
            val cfg = androidx.compose.ui.platform.LocalConfiguration.current
            val compact = SearchFit.compactActions(cfg.screenWidthDp.toFloat(), cfg.fontScale)
            if (picked == null) when {
                owned != null -> Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                    // in the library: the song lists' label before Play (3k9)
                    rememberRowLabel(owned)?.let { PlTag(it, if (owned.hiRes) TagKind.HIRES else TagKind.PLAIN, small = true) }
                    if (compact) IconAction(Glyph.PLAY, "Play $title", onPlay, tint = sc.accent) else GlossPill("Play", onPlay, height = 32.dp)
                }
                // the one sign a tapped song is still being found: a small ring where Play is (owner, 10 Dec night)
                busy -> Box(Modifier.size(44.dp), contentAlignment = Alignment.Center) { TinySpin(Modifier.size(18.dp).semantics { contentDescription = "Starting $title" }, sc.accent) }
                else -> Row(Modifier.onFingerDown(onPress), horizontalArrangement = Arrangement.spacedBy(if (compact) 0.dp else 6.dp), verticalAlignment = Alignment.CenterVertically) {
                    if (!compact && onHeart != null) IconAction(if (hearted) Glyph.HEART_FILLED else Glyph.HEART, if (hearted) "Remove from liked songs" else "Add to liked songs", onHeart, tint = if (hearted) sc.accent else sc.onBgDim, size = 40.dp)
                    if (onHiRes != null) IconAction(Glyph.MORE, "More options for $title", onHiRes, size = 44.dp)
                    if (compact) IconAction(Glyph.PLAY, "Play $title", onDownload, tint = sc.accent)
                    else GlossPill("Play", onDownload, Modifier.semantics { contentDescription = "Play $title" }, height = 32.dp)
                }
            }
        },
    ) { hi ->
        Column {
            KitTxt(title, KitStyle.BODY, ipod = 15f, color = if (hi) Color.White else sc.onBg, maxLines = 1)
            KitTxt(subtitle, KitStyle.SMALL, ipod = 12f, color = if (hi) Color(0xDDFFFFFF) else sc.onBgDim, maxLines = 1)
        }
    }
}

/** The Top result when it is a playlist (owner, 26 Nov): the cover, the name, the song count and Play, in the same card as a song's. */
@Composable
private fun PlaylistResultCard(name: String, songs: Int, art: List<String?>, onOpen: () -> Unit, onPlay: () -> Unit) {
    val sc = LocalScheme.current
    val artKey = art.first()
    val cols = rememberCoverColours(artKey)
    val shape = RoundedCornerShape(24.dp)
    Column(
        Modifier.lively().fillMaxWidth().padding(horizontal = 16.dp, vertical = 4.dp).clip(shape)
            .background(androidx.compose.ui.graphics.Brush.linearGradient(listOf(Color(cols.main).copy(alpha = .30f), Color(cols.ground).copy(alpha = .55f))))
            .border(1.dp, sc.onBg.copy(alpha = .09f), shape)
            .clickable(onClick = onOpen).padding(16.dp)
            .semantics { contentDescription = "Top result: playlist $name, $songs ${if (songs == 1) "song" else "songs"}" },
    ) {
        Row(verticalAlignment = Alignment.Top) {
            ListPicture(art, null, 116.dp)
            Column(Modifier.weight(1f).padding(start = 16.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Label("Playlist · Yours", color = sc.onBg.copy(alpha = .8f), maxLines = 2)
                Title(name, maxLines = 3)
                KitTxt("$songs ${if (songs == 1) "song" else "songs"}", KitStyle.SMALL, ipod = 14f, color = sc.onBgDim, maxLines = 1)
            }
        }
        Row(Modifier.padding(top = 16.dp), verticalAlignment = Alignment.CenterVertically) {
            AccentPill("Play", Glyph.PLAY, cols, onPlay, Modifier.semantics { contentDescription = "Play $name" })
        }
    }
}

/**
 * The song asked for, first and big, in Now Playing's look (owner, 25 Nov): the cover's colours behind it, the serif title with its last word in italics,
 * the format chip, what it is to you ("…", or "Downloaded" when it is kept on this phone), Play and the song's menu.
 */
// [shownAlbum]: the album it first came out on when the library's copy is on a greatest hits (owner, 13 Dec, 1d1b); the file is never changed.
@Composable
private fun BestResultCard(t: Track, onPlay: () -> Unit, onMore: () -> Unit, shownAlbum: String? = null) {
    val sc = LocalScheme.current
    val app = LocalApp.current
    // NAS scans and Cloud/Soulseek songs have no artKey: the catalog rows' cover lookup, so the card is not left with the note placeholder
    var fallbackArtUrl by remember(t.path) { mutableStateOf<String?>(null) }
    LaunchedEffect(t.path) { if (t.artKey == null) fallbackArtUrl = app.library.albumArtUrl(t.artist, t.album) }
    val cols = rememberCoverColours(t.artKey)
    val m = app.offline
    val kept by remember(t.path, m) { derivedStateOf { m.stateRev; m.hasAny && com.ipodemu.library.offline.DownloadMarks.ofSong(m.stateOf(t.path)) == com.ipodemu.library.offline.DownloadMark.DOWNLOADED } }
    val hiRes = remember(t, AudioFacts.version) { t.hiRes }
    val fmt = remember(t.path) { trackExt(t).uppercase() }
    val cfg = androidx.compose.ui.platform.LocalConfiguration.current
    // a stand-out card (owner, 3 Dec: "…"), as Spotify's: a big cover, the title big in the serif, the cover's
    // colours behind it, a big round Play; still well under half the screen (owner, 29 Nov: it once took half)
    val cover = if (cfg.fontScale >= 1.3f || cfg.screenWidthDp < 340) 96.dp else 124.dp
    val shape = RoundedCornerShape(Kit.rCard + 4.dp)
    Column(
        Modifier.lively().fillMaxWidth().padding(horizontal = 16.dp, vertical = 6.dp).clip(shape)
            .background(androidx.compose.ui.graphics.Brush.linearGradient(listOf(Color(cols.main).copy(alpha = .55f), Color(cols.ground).copy(alpha = .85f))))
            .border(1.dp, sc.onBg.copy(alpha = .12f), shape)
            .clickable(onClick = onPlay).padding(16.dp)
            .semantics { contentDescription = "Top result: ${t.title} by ${t.artist}${if (kept) ", downloaded" else ""}" },
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            if (t.artKey == null && fallbackArtUrl != null) RemoteArtImage(fallbackArtUrl, Modifier.size(cover).coverShadow(18.dp), corner = 16.dp)
            else ArtImage(t.artKey, Modifier.size(cover).coverShadow(18.dp), corner = 16.dp)
            Column(Modifier.weight(1f).padding(start = 16.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                SerifTitle(t.title, size = if (t.title.length > 22) 24f else 30f, maxLines = 2, italicWords = 0)
                KitTxt(listOf(t.artist, shownAlbum ?: t.album).filter { it.isNotEmpty() }.joinToString(" · "), KitStyle.SMALL, ipod = 14f, color = sc.onBg.copy(alpha = .8f), maxLines = 2)
            }
        }
        Row(Modifier.fillMaxWidth().padding(top = 12.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            // the words take what the buttons leave, and wrap: at 320 dp Play was squashed, with big text it was gone (25 Dec)
            @OptIn(androidx.compose.foundation.layout.ExperimentalLayoutApi::class)
            androidx.compose.foundation.layout.FlowRow(Modifier.weight(1f), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(4.dp, Alignment.CenterVertically)) {
                if (hiRes) HiResBadge(compact = true) else FormatChip(fmt)
                if (kept) Label("Downloaded", Modifier.align(Alignment.CenterVertically), color = sc.onBg.copy(alpha = .75f), maxLines = 2)
                DownloadedMark(t.path, 15.dp)
            }
            IconAction(Glyph.MORE, "More for ${t.title}", onMore, size = Kit.touch)
            Box(Modifier.lively().size(56.dp).clip(CircleShape).background(Color(cols.main)).clickable(onClick = onPlay)
                .semantics { contentDescription = "Play ${t.title}"; role = androidx.compose.ui.semantics.Role.Button }, contentAlignment = Alignment.Center) {
                GlyphIcon(Glyph.PLAY, Modifier.size(24.dp), Color(DesignColour.readableOn(cols.main)))
            }
        }
    }
}

/**
 * The Top result when it is a song to download (not in the library yet): the same stand-out card as [BestResultCard], with what the download is
 * doing and a big Download (owner, 3 Dec: it was a plain row in a thin box).
 */
@Composable
private fun CatalogTopCard(title: String, artist: String, artUrl: String?, line: String, onOpen: () -> Unit, onAct: () -> Unit, onMore: () -> Unit, onPress: (() -> Unit)? = null) {
    val sc = LocalScheme.current
    val cfg = androidx.compose.ui.platform.LocalConfiguration.current
    val cover = if (cfg.fontScale >= 1.3f || cfg.screenWidthDp < 340) 96.dp else 124.dp
    val shape = RoundedCornerShape(Kit.rCard + 4.dp)
    Column(
        Modifier.lively().fillMaxWidth().padding(horizontal = 16.dp, vertical = 6.dp).clip(shape)
            .background(androidx.compose.ui.graphics.Brush.linearGradient(listOf(sc.accent.copy(alpha = .28f), Kit.surface2)))
            .border(1.dp, sc.onBg.copy(alpha = .12f), shape)
            .clickable(onClick = onOpen).padding(16.dp)
            .semantics { contentDescription = "Top result: $title by $artist" },
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            RemoteArtImage(artUrl, Modifier.size(cover).coverShadow(18.dp), corner = 16.dp)
            Column(Modifier.weight(1f).padding(start = 16.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                // one catalog (owner, 10 Dec night: "not 'download'"): a tap plays it whether or not it is in the library, as the web's card
                SerifTitle(title, size = if (title.length > 22) 24f else 30f, maxLines = 2, italicWords = 0)
                KitTxt(artist, KitStyle.SMALL, ipod = 14f, color = sc.onBg.copy(alpha = .8f), maxLines = 2)
            }
        }
        Row(Modifier.fillMaxWidth().padding(top = 12.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            KitTxt(line, KitStyle.SMALL, ipod = 13f, color = sc.onBg.copy(alpha = .75f), maxLines = 2, modifier = Modifier.weight(1f))
            IconAction(Glyph.MORE, "More for $title", onMore, size = Kit.touch)
            Box(Modifier.lively().size(56.dp).clip(CircleShape).background(sc.accent).onFingerDown(onPress).clickable(onClick = onAct)
                .semantics { contentDescription = "Play $title"; role = androidx.compose.ui.semantics.Role.Button }, contentAlignment = Alignment.Center) {
                GlyphIcon(Glyph.PLAY, Modifier.size(24.dp), Color(DesignColour.readableOn(sc.accent.toArgb())))
            }
        }
    }
}

/** Collapsed-section expander -- keeps a long song/album list from dumping everything at once. */
@Composable
private fun ShowMoreRow(count: Int, label: String = "Show $count more", onClick: () -> Unit) {
    val sc = LocalScheme.current
    Row(
        Modifier.lively().fillMaxWidth().clickable(onClick = onClick).padding(horizontal = 16.dp, vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        KitTxt(label, KitStyle.SMALL, ipod = 14f, color = sc.accent, weight = FontWeight.Medium)
    }
}

/** When the catalog has nothing: download the query as typed ("Artist - Title", or the whole query as the title). */
@Composable
private fun DownloadRequestBar(app: App, query: String) {
    rememberLibRev(app.library) // redraw as the request progresses
    if (query.isEmpty()) return
    val sc = LocalScheme.current
    val parts = query.split(" - ", limit = 2)
    val artist = if (parts.size > 1) parts[0].trim() else ""
    val title = if (parts.size > 1) parts[1].trim() else query
    val status = app.library.downloads[app.library.songKey(artist, title)]
    Column(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        // search is one catalog (no "Download" on it): the same ask, worded as finding the song (parity list 1j)
        KitTxt(if (parts.size > 1) "Couldn't find it yet." else "Couldn't find it yet. Try “Artist - Title”.", KitStyle.SMALL, ipod = 13f, color = sc.onBgDim, maxLines = 3)
        GlossPill(if (artist.isNotEmpty()) "Look everywhere for “$title” by $artist" else "Look everywhere for “$query”", { app.library.requestDownload(artist, title, "") }, height = 40.dp)
        status?.let { s ->
            val color = when (s.stage) {
                DownloadStage.DONE -> Color(0xFF7CE0A0)
                DownloadStage.FAILED -> Color(0xFFFF9C9C)
                else -> sc.onBgDim
            }
            KitTxt(s.message, KitStyle.SMALL, ipod = 13f, color = color)
        }
    }
}

// ---- queue --------------------------------------------------------------------------------------------------------

@Composable
private fun QueueScreen(nav: PlayerNav, snap: PlayerSnap) {
    val app = LocalApp.current
    val sc = LocalScheme.current
    // the queue is read, and its rows' keys made, once per change of it, not at every redraw (the page redraws with the player; a queue can be the whole library)
    val q = remember(snap.track?.path, snap.index, snap.count, snap.rev, app.player.exo.mediaItemCount, LocalLibRev.current) { app.player.queueTracks() }
    val keys = remember(q) { QueueKeys.of(q.map { it.path }) }
    Column(Modifier.fillMaxSize()) {
        TopBar("Up next", nav, showBack = true) { if (q.isNotEmpty()) GlossPill("Clear", { clearQueueWithUndo(app); nav.pop() }, height = 30.dp) }
        if (q.isEmpty()) { EmptyState("The queue is empty"); return@Column }
        // opens on the song playing now (what already played stays above it)
        val list = androidx.compose.foundation.lazy.rememberLazyListState(initialFirstVisibleItemIndex = snap.index.coerceIn(0, q.size - 1))
        // the songs Autoplay added, and the suggestions it is still fetching (display only, after the queue's own rows)
        val upcoming = remember(q, snap.index) { q.withIndex().filter { it.index > snap.index }.map { it.index to it.value } }
        val plan = rememberUpNextPlan(upcoming, snap.count, snap.rev, snap.track?.path)
        LazyColumn(Modifier.fillMaxSize(), state = list, contentPadding = PaddingValues(bottom = 24.dp)) {
            // keyed by the song (not its place), so Move up/down and Remove glide the rows instead of redrawing them
            itemsIndexed(q, key = { i, _ -> keys[i] }) { i, t ->
                Column(Modifier.fillMaxWidth().glide(this@itemsIndexed)) {
                if (i == plan.dividerBefore) AutoplayDivider()
                val cur = i == snap.index
                val remove = remember(i, t) { SwipeAction("Remove", Glyph.CLOSE, { Color(0xFFD9423F) }) { removeFromQueueWithUndo(app, i) } }
                SwipeRow(right = remove, left = remove) {
                val tagged = isTagged(t)
                IpodRow({ app.player.skipTo(i) }, height = if (tagged) 74.dp else 56.dp, onLong = { openTrackSheet(app, nav, t, queueRowPlace(app, i, snap.index, q.size)) },
                    leading = { Box(Modifier.width(30.dp), contentAlignment = Alignment.Center) { if (cur) EqualizerBars(Modifier.size(18.dp), snap.playing, sc.accent) else KitTxt("${i + 1}", KitStyle.SMALL, ipod = 14f, color = sc.onBgDim) } },
                    trailing = {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            DownloadedMark(t.path, 15.dp)
                            Box(Modifier.lively().size(44.dp).clip(RoundedCornerShape(50)).semantics { contentDescription = "More for ${t.title}" }.clickable { openTrackSheet(app, nav, t, queueRowPlace(app, i, snap.index, q.size)) }, contentAlignment = Alignment.Center) { GlyphIcon(Glyph.MORE, Modifier.size(18.dp), sc.onBgDim) }
                            Box(Modifier.lively().size(44.dp).clip(RoundedCornerShape(50)).semantics { contentDescription = "Remove ${t.title}" }.clickable { removeFromQueueWithUndo(app, i) }, contentAlignment = Alignment.Center) { GlyphIcon(Glyph.CLOSE, Modifier.size(18.dp), sc.onBgDim) }
                        }
                    }) { hi ->
                    Column {
                        KitTxt(t.title, KitStyle.BODY, ipod = 16f, color = if (hi) Color.White else if (cur) sc.accent else sc.onBg, weight = if (cur) FontWeight.Bold else FontWeight.Medium)
                        KitTxt(t.artist, KitStyle.SMALL, ipod = 13f, color = if (hi) Color(0xDDFFFFFF) else sc.onBgDim)
                        if (tagged) DownloadTagLine(t, hi = hi, compact = androidx.compose.ui.platform.LocalConfiguration.current.screenWidthDp < 520)
                    }
                }
                }
                }
            }
            if (plan.dividerAtEnd) item(key = "ap-divider") { AutoplayDivider() }
            items(plan.pending, key = { "ap-" + it.pending.key }) { PendingDrawerRow(it) }
        }
    }
}

/** The Up Next screen lists the queue in its stored order: what its place adds to the song's menu moves a song in that order (the playing song keeps playing). */
internal fun queueRowPlace(app: App, i: Int, current: Int, count: Int): List<SheetItem> = buildList {
    if (app.player.canEditQueue) {
        if (com.ipodemu.playback.QueueEdit.playNextTarget(current, i) != null) add(SheetItem("Move to top", Glyph.CHEVRON) { app.player.playNextInQueue(i) })
        if (i > 0) add(SheetItem("Move up", Glyph.CHEVRON) { app.player.moveInQueue(i, i - 1) })
        if (i < count - 1) add(SheetItem("Move down", Glyph.CHEVRON) { app.player.moveInQueue(i, i + 1) })
    }
    add(SheetItem("Remove from the queue", Glyph.CLOSE) { removeFromQueueWithUndo(app, i) })
}

// ---- iPod list conventions ----------------------------------------------------------------------------------------

fun letterOf(s: String): String = s.trimStart().firstOrNull()?.let { if (it.isLetter()) it.uppercaseChar().toString() else "#" } ?: "#"

fun totalTime(tracks: List<Track>): String {
    val min = tracks.sumOf { it.durationMs } / 60000
    return if (min <= 0) "" else if (min >= 60) ", ${min / 60} hr ${min % 60} min" else ", $min min"
}

/** Grey letter bar that sticks to the top while its section scrolls, like the iPod's alphabetical lists. */
@Composable
fun LetterHeader(letter: String) {
    val sc = LocalScheme.current
    Box(Modifier.fillMaxWidth().heightIn(min = 24.dp).background(Brush.verticalGradient(listOf(sc.top.copy(alpha = .96f), sc.bottom.copy(alpha = .96f)))).padding(horizontal = 16.dp), contentAlignment = Alignment.CenterStart) {
        KitTxt(letter, KitStyle.SMALL, ipod = 13f, color = sc.accentLight, weight = FontWeight.Bold)
    }
}

/** "583 Songs, 2 hr 10 min" line at the end of a list. */
@Composable
fun CountFooter(text: String) {
    Box(Modifier.fillMaxWidth().padding(vertical = 16.dp), contentAlignment = Alignment.Center) {
        KitTxt(text, KitStyle.SMALL, ipod = 13f, color = LocalScheme.current.onBgDim)
    }
}

/** Right-aligned count + disclosure chevron, as in the iPod's Playlists / Artists lists. */
@Composable
fun CountChevron(count: Int) {
    val sc = LocalScheme.current
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        KitTxt("$count", KitStyle.SMALL, ipod = 14f, color = rowDim())
        GlyphIcon(Glyph.CHEVRON, Modifier.size(18.dp), rowDim())
    }
}

// ---- richer browsing ----------------------------------------------------------------------------------------------

val SORTS = listOf("A-Z", "Artist", "Recent", "Most played")

/** [sortedSongs], sorted off the main thread: the press on Sort shows its new word in the next frame and the songs follow when they are in order, the old ones
 *  staying till then (4l1: with 14,000 songs the press showed nothing until the sorting was done). Only the page's first look sorts at once. */
@Composable
private fun rememberSorted(lib: com.ipodemu.library.Library, ud: com.ipodemu.library.UserData, sort: Int, rev: Int): List<Track> {
    val songs = lib.songs()
    var shown by remember { androidx.compose.runtime.mutableStateOf(sortedSongs(lib, ud.plays, sort)) }
    val first = remember { Triple(sort, songs, rev) }; val sorted = remember { booleanArrayOf(false) }
    LaunchedEffect(sort, songs, rev) {
        if (!sorted[0] && first.first == sort && first.second === songs && first.third == rev) return@LaunchedEffect
        sorted[0] = true
        val plays = if (sort == 3) ud.plays.toMap() else emptyMap()
        shown = if (sort == 0) songs else withContext(Dispatchers.Default) { sortedSongs(lib, plays, sort) }
    }
    return if (sort == 0) songs else shown
}

fun sortedSongs(lib: com.ipodemu.library.Library, plays: Map<String, Int>, sort: Int): List<Track> = when (sort) {
    1 -> songsByArtist(lib.songs())
    2 -> lib.recentSongs(Int.MAX_VALUE)
    3 -> lib.songs().sortedByDescending { plays[it.path] ?: 0 }.filter { (plays[it.path] ?: 0) > 0 }.ifEmpty { lib.songs() }
    else -> lib.songs()
}

/** By artist, album, disc and track; each name's sort key is made once, not in every comparison (4i2: over a million times for 10,000 songs). */
fun songsByArtist(songs: List<Track>): List<Track> {
    val keys = com.ipodemu.library.SortKeys()
    return songs.sortedWith(compareBy({ keys.of(it.artist.ifEmpty { "~" }) }, { keys.of(it.album) }, { it.discNo }, { it.trackNo }))
}

/** A title-bar action: a 48dp flat icon in the Modern theme, the glossy round button under the iPod theme. */
@Composable
fun TopAction(g: Glyph, label: String, onClick: () -> Unit) {
    if (LocalStyle.current.modern) IconAction(g, label, onClick)
    else GlossButton(onClick, label = label, size = 40.dp) { GlyphIcon(g, Modifier.size(22.dp), Color.White) }
}

internal fun greeting(): String = when (java.util.Calendar.getInstance().get(java.util.Calendar.HOUR_OF_DAY)) {
    in 5..11 -> "Good morning"; in 12..17 -> "Good afternoon"; else -> "Good evening"
}

/** Top-right of Home: the signed-in account's initial (or a person glyph), opening the Account screen. */
@Composable
internal fun AccountAction() {
    val app = LocalApp.current
    val sc = LocalScheme.current
    val nav = LocalPlayerNav.current
    val ctx = androidx.compose.ui.platform.LocalContext.current
    val name = if (app.prefs.accountKind == "nas") app.prefs.nasUsername.ifBlank { "guest" } else app.prefs.accountUserName   // the same name the Account screen shows
    var open by remember { mutableStateOf(false) }
    // rolling up: a tap on the button now opens it again, afresh ([opened] counts the openings), instead of only hurrying it shut (3t8)
    var closing by remember { mutableStateOf(false) }
    var opened by remember { mutableIntStateOf(0) }
    // tapped while this page was still sliding in: its menu opens now (never the leaving page's, which would go with it)
    val leaving = LocalPageLeaving.current
    LaunchedEffect(nav?.accountAskAt, leaving) {
        if (nav != null && !leaving && AccountAsk.fresh(nav.accountAskAt, android.os.SystemClock.uptimeMillis())) { nav.accountAskAt = 0L; closing = false; opened++; open = true }
    }
    val again = { closing = false; opened++; open = true }
    val spot = remember { FloatArray(4) }   // where the button is on the screen, for a tap its menu's window catches
    val view = androidx.compose.ui.platform.LocalView.current
    Box(Modifier.onGloballyPositioned { val r = it.boundsInWindow(); val at = IntArray(2); view.rootView.getLocationOnScreen(at); spot[0] = r.left + at[0]; spot[1] = r.top + at[1]; spot[2] = r.right + at[0]; spot[3] = r.bottom + at[1] }) {
        // as on the web: the account button opens a small menu (it opened the Account page); Settings is in it, so it is a tap away on every screen
        // bigger to press (owner, 13 Dec: "…"): a 56 dp target, a 40 dp dot, drawn above the hero
        Box(Modifier.lively().zIndex(2f).size(56.dp).clip(CircleShape).semantics { contentDescription = if (name.isNotEmpty()) "Account: $name" else "Account"; stateDescription = if (open) "Menu open" else "" }
            // a tap counts even while the list under it settles (owner, 20 Dec, 3d1: Library's took two or three tries after a scroll)
            .sureTap(if (name.isNotEmpty()) "Account: $name" else "Account") { if (nav == null) app.ui.accountOpen = true else if (open && !closing) open = false else again() }, contentAlignment = Alignment.Center) {
            Box(Modifier.size(40.dp).clip(CircleShape).background(if (name.isNotEmpty()) sc.accent else Color(0x22FFFFFF)), contentAlignment = Alignment.Center) {
                if (name.isNotEmpty()) KitTxt(name.take(1).uppercase(), KitStyle.BODY, ipod = 18f, color = Color.White, weight = FontWeight.Bold)
                else GlyphIcon(Glyph.ARTIST, Modifier.size(22.dp), sc.onBg)
            }
        }
        // (each menu shuts only its own opening: one that was up in the very frame of the tap shut the new one with it, 26 Dec)
        if (open && nav != null) androidx.compose.runtime.key(opened) { val mine = remember { opened }; AccountMenu(name, closing, isClosing = { closing }, onClosing = { closing = true }, onClose = { if (opened == mine) { open = false; closing = false } }, onAgain = { x, y -> (x >= spot[0] && x < spot[2] && y >= spot[1] && y < spot[3]).also { if (it) again() } }) { pick ->
            closing = false
            open = false
            when (pick) {
                AccountPick.ACCOUNT -> app.ui.accountOpen = true
                AccountPick.RADIO -> { nav.nowPlaying = false; nav.push(Screen.Radio) }
                AccountPick.JAM -> { nav.nowPlaying = false; app.ui.jamOpen = true }
                AccountPick.CAR -> app.ui.carOpen = true
                AccountPick.SIGN_OUT -> { app.account.signOut(); app.ui.setLogin("") }
            }
        } }
    }
}

/** What the picture at the top offers (3r8, 22 Dec; the web's TopBar.razor): one row of shortcuts to what has no tab of its own (4a2) and your account.
 *  They also stay in the Library and Devices; the rest is in Settings. */
enum class AccountPick { RADIO, JAM, CAR, ACCOUNT, SIGN_OUT }

/** A Jam and Sign out only when signed in. Pure, unit-tested. */
fun accountPicks(signedIn: Boolean): List<AccountPick> = AccountPick.entries.filter { signedIn || (it != AccountPick.JAM && it != AccountPick.SIGN_OUT) }

/** The account menu: a small card under the button, as on the web; a tap outside or Back closes it. */
@Composable
private fun AccountMenu(name: String, closing: Boolean, isClosing: () -> Boolean, onClosing: () -> Unit, onClose: () -> Unit, onAgain: (Float, Float) -> Boolean, onPick: (AccountPick) -> Unit) {
    val app = LocalApp.current
    val sc = LocalScheme.current
    val kind = when (app.prefs.accountKind) { "nas" -> "NAS"; "" -> "Not signed in"; else -> "Jellyfin" }
    // as the web's account panel (1 Dec): on a phone it drops from the top across the screen, on a tablet it is a card at the right
    val cfg = androidx.compose.ui.platform.LocalConfiguration.current
    val narrow = cfg.screenWidthDp < 600
    val djPop = if (Looks.on("popups")) popupColours() else null
    // it unrolls from under its button and rolls back up into it, as the other menus (owner, 16 Dec, pick B)
    val scope = androidx.compose.runtime.rememberCoroutineScope()
    val out = remember { androidx.compose.animation.core.Animatable(if (Tweaks.motion) 0f else 1f) }
    LaunchedEffect(Unit) { out.animateTo(1f, unfoldOpen()) }
    // while it rolls up it is no longer in the way: its window took every tap until it had gone, so a second tap on the button did nothing (3t8)
    val roll: () -> Unit = { if (!closing) { onClosing(); scope.launch { if (Tweaks.motion) out.animateTo(0f, unfoldClose()); onClose() } } }
    androidx.compose.ui.window.Popup(alignment = if (narrow) Alignment.TopCenter else Alignment.TopEnd, offset = androidx.compose.ui.unit.IntOffset(0, 140), onDismissRequest = roll,
        properties = androidx.compose.ui.window.PopupProperties(focusable = !closing)) {
        // Android hands over the touch a frame or more after the menu says it is no longer in the way; a tap on the button in between still lands in this
        // window, which knows where on the screen it was: on the button it opens the menu again (3t8: with slow frames two of three were lost)
        val win = androidx.compose.ui.platform.LocalView.current.rootView
        val rolling by rememberUpdatedState(isClosing); val reopen by rememberUpdatedState(onAgain)
        DisposableEffect(win) {
            win.setOnTouchListener { _, e -> e.actionMasked == android.view.MotionEvent.ACTION_DOWN && rolling() && reopen(e.rawX, e.rawY) }
            onDispose { win.setOnTouchListener(null) }
        }
        // at most the screen less a margin, scrolling: on a phone on its side at big text Sign out was below the screen (SheetFit)
        Column((if (narrow) Modifier.padding(horizontal = 8.dp).width((cfg.screenWidthDp - 16).dp) else Modifier.padding(end = 8.dp).widthIn(min = 300.dp, max = 340.dp))
            .heightIn(max = SheetFit.popupMaxHeight(cfg.screenHeightDp.toFloat()).dp).unfold(Unit, out.asState(), up = false)
            // the "popups" look: the DJ panel's card (the playing song's ground, 22 dp corners, an accent rim); off: as it was
            .then(if (djPop != null) Modifier.clip(RoundedCornerShape(22.dp)).background(Brush.verticalGradient(listOf(djPop.top(), djPop.bottom())))
                .border(1.dp, djPop.accent().copy(alpha = .24f), RoundedCornerShape(22.dp))
                else Modifier.clip(RoundedCornerShape(16.dp)).background(sc.top.mix(Color.Black, .45f)).border(1.dp, sc.cardBorder, RoundedCornerShape(16.dp)))
            .verticalScroll(rememberScrollState()).padding(vertical = 8.dp)) {
            Row(Modifier.padding(horizontal = 16.dp, vertical = 12.dp), verticalAlignment = Alignment.CenterVertically) {
                Box(Modifier.size(40.dp).clip(CircleShape).background(sc.accent), contentAlignment = Alignment.Center) {
                    KitTxt(name.take(1).uppercase().ifEmpty { "?" }, KitStyle.BODY, ipod = 18f, color = Color.White, weight = FontWeight.Bold)
                }
                Column(Modifier.padding(start = 12.dp)) {
                    KitTxt(name.ifEmpty { "Guest" }, KitStyle.BODY, ipod = 16f, weight = FontWeight.Bold)
                    KitTxt(kind, KitStyle.SMALL, ipod = 12.5f, color = sc.onBgDim)
                }
            }
            Box(Modifier.fillMaxWidth().height(1.dp).background(sc.onBg.copy(alpha = .1f)))
            val picks = accountPicks(app.prefs.accountKind.isNotEmpty())
            Column(Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    for (pick in picks) {
                        val (label, glyph) = when (pick) {
                            AccountPick.RADIO -> "Radio" to Glyph.RADIO
                            AccountPick.JAM -> (if (app.jam.inJam) "In a Jam" else "Jam") to Glyph.JAM
                            AccountPick.CAR -> "Car mode" to Glyph.CAR
                            else -> continue
                        }
                        Column(Modifier.weight(1f).lively().heightIn(min = 72.dp).clip(RoundedCornerShape(16.dp)).background(sc.onBg.copy(alpha = .06f)).semantics(mergeDescendants = true) { contentDescription = label }
                            .clickable { onPick(pick) }.padding(horizontal = 4.dp, vertical = 10.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(7.dp, Alignment.CenterVertically)) {
                            GlyphIcon(glyph, Modifier.size(24.dp), sc.onBg)
                            KitTxt(label, KitStyle.SMALL, ipod = 13f, weight = FontWeight.SemiBold)
                        }
                    }
                }
                Row(Modifier.lively().fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(sc.onBg.copy(alpha = .06f)).semantics(mergeDescendants = true) { contentDescription = "Account" }
                    .clickable { onPick(AccountPick.ACCOUNT) }.padding(horizontal = 14.dp, vertical = 12.dp), verticalAlignment = Alignment.CenterVertically) {
                    GlyphIcon(Glyph.ARTIST, Modifier.size(20.dp), sc.onBg)
                    Column(Modifier.weight(1f).padding(horizontal = 12.dp)) {
                        KitTxt("Account", KitStyle.BODY, ipod = 15f, weight = FontWeight.SemiBold)
                        KitTxt("Your details, password and devices", KitStyle.SMALL, ipod = 12f, color = sc.onBgDim)
                    }
                    GlyphIcon(Glyph.CHEVRON, Modifier.size(20.dp), sc.onBgDim)
                }
                // the player bar or the cover in the tabs, one tap here as well as in Settings (owner, 7 Dec)
                if (!NavRailRule.useRail(cfg.screenWidthDp.toFloat(), cfg.screenHeightDp.toFloat())) {
                    val coverOnly = app.ui.miniCoverOnly
                    Row(Modifier.lively().fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(sc.onBg.copy(alpha = .06f))
                        .semantics(mergeDescendants = true) { contentDescription = "Player as a chip at the top, ${if (coverOnly) "on" else "off"}" }
                        .clickable { app.ui.changeMiniCoverOnly(!coverOnly); if (coverOnly) app.ui.tuckMini(false) }.padding(horizontal = 14.dp, vertical = 12.dp),
                        verticalAlignment = Alignment.CenterVertically) {
                        GlyphIcon(Glyph.NOTE, Modifier.size(20.dp), sc.onBg)
                        Column(Modifier.weight(1f).padding(horizontal = 12.dp)) {
                            KitTxt("Player at the top", KitStyle.BODY, ipod = 15f, weight = FontWeight.SemiBold)
                            KitTxt(if (coverOnly) "A small chip by your account, no bar" else "Off: the bar; swipe it away for the chip", KitStyle.SMALL, ipod = 12f, color = sc.onBgDim)
                        }
                        SwitchPill(coverOnly)
                    }
                }
                // a private session, as on the web (owner, 17 Dec, 2c4): what plays stays out of the history for up to six hours; the DJ turns it on too
                var priv by remember { mutableStateOf(com.ipodemu.playback.PrivateSession.on(app.prefs.privateUntil)) }
                Row(Modifier.lively().fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(sc.onBg.copy(alpha = .06f))
                    .semantics(mergeDescendants = true) { contentDescription = "Private session, ${if (priv) "on" else "off"}" }
                    .clickable { app.prefs.privateUntil = com.ipodemu.playback.PrivateSession.until(!priv); priv = !priv }.padding(horizontal = 14.dp, vertical = 12.dp),
                    verticalAlignment = Alignment.CenterVertically) {
                    GlyphIcon(Glyph.SHIELD, Modifier.size(20.dp), sc.onBg)
                    Column(Modifier.weight(1f).padding(horizontal = 12.dp)) {
                        KitTxt("Private session", KitStyle.BODY, ipod = 15f, weight = FontWeight.SemiBold)
                        KitTxt(if (priv) "On: what you play stays out of your history" else "Off: what you play shapes your mixes", KitStyle.SMALL, ipod = 12f, color = sc.onBgDim)
                    }
                    SwitchPill(priv)
                }
                if (AccountPick.SIGN_OUT in picks) SmallButton("Sign out", { onPick(AccountPick.SIGN_OUT) }, Modifier.fillMaxWidth(), icon = Glyph.LOGOUT)
            }
        }
    }
}

/** Playlists the Playlists screen lists: the account's own and any made here, not the old on-device ones hidden at upgrade;
 * folder/m3u-derived groups only while browsing an iPod in Sync mode. */
fun shownPlaylists(app: com.ipodemu.App): List<com.ipodemu.library.UserPlaylist> =
    app.prefs.hiddenPlaylists.let { hidden -> app.userData.playlists.toList().filter { it.id !in hidden } }
/** The ones a song can be put in: somebody else's is theirs to change (2d1). */
fun ownPlaylists(app: com.ipodemu.App) = shownPlaylists(app).filter { !it.theirs }
fun shownFolderPlaylists(app: com.ipodemu.App): List<com.ipodemu.library.Group> =
    if (app.library.source == com.ipodemu.library.Library.Source.SYNC) app.library.playlists() else emptyList()

/** Finished downloads, newest first, as playable tracks: the Soulseek file itself, or the library's copy once Jellyfin has
 * it (a Lidarr grab); a whole-album download brings in that album's songs. */
fun recentDownloads(app: com.ipodemu.App): List<Track> {
    val lib = app.library
    val out = LinkedHashMap<String, Track>()
    for (d in app.userData.downloads.toList()) {
        val t = lib.resolve(d.path, d.title to d.artist)
        if (t != null) { out.putIfAbsent(t.path, t); continue }
        lib.albums().firstOrNull { it.name.equals(d.album.ifBlank { d.title }, true) && it.tracks.any { x -> com.ipodemu.library.primaryArtist(x.artist) == com.ipodemu.library.primaryArtist(d.artist) } }
            ?.tracks?.forEach { out.putIfAbsent(it.path, it) }
    }
    return out.values.toList()
}

/** Per-song actions on a playlist page: move it up/down/to the top, or take it out (with Undo). */
private fun playlistSongItems(app: App, id: String, t: Track): List<SheetItem> {
    val ud = app.userData; val lib = app.library
    val p = ud.playlists.firstOrNull { it.id == id && !it.theirs } ?: return emptyList()
    val i = p.paths.indexOfFirst { it == t.path || lib.resolve(it, ud.meta[it])?.path == t.path }
    if (i < 0) return emptyList()
    val items = ArrayList<SheetItem>()
    // always all of them, dim where they can do nothing, as the web: the buttons keep their places from song to song (4d7)
    items += SheetItem("Move up", Glyph.CHEVRON) { ud.move(id, i, i - 1) }.also { it.enabled = i > 0 }
    items += SheetItem("Move to top", Glyph.CHEVRON) { ud.move(id, i, 0) }.also { it.enabled = i > 0 }
    items += SheetItem("Move down", Glyph.CHEVRON) { ud.move(id, i, i + 1) }.also { it.enabled = i < p.paths.lastIndex }
    items += SheetItem("Remove from playlist", Glyph.CLOSE) {
        // not gone until the Undo message has run out: Undo just cancels it
        val path = ud.removeLater(id, i)
        if (path != null) app.ui.say("Removed “${t.title}” from ${p.name}", "Undo") { ud.cancelRemoval() }
    }
    return items
}

/** An album on a server shelf, found in this library: by one of its songs, else by name and artist. */
private fun serverAlbum(lib: com.ipodemu.library.Library, a: com.ipodemu.library.RecPick.Album): com.ipodemu.library.Group? {
    val albums = lib.albums()
    a.songs.firstNotNullOfOrNull { lib.resolve(it, null) }?.let { t -> albums.firstOrNull { g -> g.tracks.firstOrNull()?.albumKey == t.albumKey }?.let { return it } }
    val name = a.name.lowercase().replace(com.ipodemu.library.editionRe, "").filter { it.isLetterOrDigit() }
    return albums.firstOrNull { g -> val t = g.tracks.firstOrNull() ?: return@firstOrNull false
        t.albumNormC == name && com.ipodemu.library.primaryArtist(t.albumArtist.ifEmpty { t.artist }) == com.ipodemu.library.primaryArtist(a.artist) }
}

/**
 * Plays song [i] of a Home shelf. A "New" song is not in the library yet: the tap asks for it instead (Autoplay's request path; it joins the
 * queue when it lands), and the shelf's other new songs are left out of what plays.
 */
internal fun playShelf(app: App, tracks: List<Track>, t: Track, title: String) {
    // the card hands over its own song, which is found again by its path in the queue (HomeShelves.startOf), not by its place on the shelf
    val start = com.ipodemu.library.HomeShelves.startOf(tracks, t)
    if (start == null) {
        app.ui.say(if (app.autoplay.fetch(t)) "Getting “${t.title}”: it plays when it arrives" else "Offline downloads aren't set up on this device yet", warn = !app.library.downloadsConfigured())
        return
    }
    val (after, at) = com.ipodemu.library.AutoplaySpread.pressed(start.queue, start.index, found = true)   // (4j7) not followed by its own other versions
    app.player.play(after, at, null, title, from = "home")
}

internal class HomeData(val shelves: List<com.ipodemu.library.HomeShelf>, val moods: List<String>)
internal object HomeCache {
    @Volatile var last: HomeData? = null
    /** Songs thumbed down while Home is up: they leave the shelves at once (the next build leaves them out on its own). */
    val gone = androidx.compose.runtime.mutableStateListOf<String>()
}
/** The phone Home's Quick picks (the server's when it answered, else its own), for the car: the songs on this phone, minus ones thumbed down. */
internal fun quickPicksForCar(app: com.ipodemu.App): List<Track> = carQuickPicks(HomeCache.last?.shelves ?: app.homeSnapshot?.shelves, HomeCache.gone)
internal fun carQuickPicks(shelves: List<com.ipodemu.library.HomeShelf>?, gone: Collection<String>): List<Track> =
    shelves?.firstOrNull { it.id == "quick-picks" }?.tracks.orEmpty().filter { !com.ipodemu.library.HomeShelves.isNew(it) && it.matchKey !in gone }
internal fun hideOnHome(t: Track) { if (t.matchKey !in HomeCache.gone) HomeCache.gone.add(t.matchKey) }

/** What the Search tab shows before anything is typed: shortcuts and genres to tap, instead of an empty page. */
@OptIn(androidx.compose.foundation.layout.ExperimentalLayoutApi::class)
@Composable
private fun SearchIdle(nav: PlayerNav) {
    val app = LocalApp.current
    val lib = app.library
    val rev = LocalLibRev.current
    val newSongs = remember(rev) { lib.recentSongs(5) }
    val newAlbums = remember(rev) { lib.recentAlbums(12) }
    val genres = remember(rev) { lib.genres().filter { it.name.lowercase() !in setOf("genre", "other", "unknown", "") }.sortedByDescending { it.tracks.size }.take(16) }
    // only what is on the screen is built: the whole page used to be built before its first frame, the covers and genres far below included (4l1)
    LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(bottom = 24.dp)) {
        item(key = "top") { Column(Modifier.fillMaxWidth()) {
        MonoLabel("${lib.songs().size} songs · ${lib.albums().size} albums · ${lib.artists().size} artists. Type above to search; anything you don't have shows up under More music, ready to play.",
            Modifier.padding(horizontal = 16.dp, vertical = 4.dp), size = 11f, maxLines = 4)
        var recent by remember { mutableStateOf(app.prefs.recentSearches) }
        if (recent.isNotEmpty()) {
            Row(Modifier.fillMaxWidth().padding(start = 16.dp, end = 8.dp, top = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                // a serif heading like every other section (owner, 25 Nov: the search page should match the rest of the app)
                SerifTitle("Recent searches", Modifier.weight(1f), size = 24f)
                // a quiet word, not a chip (owner, 30 Nov: "…"), as the web's .rs-clear
                Box(Modifier.lively().heightIn(min = 44.dp).clip(RoundedCornerShape(8.dp)).clickable { app.prefs.recentSearches = emptyList(); recent = emptyList() }
                    .semantics { contentDescription = "Clear recent searches" }.padding(horizontal = 8.dp), contentAlignment = Alignment.Center) {
                    KitTxt("Clear", KitStyle.SMALL, ipod = 13f, color = LocalScheme.current.onBgDim)
                }
            }
            // the searches themselves as the web's small square buttons, wrapping under the bar (not a sideways strip of chips like the settings')
            androidx.compose.foundation.layout.FlowRow(Modifier.padding(horizontal = 16.dp, vertical = 8.dp), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                recent.take(12).forEach { r -> SmallButton(r, { app.ui.searchQuery = r }, icon = Glyph.CLOCK) }
            }
        }
        Row(Modifier.horizontalScroll(rememberScrollState()).padding(horizontal = 16.dp, vertical = 8.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            DesignChip("Overview", true, { })
            DesignChip("Songs", false, { nav.push(Screen.Lib(LibKind.SONGS)) })
            DesignChip("Albums", false, { nav.push(Screen.Lib(LibKind.ALBUMS)) })
            DesignChip("Artists", false, { nav.push(Screen.Lib(LibKind.ARTISTS)) })
            DesignChip("Genres", false, { nav.push(Screen.Lib(LibKind.GENRES)) })
            DesignChip("Explore", false, { nav.push(Screen.Library) })
        }
        } }
        item(key = "jump") { Column(Modifier.fillMaxWidth()) {
        SectionHeader("Jump to")
        androidx.compose.foundation.layout.FlowRow(Modifier.padding(horizontal = 16.dp), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            GlossPill("Liked songs", { nav.push(Screen.Detail(DetailKind.FAVORITES)) }, icon = Glyph.HEART, height = 36.dp)
            GlossPill("Recent", { nav.push(Screen.Detail(DetailKind.RECENT)) }, icon = Glyph.CLOCK, height = 36.dp)
            if (app.ui.isAdmin) GlossPill("Offline music", { nav.push(Screen.Downloads) }, icon = Glyph.DOWNLOADED, height = 36.dp)   // admins only (0v)
            GlossPill("Recently added", { nav.push(Screen.Detail(DetailKind.DOWNLOADS)) }, icon = Glyph.PLUS, height = 36.dp)
            GlossPill("Albums", { nav.push(Screen.Lib(LibKind.ALBUMS)) }, icon = Glyph.ALBUM, height = 36.dp)
            GlossPill("Artists", { nav.push(Screen.Lib(LibKind.ARTISTS)) }, icon = Glyph.ARTIST, height = 36.dp)
        }
        } }
        // as the web's Search page before anything is typed
        if (newSongs.isNotEmpty()) item(key = "songs") { Column(Modifier.fillMaxWidth()) {
            SectionHeader("Recently added songs")
            val snap = rememberSnap(app.player, app.prefs)
            newSongs.forEachIndexed { i, t -> TrackRow(t, nav, snap, { val (after, at) = com.ipodemu.library.AutoplaySpread.pressed(newSongs, i, found = true); app.player.play(after, at, null, "Recently added") }) }
            Row(Modifier.padding(horizontal = 16.dp, vertical = 4.dp)) { SmallButton("See all songs", { nav.push(Screen.Lib(LibKind.SONGS)) }) }
        } }
        if (newAlbums.isNotEmpty()) item(key = "albums") { Column(Modifier.fillMaxWidth()) {
            SectionHeader("Recently added albums")
            SideRow(contentPadding = PaddingValues(horizontal = 16.dp), horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                items(newAlbums, key = { it.tracks.first().albumKey }) { g -> AlbumCard(g, Modifier.width(150.dp)) { nav.push(Screen.Detail(DetailKind.ALBUM, g.tracks.first().albumKey)) } }
            }
        } }
        if (genres.isNotEmpty()) item(key = "genres") { Column(Modifier.fillMaxWidth()) {
            SectionHeader("Browse by genre")
            androidx.compose.foundation.layout.FlowRow(Modifier.padding(horizontal = 16.dp), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                genres.forEach { g -> GlossPill(g.name, { nav.push(Screen.Detail(DetailKind.GENRE, g.name)) }, height = 36.dp) }
            }
        } }
    }
}

/** The song's match on MusicBrainz (the open music database): asked only when chosen here; the choice is kept beside the library and never written into the file or Jellyfin. */
fun musicBrainzSheet(app: App, nav: PlayerNav, t: Track) {
    val mb = app.mb; val key = mb.keyOf(t)
    val chosen = mb.overlay.get(key)
    if (chosen == null) { mbSearch(app, nav, t); return }
    val items = ArrayList<SheetItem>()
    lateinit var own: SheetSpec
    // what a row here opens comes back here, and this one goes back to where it came from (4d7)
    val again: () -> Unit = { nav.sheet = own }
    items += SheetItem("Find a different match", Glyph.SEARCH) { mbSearch(app, nav, t); nav.sheet?.let { it.back = again; it.colourOf = own.colourOf } }
    if (chosen.releaseMbid != null || chosen.releaseGroupMbid != null) items += SheetItem("Choose a cover", Glyph.ALBUM) { mbCovers(app, nav, t, chosen); nav.sheet?.let { it.back = again; it.colourOf = own.colourOf } }
    items += SheetItem("View on MusicBrainz", Glyph.SHARE) {
        try { app.startActivity(android.content.Intent(android.content.Intent.ACTION_VIEW, android.net.Uri.parse("https://musicbrainz.org/recording/${chosen.mbid}")).addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK)) }
        catch (_: android.content.ActivityNotFoundException) { app.ui.say("No browser on this phone to open it with", warn = true) }
    }
    if (t.artKey != null && mb.pins.has(t.artKey!!)) items += SheetItem("Use the original cover", Glyph.CLOSE) { mb.originalCover(t); app.ui.say("Original cover back. It shows from the next screen you open.") }
    items += SheetItem("Forget this match", Glyph.CLOSE) { mb.overlay.clear(key); app.ui.say("Match forgotten") }
    own = SheetSpec("MusicBrainz", chosen.title + " - " + chosen.artist + (if (chosen.album.isNotEmpty()) " (" + chosen.album + ")" else ""), items); nav.sheet = own
}

/** Why nothing came: no connection here, or [who] is down or busy (in flight mode it blamed MusicBrainz, 23 Dec, 4d7). */
internal fun noAnswer(who: String, online: Boolean) = if (online) "$who did not answer. Try again in a minute." else "No connection. Try again when this phone is online."

/** The pictures the Cover Art Archive has for the match, to pick one, as on the web. */
@OptIn(androidx.compose.foundation.layout.ExperimentalLayoutApi::class)
private fun mbCovers(app: App, nav: PlayerNav, t: Track, chosen: com.ipodemu.library.mb.MbChoice) {
    val waiting = SheetSpec("Choose a cover", "Looking for pictures…", emptyList()); nav.sheet = waiting
    app.mb.covers(chosen) { found ->
        if (nav.sheet !== waiting) return@covers   // closed or gone back meanwhile
        nav.sheet = if (found.isNullOrEmpty()) SheetSpec("Choose a cover", null, listOf(SheetItem(if (found == null) noAnswer("The Cover Art Archive", app.player.online()) else "The Cover Art Archive has no pictures for this release.", Glyph.CLOSE) { }))
        else SheetSpec("Choose a cover", "From the Cover Art Archive. It changes the cover in FLACie only, never your files.", emptyList(), body = { c ->
            androidx.compose.foundation.layout.FlowRow(Modifier.fillMaxWidth().padding(horizontal = 24.dp, vertical = 12.dp), horizontalArrangement = Arrangement.spacedBy(12.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                found.forEach { (img, small) ->
                    val kind = img.types.joinToString(", ").ifEmpty { "Cover" }
                    Column(Modifier.lively().width(96.dp).clip(RoundedCornerShape(10.dp)).clickable {
                        nav.sheet = null; app.ui.say("Getting that cover…")
                        app.mb.useCover(t, img) { ok -> app.ui.say(if (ok) "Cover replaced. It shows from the next screen you open." else "That picture could not be fetched.", warn = !ok) }
                    }.semantics(mergeDescendants = true) { contentDescription = "Use this cover: $kind" }, horizontalAlignment = Alignment.CenterHorizontally) {
                        androidx.compose.foundation.Image(small, null, Modifier.size(96.dp).clip(RoundedCornerShape(10.dp)), contentScale = androidx.compose.ui.layout.ContentScale.Crop)
                        KitTxt(kind, KitStyle.SMALL, ipod = 12f, color = c.dim, maxLines = 3, modifier = Modifier.padding(top = 4.dp))
                    }
                }
            }
        })
        nav.sheet?.let { it.back = waiting.back; it.colourOf = waiting.colourOf }
    }
}

private fun mbSearch(app: App, nav: PlayerNav, t: Track) {
    val waiting = SheetSpec("MusicBrainz", "Looking it up…", emptyList()); nav.sheet = waiting
    app.mb.search(t) { ranked ->
        if (nav.sheet !== waiting) return@search   // closed or gone back meanwhile: the answer never opens over something else
        val items = ArrayList<SheetItem>()
        if (ranked == null) items += SheetItem(noAnswer("MusicBrainz", app.player.online()), Glyph.CLOSE) { }
        else if (ranked.isEmpty()) items += SheetItem("MusicBrainz knows nothing like this song.", Glyph.CLOSE) { }
        else for ((c, score) in ranked) items += SheetItem("${score.toInt()}%  ${c.title} - ${c.artist}" + (if (c.album.isNotEmpty()) " (${c.album})" else "") + (c.year?.let { "  $it" } ?: ""), Glyph.NOTE) {
            app.mb.overlay.set(app.mb.keyOf(t), c); app.ui.say("Matched: ${c.title}")
        }
        nav.sheet = SheetSpec("MusicBrainz match", "How well each fits this song. FLACie asks MusicBrainz only when you press this, and never changes your files or your library.", items).also { it.back = waiting.back; it.colourOf = waiting.colourOf }
    }
}

/** The stars of a song: five to one, and clear. Kept in the profile (every device sees them) and written to Jellyfin. */
fun ratingSheet(app: App, t: Track): SheetSpec {
    val cur = app.userData.rating(t)
    val items = ArrayList<SheetItem>()
    for (n in 5 downTo 1) items += SheetItem(RatingStore.label(n), Glyph.STAR, selected = n == cur) { app.userData.setRating(t, n); app.ui.say("Rated “${t.title}”: " + RatingStore.label(n)) }
    if (cur > 0) items += SheetItem("Clear the rating", Glyph.CLOSE) { app.userData.setRating(t, 0) }
    return SheetSpec("Rate", t.title, items)
}

/** Search's recent searches, by the web's rules (UserSession.AddRecentSearch). */
object RecentSearches {
    fun add(list: List<String>, query: String): List<String> {
        val q = query.trim()
        if (q.length < 2 || q.length > 200) return list   // (a pasted page is no search to keep, and these go up with the account)
        return listOf(q) + list.filter { !it.equals(q, ignoreCase = true) && !q.startsWith(it, ignoreCase = true) }.take(9)
    }
}

/** Clears the queue and offers it back: Undo puts the same songs back, on the same song at the same second, paused. */
fun clearQueueWithUndo(app: com.ipodemu.App) {
    val p = app.player
    val list = p.queueTracks(); val at = p.exo.currentMediaItemIndex; val ms = p.positionMs
    p.clearQueue()
    if (list.isEmpty()) return
    app.ui.say("Cleared Up next", "Undo") { p.playFrom(list, at.coerceIn(0, list.size - 1), ms, paused = true) }
}

/** Home's one-time welcome: where Home, Search, Library and Retro are, in a few lines. */
/** The server admin's setup guide on Home (item 39, owner 30 Nov: "…"), as the web's:
 *  five steps, each with where it is set; Done puts it away on this phone. */
@Composable
private fun AdminGuideCard(nav: PlayerNav) {
    val app = LocalApp.current
    val sc = LocalScheme.current
    var done by remember { mutableStateOf(app.prefs.adminGuided) }
    if (done) return
    Column(Modifier.padding(horizontal = 16.dp, vertical = 8.dp).fillMaxWidth().clip(RoundedCornerShape(20.dp)).background(Color(0x14FFFFFF)).padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)) {
        SerifTitle("Setting up FLACie", size = 28f, italicWords = 1)
        val steps = listOf(
            Triple("Your music", "Add a NAS or check where songs come from.", "Library settings" to { nav.push(Screen.Settings) }),
            Triple("Getting new songs", "Where songs are fetched from and where they are saved.", "Downloads" to { nav.push(Screen.Settings) }),
            Triple("Who can do what", "Everyone can import playlists and play everything. Fetching songs they don't have is for the accounts you allow.", null),
            Triple("The DJ and Alexa", "An AI DJ that talks between songs, and asking Alexa to play.", "DJ settings" to { nav.push(Screen.Settings) }),
            Triple("Devices and Jams", "Move the music between phones, PCs and speakers, or listen together.", "Devices" to { app.ui.devicesOpen = true }),
        )
        // on a narrow phone (an S22 is 360 wide) the button goes under its words, which then keep the card's width (owner, 4 Dec: "…")
        BoxWithConstraints(Modifier.fillMaxWidth()) {
            val stack = maxWidth < 420.dp
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                steps.forEachIndexed { i, (title, what, go) ->
                    Row(verticalAlignment = if (stack) Alignment.Top else Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        KitTxt("${i + 1}", KitStyle.BODY, ipod = 15f, weight = FontWeight.Bold, color = sc.onBgDim)
                        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                            Column {
                                KitTxt(title, KitStyle.BODY, ipod = 15f, weight = FontWeight.Bold)
                                KitTxt(what, KitStyle.SMALL, ipod = 13f, color = sc.onBgDim, maxLines = 4)
                            }
                            if (stack) go?.let { (label, action) -> SmallButton(label, action) }
                        }
                        if (!stack) go?.let { (label, action) -> SmallButton(label, action) }
                    }
                }
            }
        }
        SmallButton("Done", { done = true; app.prefs.adminGuided = true }, selected = true)
    }
}

@Composable
private fun WelcomeCard(onDone: () -> Unit) {
    val sc = LocalScheme.current
    Column(Modifier.padding(horizontal = 16.dp, vertical = 8.dp).fillMaxWidth().clip(RoundedCornerShape(20.dp)).background(Color(0x14FFFFFF)).padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        SerifTitle("Welcome to FLACie", size = 28f, italicWords = 1)
        KitTxt("Home has what you played last and new picks every day.", KitStyle.SMALL, ipod = 14.5f, color = sc.onBg, maxLines = 3)
        KitTxt("Search finds anything in your library, and anything you don't have yet, ready to play.", KitStyle.SMALL, ipod = 14.5f, color = sc.onBg, maxLines = 3)
        // the web's three lines word for word (parity list 1j); its "Press ? for the keyboard shortcuts" is for a keyboard, so not here
        KitTxt("Retro (the cassette button in the player) plays your music on a classic-style music player.", KitStyle.SMALL, ipod = 14.5f, color = sc.onBg, maxLines = 3)
        DesignChip("Got it", true, onDone)
    }
}

/** Whether Home's welcome has been put away: one observed value for the whole app (read from the settings once), so Got it hides it everywhere at
 * once and it never comes back when the list is scrolled or the tab changed. */
private var welcomedState: androidx.compose.runtime.MutableState<Boolean>? = null
private fun welcomed(app: com.ipodemu.App): androidx.compose.runtime.MutableState<Boolean> =
    welcomedState ?: androidx.compose.runtime.mutableStateOf(app.prefs.welcomed).also { welcomedState = it }


/** A mood as a card (owner, 12 Nov): deep colours so the white name always reads, a fan of the mood's own covers on the right, a ring when chosen; a glow
 *  wanders inside and light sweeps across now and then (AliveMotion). */
@Composable
private fun MoodTile(name: String, hue: Int, on: Boolean, covers: List<String>, modifier: Modifier, onClick: () -> Unit) {
    val h = (hue * 57 + 150) % 360f
    Box(
        modifier.lively().riseIn(delayMs = hue * 55, riseDp = 18f).height(112.dp).clip(RoundedCornerShape(20.dp))
            .background(Brush.linearGradient(listOf(Color.hsl(h, .30f, .11f), Color.hsl((h + 50) % 360f, .34f, .20f))))
            .blob(Color.hsl((h + 60) % 360f, .9f, .7f), hue).sheen(hue)
            .then(if (on) Modifier.border(3.dp, LocalScheme.current.onBg, RoundedCornerShape(20.dp)) else Modifier)
            .semantics { contentDescription = name; role = androidx.compose.ui.semantics.Role.Button; selected = on }.clickable(onClick = onClick),
    ) {
        // the fan: up to three covers, turned a little each way
        for ((k, art) in covers.withIndex()) {
            val (dx, dy, rot) = listOf(Triple(-52, 20, -14f), Triple(-28, 8, -3f), Triple(-6, 18, 10f))[k]
            ArtImage(art, Modifier.align(Alignment.TopEnd).offset(x = dx.dp, y = dy.dp).size(48.dp).graphicsLayer { rotationZ = rot; alpha = if (k == 2) 1f else .85f }, thumb = true, corner = 9.dp)
        }
        KitTxt(name, KitStyle.BODY, ipod = 18f, modifier = Modifier.align(Alignment.BottomStart).padding(16.dp), color = Color.White, weight = FontWeight.ExtraBold, maxLines = 1)
    }
}

/** The artists played most (from the play history), each with a cover of theirs: Home's "Artists on repeat". */
internal fun repeatArtists(app: com.ipodemu.App, lib: com.ipodemu.library.Library): List<Pair<String, String?>> {
    // ranked as the web's "Artists on repeat" (HomeBuilder.TopArtists, parity list 1j): plays here and in Jellyfin, favourites and playlists, not only
    // the last 300 plays on this phone
    val top = try { com.ipodemu.library.QuickPicks.topArtists(lib, app.userData, com.ipodemu.library.TasteData.jf, 24) } catch (_: Exception) { emptyList() }
    if (top.isEmpty()) return emptyList()
    val byArtist = HashMap<String, Track>()
    for (t in lib.songs()) if (t.artKey != null) byArtist.putIfAbsent(com.ipodemu.library.primaryArtist(t.artist), t)
    return top.mapNotNull { name -> byArtist[com.ipodemu.library.primaryArtist(name)]?.let { it.artist to it.artKey } }.take(12)
}


/** An album in its order with its missing songs streaming in their places, and where the pressed one is in it. */
internal fun albumWhole(tracks: List<Track>, missingBefore: Map<Int, List<Pair<String, String>>>, pressed: Pair<String, String>, stream: (Pair<String, String>) -> Track?): Pair<List<Track>, Int> {
    val out = ArrayList<Track>(); var at = 0
    for (i in 0..tracks.size) {
        missingBefore[i]?.forEach { m -> stream(m)?.let { if (m == pressed) at = out.size; out.add(it) } }
        tracks.getOrNull(i)?.let { out.add(it) }
    }
    return out to at
}

/** An album's songs are asked for three at a time (4l8). */
private val albumHearing = kotlinx.coroutines.sync.Semaphore(3)

/** What a missing song would play as, once FLACie Web has found it (4l8): asked while its row is on screen, three times at most; null until then. */
@Composable
private fun rememberHeard(title: String, artist: String, gate: kotlinx.coroutines.sync.Semaphore, plays: String? = null): com.ipodemu.library.TapToEar.Info? {
    val app = LocalApp.current
    val online = rememberOnline()
    val track = remember(title, artist, online) { otherSongs(app)?.invoke(com.ipodemu.library.RadioStations.Song(title, artist, 0)) } ?: return null
    var info by remember(track.path) { mutableStateOf(com.ipodemu.library.TapToEar.known(track)) }
    LaunchedEffect(track.path) {
        val web = com.ipodemu.library.FlacieWebClient(app.prefs)
        var tries = 0
        while (info == null && tries++ < 3) {
            if (tries > 1) delay(1_500)   // (the server looks on past its first answer, so the next one often has it)
            gate.acquire()
            val got = try { web.hasStreamOrStop(artist, title, 0) } catch (e: kotlinx.coroutines.CancellationException) { throw e } catch (_: Exception) { null } finally { gate.release() }
            if (got != null) { com.ipodemu.library.TapToEar.remember(track, got); info = got; com.ipodemu.library.TapToEar.found(com.ipodemu.library.aheadKey(artist, title), got, System.currentTimeMillis()) }
        }
        // its first bytes too, while the row is on the screen and the line is free: its tap then starts from the phone (4r7)
        if (info != null && plays != null && !com.ipodemu.library.TapWarm.paid()) { gate.acquire(); try { com.ipodemu.library.TapToEar.warm?.invoke(plays) } catch (e: kotlinx.coroutines.CancellationException) { throw e } catch (_: Exception) { } finally { gate.release() } }
    }
    return info
}

/** Where an album's missing songs go among the songs here: before the first song with a later place (disc, then track number), else at the end. */
/** The album whole and in order (4l0): the songs here, and between them the ones that are no file here, as songs that play, with their place, their length and the album's cover. */
internal fun wholeAlbum(tracks: List<Track>, missing: List<com.ipodemu.library.WebCatalog.Song>, other: (com.ipodemu.library.RadioStations.Song) -> Track?): List<Track> {
    val head = tracks.firstOrNull() ?: return tracks
    val before = missing.groupBy { c -> placeBefore(tracks, c) }
    fun at(i: Int) = before[i].orEmpty().mapNotNull { c -> other(com.ipodemu.library.RadioStations.Song(c.title, c.artist, c.durationMs))?.copy(album = head.album, albumArtist = head.albumArtist, trackNo = c.trackNo, discNo = c.discNo, artKey = head.artKey) }
    return (tracks.flatMapIndexed { i, t -> at(i) + t } + at(tracks.size)).distinctBy { it.path }
}

private fun placeBefore(tracks: List<Track>, c: com.ipodemu.library.WebCatalog.Song): Int =
    tracks.indexOfFirst { it.discNo > c.discNo || (it.discNo == c.discNo && it.trackNo > c.trackNo) }.let { if (it < 0) tracks.size else it }

internal fun missingPlaces(tracks: List<Track>, missing: List<com.ipodemu.library.WebCatalog.Song>): Map<Int, List<Pair<String, String>>> =
    missing.groupBy { c -> placeBefore(tracks, c) }
        .mapValues { (_, l) -> l.map { it.title to it.artist } }


/** A hand-made playlist's edit page (owner, 26 Nov: a page of its own, just the songs and their options): its name to rename, then every song
 *  full width with download, remove and a ≡ handle to drag it to a new place (saved when it is let go). */
@OptIn(androidx.compose.foundation.layout.ExperimentalLayoutApi::class)
@Composable
private fun EditPlaylistScreen(id: String, nav: PlayerNav, snap: PlayerSnap) {
    val app = LocalApp.current
    val ud = app.userData; val lib = app.library
    val sc = LocalScheme.current
    val libRev = rememberLibRev(lib)
    val pl = ud.playlists.firstOrNull { it.id == id }
    val theirs = pl?.theirs == true
    val tracks = remember(id, libRev, ud.listsRev) { ud.visiblePaths(id).mapNotNull { p -> lib.resolve(p, ud.meta[p]) } }
    // a copy of the order that follows the finger, keyed by song so the row being dragged keeps its gesture as it changes place
    var order by remember(tracks) { mutableStateOf(tracks.withIndex().map { (k, t) -> "${t.path}#$k" to t }) }
    var dragKey by remember { mutableStateOf<String?>(null) }
    var dragDy by remember { mutableStateOf(0f) }
    var dragFrom by remember { mutableStateOf(-1) }
    var rowH by remember { mutableStateOf(0f) }
    fun drop() {
        val k = dragKey ?: return
        val to = order.indexOfFirst { it.first == k }; val from = dragFrom
        dragKey = null; dragDy = 0f
        if (from >= 0 && to >= 0 && from != to) {
            val a = playlistIndexOf(app, id, tracks[from]); val b = playlistIndexOf(app, id, tracks[to])
            if (a >= 0 && b >= 0) ud.move(id, a, b)
        }
    }
    Column(Modifier.fillMaxSize().ownGround().pageGround()) {
        TopBar("Edit playlist", nav, showBack = true) { TopAction(Glyph.CHECK, "Done") { nav.pop() } }
        if (pl == null) { EmptyState("This playlist isn't there any more.", glyph = Glyph.LIST, detail = "It may have been deleted on another device."); return@Column }
        LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(start = 12.dp, end = 4.dp, bottom = 24.dp)) {
            item(key = "name") {
                // the web's Edit page, without its separate header card (owner, 13 Dec, 1b7: "…"): the name and its note on the page, Rename the web's pencil button beside them
                Row(Modifier.fillMaxWidth().padding(start = 4.dp, end = 8.dp, bottom = 8.dp).padding(horizontal = 4.dp, vertical = 8.dp),
                    verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    Column(Modifier.weight(1f)) {
                        KitTxt(pl.name, KitStyle.SECTION, ipod = 20f, weight = FontWeight.SemiBold, maxLines = 3)
                        KitTxt(if (theirs) "${songCount(tracks.size)} · only its maker can change it" else "${songCount(tracks.size)} · hold ≡ and drag to move a song", KitStyle.SMALL, ipod = 13f, color = sc.onBgDim, maxLines = 3)
                    }
                    if (!theirs) SmallButton("Rename", { nav.nameDialogRename = pl.name; nav.nameDialog = { n -> ud.rename(id, n) } }, icon = Glyph.PENCIL)
                }
            }
            // the playlist's own settings and actions, which used to hide behind More on its page
            item(key = "opts") {
                Column(Modifier.padding(start = 4.dp, end = 8.dp, bottom = 12.dp)) {
                    if (tracks.isNotEmpty()) KeepNewSongsSwitch(tracks, id)
                    androidx.compose.foundation.layout.FlowRow(Modifier.padding(top = 8.dp), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        if (!theirs) DesignChip("Remove duplicates", false, {
                            val n = ud.removeDuplicates(id) { p -> lib.resolve(p, ud.meta[p])?.matchKey ?: p }
                            app.ui.say(if (n == 0) "No duplicates in this playlist" else "Removed $n duplicate${if (n == 1) "" else "s"}", warn = n == 0)
                        }, icon = Glyph.CHECK)
                        // red, as the web's: the one button here that can't be taken back
                        SmallButton("Delete playlist", {
                            nav.sheet = SheetSpec("Delete “${pl.name}”?", "${com.ipodemu.library.offline.OfflineMath.songs(tracks.size)}. This can't be undone here.", listOf(
                                SheetItem("Delete", Glyph.CLOSE) { ud.deletePlaylist(id); nav.pop(); nav.pop() }, SheetItem("Keep it", Glyph.CHECK) { }))
                        }, icon = Glyph.CLOSE)
                    }
                }
            }
            itemsIndexed(order, key = { _, kt -> kt.first }) { i, kt ->
                val (k, t) = kt
                val dragging = k == dragKey
                // TalkBack's twin of the web's "press Up/Down" on the Edit page: a song moves one place without a drag
                fun step(by: Int): Boolean {
                    val to = i + by; if (to !in order.indices) return false
                    val a = playlistIndexOf(app, id, order[i].second); val b = playlistIndexOf(app, id, order[to].second)
                    if (a < 0 || b < 0) return false
                    order = order.toMutableList().apply { add(to, removeAt(i)) }; ud.move(id, a, b); return true
                }
                val done = app.offline.peek(t.path)?.state == com.ipodemu.library.offline.OfflineState.DONE
                // the kit's song row: a 52 cover, the title over artist · album (as the web's Edit page); dragging lifts it (bigger, a shadow)
                Row(Modifier.fillMaxWidth().zIndex(if (dragging) 1f else 0f)
                    .graphicsLayer { translationY = if (dragging) dragDy else 0f; shadowElevation = if (dragging) 24f else 0f; val s = if (dragging) 1.02f else 1f; scaleX = s; scaleY = s }
                    // the songs sit in one rounded card with a thin line between them, as the web's Edit list
                    .padding(end = 8.dp)
                    .background(if (dragging) sc.onBg.copy(alpha = .14f) else sc.onBg.copy(alpha = .05f),
                        when { order.size == 1 -> RoundedCornerShape(18.dp); i == 0 -> RoundedCornerShape(topStart = 18.dp, topEnd = 18.dp); i == order.lastIndex -> RoundedCornerShape(bottomStart = 18.dp, bottomEnd = 18.dp); else -> RoundedCornerShape(0.dp) })
                    .drawBehind { if (i > 0 && !dragging) drawLine(sc.onBg.copy(alpha = .08f), androidx.compose.ui.geometry.Offset(12.dp.toPx(), 0f), androidx.compose.ui.geometry.Offset(size.width - 12.dp.toPx(), 0f), 1.dp.toPx()) }
                    .onSizeChanged { rowH = it.height.toFloat() }
                    .semantics { if (!theirs) customActions = listOfNotNull(
                        if (i > 0) androidx.compose.ui.semantics.CustomAccessibilityAction("Move up") { step(-1) } else null,
                        if (i < order.lastIndex) androidx.compose.ui.semantics.CustomAccessibilityAction("Move down") { step(1) } else null) }
                    .padding(start = 10.dp, top = 8.dp, bottom = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                    ArtImage(t.artKey, Modifier.size(52.dp), corner = 10.dp)
                    Column(Modifier.weight(1f).padding(horizontal = 12.dp)) {
                        KitTxt(t.title, KitStyle.BODY, ipod = 16f, weight = FontWeight.SemiBold, maxLines = 1)
                        KitTxt(listOf(t.artist, t.album).filter { it.isNotBlank() }.joinToString(" · "), KitStyle.SMALL, ipod = 14f, color = sc.onBgDim, maxLines = 2)
                    }
                    PlaylistEditButtons(downloaded = done, editable = !theirs, handle = Modifier.pointerInput(k) {
                        detectDragGestures(
                            onDragStart = { dragKey = k; dragDy = 0f; dragFrom = order.indexOfFirst { it.first == k } },
                            onDragEnd = { drop() }, onDragCancel = { drop() },
                        ) { change, amount ->
                            change.consume(); dragDy += amount.y
                            val cur = order.indexOfFirst { it.first == k }
                            // past half a row the song takes its neighbour's place, and the offset carries on from there
                            if (rowH > 0f && dragDy > rowH / 2 && cur in 0 until order.lastIndex) { order = order.toMutableList().apply { add(cur + 1, removeAt(cur)) }; dragDy -= rowH }
                            else if (rowH > 0f && dragDy < -rowH / 2 && cur > 0) { order = order.toMutableList().apply { add(cur - 1, removeAt(cur)) }; dragDy += rowH }
                        }
                    },
                        onDownload = { askQuality(app, nav, 1) { k -> app.offline.enqueue(listOf(t), com.ipodemu.library.offline.OfflineReason.MANUAL, want = k) } },
                        onRemove = { val a = playlistIndexOf(app, id, t)
                            if (a >= 0 && ud.removeLater(id, a) != null) app.ui.say("Removed “${t.title}” from ${pl.name}", "Undo") { ud.cancelRemoval() } })
                }
            }
        }
    }
}

/** Where [t] sits in the saved playlist (it can hold songs this library hasn't got, so a page's index isn't the playlist's); -1 if it isn't there. */
private fun playlistIndexOf(app: App, id: String, t: Track): Int {
    val ud = app.userData; val lib = app.library
    return ud.playlists.firstOrNull { it.id == id }?.paths?.indexOfFirst { it == t.path || lib.resolve(it, ud.meta[it])?.path == t.path } ?: -1
}

/** One library with source tags (ONE APP consolidate, docs/plans/one-app-consolidate.md): the Jellyfin, Plex and NAS lists are Songs with that
 *  source's chip on. Pure, unit-tested (OneLibraryTest). */
object OneLibrary {
    fun sourceOf(kind: LibKind): com.ipodemu.library.TrackSource? = when (kind) {
        LibKind.JELLYFIN -> com.ipodemu.library.TrackSource.JELLYFIN
        LibKind.PLEX -> com.ipodemu.library.TrackSource.PLEX
        LibKind.NAS -> com.ipodemu.library.TrackSource.NAS
        else -> null
    }
    fun title(kind: LibKind): String = if (sourceOf(kind) != null) "Songs" else kind.title
}


/**
 * How far a search lifts the person's own song among close matches (SearchRank.MAX_BOOST): a favourite most, a copy on the phone and a good
 * rating some (owner, 3 Dec: "…"). The web's UserSession.SearchBoost.
 */
internal fun searchBoost(app: com.ipodemu.App): (com.ipodemu.library.Track) -> Int = { t ->
    (if (app.userData.isFavorite(t)) 30 else 0) + (if (app.offline.isDownloaded(t.path)) 10 else 0) + (if (app.userData.rating(t) >= 4) 10 else 0)
}

/** A SoundCloud title that names a version (the web's Remixes.IsRemix, roughly): "Remix · " before its uploader. */
private val REMIX_WORD = Regex("(?i)\b(remix|edit|bootleg|flip|vip|rework|refix|mashup|hardtekk|tekk|sped up|slowed|nightcore)\b")
