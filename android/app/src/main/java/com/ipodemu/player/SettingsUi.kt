package com.ipodemu.player

import androidx.compose.foundation.layout.heightIn
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.graphics.Brush
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.withLock
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.semantics.ProgressBarRangeInfo
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.progressBarRangeInfo
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.setProgress
import kotlin.math.roundToInt
import com.ipodemu.library.AudioFacts
import com.ipodemu.theme.Themes

private val VIEW_NAMES = listOf("Modern Player", "Device", "Wheel Fullscreen", "Device")

@Composable
fun SettingsScreen(nav: PlayerNav, dashboard: Boolean = false) {
    // Settings is drawn on the flat dark palette in every mode, so its text must come from that palette too (the light iPod Player skin has dark ink: unreadable on these cards)
    // its panels come in one after another as it opens (the overhaul, 10 Dec; SetPanel takes its place from LocalEntrance)
    androidx.compose.runtime.CompositionLocalProvider(LocalScheme provides if (LocalStyle.current.modern) LocalScheme.current else remember { buildModernScheme(null) }, LocalEntrance provides rememberScreenEntrance()) { SettingsBody(nav, dashboard) }
}

@Composable
private fun SettingsBody(nav: PlayerNav, dashboard: Boolean) {
    LocalLibRev.current
    val app = LocalApp.current
    val sc = LocalScheme.current
    val prefs = app.prefs
    val ui = app.ui
    val modeName = VIEW_NAMES[ui.viewMode.coerceIn(0, 3)]   // read here so the row follows mode changes
    var rev by remember { mutableIntStateOf(0) }
    @Suppress("UNUSED_EXPRESSION") rev
    val model = Themes.model(ui.model)
    val limits = listOf(100, 85, 70, 50)
    val sleeps = listOf(0, 15, 30, 60, 90, 120)

    /**
     * Every setting is drawn the same way, as on the web (owner, 1 Nov: Settings had four kinds of buttons and two kinds of rows): the name in bold, what
     * it does under it, then one of four controls. On or off: a switch ([toggle]). One of a few: all the choices side by side under it, the chosen one
     * filled ([choices], the web's segmented buttons; a tap no longer steps through them blind). Something to do now: a button on the right ([action]).
     * Somewhere to go: a chevron. A [value] alone is shown on the right.
     */
    @Composable
    fun SettingRow(title: String, value: String? = null, chevron: Boolean = false, toggle: Boolean = false, desc: String? = null,
                   choices: List<String>? = null, picked: Int = -1, onPick: ((Int) -> Unit)? = null, action: String? = null, onClick: () -> Unit = {}) {
        if (!setMatches(LocalSetQuery.current, title, desc, value, choices?.joinToString(" "), action)) return
        LocalSetHits.current?.add(title)   // counted, so the list can say when nothing matched
        val tapRow = choices == null && action == null
        // big text on a narrow phone: the value and the chip go under the name instead of pressing it to nothing (SettingsFit)
        val cfg = androidx.compose.ui.platform.LocalConfiguration.current
        val shownValue = if (choices == null) value else null
        val stacked = !toggle && (shownValue != null || action != null) &&
            SettingsFit.stack(minOf(cfg.screenWidthDp, 620).toFloat(), cfg.fontScale, shownValue?.length ?: 0, action?.length ?: 0, chevron)
        // at least 48 dp tall, so a one-line row is a full finger's tap (it was 42: fit check, 20 Dec)
        Column(Modifier.fillMaxWidth().heightIn(min = 48.dp).then(if (tapRow) Modifier.lively().clickable { onClick(); rev++ } else Modifier).padding(horizontal = 16.dp, vertical = 12.dp), verticalArrangement = Arrangement.Center) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f).padding(end = 12.dp)) {
                    Body(title, weight = androidx.compose.ui.text.font.FontWeight.SemiBold, color = sc.onBg, maxLines = 2)
                    if (desc != null) Small(desc, Modifier.padding(top = 2.dp), color = sc.onBgDim, maxLines = 4)
                }
                if (stacked) { if (chevron) GlyphIcon(Glyph.CHEVRON, Modifier.size(18.dp), sc.onBgDim) }
                else when {
                    toggle -> SwitchPill(value == "On")
                    action != null -> Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        if (value != null) Small(value, Modifier.widthIn(max = 120.dp), color = sc.onBgDim, maxLines = 2)
                        DesignChip(action, false, { onClick(); rev++ })
                    }
                    else -> Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        if (value != null && choices == null) Body(value, Modifier.widthIn(max = 150.dp), color = sc.onBgDim, maxLines = 1)
                        if (chevron) GlyphIcon(Glyph.CHEVRON, Modifier.size(18.dp), sc.onBgDim)
                    }
                }
            }
            if (stacked) Row(Modifier.padding(top = 8.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                if (shownValue != null) Small(shownValue, Modifier.weight(1f, fill = false), color = sc.onBgDim, maxLines = 2)
                if (action != null) DesignChip(action, false, { onClick(); rev++ })
            }
            // the choices wrap onto a second line on a narrow phone rather than run off the edge (a sideways scroll hid "Data saver" at 360 dp)
            if (choices != null) @OptIn(androidx.compose.foundation.layout.ExperimentalLayoutApi::class) androidx.compose.foundation.layout.FlowRow(
                Modifier.padding(top = 12.dp), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                choices.forEachIndexed { i, c -> DesignChip(c, i == picked, { onPick?.invoke(i); rev++ }) }
            }
        }
    }

    val ctx = androidx.compose.ui.platform.LocalContext.current
    // administrators of the server (FLACie Web's Jellyfin admins) get the Dashboard; without FLACie Web the phone's own download setup lives there too
    val adminWeb = remember { com.ipodemu.library.FlacieWebClient(prefs) }
    var isAdmin by remember { mutableStateOf(false) }
    androidx.compose.runtime.LaunchedEffect(adminWeb.available) {
        if (adminWeb.available) isAdmin = try { kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO) { adminWeb.account().admin } } catch (_: Exception) { false }
    }
    val canAdmin = !ui.guest && (isAdmin || !adminWeb.available)

    Column(Modifier.fillMaxSize().ownGround().pageGround()) {
        TopBar(if (dashboard) "Server admin" else "Settings", nav, showBack = true)
        Box(Modifier.fillMaxSize(), contentAlignment = Alignment.TopCenter) {
        val list = androidx.compose.foundation.lazy.rememberLazyListState()
        val scope = androidx.compose.runtime.rememberCoroutineScope()
        val spots = remember { SettingSpots() }
        // opened for one section (the DJ button's long press): there once the list has been laid out
        androidx.compose.runtime.LaunchedEffect(Unit) {
            val s = nav.settingsSection ?: return@LaunchedEffect
            nav.settingsSection = null
            androidx.compose.runtime.withFrameNanos { }
            spots.at(s)?.let { list.scrollToItem(it) }
        }
        var query by remember { mutableStateOf("") }
        val hits = remember(query) { HashSet<String>() }
        androidx.compose.runtime.CompositionLocalProvider(LocalSetQuery provides query, LocalSetHits provides hits) {
        LazyColumn(Modifier.widthIn(max = 620.dp).fillMaxSize(), state = list, contentPadding = PaddingValues(bottom = DjSpot.CLEAR_DP.dp)) {
            spots.clear()
            if (!dashboard) item(key = spots.add("find")) { SettingsFind(query) { query = it } }
            // design I, the web's Settings page (Settings.razor): a row of section chips, then each section as one panel with a serif heading and a
            // DM Mono hint, in the web's order: Playback, Music sources, Look and feel, then what only the phone has, Account and About
            if (!dashboard) {
                if (query.isBlank()) item(key = spots.add("subnav")) {
                    // the sections as one list, each with what it is set to now, as in the mockup and the web's (owner, 21 Dec, 3l5: "…"); a tap goes to that section below, where every setting is as before
                    fun go(id: String) { spots.at(id)?.let { i -> scope.launch { list.animateScrollToItem(i) } } }
                    Column(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 6.dp).clip(RoundedCornerShape(18.dp)).background(sc.onBg.copy(alpha = .05f))) {
                        SettingsIndexRow(Glyph.PLAY, "Playback", if (prefs.autoplay) "Autoplay on" else "Autoplay off") { go("playback") }
                        SettingsIndexRow(Glyph.DJ, "DJ", null) { go("dj") }
                        SettingsIndexRow(Glyph.EQ, "Appearance", modeName) { go("look") }
                        SettingsIndexRow(Glyph.NOTE, "Library", "${"%,d".format(app.library.tracks.size)} songs") { go("sources") }
                        SettingsIndexRow(Glyph.SHIELD, "Account", null) { go("account") }
                        SettingsIndexRow(Glyph.INFO, "About", null) { go("about") }
                        // the rest of what the profile menu held (3r8)
                        SettingsIndexRow(Glyph.HEADPHONES, "Audio test", null) { ui.headphonesOpen = true }
                        val ctx = androidx.compose.ui.platform.LocalContext.current
                        SettingsIndexRow(Glyph.CASSETTE, "Retro", null) { openRetro(ctx) }
                        if (canAdmin) {
                            // the songs coming in now (1o8): how many, on the row that opens them
                            val coming by seenEvery(1000L) { app.library.runningDownloads.size + (try { app.offline.pendingCount } catch (_: Exception) { 0 }) }
                            SettingsIndexRow(Glyph.DOWNLOAD, "Downloads", if (coming > 0) "$coming coming in" else null) { ui.downloadsOpen = true }
                            SettingsIndexRow(Glyph.GEAR, "Server admin", null) { nav.push(Screen.Dashboard) }
                        }
                    }
                }
                item(key = spots.add("playback")) {
                    SetPanel("Playback", "How this phone plays and what comes after the last song.") {
                        SettingRow("Autoplay", if (prefs.autoplay) "On" else "Off", toggle = true, desc = "When the queue ends, carry on with different songs that go with what was playing") { prefs.autoplay = !prefs.autoplay }
                        SettingRow("Fetch ahead", if (prefs.autoplayFetch) "On" else "Off", toggle = true, desc = "Download the next few Autoplay songs ahead of time, so they are ready when needed") { prefs.autoplayFetch = !prefs.autoplayFetch }
                        var own by remember { mutableStateOf(prefs.recogniseOwn) }
                        SettingRow("Songs in other apps", desc = "What's this song? can listen to the phone's own sound when the mic can't hear it. Android asks you first, each time. Some apps keep their sound private",
                            choices = listOf("With headphones", "Always", "Never"), picked = own, onPick = { own = it; prefs.recogniseOwn = it })
                        // everyone's own switch, in the same place as the web's (it sat with the administrator's server settings until 17 Dec)
                        val forYouWeb = remember { com.ipodemu.library.FlacieWebClient(prefs) }
                        val forYouScope = androidx.compose.runtime.rememberCoroutineScope()
                        var mine by remember { mutableStateOf<com.ipodemu.library.FlacieWebClient.ServerSettings?>(null) }
                        androidx.compose.runtime.LaunchedEffect(forYouWeb.available) {
                            if (forYouWeb.available) mine = try { kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO) { forYouWeb.settings() } } catch (_: Exception) { null }
                        }
                        mine?.takeIf { it.downloads }?.let { m ->
                            SettingRow("Fetch songs for you", if (m.forYouOn) "On" else "Off", toggle = true,
                                desc = "Each day, download up to ${m.forYouPerDay} of the songs Home recommends that you don't have yet, while there is room" + (if (m.forYouNote.isNotBlank()) " · Last: ${m.forYouNote}" else "")) {
                                forYouScope.launch(kotlinx.coroutines.Dispatchers.IO) { try { mine = forYouWeb.saveSettings(forYou = !m.forYouOn) } catch (e: Exception) { ui.say(e.message ?: "Couldn't reach FLACie Web", warn = true) } }
                            }
                        }
                        SettingRow("Download on this phone when FLACie Web can't", if (prefs.downloadOnPhone) "On" else "Off", toggle = true, desc = "FLACie Web does your downloads when it is set up and reachable. With this on, this phone downloads the song itself when it isn't") { prefs.downloadOnPhone = !prefs.downloadOnPhone }
                        SettingRow("Offline music", if (app.offline.doneCount > 0) "${com.ipodemu.library.offline.OfflineMath.songs(app.offline.doneCount)}, ${com.ipodemu.library.offline.OfflineMath.formatBytes(app.offline.usedBytes)}" else "None", chevron = true) { nav.push(Screen.Offline) }
                        // was only inside Offline music settings, where the owner couldn't find it
                        SettingRow("Download liked songs automatically", if (prefs.offlineAutoFavorites) "On" else "Off", toggle = true, desc = "Every song you heart is kept on this phone so it plays with no signal") { prefs.offlineAutoFavorites = !prefs.offlineAutoFavorites; app.offlineSyncSoon() }
                        SettingRow("Download quality", desc = "How small songs saved on this phone are kept: ${com.ipodemu.library.offline.OfflineQuality.of(prefs.offlineKbps).size}. Songs already saved stay as they are, even if the file on your server changes.",
                            choices = com.ipodemu.library.offline.OfflineQuality.entries.map { it.label }, picked = com.ipodemu.library.offline.OfflineQuality.of(prefs.offlineKbps).ordinal,
                            onPick = { prefs.offlineKbps = com.ipodemu.library.offline.OfflineQuality.entries[it].kbps; app.offlineSyncSoon() })
                        SettingRow("Streaming quality", desc = "Automatic and Always full play the original file. Data saver plays a smaller copy.", choices = listOf("Automatic", "Always full", "Data saver"), picked = prefs.streamQuality.coerceIn(0, 2), onPick = { prefs.streamQuality = it })
                        SettingRow("Lyrics in the car", if (prefs.lyricsInCar) "On" else "Off", toggle = true, desc = "Android Auto shows the line being sung in place of the artist (the DJ's words still come first)") { prefs.lyricsInCar = !prefs.lyricsInCar }
                        SettingRow("Equaliser", com.ipodemu.playback.SharedEq.read(prefs.eqBands)?.let { com.ipodemu.playback.SharedEq.nameOf(it) } ?: "Flat", chevron = true) { nav.sheet = eqSheet(app) }
                        SettingRow("Fade between songs", desc = "The end of a song fades into the next. Not between the tracks of one album.", choices = com.ipodemu.playback.FadeBetween.CHOICES.map { if (it == 0) "Off" else "$it s" },
                            picked = com.ipodemu.playback.FadeBetween.CHOICES.indexOf(prefs.fadeSecs), onPick = { prefs.fadeSecs = com.ipodemu.playback.FadeBetween.CHOICES[it]; app.player.applyFade() })
                        SettingRow("Even out volume", if (prefs.levelVolume) "On" else "Off", toggle = true) { prefs.levelVolume = !prefs.levelVolume; app.player.applyLeveling() }
                        SettingRow("Volume limit", choices = limits.map { if (it == 100) "Off" else "$it%" }, picked = limits.indexOf(prefs.volumeLimit),
                            onPick = { prefs.volumeLimit = limits[it]; app.player.applyVolumeLimit() })
                        val sleepLeft = rememberSleepLeft(app)
                        SettingRow("Sleep timer", sleepLeft ?: "Off", chevron = true) { nav.sheet = sleepSheet(app) }
                    }
                }
                item(key = spots.add("dj")) {
                    // the AI DJ (docs/spec/ai-dj.md): the settings are the account's, kept on FLACie Web, so the web and Windows follow them. Loaded when
                    // this opens, saved on every change; the phone keeps the last copy for the Now Playing and car buttons
                    SetPanel("DJ", "Short spoken intros between songs, like a radio DJ. Still being worked on: it may mispronounce a name or talk at an odd moment. Saved on your account, so FLACie Web and Windows follow.") {
                        // the same editor as the DJ panel (the DJ button on Now Playing): one load, one save, so the two cannot disagree
                        val djEditor = rememberDjEditor(app)
                        val available = app.player.djAvailable
                        val dj = djEditor.dj
                        val loaded = djEditor.loaded
                        val djMsg = djEditor.message
                        fun save(patch: org.json.JSONObject, shown: com.ipodemu.playback.DjSettings) = djEditor.save(patch, shown)
                        fun where(phone: Boolean, auto: Boolean, webOn: Boolean, windows: Boolean) = djEditor.where(phone, auto, webOn, windows)
                        if (!available) {
                            if (query.isBlank()) KitTxt(if (prefs.flacieWebUrl.isBlank()) "The DJ needs FLACie Web. Open FLACie Web in a browser once, signed in to the same Jellyfin account, and this phone finds it by itself."
                                else "The DJ needs a Jellyfin sign-in: FLACie Web knows you by it.", KitStyle.SMALL, ipod = 13f, modifier = Modifier.padding(horizontal = 16.dp, vertical = 8.dp), color = sc.onBgDim, maxLines = 5)
                        } else {
                            SettingRow("DJ", if (dj.enabled) "On" else "Off", toggle = true, desc = "Now and then, a few words about the next song before it starts. The DJ button on Now Playing turns it on or off for one queue.") {
                                save(org.json.JSONObject().put("enabled", !dj.enabled), dj.copy(enabled = !dj.enabled))
                            }
                            SettingRow("How chatty", desc = "Rare: about 1 song in 7. Often: about 1 in 3. Every song: before each song (not songs under a minute, spoken word or ones marked never); it uses the most of the day's DJ allowance.",
                                choices = com.ipodemu.playback.DjChatty.entries.map { it.label }, picked = dj.chatty.ordinal, onPick = { i ->
                                    val n = com.ipodemu.playback.DjChatty.entries[i]; save(org.json.JSONObject().put("chatty", n.wire), dj.copy(chatty = n)) })
                            SettingRow("Style", desc = "Classic radio is a friendly presenter. Chill is softer and talks a little less; Hype is livelier and talks a little more.",
                                choices = com.ipodemu.playback.DjStyle.entries.map { it.label }, picked = dj.style.ordinal, onPick = { i ->
                                    val n = com.ipodemu.playback.DjStyle.entries[i]; save(org.json.JSONObject().put("style", n.wire), dj.copy(style = n)) })
                            SettingRow("Talk after skips", if (dj.talkAfterSkips) "On" else "Off", toggle = true, desc = "Keep talking when you skip songs. Off: the DJ stays quiet for a couple of songs after a skip.") {
                                save(org.json.JSONObject().put("talkAfterSkips", !dj.talkAfterSkips), dj.copy(talkAfterSkips = !dj.talkAfterSkips))
                            }
                            SettingRow("First song", if (dj.firstSong) "On" else "Off", toggle = true, desc = "When you start a playlist or queue, the DJ says its name and the first song, like “Shuffling Pop, starting with Lovegame”.") {
                                save(org.json.JSONObject().put("firstSong", !dj.firstSong), dj.copy(firstSong = !dj.firstSong))
                            }
                            // while searching, only what matches shows (17 Dec: "import" showed the DJ's places and sliders)
                            if (query.isBlank()) MonoLabel("Where", Modifier.padding(start = 16.dp, end = 16.dp, top = 12.dp))
                            if (setFound("Where the DJ talks", "Everywhere Only in the car Only on web")) @OptIn(androidx.compose.foundation.layout.ExperimentalLayoutApi::class) androidx.compose.foundation.layout.FlowRow(Modifier.fillMaxWidth().padding(horizontal = 16.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {   // wraps, never runs off the edge
                                val all = dj.phone && dj.auto && dj.web && dj.windows
                                DesignChip("Everywhere", dj.enabled && all, { where(true, true, true, true) })
                                DesignChip("Only in the car", dj.enabled && dj.auto && !dj.phone && !dj.web && !dj.windows, { where(false, true, false, false) })
                                DesignChip("Only on web", dj.enabled && dj.web && !dj.phone && !dj.auto && !dj.windows, { where(false, false, true, false) })
                            }
                            SettingRow("Phone", if (dj.phone) "On" else "Off", toggle = true) { save(org.json.JSONObject().put("phone", !dj.phone), dj.copy(phone = !dj.phone)) }
                            SettingRow("Android Auto", if (dj.auto) "On" else "Off", toggle = true) { save(org.json.JSONObject().put("auto", !dj.auto), dj.copy(auto = !dj.auto)) }
                            SettingRow("Web", if (dj.web) "On" else "Off", toggle = true) { save(org.json.JSONObject().put("web", !dj.web), dj.copy(web = !dj.web)) }
                            SettingRow("Windows", if (dj.windows) "On" else "Off", toggle = true) { save(org.json.JSONObject().put("windows", !dj.windows), dj.copy(windows = !dj.windows)) }
                            if (query.isBlank()) MonoLabel("Sound", Modifier.padding(start = 16.dp, end = 16.dp, top = 12.dp))
                            DjLevelRow("DJ volume", "How loud the DJ's voice is", dj.volume) { v -> save(org.json.JSONObject().put("volume", v), dj.copy(volume = v)) }
                            DjLevelRow("Music under the DJ", "How loud the song stays while the DJ talks", dj.duck) { v -> save(org.json.JSONObject().put("duck", v), dj.copy(duck = v)) }
                            SettingRow("Cue sound", if (dj.cue) "On" else "Off", toggle = true, desc = "A short soft swoosh just before the DJ speaks.") {
                                save(org.json.JSONObject().put("cue", !dj.cue), dj.copy(cue = !dj.cue))
                            }
                            SettingRow("Talk before the song", if (dj.before) "On" else "Off", toggle = true, desc = "The song waits until the DJ has finished, then starts. Off: the DJ talks over the song's intro.") {
                                save(org.json.JSONObject().put("before", !dj.before), dj.copy(before = !dj.before))
                            }
                            SettingRow("Captions", if (dj.captions) "On" else "Off", toggle = true, desc = "Show the DJ's words on screen while it talks.") {
                                save(org.json.JSONObject().put("captions", !dj.captions), dj.copy(captions = !dj.captions))
                            }
                            SettingRow("Device voice", if (dj.deviceVoice) "On" else "Off", toggle = true, desc = "Use this phone's own voice for the DJ instead of the DJ's voice. Off: if the DJ's voice can't be made, the DJ stays quiet.") {
                                save(org.json.JSONObject().put("deviceVoice", !dj.deviceVoice), dj.copy(deviceVoice = !dj.deviceVoice))
                            }
                            if (query.isBlank() && loaded && !dj.voiceReady) Small("Cloudflare isn't set up yet; until it is, the DJ stays quiet unless Device voice is on.", Modifier.padding(horizontal = 16.dp, vertical = 8.dp), color = sc.onBgDim, maxLines = 4)
                        }
                        if (query.isBlank()) djMsg?.let { Small(it, Modifier.padding(horizontal = 16.dp, vertical = 8.dp), color = sc.onBgDim, maxLines = 4) }
                    }
                }
                item(key = spots.add("sources")) {
                    SetPanel("Library", "Where the songs come from. Your profile is kept in your ${if (prefs.accountKind == "nas") "NAS" else "Jellyfin account"}, so signing in on another device brings everything back.") {
                        // the web's facts first: who is signed in where, and how big the library is
                        val lib = app.library
                        // ONE APP 1j: whoever runs the server (or a phone with no FLACie Web, its own) sees where the songs come from and can add more;
                        // someone invited sees their music, not the plumbing
                        val plumbing = showsSources(ui.guest, canAdmin)
                        SetFacts(listOfNotNull(
                            if (!plumbing) null else "Jellyfin" to (if (lib.jellyfinConnected || prefs.accountKind == "jellyfin") "${prefs.accountUserName.ifBlank { "Signed in" }} on ${prefs.accountServer.ifBlank { prefs.jellyfinUrl }}" else "Not connected"),
                            if (!plumbing) null else "NAS" to (if (lib.nasConnected) "${prefs.nasHost}/${prefs.nasShare}" else "Not connected"),
                            "Library" to "${lib.songs().size} songs · ${lib.albums().size} albums",
                        ))
                        // guests use this device's files only
                        if (plumbing) SettingRow("Jellyfin", if (lib.jellyfinConnected) "Connected" else "Not connected", chevron = true) { ui.jellyfinSetupOpen = true }
                        if (plumbing) SettingRow("Plex", if (lib.plexConnected) "Connected" else "Not connected", chevron = true) { ui.plexSetupOpen = true }
                        if (plumbing) SettingRow("NAS", if (lib.nasConnected) "Connected" else "Not connected", chevron = true) { ui.nasSetupOpen = true }
                        SettingRow("Reload library", if (lib.scanning) "Scanning ${lib.scanCount}…" else null, desc = "Reads this phone's music and the servers' song lists again", action = "Reload") { lib.rescan() }
                        // playlists are shared one by one now (owner, 17 Dec, 1y5/2d1), not by one switch: said here, where the switch was (as on the web)
                        if (!ui.guest) SettingRow("Sharing playlists", null, desc = "Playlists are your own until you share them: open a playlist, then Share to make it public or share it with people. Your liked songs are always yours alone.")
                        // 1y7 (owner, 17 Dec: "…"): your listening from another app, through FLACie Web, as its Settings has it
                        if (!ui.guest && prefs.flacieWebUrl.isNotBlank()) {
                            val ctx = androidx.compose.ui.platform.LocalContext.current
                            val scope = androidx.compose.runtime.rememberCoroutineScope()
                            var tasteSays by androidx.compose.runtime.saveable.rememberSaveable { androidx.compose.runtime.mutableStateOf<String?>(null) }
                            val pickTaste = androidx.activity.compose.rememberLauncherForActivityResult(androidx.activity.result.contract.ActivityResultContracts.OpenDocument()) { uri ->
                                if (uri != null) { tasteSays = "Reading…"; scope.launch(kotlinx.coroutines.Dispatchers.IO) {
                                    tasteSays = try {
                                        val name = ctx.contentResolver.query(uri, arrayOf(android.provider.OpenableColumns.DISPLAY_NAME), null, null, null)?.use { if (it.moveToFirst()) it.getString(0) else null } ?: "history"
                                        val bytes = ctx.contentResolver.openInputStream(uri)!!.use { it.readBytes() }
                                        adminWeb.tasteImport(name, bytes)
                                    } catch (e: Exception) { e.message ?: "Couldn't send the file" }
                                } }
                            }
                            SettingRow(TasteImportWords.TITLE, null, desc = tasteSays ?: TasteImportWords.HOW, action = "Choose file") { pickTaste.launch(arrayOf("*/*")) }
                        }
                        if (!ui.guest) SettingRow("Download log", "Open", chevron = true) { ui.downloadsOpen = true }
                        SettingRow("Audio test", desc = "Tones, test tunes, speakers", chevron = true) { ui.headphonesOpen = true }
                        // linking an Echo, the same one-time code as the web's Settings makes
                        if (!ui.guest && prefs.flacieWebUrl.isNotBlank()) SettingRow("Alexa", "Link an Echo", desc = "Play your music on an Echo by voice", chevron = true) { alexaSheet(app, nav) }
                        SettingRow("iPod sync", lib.syncDeviceLabel ?: "Off", chevron = true) { ui.syncSetupOpen = true }
                    }
                }
                // each new look with a switch to go back to how it was (owner, 3 Dec: "…"); kept in the account, the web follows
                item(key = spots.add("looks")) {
                    SetPanel("New looks", "Turn one off to have that part look as it did before. Saved in your account, so FLACie Web follows.") {
                        Looks.all.forEach { l ->
                            SettingRow(l.name, if (Looks.on(l.id)) "On" else "Off", toggle = true, desc = "${l.changed} (since ${l.since})") { Looks.set(app, l.id, !Looks.on(l.id)) }
                        }
                    }
                }
                item(key = spots.add("look")) {
                    SetPanel("Appearance", "Personal tweaks, saved on this phone only (the web has its own in its Settings).") {
                        // 4u9 (29 Dec): the same choice as the switch at the top of Now Playing
                        SettingRow("Now Playing view", desc = "Simple is the cover and five buttons, with everything else by scrolling down. The same switch is at the top of Now Playing.",
                            choices = listOf("Simple", "Full"), picked = if (NpView.simple(prefs)) 0 else 1, onPick = { i -> NpView.set(prefs, i == 0) })
                        val accName = Tweaks.ACCENTS.firstOrNull { it.second == prefs.accentColor }?.first ?: "Custom"
                        SettingRow("Accent colour", accName, chevron = true) {
                            nav.sheet = SheetSpec("Accent colour", "Over the theme's own colour", Tweaks.ACCENTS.map { (n, c) ->
                                SheetItem(if (c == prefs.accentColor) "$n  (on)" else n, if (c == prefs.accentColor) Glyph.CHECK else Glyph.NOTE) { prefs.accentColor = c; ui.refreshFromPrefs() }
                            })
                        }
                        SettingRow("Cover colours in the player", if (ui.dynamicColor) "On" else "Off", toggle = true, desc = "The full-screen player takes its background from the song's cover. Off gives a plain dark background.") { ui.changeDynamic(!ui.dynamicColor) }
                        SettingRow("Compact lists", if (prefs.compactLists) "On" else "Off", toggle = true, desc = "Tighter rows in song lists, so more fit on the screen.") { prefs.compactLists = !prefs.compactLists; ui.refreshFromPrefs() }
                        SettingRow("Format and source badges", if (prefs.showBadges) "On" else "Off", toggle = true, desc = "The small FLAC / MP3 and NAS / Streaming labels next to songs.") { prefs.showBadges = !prefs.showBadges; ui.refreshFromPrefs() }
                        SettingRow("Ask the DJ how", "Ask", desc = "Hold Search on any page and ask how to do anything in FLACie. It shows you the button.") { DjSpot.asked = true }
                        SettingRow("Player at the top", if (ui.miniCoverOnly) "On" else "Off", toggle = true, desc = if (ui.miniCoverOnly) "What is playing is a small chip beside your account at the top of every page, never the bar along the bottom." else "The bar along the bottom; swiped away, it is a small chip at the top until you pick another song. On: always the chip.") { ui.changeMiniCoverOnly(!ui.miniCoverOnly); if (!ui.miniCoverOnly) ui.tuckMini(false) }
                        SettingRow("Animations", if (prefs.motion) "On" else "Off", toggle = true, desc = "Fades, the pulsing download dot and moving highlights. Turn off for a calmer, lighter app. Always off while the phone's Remove animations is on.") { prefs.motion = !prefs.motion; ui.refreshFromPrefs() }
                        // as the web's "Reset look and feel" (parity list 1j): the accent, cover colours, compact lists, badges and animations as they came
                        SettingRow("Reset look and feel", "", chevron = false) {
                            prefs.accentColor = 0; prefs.compactLists = false; prefs.showBadges = true; prefs.motion = true
                            if (!ui.dynamicColor) ui.changeDynamic(true)
                            ui.refreshFromPrefs(); app.ui.say("Look and feel are back as they came")
                        }
                        // the phone's own looks: the mode (an explicit chooser, never a one-tap toggle: a stray tap used to flip the whole app into the iPod theme) and Retro
                        SettingRow("Mode", if (ui.ipodTheme) "Classic" else "Modern", chevron = true) {
                            nav.sheet = SheetSpec("Mode", null, listOf(
                                SheetItem("Modern", if (!ui.ipodTheme) Glyph.CHECK else Glyph.NOTE) { ui.changeTheme(0) },
                                SheetItem("Classic (skins and wheel)", if (ui.ipodTheme) Glyph.CHECK else Glyph.IPOD) { ui.changeTheme(1) },
                                SheetItem("Sync mode (edit a connected iPod)", Glyph.LIST) { ui.changeTheme(2) },
                                SheetItem("Retro (classic players, the desk and listening scenes)", Glyph.CASSETTE) { openRetro(ctx) },
                            ))
                        }
                        SettingRow("Retro", "Players, desk, scenes", chevron = true) { openRetro(ctx) }
                        if (ui.ipodTheme) SettingRow("Player appearance", modeName, chevron = true) { ui.pickerOpen = true }
                        if (ui.ipodTheme) SettingRow("Theme", choices = listOf("Dark", "Light", "System"), picked = prefs.appearance.coerceIn(0, 2), onPick = { prefs.appearance = it; ui.refreshFromPrefs() })
                    }
                }
            }
            if (dashboard) item(key = spots.add("dash-intro")) {
                MonoLabel("What is in the library, how the downloads went, and the server's settings", Modifier.padding(horizontal = 16.dp, vertical = 4.dp), size = 11f, maxLines = 3)
            }
            if (dashboard && canAdmin) {
                item {
                    SetPanel("Library", "Every song by the real format of its file") {
                        // what is in the library, by the real format of each file (AudioFacts, read by the server), and how the last downloads went
                        AudioFacts.version
                        val counts = remember(AudioFacts.version, app.library.songs().size) {
                            val all = app.library.songs(); var hi = 0; var lossless = 0; var lossy = 0; var unknown = 0
                            for (t in all) { val f = AudioFacts.of(t); if (f == null) unknown++ else if (f.hiRes) hi++ else if (f.lossless) lossless++ else lossy++ }
                            listOf(all.size, hi, lossless, lossy, unknown)
                        }
                        val tiles = listOf("%,d".format(counts[0]) to "Songs in your library", "%,d".format(counts[1]) to "Hi-Res", "%,d".format(counts[2]) to "Lossless (CD quality)", "%,d".format(counts[3]) to "Lossy (MP3, AAC…)") +
                            (if (counts[4] > 0) listOf("%,d".format(counts[4]) to "Format not read yet") else emptyList())
                        Column(Modifier.padding(horizontal = 16.dp, vertical = 8.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                            for (pair in tiles.chunked(2)) Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                                for ((v, k) in pair) Column(Modifier.weight(1f).clip(RoundedCornerShape(18.dp)).border(1.dp, Palette.line, RoundedCornerShape(18.dp)).background(Palette.surface2).padding(16.dp)) {
                                    SerifTitle(v, size = 34f, italicWords = -1)
                                    Label(k, Modifier.padding(top = 8.dp), maxLines = 2)
                                }
                                if (pair.size == 1) Box(Modifier.weight(1f))
                            }
                        }
                        val dl = remember { com.ipodemu.library.FlacieWebClient(prefs) }
                        var recent by remember { mutableStateOf<List<com.ipodemu.library.DownloadRecord>?>(null) }
                        androidx.compose.runtime.LaunchedEffect(dl.available) {
                            if (dl.available) recent = try { kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO) { dl.downloads().log.take(100) } } catch (_: Exception) { null }
                        }
                        recent?.let { r ->
                            SettingRow("Last ${r.size} downloads", "${r.count { it.done }} worked, ${r.count { !it.done }} failed") { ui.downloadsOpen = true }
                            for ((src, n) in r.filter { it.done }.groupingBy { it.source ?: "other" }.eachCount().entries.sortedByDescending { it.value })
                                SettingRow("  from ${com.ipodemu.library.OpenSourceNames.of(src).let { if (src == "soulseek") "Soulseek" else if (src == "lidarr") "Lidarr" else it }}", "$n") { }
                        }
                    }
                }
            }
            if (dashboard) {
                item {
                    SetPanel("Download services", "Where missing songs are fetched from") {
                        if (canAdmin) SettingRow("Download services", if (app.library.lidarrConnected) "Set up" else "Not set up", chevron = true) { ui.lidarrSetupOpen = true }
                        SettingRow("Download log", "Open", chevron = true) { ui.downloadsOpen = true }
                        if (adminWeb.available) SettingRow("Web dashboard", "Open", chevron = true) {
                            ctx.startActivity(android.content.Intent(android.content.Intent.ACTION_VIEW, android.net.Uri.parse(prefs.flacieWebUrl.trimEnd('/') + "/dashboard")).addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK))
                        }
                    }
                }
                if (!canAdmin) item { Small("Server admin is for whoever runs the server.", Modifier.padding(horizontal = 16.dp, vertical = 8.dp), color = sc.onBgDim, maxLines = 3) }
            }
            if (dashboard && canAdmin) {
                item {
                    SetPanel("Background downloads", "Playlists sent to the server and its daily charts") {
                        val web = remember { com.ipodemu.library.FlacieWebClient(prefs) }
                        val scope = androidx.compose.runtime.rememberCoroutineScope()
                        var msg by remember { mutableStateOf<String?>(null) }
                        var jobs by remember { mutableStateOf<List<com.ipodemu.library.FlacieWebClient.Job>>(emptyList()) }
                        SeenEffect(Unit) {
                            while (true) {
                                if (web.available) jobs = try { kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO) { web.jobs() } } catch (_: Exception) { jobs }
                                kotlinx.coroutines.delay(5000)
                            }
                        }
                        val pick = androidx.activity.compose.rememberLauncherForActivityResult(androidx.activity.result.contract.ActivityResultContracts.OpenDocument()) { uri ->
                            if (uri != null) scope.launch(kotlinx.coroutines.Dispatchers.IO) {
                                try {
                                    val name = ctx.contentResolver.query(uri, arrayOf(android.provider.OpenableColumns.DISPLAY_NAME), null, null, null)?.use { if (it.moveToFirst()) it.getString(0) else null } ?: "playlist.txt"
                                    val bytes = ctx.contentResolver.openInputStream(uri)!!.use { it.readBytes() }
                                    val j = web.submit(name, bytes)
                                    msg = "Sent ${j.file}: ${j.total} songs. The server is fetching them."
                                    jobs = web.jobs()
                                } catch (e: Exception) { msg = e.message ?: "Couldn't send the file" }
                            }
                        }
                        // the server's own settings, the same ones as FLACie Web's Settings page (they live on the server, so they apply on every device)
                        var srv by remember { mutableStateOf<com.ipodemu.library.FlacieWebClient.ServerSettings?>(null) }
                        androidx.compose.runtime.LaunchedEffect(web.available) {
                            if (web.available) srv = try { kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO) { web.settings() } } catch (_: Exception) { null }
                        }
                        val serverDownloads = srv?.downloads != false
                        val presses = remember { SettingPresses() }
                        // Import is for everyone (owner, 30 Nov), on its own page as on the web: the server decides per song what it may fetch
                        SettingRow("Import music", "Playlist links and files", chevron = true) { ui.importOpen = true }
                        if (!serverDownloads) KitTxt("Downloads are turned off on this server. An administrator can turn them on in FLACie Web's Dashboard.", KitStyle.SMALL, ipod = 13f, modifier = Modifier.padding(horizontal = 16.dp, vertical = 8.dp), color = sc.onBgDim, maxLines = 4)
                        // the row shows the press at once; the server is told after, one press at a time in their order, and only its answer to the last one is written over it (28 Dec, 4u1)
                        fun change(now: com.ipodemu.library.FlacieWebClient.ServerSettings, block: () -> com.ipodemu.library.FlacieWebClient.ServerSettings) {
                            if (presses.waiting == 0) presses.kept = srv
                            srv = now; msg = null; presses.waiting++; val mine = ++presses.last
                            scope.launch {
                                val r = presses.turn.withLock { kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO) { try { Result.success(block()) } catch (e: Exception) { Result.failure(e) } } }
                                presses.waiting--; r.getOrNull()?.let { presses.kept = it }
                                if (mine == presses.last) srv = presses.kept
                                r.exceptionOrNull()?.let { msg = it.message ?: "Couldn't reach FLACie Web" }
                            }
                        }
                        fun chartsSheet(s: com.ipodemu.library.FlacieWebClient.ServerSettings) {
                            nav.sheet = SheetSpec("Charts to follow", "Tap to add or remove", s.available.map { (id, name) ->
                                val on = id in s.lists
                                SheetItem(name, if (on) Glyph.CHECK else Glyph.LIST) {
                                    val lists = if (on) s.lists - id else s.lists + id; val n = s.copy(lists = lists)
                                    change(n) { web.saveSettings(lists = lists) }; chartsSheet(n)
                                }
                            })
                        }
                        fun size(b: Long) = when { b >= 1L shl 40 -> "%.1f TB".format(b / 1099511627776.0); b >= 1L shl 30 -> "%.0f GB".format(b / 1073741824.0); else -> "%.0f MB".format(b / 1048576.0) }
                        srv?.takeIf { it.admin && it.downloads }?.let { s ->
                            val gbs = listOf(5, 10, 25, 50, 100, 200)
                            SettingRow("Keep free space", "${s.minFreeGb} GB") { val n = gbs.firstOrNull { it > s.minFreeGb } ?: gbs[0]; change(s.copy(minFreeGb = n)) { web.saveSettings(minFreeGb = n) } }
                            SettingRow("Daily charts", if (s.chartsOn) "On" else "Off") { change(s.copy(chartsOn = !s.chartsOn)) { web.saveSettings(chartsOn = !s.chartsOn) } }
                            if (s.chartsOn) {
                                val per = listOf(5, 10, 15, 25)
                                SettingRow("Charts to follow", "${s.lists.size} chosen", chevron = true) { chartsSheet(s) }
                                SettingRow("New songs per chart", "${s.perList} a day") { val n = per.firstOrNull { it > s.perList } ?: per[0]; change(s.copy(perList = n)) { web.saveSettings(perList = n) } }
                                SettingRow("Get today's chart songs", if (s.lastRun.isNotEmpty()) "Last ${s.lastRun}" else "Not run yet", action = "Run") { scope.launch(kotlinx.coroutines.Dispatchers.IO) { try { web.runCharts(); msg = "Started. New songs are added to your library on the server." } catch (e: Exception) { msg = e.message } } }
                                KitTxt("About ${"%.1f".format(s.lists.size * s.perList * 30 / 1024.0)} GB a day with these settings, only while there is room. Nothing already stored is deleted." + (if (s.lastNote.isNotEmpty()) " Last run: ${s.lastNote}" else ""), KitStyle.SMALL, ipod = 13f, modifier = Modifier.padding(horizontal = 16.dp, vertical = 8.dp), color = sc.onBgDim, maxLines = 5)
                            }
                            SettingRow("Music storage", if (s.musicTotal > 0) "${size(s.musicFree)} free of ${size(s.musicTotal)}" else "Unknown", desc = s.musicLow.ifEmpty { null }) { }
                        }
                        msg?.let { Small(it, Modifier.padding(horizontal = 16.dp, vertical = 12.dp), color = sc.onBgDim, maxLines = 4) }
                    }
                }
            }
            if (!dashboard) {
            item(key = spots.add("storage")) {
                SetPanel("Storage", "Covers and audio kept on this phone so they show and play at once.") {
                    // covers (one 240 px picture per album, kept until the phone runs low on space), the saved song list, and audio kept for replay
                    val scope2 = androidx.compose.runtime.rememberCoroutineScope()
                    var bytes by remember { mutableStateOf(-1L) }
                    var clearing by remember { mutableStateOf(false) }
                    var cleared by remember { mutableIntStateOf(0) }
                    androidx.compose.runtime.LaunchedEffect(rev, cleared) {
                        bytes = try { kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO) { app.cacheBytes() } } catch (_: Exception) { -1L }
                    }
                    SettingRow("Cache", if (bytes < 0) "Counting…" else cacheSizeLabel(bytes)) { }
                    SettingRow("Clear cache", if (clearing) "Clearing…" else null, desc = "Covers and saved audio", action = "Clear") {
                        if (!clearing) {
                            clearing = true
                            scope2.launch {
                                try { kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO) { app.clearCaches() } } finally { clearing = false; cleared++ }
                            }
                        }
                    }
                }
            }
            item(key = spots.add("controls")) {
                SetPanel("Controls", "Swipes and game controllers.") {
                    SettingRow("Swipe to go back", choices = listOf("Anywhere", "Left edge", "Off"), picked = prefs.swipeBack.coerceIn(0, 2), onPick = { prefs.swipeBack = it; ui.refreshFromPrefs() })
                    SettingRow("Swipe a song right", choices = SWIPE_ACTIONS, picked = prefs.swipeRowRight.coerceIn(0, 3), onPick = { prefs.swipeRowRight = it; ui.refreshFromPrefs() })
                    SettingRow("Swipe a song left", choices = SWIPE_ACTIONS, picked = prefs.swipeRowLeft.coerceIn(0, 3), onPick = { prefs.swipeRowLeft = it; ui.refreshFromPrefs() })
                    SettingRow("Face buttons", choices = listOf("Xbox", "Nintendo"), picked = if (prefs.swapFaceButtons) 1 else 0, onPick = { prefs.swapFaceButtons = it == 1 })
                }
            }
            // what FLACie may ask the Android system for: music on this phone, notifications (Android 13+). Only shown while something is off.
            if (ui.mediaAccess != com.ipodemu.Access.GRANTED || ui.notifAccess == com.ipodemu.Access.DENIED || ui.notifAccess == com.ipodemu.Access.ASK) {
                item(key = spots.add("permissions")) {
                    SetPanel("Permissions", "What FLACie may ask the phone for.") {
                        if (ui.mediaAccess != com.ipodemu.Access.GRANTED) SettingRow("Music on this phone", if (ui.mediaAccess == com.ipodemu.Access.DENIED) "Open settings" else "Allow", chevron = true) {
                            if (ui.mediaAccess == com.ipodemu.Access.DENIED) ui.permissions?.openAppSettings() else ui.permissions?.request(com.ipodemu.Need.MEDIA)
                        }
                        if (ui.notifAccess == com.ipodemu.Access.DENIED || ui.notifAccess == com.ipodemu.Access.ASK) SettingRow("Notifications", if (ui.notifAccess == com.ipodemu.Access.DENIED) "Open settings" else "Allow", chevron = true) {
                            if (ui.notifAccess == com.ipodemu.Access.DENIED) ui.permissions?.openAppSettings() else ui.permissions?.request(com.ipodemu.Need.NOTIFICATIONS)
                        }
                    }
                }
            }
            item(key = spots.add("account")) {
                SetPanel("Account", null) {
                    val acct = app.account
                    if (acct.signedIn) {
                        if (query.isBlank()) KitTxt("Signed in with ${if (prefs.accountKind == "nas") "a NAS" else "Jellyfin"} as ${if (prefs.accountKind == "nas") prefs.nasUsername.ifBlank { "guest" } else prefs.accountUserName.ifEmpty { "you" }}.", KitStyle.BODY, ipod = 15f, modifier = Modifier.padding(horizontal = 16.dp, vertical = 8.dp), maxLines = 3)
                        if (prefs.accountKind == "nas") SettingRow("Account details", "${prefs.nasHost}/${prefs.nasShare}", chevron = true) { ui.accountOpen = true }
                        else SettingRow("Account details", prefs.accountServer.removePrefix("https://").removePrefix("http://"), chevron = true) { ui.accountOpen = true }
                        SettingRow("Sync your profile", acct.status ?: syncedLabel(prefs.accountSyncedAt), action = "Sync") { acct.sync() }
                    } else SettingRow("Sign in", if (ui.guest) "Guest" else "Not signed in", chevron = true) { ui.accountOpen = true }
                }
            }
            item(key = spots.add("about")) {
                SetPanel("About", "What is running here.") {
                    SetFacts(listOf(
                        "Version" to remember { ctx.packageManager.getPackageInfo(ctx.packageName, 0).versionName ?: "" },
                        "Server" to prefs.flacieWebUrl.ifBlank { "Not linked to FLACie Web" },
                    ))
                    if (canAdmin) SettingRow("Server admin", desc = "Only for whoever runs the server", chevron = true) { nav.push(Screen.Dashboard) }
                    SettingRow("Licences", desc = "FLACie is MIT licensed, provided as is; the software it uses", chevron = true) { nav.push(Screen.Legal(privacy = false)) }
                    SettingRow("Privacy", desc = "What is kept and sent, and where", chevron = true) { nav.push(Screen.Legal(privacy = true)) }
                }
            }
            }
            // the web's words when the search finds no row (parity list): drawn last, so every matching row has been counted
            item(key = spots.add("none")) { if (query.isNotBlank() && hits.isEmpty()) Small("No setting matches. Try another word.", Modifier.padding(horizontal = 16.dp, vertical = 12.dp), color = LocalScheme.current.onBgDim) }
        }
        }   // CompositionLocalProvider (Find a setting)
        }
    }
}

