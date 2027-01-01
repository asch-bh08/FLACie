package com.ipodemu

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue

/** Observable UI preferences for the Compose player; every change is written through to [Prefs]. */
class UiState(private val prefs: Prefs) {
    /** Bumped whenever anything that affects styling changes (model, colour, view...). */
    var rev by mutableIntStateOf(0)
        private set

    /** 0 = Modern (default), 1 = iPod; see [Prefs.uiTheme]. */
    var uiTheme by mutableIntStateOf(prefs.uiTheme)
        private set
    val ipodTheme: Boolean get() = uiTheme == 1
    /** 2 = Sync mode: browse/edit a real iPod through ipodsync (player/SyncModeUi.kt). */
    val syncMode: Boolean get() = uiTheme == 2
    /** Account sign-in overlay (Settings > Account, or first-run). */
    var accountOpen by mutableStateOf(false)
    var devicesOpen by mutableStateOf(false)
    /** The mini bar was closed with its ✕: the song is the cover in the tabs until another song is picked or the app starts again (not saved). */
    /** Whether a page's header shows the song's chip right now (MiniDock.HeaderChip): if not, the pinned one at the top right does. */
    val headerChipShown: Boolean get() = headerChips.isNotEmpty()
    // which pages' header chips are on screen, by owner: going page to page, the old page's goodbye can come after the new page has said its
    // chip is showing, and a single on/off then put the pinned chip up as well (review, 8 Dec)
    private val headerChips = androidx.compose.runtime.mutableStateListOf<Any>()
    fun headerChip(owner: Any, shown: Boolean) { if (shown) { if (owner !in headerChips) headerChips.add(owner) } else headerChips.remove(owner) }
    // the places on screen that can say a short message themselves (Now Playing's chip, the bar's second line: Says.kt), by owner, as the header chips above
    internal val speakers = com.ipodemu.player.Speakers()
    var miniTucked by mutableStateOf(false)
        private set
    /** True once the bar has been folded away: its next coming back grows out of the cover in the tabs instead of sliding up. */
    var miniTuckedOnce = false
        private set
    fun tuckMini(v: Boolean) { if (v) miniTuckedOnce = true; miniTucked = v }
    /** Settings: the cover in the tabs always, the bar never (see [Prefs.miniCoverOnly]). */
    var miniCoverOnly by mutableStateOf(prefs.miniCoverOnly)
        private set
    fun changeMiniCoverOnly(v: Boolean) { prefs.miniCoverOnly = v; miniCoverOnly = v }
    /** The full-screen remote for music playing on another device (RemoteUi.kt). */
    var remoteOpen by mutableStateOf(false)
    /** The device the remote shows when it was opened from its bar or its card in Devices; null lets it pick the one playing. */
    var remoteId by mutableStateOf<String?>(null)
    var jamOpen by mutableStateOf(false)
    /** Car mode (CarMode.kt): the full-screen player with bigger controls and the cover swiping through every graph. */
    var carOpen by mutableStateOf(false)
    /** Search text, kept while switching tabs. */
    var searchQuery by mutableStateOf("")
    /** The song a pasted link named, for as long as the search box holds the search for it (1d2). */
    var linkedSong by mutableStateOf<com.ipodemu.library.LinkAnswers.Song?>(null)
    /** The album or playlist a pasted link named, with that link: Search shows what its name finds under it (4l2). */
    var linkedList by mutableStateOf<Pair<String, com.ipodemu.library.LinkAnswers.ListOf>?>(null)
    var viewMode by mutableIntStateOf(0)
        private set
    var model by mutableStateOf(prefs.model)
        private set
    var colorway by mutableIntStateOf(prefs.colorway)
        private set
    var dynamicColor by mutableStateOf(prefs.dynamicColor)
        private set
    /** True for administrators of the FLACie server (or on a phone with no server, for the signed-in user): the Dashboard and the Hi-Res download are theirs. */
    var isAdmin by mutableStateOf(false)
    /** The message at the bottom of the screen ("Added to X", with Undo), drawn by SnackHost. */
    var snack by mutableStateOf<com.ipodemu.player.Snack?>(null)
    /** An invite that came in (2c6): the notice at the top of the app until Join or Not now. */
    /** The playlist whose Share sheet is open (2d1). */
    var sharingPlaylist by mutableStateOf<String?>(null)
    var invite by mutableStateOf<com.ipodemu.library.Invite?>(null)
    /** A page the DJ was asked to show ("lyrics", "settings"...), until the screen has opened it (AppRoot); [djPart] is the tab or menu of Now Playing in it. */
    var djPage by androidx.compose.runtime.mutableStateOf<String?>(null)
    var djPart by androidx.compose.runtime.mutableStateOf<String?>(null)
    /** The page on the screen now, for the DJ (AppRoot sets it; DjPages.pathOf); read on the main thread. */
    var pageNow: (() -> String?)? = null
    /** The tab Explore opens on ("Charts"), until it has. */
    var exploreTab by androidx.compose.runtime.mutableStateOf<String?>(null)

