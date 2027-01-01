package com.ipodemu

import android.content.Context

/** Even out volume is on until switched off (3m9). */
const val LEVEL_DEFAULT = true

class Prefs(ctx: Context) {
    private val sp = ctx.getSharedPreferences("ipod", Context.MODE_PRIVATE)

    /** Which iPod (see theme/Models.kt), its colour, and whether to draw the physical body ("device") or the modern flat layout. */
    var model: String
        get() = sp.getString("model", "ipod4") ?: "ipod4"
        set(v) = sp.edit().putString("model", v).putInt("color", 0).apply()
    var colorway: Int
        get() = sp.getInt("color", 0)
        set(v) = sp.edit().putInt("color", v).apply()
    /**
     * How the app is shown: 0 = Player (modern full-screen music player, the default), 1 = Player inside a physical
     * iPod body, 2 = click-wheel iPod (flat layout), 3 = click-wheel iPod inside its body.
     */
    var viewMode: Int
        get() = sp.getInt("viewmode", 0)
        set(v) = sp.edit().putInt("viewmode", v).apply()
    /** Wheel themes: 0 = flat faceplate, 1 = physical body. Derived from [viewMode]. */
    var look: Int
        get() = if (viewMode == 3) 1 else 0
        set(v) { viewMode = if (v == 1) 3 else 2 }
    /** Tint the player with colours pulled from the current album art. */
    /** 0 = dark, 1 = light, 2 = follow the system (default). */
    var appearance: Int
        get() = sp.getInt("appearance", 2)
        set(v) = sp.edit().putInt("appearance", v).apply()
    /** Back swipe: 0 = anywhere (iPhone style), 1 = left edge only, 2 = off. */
    var swipeBack: Int
        get() = sp.getInt("swipeBack", 1)
        set(v) = sp.edit().putInt("swipeBack", v).apply()
    /** Track-row swipe actions: 0 = off, 1 = play next, 2 = favorite, 3 = add to queue. */
    /** One-time: phones that still had the old touchy defaults (back swipe from anywhere, left-swipe = favourite) get the safe ones. */
    fun applySafeTouchDefaults() {
        if (sp.getBoolean("safeTouchV2", false)) return
        if (sp.getInt("swipeBack", 1) == 0) sp.edit().putInt("swipeBack", 1).apply()
        if (sp.getInt("swipeRowL", 0) == 2) sp.edit().putInt("swipeRowL", 0).apply()
        // the app now uses the web's pink by default: an old green pick (the previous look) goes back to Default once; any other colour stays
        if (sp.getInt("accentcolor", 0) == 0xFF3DDC84.toInt()) sp.edit().putInt("accentcolor", 0).apply()
        sp.edit().putBoolean("safeTouchV2", true).apply()
    }
    var swipeRowRight: Int
        get() = sp.getInt("swipeRowR", 0)
        set(v) = sp.edit().putInt("swipeRowR", v).apply()
    var swipeRowLeft: Int
        get() = sp.getInt("swipeRowL", 0)
        set(v) = sp.edit().putInt("swipeRowL", v).apply()
    var dynamicColor: Boolean
        get() = sp.getBoolean("dynamic", true)
        set(v) = sp.edit().putBoolean("dynamic", v).apply()
    /** 0 = very slow .. 4 = very fast (degrees of finger travel per list row). */
    var wheelSensitivity: Int
        get() = sp.getInt("sens2", 2)
        set(v) = sp.edit().putInt("sens2", v).apply()
    /** Speed-up for fast spins: 0 = off, 1 = low, 2 = normal, 3 = high. */
    var wheelAccel: Int
        get() = sp.getInt("accel", 1)
        set(v) = sp.edit().putInt("accel", v).apply()
    /** 0 = quiet, 1 = medium, 2 = loud. */
    var clickVolume: Int
        get() = sp.getInt("clickvol", 1)
        set(v) = sp.edit().putInt("clickvol", v).apply()
    var clickSound: Boolean
        get() = sp.getBoolean("click", true)
        set(v) = sp.edit().putBoolean("click", v).apply()
    var haptics: Boolean
        get() = sp.getBoolean("haptic", false)
        set(v) = sp.edit().putBoolean("haptic", v).apply()
    var shuffle: Boolean
        get() = sp.getBoolean("shuffle", false)
        set(v) = sp.edit().putBoolean("shuffle", v).apply()
    /** 0 = off, 1 = all, 2 = one */
    var repeat: Int
        get() = sp.getInt("repeat", 0)
        set(v) = sp.edit().putInt("repeat", v).apply()
    var volume: Float
        get() = sp.getFloat("vol", 0.6f)
        set(v) = sp.edit().putFloat("vol", v).apply()
    /** Nintendo layout: physical right button reports BUTTON_A but is labelled B. */
    var swapFaceButtons: Boolean
        get() = sp.getBoolean("swapface", false)
        set(v) = sp.edit().putBoolean("swapface", v).apply()
    /** 0 = auto (fullscreen when the controller is deployed), 1 = always wheel layout, 2 = always fullscreen. */
    var layoutMode: Int
        get() = sp.getInt("layout", 0)
        set(v) = sp.edit().putInt("layout", v).apply()
    var eq: String
        get() = sp.getString("eq", "Off") ?: "Off"
        set(v) = sp.edit().putString("eq", v).apply()
    /** The shared equaliser's five bands as "a,b,c,d,e" dB (SharedEq, plan D5); empty: none set here yet, the old named preset applies. */
    var eqBands: String
        get() = sp.getString("eqBands", "") ?: ""
        set(v) = sp.edit().putString("eqBands", v).apply()
    /** Seconds until the screen blanks; 0 = always on. */
    var backlightSec: Int
        get() = sp.getInt("backlight", 0)
        set(v) = sp.edit().putInt("backlight", v).apply()
    /** Window brightness 0.05..1, or -1 to follow the system. */
    var brightness: Float
        get() = sp.getFloat("brightness", -1f)
        set(v) = sp.edit().putFloat("brightness", v).apply()
    /** Max playback volume, percent. */
    /** Wall-clock time the sleep timer fires (0 = off), so a timer carries on after the app was killed. */
    /** When a private session ends (0 = none): see PrivateSession. */
    var privateUntil: Long
        get() = sp.getLong("privateUntil", 0L)
        set(v) = sp.edit().putLong("privateUntil", v).apply()
    var sleepEndsAtWall: Long
        get() = sp.getLong("sleepEndsAt", 0L)
        set(v) = sp.edit().putLong("sleepEndsAt", v).apply()
    /** Remembered playback speed per item ("key=speed" lines, see ItemMemory) and the speed last used on spoken word. */
    var speedMemory: String
        get() = sp.getString("speedMem", "") ?: ""
        set(v) = sp.edit().putString("speedMem", v).apply()
    var spokenSpeed: Float
        get() = sp.getFloat("spokenSpeed", 1f)
        set(v) = sp.edit().putFloat("spokenSpeed", v).apply()
    /** Where long items (audiobooks, podcasts, mixes over 20 minutes) were left, per item. */
    var placeMemory: String
        get() = sp.getString("placeMem", "") ?: ""
        set(v) = sp.edit().putString("placeMem", v).apply()
    /** Offline downloads: only on Wi-Fi (or any unmetered network) unless this is switched off. */
    /** Offline downloads held until Resume (Settings > Offline and storage). */
    var offlinePaused: Boolean
        get() = sp.getBoolean("offlinepaused", false)
        set(v) = sp.edit().putBoolean("offlinepaused", v).apply()
    /** Now Playing's view (4u9): the simple one, or the full player (the default). */
    var npSimple: Boolean
        get() = sp.getBoolean("npSimple", false)
        set(v) = sp.edit().putBoolean("npSimple", v).apply()
    /** Now Playing on a wide screen (the Fold open, a tablet): the cover beside the panel, half each (owner, 3 Dec: "…"), or one column. */
    var npSideBySide: Boolean
        get() = sp.getBoolean("npSide", true)
        set(v) = sp.edit().putBoolean("npSide", v).apply()
    var offlineWifiOnly: Boolean
        get() = sp.getBoolean("offWifi", true)
        set(v) = sp.edit().putBoolean("offWifi", v).apply()
    /** Bytes downloaded on mobile data today for small songs ([com.ipodemu.library.offline.OfflineMath.okOnData]); a new day starts at 0. */
    fun offlineDataToday(day: String = java.time.LocalDate.now().toString()): Long = if (sp.getString("offDataDay", "") == day) sp.getLong("offDataBytes", 0L) else 0L
    fun addOfflineData(bytes: Long, day: String = java.time.LocalDate.now().toString()) {
        if (bytes <= 0) return
        sp.edit().putString("offDataDay", day).putLong("offDataBytes", offlineDataToday(day) + bytes).apply()
    }
    /** Keep favourites offline automatically (and let them go when they stop being favourites). Off until switched on (owner, 20 Dec, 3h1:
     *  "…"; it was on by default from 9 Dec). A phone that already has it on keeps it: switching it off
     *  here would let go of songs people rely on offline. */
    var offlineAutoFavorites: Boolean
        get() = sp.getBoolean("offAuto", false)
        set(v) = sp.edit().putBoolean("offAuto", v).putBoolean("offAutoOn9Dec", true).apply()
    /** Once: phones that had it on only because it was the default (9 Dec to 20 Dec, never touched) keep it on, so their offline songs stay;
     *  nothing else switches it on any more (owner, 20 Dec, 3h1). */
    fun favouritesOfflineOnce() {
        if (sp.getBoolean("offAutoKept20Dec", false)) return
        val e = sp.edit().putBoolean("offAutoKept20Dec", true)
        // an older phone that was switched on by the 9 Dec pass but never set it by hand: write the "on" down, as the default is off now
        if (sp.getBoolean("offAutoOn9Dec", false) && !sp.contains("offAuto")) e.putBoolean("offAuto", true)
        e.apply()
    }
    /** The playlists kept offline (their ids as JSON): songs added to them later download too. */
    var offlineKeptLists: String
        get() = sp.getString("offKept", "") ?: ""
        set(v) = sp.edit().putString("offKept", v).apply()
    /** The most automatic downloads may use, in GB (0 = no limit: every favourite, always leaving 2 GB free on the phone). It was 5 GB by default, about
     *  150 lossless songs, and favourites past that silently never came down (9 Dec). */
    var offlineLimitGb: Int
        get() = sp.getInt("offLimitGb", 0)
        set(v) = sp.edit().putInt("offLimitGb", v).apply()
    /** How small downloads are kept: Opus at this many kbps, or 0 for the original file ([com.ipodemu.library.offline.OfflineQuality]). */
    var offlineKbps: Int
        get() = sp.getInt("offKbps", 0)
        set(v) = sp.edit().putInt("offKbps", v).apply()
    /** Even out volume: songs are turned up or down by the gain Jellyfin measured for them. On unless switched off (owner, 21 Dec, 3m9:
     *  "…"; it was off by default). */
    var levelVolume: Boolean
        get() = sp.getBoolean("levelVol", LEVEL_DEFAULT)
        set(v) = sp.edit().putBoolean("levelVol", v).apply()
    /** Where MusicBrainz can reach the person behind the app (their User-Agent asks for one); empty = the project page. */
    var mbContact: String
        get() = sp.getString("mbContact", "") ?: ""
        set(v) = sp.edit().putString("mbContact", v.trim()).apply()
    /** Fade between songs, in seconds (0 = off): the end of a song fades out and the next fades in (not across the tracks of one album). */
    var fadeSecs: Int
        get() = sp.getInt("fadeSecs", 0)
        set(v) = sp.edit().putInt("fadeSecs", v).apply()
    var volumeLimit: Int
        get() = sp.getInt("vollimit", 100)
        set(v) = sp.edit().putInt("vollimit", v).apply()
    var timeInTitle: Boolean
        get() = sp.getBoolean("clock", false)
        set(v) = sp.edit().putBoolean("clock", v).apply()
    var hiddenMenu: Set<String>
        get() = sp.getStringSet("hidden", emptySet()) ?: emptySet()
        set(v) = sp.edit().putStringSet("hidden", v).apply()
    /** Last-used ipodsync host, e.g. "my-pc:5070" (LAN) or a Tailscale name. */
    var syncHost: String
        get() = sp.getString("synchost", "") ?: ""
        set(v) = sp.edit().putString("synchost", v).apply()
    /** Jellyfin server this app talks to directly (no PC/ipodsync in the loop), e.g.
     * "http://your-server:8096" or a Tailscale URL. */
    var jellyfinUrl: String
        get() = sp.getString("jfurl", "") ?: ""
        set(v) = sp.edit().putString("jfurl", v).apply()
    var jellyfinApiKey: String
        get() = sp.getString("jfkey", "") ?: ""
        set(v) = sp.edit().putString("jfkey", v).apply()