/**
 * A Settings section as the web draws it: one rounded card with a serif heading and a one-line hint, the rows inside. The hint is a sentence, so it
 * is in the sans (owner, 9 Nov: plain sentences in the sans, mono only for short labels and numbers).
 */
/** Where each section of Settings is in its list, noted as the list is built. The numbers were written by hand, and the search box and the section
 *  list came in above them: every row, and the DJ button's long press, opened the section before the one asked for (3v2, 22 Dec). */
internal class SettingSpots {
    private val order = ArrayList<String>()
    fun clear() = order.clear()
    fun add(key: String): String { order += key; return key }
    fun at(key: String): Int? = order.indexOf(key).takeIf { it >= 0 }
}

/** What Find a setting holds (owner, 25 Nov: the web has a search box in Settings, the phone did not): rows that don't match hide, and while searching
 *  the panels drop their frame and heading so only the matching rows show, one list. */
internal val LocalSetQuery = androidx.compose.runtime.compositionLocalOf { "" }
/** The rows that matched this search, filled as they are drawn (the list draws in order, so its last line knows), for the web's "No setting matches". */
internal val LocalSetHits = androidx.compose.runtime.compositionLocalOf<MutableSet<String>?> { null }

internal fun setMatches(q: String, vararg text: String?): Boolean {
    val words = q.lowercase().split(' ').filter { it.isNotBlank() }
    val hay = text.filterNotNull().joinToString(" ").lowercase()
    return words.all { hay.contains(it) }
}