    fun say(text: String, actionLabel: String? = null, warn: Boolean = false, glyph: com.ipodemu.player.Glyph? = null, ms: Long? = null, action: (() -> Unit)? = null) { snack = com.ipodemu.player.Snack(text, actionLabel, action, warn, glyph, ms) }
    /** True while the app is on the screen with the place its messages are drawn in (SnackHost sets it). */
    @Volatile internal var snackSeen = false
    /** [say] for what the player and the Jam have to tell, which also happens with the app off the screen or under a full screen of its own: there Android's own note says it. */
    fun sayAnywhere(ctx: android.content.Context, text: String, warn: Boolean = false, glyph: com.ipodemu.player.Glyph? = null, ms: Long? = null) {
        if (com.ipodemu.player.Snack.inApp(snackSeen, over = carOpen || remoteOpen || recogniseOpen)) say(text, warn = warn, glyph = glyph, ms = ms)
        else android.widget.Toast.makeText(ctx, text, android.widget.Toast.LENGTH_LONG).show()
    }
    /** A Spotify or Deezer playlist link shared to FLACie (MainActivity): Playlists opens its link box with it; null once taken. */
    var sharedLink by mutableStateOf<String?>(null)
    var sharedLinkRequest by mutableIntStateOf(0)
    /** Bumped when the downloads notice is tapped: the app opens Offline music. */
    var openDownloadsRequest by mutableIntStateOf(0)
    /** "What's this song?" (owner, 6 Dec, RecogniseUi.kt): full screen over everything, from the search box's wave, the DJ panel, the shortcut or the tile. */
    var recogniseOpen by mutableStateOf(false)
    /** Open "What's this song?" on the last background answer ([com.ipodemu.player.RecogniseListen.Last]) instead of listening again. */
    var recogniseShowLast by mutableStateOf(false)
    /** A place to open, asked from outside the screens (an app shortcut, the "Search for it" of What's this song?): one of the OPEN_ names; the
     *  player takes it and sets it back to null. */
    var openRequest by mutableStateOf<String?>(null)
    /** Home is showing its search results (it took over the page as the person typed); Back or ✕ gives Home back. */
    var homeSearching by mutableStateOf(false)
    /** The cover chosen on Home's infinity selector: Home takes its colours (mockup 23). */
    var homePickArt by mutableStateOf<String?>(null)
    /** The last page's cover that had a colour to wear: with nothing playing, the pages without one of their own wear it (3u9). */
    var seenArt by mutableStateOf<String?>(null)
    var pickerOpen by mutableStateOf(false)
    /** Sync mode setup overlay (Settings > Sync), same pattern as [pickerOpen]. */
    var syncSetupOpen by mutableStateOf(false)
    /** Jellyfin/Plex/NAS direct-connect setup overlays (Settings > Jellyfin/Plex/NAS), same pattern as [syncSetupOpen]. */
    var jellyfinSetupOpen by mutableStateOf(false)
    var plexSetupOpen by mutableStateOf(false)
    var nasSetupOpen by mutableStateOf(false)
    var lidarrSetupOpen by mutableStateOf(false)
    var downloadsOpen by mutableStateOf(false)
    /** Headphone test (Settings > Headphone test). */
    var headphonesOpen by mutableStateOf(false)
    var importOpen by mutableStateOf(false)
    /** Bumped by the L1/R1 shoulder buttons while the picker is open (-1 / +1 via [pickerStepDir]) to cycle the carousel. */
    var pickerStep by mutableStateOf(0)
    var pickerStepDir = 0
    fun stepPicker(d: Int) { pickerStepDir = d; pickerStep++ }
    /** Incremented to ask the player UI to show its full Now Playing screen. */
    var nowPlayingRequest by mutableIntStateOf(0)
        private set
    fun requestNowPlaying() { nowPlayingRequest++ }

    /** True when the click-wheel view (IpodView) is what is on screen: a wheel mode with an iPod that has a wheel. */
    val wheelActive: Boolean get() = ipodTheme && viewMode >= 2 && !com.ipodemu.theme.Themes.model(model).touch

    /** Only combinations that exist: touch iPods have no wheel views; a wheel iPod in a body shows the wheel OS, not the Player. */
    private fun fixedViewMode(v: Int, m: com.ipodemu.theme.Model): Int = when {
        m.touch -> when (v) { 2 -> 0; 3 -> 1; else -> v }
        else -> if (v == 1) 3 else v
    }
    private fun normalise() {
        val v = fixedViewMode(prefs.viewMode, com.ipodemu.theme.Themes.model(prefs.model))
        if (v != prefs.viewMode) prefs.viewMode = v
    }

    fun changeViewMode(v: Int) { prefs.viewMode = fixedViewMode(v, com.ipodemu.theme.Themes.model(prefs.model)); viewMode = prefs.viewMode; rev++ }
    fun changeModel(id: String) {
        prefs.model = id; model = id; colorway = 0
        normalise(); viewMode = prefs.viewMode
        rev++
    }
    fun changeTheme(t: Int) { prefs.uiTheme = t; uiTheme = t; rev++ }
    fun changeColorway(i: Int) { prefs.colorway = i; colorway = i; rev++ }
    fun changeDynamic(on: Boolean) { prefs.dynamicColor = on; dynamicColor = on; rev++ }
    /** Called after code outside Compose (the wheel UI's own settings) changed prefs. */
    var loginMode by mutableStateOf(prefs.loginMode); private set
    fun setLogin(mode: String) { prefs.loginMode = mode; loginMode = mode }
    val guest: Boolean get() = loginMode == "guest"
    /** Permission state for the screens, kept current by MainActivity ([permissions]); [permissionReason] raises the "why we ask" card. */
    var mediaAccess by mutableStateOf(Access.GRANTED)
    var notifAccess by mutableStateOf(Access.GRANTED)
    var permissionReason by mutableStateOf<Need?>(null)
    var permissions: PermissionActions? = null

    fun refreshFromPrefs() { com.ipodemu.player.Tweaks.load(prefs); normalise(); uiTheme = prefs.uiTheme; viewMode = prefs.viewMode; model = prefs.model; colorway = prefs.colorway; dynamicColor = prefs.dynamicColor; rev++ }

    init { refreshFromPrefs() }   // last: all state fields must exist first

    companion object {
        const val OPEN_SEARCH = "search"
        const val OPEN_FAVOURITES = "favourites"
        const val OPEN_DJ = "dj"
    }
}