    /** Plex server this app talks to directly, e.g. "http://your-server:32400" or a Tailscale URL. */
    var plexUrl: String
        get() = sp.getString("plexurl", "") ?: ""
        set(v) = sp.edit().putString("plexurl", v).apply()
    var plexToken: String
        get() = sp.getString("plextoken", "") ?: ""
        set(v) = sp.edit().putString("plextoken", v).apply()

    /** NAS share this app browses directly over SMB, e.g. host "my-pc", share "Music". */
    var nasHost: String
        get() = sp.getString("nashost", "") ?: ""
        set(v) = sp.edit().putString("nashost", v).apply()
    var nasShare: String
        get() = sp.getString("nasshare", "") ?: ""
        set(v) = sp.edit().putString("nasshare", v).apply()
    /** Subfolder within the share to scan, e.g. "Music/Flac"; blank scans the whole share. */
    var nasFolder: String
        get() = sp.getString("nasfolder", "") ?: ""
        set(v) = sp.edit().putString("nasfolder", v).apply()
    var nasUsername: String
        get() = sp.getString("nasuser", "") ?: ""
        set(v) = sp.edit().putString("nasuser", v).apply()
    var nasPassword: String
        get() = sp.getString("naspass", "") ?: ""
        set(v) = sp.edit().putString("naspass", v).apply()
    /** NT domain/workgroup for the share's account; most home NAS boxes leave this blank. */
    var nasDomain: String
        get() = sp.getString("nasdomain", "") ?: ""
        set(v) = sp.edit().putString("nasdomain", v).apply()