/** Whether something in Settings that isn't a [SettingRow] (a slider, a row of chips) shows for this search; counted as a hit when it does. */
@Composable
internal fun setFound(title: String, vararg more: String?): Boolean {
    val q = LocalSetQuery.current
    if (q.isBlank()) return true
    if (!setMatches(q, title, *more)) return false
    LocalSetHits.current?.add(title); return true
}

@Composable
internal fun SetPanel(title: String, hint: String?, content: @Composable () -> Unit) {
    if (LocalSetQuery.current.isNotBlank()) { Column(Modifier.padding(horizontal = 16.dp).fillMaxWidth()) { content() }; return }
    // the "popups" look: each panel a DJ panel card (the playing song's dark ground, 22 dp corners, an accent rim); off: the plain surface
    val dj = if (Looks.on("popups")) popupColours() else null
    Column(Modifier.panelEntrance().padding(horizontal = 16.dp, vertical = 8.dp).fillMaxWidth()
        .then(if (dj != null) Modifier.clip(RoundedCornerShape(22.dp)).drawBehind { drawRect(Brush.verticalGradient(listOf(dj.top(), dj.bottom()), endY = 420.dp.toPx())) }.border(1.dp, dj.accent().copy(alpha = .24f), RoundedCornerShape(22.dp))
            else Modifier.clip(RoundedCornerShape(20.dp)).background(Palette.surface).border(1.dp, Palette.line, RoundedCornerShape(20.dp)))
        .padding(vertical = 16.dp)) {
        if (dj != null) PopTitle(title, null, dj.ink, Modifier.padding(horizontal = 16.dp)) else Section(title, Modifier.padding(horizontal = 16.dp))
        if (hint != null) Small(hint, Modifier.padding(start = 16.dp, end = 16.dp, top = 4.dp, bottom = 8.dp), color = LocalScheme.current.onBgDim, maxLines = 6)
        content()
    }
}

/** Label and value pairs (the web's dl.kv): the label in DM Mono capitals, the value beside it. */
@Composable
internal fun SetFacts(rows: List<Pair<String, String>>) {
    if (LocalSetQuery.current.isNotBlank()) return   // Find a setting shows only matching rows
    Column(Modifier.padding(horizontal = 16.dp, vertical = 8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        for ((k, v) in rows) Row(verticalAlignment = Alignment.Top) {
            Label(k, Modifier.width(84.dp).padding(top = 4.dp))
            Body(v, Modifier.weight(1f), maxLines = 3)
        }
    }
}

@Composable
internal fun Card(content: @Composable () -> Unit) {
    val sc = LocalScheme.current
    Column(Modifier.padding(horizontal = 16.dp).clip(RoundedCornerShape(14.dp)).background(Palette.surface).border(1.dp, Palette.line, RoundedCornerShape(14.dp))) { content() }
}
val SWIPE_ACTIONS = listOf("Off", "Play next", "Add to liked songs", "Add to queue")

/** "0 KB", "812 KB", "12.4 MB", "1.3 GB": the Cache line of Settings. */
fun cacheSizeLabel(bytes: Long): String = when {
    bytes < 1024L * 1024 -> "${(bytes.coerceAtLeast(0) + 1023) / 1024} KB"
    bytes < 1024L * 1024 * 1024 -> "%.1f MB".format(java.util.Locale.US, bytes / 1048576.0)
    else -> "%.1f GB".format(java.util.Locale.US, bytes / 1073741824.0)
}

fun brightnessLabel(b: Float) = if (b < 0f) "System" else "${(b * 100).toInt()}%"

fun syncedLabel(at: Long): String = if (at <= 0L) "Not synced yet" else {
    val m = (System.currentTimeMillis() - at) / 60000
    when { m < 1 -> "Synced just now"; m < 60 -> "Synced $m min ago"; m < 1440 -> "Synced ${m / 60} hr ago"; else -> "Synced ${m / 1440} d ago" }
}

/** The On/Off of a setting drawn as a switch (the web's), instead of the word. */
@Composable
fun SwitchPill(on: Boolean) = Switch(on)

/** A DJ level (0-100 %) as a plain drag slider: shown as it moves, saved once when the finger lifts (or on a tap). */
@Composable
/** [side]: the row's side margin, the same as the rows around it (16 in Settings, 24 in the DJ sheet: it sat 8 dp left of them there, 3 Dec). */
internal fun DjLevelRow(title: String, desc: String, value: Int, ink: Color? = null, dim: Color? = null, accent: Color? = null, side: androidx.compose.ui.unit.Dp = 16.dp, onSet: (Int) -> Unit) {
    if (!setFound(title, desc)) return   // Find a setting (no search anywhere else, so the DJ sheet always shows it)
    val sc = LocalScheme.current
    val inkC = ink ?: sc.onBg; val dimC = dim ?: sc.onBgDim; val accentC = accent ?: sc.accent
    var dragging by remember { mutableStateOf(false) }
    var shown by remember { mutableStateOf(value) }
    // the saved value only moves the knob when the finger is not on it
    androidx.compose.runtime.LaunchedEffect(value) { if (!dragging) shown = value }
    // a proper size to hold (owner, 13 Dec, plan D8): an 8 dp track and a 13 dp knob, 48 dp to touch
    val inset = with(androidx.compose.ui.platform.LocalDensity.current) { 13.dp.toPx() }
    Column(Modifier.fillMaxWidth().padding(horizontal = side, vertical = 8.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Body(title, color = inkC, maxLines = 2)
                Small(desc, color = dimC, maxLines = 4)
            }
            Small("$shown%", color = dimC)
        }
        androidx.compose.foundation.Canvas(
            Modifier.fillMaxWidth().height(48.dp)
                .semantics {
                    contentDescription = title
                    progressBarRangeInfo = ProgressBarRangeInfo(shown.toFloat(), 0f..100f, 19)
                    setProgress { v -> shown = (v / 5f).roundToInt().coerceIn(0, 20) * 5; onSet(shown); true }
                }
                .pointerInput(Unit) { detectTapGestures { o -> shown = LevelBar.at(o.x, size.width.toFloat(), inset); onSet(shown) } }
                // sideways only, so a finger that drifts up or down doesn't scroll the page under it; saved once, when the finger lifts
                .pointerInput(Unit) {
                    detectHorizontalDragGestures(
                        onDragStart = { o -> dragging = true; shown = LevelBar.at(o.x, size.width.toFloat(), inset) },
                        onDragEnd = { dragging = false; onSet(shown) },
                        onDragCancel = { dragging = false; onSet(shown) },
                    ) { change, _ -> change.consume(); shown = LevelBar.at(change.position.x, size.width.toFloat(), inset) }
                },
        ) {
            val y = size.height / 2; val x = LevelBar.knobX(shown, size.width, inset)
            drawLine(dimC.copy(alpha = 0.3f), androidx.compose.ui.geometry.Offset(inset, y), androidx.compose.ui.geometry.Offset(size.width - inset, y), strokeWidth = 8.dp.toPx(), cap = androidx.compose.ui.graphics.StrokeCap.Round)
            drawLine(accentC, androidx.compose.ui.geometry.Offset(inset, y), androidx.compose.ui.geometry.Offset(x, y), strokeWidth = 8.dp.toPx(), cap = androidx.compose.ui.graphics.StrokeCap.Round)
            drawCircle(accentC, inset, androidx.compose.ui.geometry.Offset(x, y))
        }
    }
}