    /** Lidarr server this app talks to directly to request missing tracks, e.g. a Tailscale URL. */
    var lidarrUrl: String
        get() = sp.getString("lidarrurl", "") ?: ""
        set(v) = sp.edit().putString("lidarrurl", v).apply()
    var lidarrApiKey: String
        get() = sp.getString("lidarrkey", "") ?: ""
        set(v) = sp.edit().putString("lidarrkey", v).apply()

    /** Optional slskd (Soulseek daemon) this app races against Lidarr for a faster download when a
     * peer already has the file; blank means the app skips straight to the Lidarr-only path. */
    var slskdUrl: String
        get() = sp.getString("slskdurl", "") ?: ""
        set(v) = sp.edit().putString("slskdurl", v).apply()
    var slskdApiKey: String
        get() = sp.getString("slskdkey", "") ?: ""
        set(v) = sp.edit().putString("slskdkey", v).apply()
    /** Where slskd writes finished downloads, as a path relative to the shared root both NAS (SMB)
     * and the file-mover service (HTTP) use -- a completed Soulseek download gets moved from here
     * straight into the music folder Jellyfin scans. */
    var slskdDownloadPath: String
        get() = sp.getString("slskdpath", "/downloads/slskd-inbox") ?: "/downloads/slskd-inbox"
        set(v) = sp.edit().putString("slskdpath", v).apply()

    /** Optional small HTTP service on the homelab that moves a file within its shared root -- the
     * fallback for filing a Soulseek download when a direct SMB move (NasSmb) isn't reachable, e.g.
     * away from home over the Tailscale Funnel, which can't carry raw SMB. Blank skips this fallback. */
    var fileMoverUrl: String
        get() = sp.getString("filemoverurl", "") ?: ""
        set(v) = sp.edit().putString("filemoverurl", v).apply()
    var fileMoverApiKey: String
        get() = sp.getString("filemoverkey", "") ?: ""
        set(v) = sp.edit().putString("filemoverkey", v).apply()
    /** Free Jamendo client id for the open download sources (blank = Jamendo is skipped). */
    var jamendoClientId: String
        get() = sp.getString("jamendoclientid", "") ?: ""
        set(v) = sp.edit().putString("jamendoclientid", v).apply()
    /** The open download sources (Internet Archive, Audius, Jamendo): each on or off, and the order they are preferred in (comma separated ids). */
    var openArchive: Boolean
        get() = sp.getBoolean("openarchive", true)
        set(v) = sp.edit().putBoolean("openarchive", v).apply()
    var openAudius: Boolean
        get() = sp.getBoolean("openaudius", true)
        set(v) = sp.edit().putBoolean("openaudius", v).apply()
    var openJamendo: Boolean
        get() = sp.getBoolean("openjamendo", true)
        set(v) = sp.edit().putBoolean("openjamendo", v).apply()
    /** Look and feel: an accent colour over the theme's own (0 = the theme's), tighter list rows, and the small source badges next to songs. */
    var accentColor: Int
        get() = sp.getInt("accentcolor", 0)
        set(v) = sp.edit().putInt("accentcolor", v).apply()
    /** Animations on (the default); off = calm: no pops, slides or springs. */
    var motion: Boolean
        get() = sp.getBoolean("motion", true)
        set(v) = sp.edit().putBoolean("motion", v).apply()
    /** The mini player as the cover in the middle of the tabs only, never the bar (Settings > Appearance; owner, 7 Dec). */
    var miniCoverOnly: Boolean
        get() = sp.getBoolean("minicoveronly", false)
        set(v) = sp.edit().putBoolean("minicoveronly", v).apply()
    var compactLists: Boolean
        get() = sp.getBoolean("compactlists", false)
        set(v) = sp.edit().putBoolean("compactlists", v).apply()
    var showBadges: Boolean
        get() = sp.getBoolean("showbadges", true)
        set(v) = sp.edit().putBoolean("showbadges", v).apply()
    /** The last-resort yt-dlp (YouTube) source. Not offered on any screen: it is only on where the account profile already had it on (synced in by AccountSync). */
    var openYtdl: Boolean
        get() = sp.getBoolean("openytdl", false)
        set(v) = sp.edit().putBoolean("openytdl", v).apply()
    /** Whether this account's playlists, copied to Jellyfin, are open to everyone on the server (owner, 29 Nov: an option, on by default).
     *  Kept in the account's profile, so the web and every phone show the same switch. */
    var sharePlaylists: Boolean
        get() = sp.getBoolean("shareplaylists", true)
        set(v) = sp.edit().putBoolean("shareplaylists", v).apply()
    var openOrder: String
        get() = sp.getString("openorder", "archive,audius,jamendo") ?: "archive,audius,jamendo"
        set(v) = sp.edit().putString("openorder", v).apply()
    val openSources: com.ipodemu.library.OpenSourceSettings
        get() = com.ipodemu.library.OpenSourceSettings(openArchive, openAudius, openJamendo, jamendoClientId.trim(), openOrder.split(',').map { it.trim() }.filter { it.isNotEmpty() }, openYtdl)