/** Find a setting, at the top of Settings as on the web: filters the rows as you type. */
@Composable
private fun SettingsFind(query: String, onChange: (String) -> Unit) {
    val sc = LocalScheme.current
    val shape = RoundedCornerShape(16.dp)
    Row(Modifier.padding(horizontal = 16.dp, vertical = 8.dp).fillMaxWidth().clip(shape).background(Palette.surface).border(1.dp, Palette.line, shape)
        .padding(horizontal = 16.dp, vertical = 12.dp), verticalAlignment = Alignment.CenterVertically) {
        GlyphIcon(Glyph.SEARCH, Modifier.size(18.dp), sc.onBgDim)
        Box(Modifier.weight(1f).padding(start = 12.dp)) {
            if (query.isEmpty()) Body("Find a setting", color = sc.onBgDim)
            androidx.compose.foundation.text.BasicTextField(query, onChange, Modifier.fillMaxWidth().semantics { contentDescription = "Find a setting" }, singleLine = true,
                textStyle = androidx.compose.ui.text.TextStyle(fontFamily = DesignFonts.sans, color = sc.onBg, fontSize = androidx.compose.ui.unit.TextUnit(15f, androidx.compose.ui.unit.TextUnitType.Sp)), cursorBrush = androidx.compose.ui.graphics.SolidColor(sc.accent))
        }
        if (query.isNotEmpty()) IconAction(Glyph.CLOSE, "Clear", { onChange("") }, size = 32.dp)
    }
}