    /** Look & feel: 0 = Modern (the default: a flat, YT Music/Spotify-style player), 1 = iPod (the glossy iPod-OS
     * skins and click-wheel modes, configured on the Appearance screen). */
    var uiTheme: Int
        get() = sp.getInt("uitheme", 0)
        set(v) = sp.edit().putInt("uitheme", v).apply()

    /** Account (see library/AccountSync.kt): a Jellyfin user whose server keeps this app's saved profile --
     * every service connection plus playlists/favourites -- so a fresh install restores it all by signing in. */
    var accountServer: String
        get() = sp.getString("acctserver", "") ?: ""
        set(v) = sp.edit().putString("acctserver", v).apply()
    var accountUserId: String
        get() = sp.getString("acctuid", "") ?: ""
        set(v) = sp.edit().putString("acctuid", v).apply()
    var accountUserName: String
        get() = sp.getString("acctname", "") ?: ""
        set(v) = sp.edit().putString("acctname", v).apply()
    var accountToken: String
        get() = sp.getString("accttoken", "") ?: ""
        set(v) = sp.edit().putString("accttoken", v).apply()
    /** Epoch ms of the last successful profile upload/download, for Settings. */
    var accountSyncedAt: Long
        get() = sp.getLong("acctsynced", 0L)
        set(v) = sp.edit().putLong("acctsynced", v).apply()
    /** Playlists (their id here) still to reach Jellyfin, so their Share sheet goes on saying so after a restart (1y5). */
    var playlistsLate: Set<String>
        get() = sp.getStringSet("listslate", null)?.toSet() ?: emptySet()
        set(v) = sp.edit().putStringSet("listslate", v).apply()
    /** The account (Jellyfin user id, or "nas:<user>") the favourites, playlists and history on this device belong to; "" when nobody's yet.
     *  Kept after signing out: what is liked on the device after that never goes into a different account (4u4). */
    var dataOwner: String
        get() = sp.getString("dataowner", "") ?: ""
        set(v) = sp.edit().putString("dataowner", v).apply()
    /** Home's first-run welcome has been put away (Got it). */
    var welcomed: Boolean
        get() = sp.getBoolean("welcomed", false)
        set(v) = sp.edit().putBoolean("welcomed", v).apply()
    /** It was said once that holding Search asks the DJ (4k8). */
    var djHoldTip: Boolean
        get() = sp.getBoolean("djholdtip", false)
        set(v) = sp.edit().putBoolean("djholdtip", v).apply()
    /** The server admin's setup guide on Home was put away with Done (item 39). */
    var adminGuided: Boolean
        get() = sp.getBoolean("adminGuided", false)
        set(v) = sp.edit().putBoolean("adminGuided", v).apply()
    /** The new looks turned back to the old ones (player/Looks), kept in the account so the web follows. */
    var oldLooks: Set<String>
        get() = sp.getStringSet("oldlooks", null) ?: emptySet()
        set(v) = sp.edit().putStringSet("oldlooks", v).apply()
    /** Search's recent searches, newest first (see player/RecentSearches). */
    var recentSearches: List<String>
        get() = (sp.getString("recentsearches", "") ?: "").split('\n').filter { it.isNotEmpty() }
        set(v) = sp.edit().putString("recentsearches", v.joinToString("\n")).apply()
    /** Playlists that existed only on this device before Playlists started listing the account's own (hidden from it). */
    var hiddenPlaylists: Set<String>
        get() = sp.getStringSet("hiddenlists", null) ?: emptySet()
        set(v) = sp.edit().putStringSet("hiddenlists", v).apply()
    var playlistsMigrated: Boolean
        get() = sp.getBoolean("listsmigrated", false)
        set(v) = sp.edit().putBoolean("listsmigrated", v).apply()
    /** How this install got in: "account" (signed in with Jellyfin or a NAS, or set up before the login screen existed),
     * "guest" (this device's files only, nothing synced), or "" (not yet: the login screen shows). */
    var loginMode: String
        get() = sp.getString("loginMode", "") ?: ""
        set(v) = sp.edit().putString("loginMode", v).apply()
    /** Whether the system prompt for the music / notification permission has been shown: a refusal then offers "open settings" instead of asking again. */
    var mediaAsked: Boolean
        get() = sp.getBoolean("mediaAsked", false)
        set(v) = sp.edit().putBoolean("mediaAsked", v).apply()
    var notifAsked: Boolean
        get() = sp.getBoolean("notifAsked", false)
        set(v) = sp.edit().putBoolean("notifAsked", v).apply()
    /** Stable per-install id Jellyfin needs for its session/device bookkeeping. */
    val deviceId: String
        get() = sp.getString("deviceid", null) ?: java.util.UUID.randomUUID().toString().also { sp.edit().putString("deviceid", it).apply() }
    /** A Jellyfin user session (signed in with Jellyfin, or restored from a NAS profile). */
    val hasJellyfinAccount: Boolean get() = accountServer.isNotBlank() && accountToken.isNotBlank() && accountUserId.isNotBlank()
    /** A NAS that can hold the profile: a share and a login. */
    val hasNasAccount: Boolean get() = nasHost.isNotBlank() && nasShare.isNotBlank()
    /** Which account the user signed in with: "jellyfin" or "nas". The profile is kept in both whenever both exist. */
    var accountKind: String
        get() = sp.getString("accountKind", "jellyfin") ?: "jellyfin"
        set(v) = sp.edit().putString("accountKind", v).apply()
    val signedIn: Boolean get() = if (accountKind == "nas") hasNasAccount else hasJellyfinAccount

    /** When the queue is nearly over, carry on with different songs that go with what played (Autoplay). */
    var autoplay: Boolean
        get() = sp.getBoolean("autoplay", true)
        set(v) = sp.edit().putBoolean("autoplay", v).apply()
    /** Autoplay may download the next few songs the library lacks (the server does the downloading; the phone only asks). */
    var autoplayFetch: Boolean
        get() = sp.getBoolean("autoplayFetch", true)
        set(v) = sp.edit().putBoolean("autoplayFetch", v).apply()
    /**
     * "Download on this phone when FLACie Web can't" (on by default). FLACie Web does the phone's downloads when it is set up and answers; with this on, the
     * phone's own download code is the backup for when it isn't or doesn't. Off = no downloads from this phone without FLACie Web ("Downloads need FLACie Web").
     */
    var downloadOnPhone: Boolean
        get() = sp.getBoolean("downloadOnPhone", true)
        set(v) = sp.edit().putBoolean("downloadOnPhone", v).apply()
    /** How many times the full player has shown its "swipe for Lyrics" tip (it stops after three, or once dismissed). */
    var playerTips: Int
        get() = sp.getInt("playerTips", 0)
        set(v) = sp.edit().putInt("playerTips", v).apply()
    /** Lyrics in the car: the song's current synced lyric line shows in the artist line on Android Auto (off by default). */
    var lyricsInCar: Boolean
        get() = sp.getBoolean("lyricsInCar", false)
        set(v) = sp.edit().putBoolean("lyricsInCar", v).apply()
    /** The visualiser car mode last showed ("leds", "ring", "scope", "curve"). */
    var carVisual: String
        get() = sp.getString("carVisual", "") ?: ""
        set(v) = sp.edit().putString("carVisual", v).apply()
    /** Whether Now Playing's big cover breathes with the music (4d6, 4j4): on unless switched off; the web keeps its own the same way ("flacie.vizCover"). */
    var vizCover: Boolean
        get() = sp.getBoolean("vizCover", true)
        set(v) = sp.edit().putBoolean("vizCover", v).apply()
    /** What is known of this phone's Wi-Fi for live radio ([com.ipodemu.playback.LiveCushion]). */
    var liveCushion: String
        get() = sp.getString("liveCushion", "") ?: ""
        set(v) = sp.edit().putString("liveCushion", v).apply()
    /** Streaming quality: 0 = automatic (full quality, a lower bitrate only when the connection can't keep up), 1 = always full, 2 = always data saver. */
    var streamQuality: Int
        get() = sp.getInt("streamQuality", 0)
        set(v) = sp.edit().putInt("streamQuality", v).apply()
    /** The address of FLACie Web (it takes playlist files and does the downloading); shared through the account profile. */
    var flacieWebUrl: String
        get() = sp.getString("flacieWeb", "") ?: ""
        set(v) = sp.edit().putString("flacieWeb", v).apply()