/** Settings > Library shows the server facts and the Jellyfin / Plex / NAS setup rows only to whoever runs the server (or a phone with no
 * FLACie Web, which is its own); a guest or someone invited to a server sees their music, not the plumbing (ONE APP 1j). Pure, unit-tested. */
fun showsSources(guest: Boolean, canAdmin: Boolean): Boolean = !guest && canAdmin

/** A link that jumps to a section of the page: a word, tall enough to touch (48 dp), not a chip (owner, 30 Nov). */
/** One row of the sections list at the top of Settings (3l5, the mockup's Settings): the icon in the accent, the name, what it is set to, a chevron. */
@Composable
internal fun SettingsIndexRow(glyph: Glyph, name: String, value: String?, onClick: () -> Unit) {
    val sc = LocalScheme.current
    Row(Modifier.fillMaxWidth().heightIn(min = 56.dp).lively().clickable(onClick = onClick).padding(horizontal = 16.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(14.dp)) {
        GlyphIcon(glyph, Modifier.size(22.dp), sc.accent)
        // big text on a narrow phone: the value goes under the name, or "Appearance" broke in the middle of the word (S22 at 1.3, 3r7)
        val cfg = androidx.compose.ui.platform.LocalConfiguration.current
        val under = value != null && SettingsFit.stack(minOf(cfg.screenWidthDp, 620).toFloat(), cfg.fontScale, value.length, 0, true)
        Column(Modifier.weight(1f)) {
            KitTxt(name, KitStyle.BODY, ipod = 13f, color = sc.onBg, weight = androidx.compose.ui.text.font.FontWeight.SemiBold, maxLines = 2)
            if (under) KitTxt(value!!, KitStyle.SMALL, ipod = 11f, color = sc.onBgDim, maxLines = 2)
        }
        if (value != null && !under) KitTxt(value, KitStyle.SMALL, ipod = 11f, color = sc.onBgDim, maxLines = 2, modifier = Modifier.widthIn(max = 150.dp))
        GlyphIcon(Glyph.CHEVRON, Modifier.size(18.dp), sc.onBgDim)
    }
}

/** Links an Echo: what to say, with a fresh one-time code. */
private fun alexaSheet(app: com.ipodemu.App, nav: PlayerNav) {
    val web = com.ipodemu.library.FlacieWebClient(app.prefs)
    val more = SheetItem("Alexa settings on FLACie Web", Glyph.SHARE) {
        try { app.startActivity(android.content.Intent(android.content.Intent.ACTION_VIEW, android.net.Uri.parse(app.prefs.flacieWebUrl.trimEnd('/') + "/settings#alexa")).addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK)) }
        catch (_: android.content.ActivityNotFoundException) { app.ui.say("No browser on this phone to open it with", warn = true) }
    }
    nav.sheet = SheetSpec("Link an Echo", "Making a one-time code…", listOf(more))
    val main = android.os.Handler(android.os.Looper.getMainLooper())
    Thread {
        val said = try { web.alexaCode()?.let { alexaSays(it) } ?: "Alexa is off on this server. An administrator can turn it on in FLACie Web's Settings." } catch (e: Exception) { e.message ?: "Couldn't reach FLACie Web" }
        main.post { if (nav.sheet?.title == "Link an Echo") nav.sheet = SheetSpec("Link an Echo", said, listOf(more)) }
    }.start()
}

/** What to say to the Echo, the code read out digit by digit. Pure, unit-tested. */
fun alexaSays(code: String): String = "Say “Alexa, ask FLACie to link”, then answer “my code is ${code.toCharArray().joinToString(" ")}”. The code works once, for ten minutes."

/** Presses on the server's settings that are still on their way: how many, which was the last, and what the server said last (4u1). */
private class SettingPresses { var waiting = 0; var last = 0; var kept: com.ipodemu.library.FlacieWebClient.ServerSettings? = null; val turn = kotlinx.coroutines.sync.Mutex() }