    /** The AI DJ's settings as the server last sent them (the GET shape of /api/dj/settings), for the Now Playing and car buttons; "" = never loaded. */
    var djSettings: String
        get() = sp.getString("djSettings", "") ?: ""
        set(v) = sp.edit().putString("djSettings", v).putLong("djSettingsAt", System.currentTimeMillis()).apply()
    /** The DJ mic said why it wants the microphone once (before Android's own question). */
    /** The bar's "swipe it away" hint has been said once (owner, 7 Dec: the ✕ became a swipe). */
    /** Home's big cover: two taps spin it. Said once, or never when it was found first (4b1). */
    var spinKnown: Boolean
        get() = sp.getBoolean("spinKnown", false)
        set(v) = sp.edit().putBoolean("spinKnown", v).apply()
    /** "Display over other apps" was asked for once, by What's this song?'s tile or shortcut (RecogniseTrampoline). */
    var overlayAsked: Boolean
        get() = sp.getBoolean("overlayAsked", false)
        set(v) = sp.edit().putBoolean("overlayAsked", v).apply()
    /** What's this song? from the tile: when it listens to the phone's own sound instead of the mic (Recognise.OWN_HEADPHONES, OWN_ALWAYS, OWN_NEVER). */
    var recogniseOwn: Int
        get() = sp.getInt("recogniseOwn", 0)
        set(v) = sp.edit().putInt("recogniseOwn", v).apply()
    /** Now Playing's page when it was last left, for a tablet or an open fold (NowPlayingPages.reopen). */
    var npPage: String?
        get() = sp.getString("npPage", null)
        set(v) = sp.edit().putString("npPage", v).apply()
    var miniSwipeHinted: Boolean
        get() = sp.getBoolean("miniSwipeHinted", false)
        set(v) = sp.edit().putBoolean("miniSwipeHinted", v).apply()
    var micAsked: Boolean
        get() = sp.getBoolean("micAsked", false)
        set(v) = sp.edit().putBoolean("micAsked", v).apply()
    /** When [djSettings] was last stored (epoch ms). */
    val djSettingsAt: Long get() = sp.getLong("djSettingsAt", 0L)

    /** Reset Settings: everything except the chosen iPod, colour and look. */
    fun reset() {
        val keep = listOf("acctserver", "acctuid", "acctname", "accttoken", "deviceid", "uitheme").associateWith { sp.all[it] }
        val m = model; val c = colorway; val vm = viewMode
        val e = sp.edit().clear().putString("model", m).putInt("color", c).putInt("viewmode", vm)
        keep.forEach { (k, v) -> when (v) { is String -> e.putString(k, v); is Int -> e.putInt(k, v) } }
        e.apply()
    }
}
