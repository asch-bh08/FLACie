package com.ipodemu.ui

import androidx.lifecycle.lifecycleScope
import kotlinx.coroutines.launch

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.WindowManager
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import com.ipodemu.App
import com.ipodemu.Boot
import com.ipodemu.Need
import com.ipodemu.PermissionActions
import com.ipodemu.PermissionPlan
import com.ipodemu.player.AppRoot
import com.ipodemu.player.PlayerKeys

class MainActivity : ComponentActivity() {
    // touches and keys stamp this, so background work (the NAS tag scan) can wait for the screen to be left alone

    /** The click-wheel view, when that mode is showing (it needs raw key/hat events). */
    var ipodView: IpodView? = null

    private val app get() = App.of(this)
    private val wheelMode get() = app.ui.wheelActive && !app.ui.pickerOpen && !app.ui.syncSetupOpen &&
        !app.ui.jellyfinSetupOpen && !app.ui.plexSetupOpen && !app.ui.nasSetupOpen && !app.ui.lidarrSetupOpen && !app.ui.downloadsOpen && !app.ui.headphonesOpen && !app.ui.accountOpen && !app.ui.devicesOpen && !app.ui.jamOpen && !app.ui.carOpen && !app.ui.recogniseOpen && app.ui.loginMode.isNotEmpty()   // these overlays take keys themselves

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        WindowCompat.setDecorFitsSystemWindows(window, false)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        app.ui.permissions = permissionActions   // no system prompt here: see the permissions section below
        Boot.mark("MainActivity.onCreate start")
        // the first frame waits (at most 400 ms) for Home's covers to come off the disk, so they are there when Home appears (owner, 9 Nov: "like Spotify")
        val content = findViewById<android.view.View>(android.R.id.content)
        content.viewTreeObserver.addOnPreDrawListener(object : android.view.ViewTreeObserver.OnPreDrawListener {
            override fun onPreDraw(): Boolean {
                val ready = app.art.firstFrame.ready(android.os.SystemClock.elapsedRealtime())
                if (ready) content.viewTreeObserver.removeOnPreDrawListener(this)
                return ready
            }
        })
        // test aid, like the fake extras below: `am start --ez clearcovers true` starts with an empty cover cache (what Settings > Clear cache does for covers)
        if (intent?.getBooleanExtra("clearcovers", false) == true) app.art.clearAll()
        if (intent?.getBooleanExtra("browseprobe", false) == true) com.ipodemu.playback.BrowseProbe.run(applicationContext)
        // Debug aid: `am start --es fake 1080x2400` letterboxes the UI into that aspect ratio to test layouts.
        // `--es fakedp 360` also renders it at that width in dp (e.g. a Z Fold cover screen), and `--es fakecutout 32`
        // simulates a camera cutout that tall at the top, for checking safe-area handling on a device without one.
        if (intent?.getBooleanExtra("bootstacks", false) == true) Boot.sampleMain()
        val fake = intent?.getStringExtra("fake")?.split("x")?.mapNotNull { it.toFloatOrNull() }
        val fakeDp = intent?.getStringExtra("fakedp")?.toFloatOrNull()
        val fakeCutout = intent?.getStringExtra("fakecutout")?.toFloatOrNull() ?: 0f
        setContent {
            androidx.compose.runtime.CompositionLocalProvider(com.ipodemu.player.LocalDebugCutout provides fakeCutout.dp) {
                if (fake != null && fake.size == 2) {
                    Box(Modifier.fillMaxSize().background(Color(0xFF303030)), contentAlignment = Alignment.Center) {
                        androidx.compose.foundation.layout.BoxWithConstraints(Modifier.aspectRatio(fake[0] / fake[1])) {
                            val d = androidx.compose.ui.platform.LocalDensity.current
                            val density = if (fakeDp != null) androidx.compose.ui.unit.Density(constraints.maxWidth / fakeDp, d.fontScale) else d
                            androidx.compose.runtime.CompositionLocalProvider(androidx.compose.ui.platform.LocalDensity provides density) { AppRoot(this@MainActivity) }
                        }
                    }
                } else AppRoot(this@MainActivity)
            }
        }
        // only a new ask: Android hands the old one over again when it brings the app back from the recent apps after closing it, and "Carry on", "play ..." or a
        // sound file opened hours ago then started the music by itself (4j6, 25 Dec)
        if (savedInstanceState == null && (intent?.flags ?: 0) and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY == 0) handleIntent(intent)
        Boot.mark("MainActivity.onCreate end")
        window.decorView.viewTreeObserver.addOnDrawListener(object : android.view.ViewTreeObserver.OnDrawListener {
            private var n = 0
            override fun onDraw() {
                if (++n <= 3) Boot.mark("frame $n drawn")
                if (n == 1) window.decorView.post { startLibrary(); app.firstFrameDrawn() }   // loading the saved library competes with the first frame for the CPU: it starts once that is on screen
                if (n >= 3) window.decorView.post { window.decorView.viewTreeObserver.removeOnDrawListener(this) }
            }
        })
        window.decorView.postDelayed({ startLibrary() }, 1500)   // never later than this, even if no frame is drawn (screen off)
    }

    private var libraryStarted = false
    private fun startLibrary() { if (libraryStarted) return; libraryStarted = true; Boot.mark("library.start()"); app.library.start() }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        if (intent.getBooleanExtra("bootstacks", false)) Boot.sampleMain(45_000, 20)   // the speed test, while it scrolls
        handleIntent(intent)
    }

    /** Audio opened from another app plays immediately and shows Now Playing. "Hey Google, play ... on FLACie" plays what was asked (VoicePlay). */
    private fun handleIntent(intent: Intent?) {
        // the icon's long-press menu (S2) and the Quick Settings tile: What's this song?, Carry on, the DJ, Search, Favourites (owner, 6 Dec)
        if (AppShortcuts.handle(app, intent?.action)) { intent?.action = null; return }
        // What's this song? answered in the background (RecogniseInBackground.kt): "Carry on from 1:42" / "Play from the start" on its notification
        // an invite's notification (2c6): Join, Not now, or a tap that shows its notice in the app
        if (intent?.action in setOf(InviteLine.JOIN, InviteLine.DISMISS, InviteLine.SHOW)) {
            val inv = app.invites.of(intent) ?: app.ui.invite
            if (inv != null) when (intent?.action) { InviteLine.JOIN -> app.invites.join(inv); InviteLine.DISMISS -> app.invites.clear(inv); else -> app.ui.invite = inv }
            intent?.action = null; return
        }
        if (intent?.action == RecogniseListenService.SHOW) {
            app.ui.recogniseShowLast = true; app.ui.recogniseOpen = true
            getSystemService(android.app.NotificationManager::class.java).cancel(RecogniseListenService.RESULT_ID)
            intent.action = null; return
        }
        if (intent?.action == RecogniseListenService.PLAY) {
            com.ipodemu.player.RecogniseListen.Last.seen = true
            // FLACie may have been closed since the answer came: the saved library first, then the song (review, 8 Dec: it played nothing)
            val path = intent.getStringExtra("path"); val atMs = intent.getLongExtra("atMs", 0L)
            lifecycleScope.launch {
                app.library.ready()
                path?.let { app.library.byPath()[it] }?.let { t -> app.player.playFrom(listOf(t), 0, atMs); app.ui.requestNowPlaying() }
            }
            getSystemService(android.app.NotificationManager::class.java).cancel(RecogniseListenService.RESULT_ID)
            intent.action = null; return
        }
        if (intent?.action == Intent.ACTION_SEARCH && intent.hasExtra("query")) {
            app.ui.searchQuery = intent.getStringExtra("query").orEmpty(); app.ui.openRequest = com.ipodemu.UiState.OPEN_SEARCH
            getSystemService(android.app.NotificationManager::class.java).cancel(RecogniseListenService.RESULT_ID)
            intent.action = null; return
        }
        // a home-screen widget's cover or song name (6 Dec): Now Playing
        if (intent?.action == com.ipodemu.ui.widget.FlacieWidget.OPEN_NOW_PLAYING) { if (app.player.hasQueue) { ipodView?.openNowPlaying(); app.ui.requestNowPlaying() }; intent.action = null; return }
        if (intent?.action == android.provider.MediaStore.INTENT_ACTION_MEDIA_PLAY_FROM_SEARCH) {
            val words = com.ipodemu.playback.VoicePlay.words(intent.getStringExtra(android.app.SearchManager.QUERY), intent.getStringExtra(android.provider.MediaStore.EXTRA_MEDIA_FOCUS),
                intent.getStringExtra(android.provider.MediaStore.EXTRA_MEDIA_ARTIST), intent.getStringExtra(android.provider.MediaStore.EXTRA_MEDIA_ALBUM),
                intent.getStringExtra(android.provider.MediaStore.EXTRA_MEDIA_TITLE))
            app.player.playFromVoice(words)
            app.ui.requestNowPlaying()
            intent.action = null
            return
        }
        // the downloads notice was tapped: Offline music
        if (intent?.getStringExtra(com.ipodemu.library.offline.OfflineManager.EXTRA_OPEN) == "downloads") { app.ui.openDownloadsRequest++; intent.removeExtra(com.ipodemu.library.offline.OfflineManager.EXTRA_OPEN); return }
        // "Share" from Spotify or Deezer: a playlist or album link is put in the link box; a song's, an artist's or a short link opens Search, which reads it (1d2, 25 Dec:
        // a song shared to FLACie opened the app and nothing more). Other text is ignored
        if (intent?.action == Intent.ACTION_SEND && intent.type == "text/plain") {
            val text = intent.getStringExtra(Intent.EXTRA_TEXT)
            com.ipodemu.library.LinkImport.recognise(text)?.let { app.ui.sharedLink = it; app.ui.sharedLinkRequest++ }
                ?: com.ipodemu.library.LinkAnswers.sharedLink(text, app.prefs.flacieWebUrl)?.let { app.ui.searchQuery = it; app.ui.openRequest = com.ipodemu.UiState.OPEN_SEARCH }
            intent.action = null
            return
        }
        val data = intent?.data ?: return
        if (intent.action != Intent.ACTION_VIEW) return
        app.player.playUri(data)
        ipodView?.openNowPlaying()
        app.ui.requestNowPlaying()
        intent.data = null
    }

    /** Window brightness from Settings (-1 = leave to the system). The click-wheel view also manages its own dimming. */
    fun applyBrightness() {
        val p = App.of(this).prefs
        val a = window.attributes
        a.screenBrightness = if (p.brightness < 0f) android.view.WindowManager.LayoutParams.BRIGHTNESS_OVERRIDE_NONE else p.brightness
        window.attributes = a
    }

    /** The click-wheel iPod view is a full-bleed device and hides the system bars; everything else keeps the status and navigation bars, so the gesture bar
     * (or the Home / Back buttons) is always there to swipe out of the app. */
    fun applySystemBars() {
        val c = WindowInsetsControllerCompat(window, window.decorView)
        if (app.ui.wheelActive || app.ui.ipodTheme) {
            c.systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            c.hide(WindowInsetsCompat.Type.systemBars())
        } else {
            c.show(WindowInsetsCompat.Type.systemBars())
            c.isAppearanceLightStatusBars = false; c.isAppearanceLightNavigationBars = false
            window.statusBarColor = android.graphics.Color.TRANSPARENT; window.navigationBarColor = android.graphics.Color.TRANSPARENT
            if (android.os.Build.VERSION.SDK_INT >= 29) window.isNavigationBarContrastEnforced = false
        }
    }

    private fun hideSystemBars() = applySystemBars()

    override fun onResume() {
        // the phone's "Remove animations" can be switched while FLACie is in the background: read it each time it comes back
        val scale = try { android.provider.Settings.Global.getFloat(contentResolver, android.provider.Settings.Global.ANIMATOR_DURATION_SCALE, 1f) } catch (_: Exception) { 1f }
        val saver = try { getSystemService(android.os.PowerManager::class.java)?.isPowerSaveMode == true } catch (_: Exception) { false }
        if (scale != com.ipodemu.player.Tweaks.systemScale || saver != com.ipodemu.player.Tweaks.powerSave) {
            com.ipodemu.player.Tweaks.systemScale = scale; com.ipodemu.player.Tweaks.powerSave = saver; app.ui.refreshFromPrefs()
        }
        idleHandler.removeCallbacks(idleCheck); idleHandler.postDelayed(idleCheck, 1000)
        applyBrightness()
        super.onResume()
        refreshPermissions()
        // the open line to FLACie Web: the account's changes (favourites, playlists) arrive as soon as they are saved
        (application as? com.ipodemu.App)?.let { it.account.startWatching(); it.invites.front() }
        (application as? com.ipodemu.App)?.invites?.start()
        // the app can sit in the background for days: back on screen, a sync over 10 minutes old (or one that failed) is done again
        // downloads that waited while the app was in the background (Android may cut a background app off the network): looked at again now
        (application as? com.ipodemu.App)?.offline?.kick()
        (application as? com.ipodemu.App)?.let { if (System.currentTimeMillis() - it.prefs.accountSyncedAt > 600_000L) it.account.sync(background = true) }
        ipodView?.updateHinge()
        hideSystemBars()
        // FLACie opened just after a background "What's this song?" answer nobody has looked at: that answer, not a new listen (owner, 7 Dec)
        if (com.ipodemu.player.RecogniseListen.Last.fresh() && !app.ui.recogniseOpen) {
            app.ui.recogniseShowLast = true; app.ui.recogniseOpen = true
            getSystemService(android.app.NotificationManager::class.java).cancel(RecogniseListenService.RESULT_ID)
        }
    }

    // onResume alone misses this: a transient system-bar reveal (edge swipe, or a status-bar tap) doesn't pause the
    // activity, and our own frequent invalidate()s (wheel animations, scrolling) reset the OS's auto-hide timer, so the
    // bar can stay stuck open indefinitely, drawn over our own header. Re-hide whenever the window regains focus.
    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) hideSystemBars()
    }

    override fun onConfigurationChanged(newConfig: android.content.res.Configuration) {
        super.onConfigurationChanged(newConfig)
        ipodView?.updateHinge()
    }

    // ---- permissions: never asked at launch. The screens show why first (sign-in screen, the reason card), then call request() ----

    private val sdk get() = Build.VERSION.SDK_INT
    private fun grantedSet(): Set<String> = listOf(Need.MEDIA, Need.NOTIFICATIONS)
        .mapNotNull { PermissionPlan.permission(it, sdk) }.filterTo(HashSet()) { checkSelfPermission(it) == PackageManager.PERMISSION_GRANTED }
    private fun asked(need: Need) = if (need == Need.MEDIA) app.prefs.mediaAsked else app.prefs.notifAsked

    private val permissionActions = object : PermissionActions {
        override fun request(need: Need) {
            val p = PermissionPlan.permission(need, sdk) ?: return
            if (checkSelfPermission(p) == PackageManager.PERMISSION_GRANTED) { refreshPermissions(); return }
            if (need == Need.MEDIA) app.prefs.mediaAsked = true else app.prefs.notifAsked = true
            app.ui.permissionReason = null
            requestPermissions(arrayOf(p), if (need == Need.MEDIA) REQ_MEDIA else REQ_NOTIF)
            refreshPermissions()
        }
        override fun decline(need: Need) {
            if (need == Need.MEDIA) app.prefs.mediaAsked = true else app.prefs.notifAsked = true
            app.ui.permissionReason = null
            refreshPermissions()
        }
        override fun openAppSettings() {
            try { startActivity(Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS, android.net.Uri.fromParts("package", packageName, null))) } catch (_: Exception) {}
        }
        override fun playbackStarted() {
            if (!lifecycle.currentState.isAtLeast(androidx.lifecycle.Lifecycle.State.RESUMED) || app.ui.permissionReason != null) return
            if (PermissionPlan.askNotificationsNow(app.ui.loginMode, sdk, grantedSet(), app.prefs.notifAsked, playing = true)) app.ui.permissionReason = Need.NOTIFICATIONS
        }
    }

    /** Re-read what is granted (settings can change it behind our back) and, for someone using this device's music, raise the reason card once. */
    private fun refreshPermissions() {
        val g = grantedSet()
        app.ui.mediaAccess = PermissionPlan.access(Need.MEDIA, sdk, g, asked(Need.MEDIA))
        app.ui.notifAccess = PermissionPlan.access(Need.NOTIFICATIONS, sdk, g, asked(Need.NOTIFICATIONS))
        if (app.ui.permissionReason == null && PermissionPlan.askMediaNow(app.ui.loginMode, sdk, g, app.prefs.mediaAsked)) app.ui.permissionReason = Need.MEDIA
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode == REQ_MEDIA && grantResults.firstOrNull() == PackageManager.PERMISSION_GRANTED) app.library.rescan()
        refreshPermissions()
    }

    private companion object { const val REQ_MEDIA = 1; const val REQ_NOTIF = 2 }

    // Backlight timeout for the Player views (the click-wheel view keeps its own dimming): dim after N idle seconds, wake on input.
    private val idleHandler = android.os.Handler(android.os.Looper.getMainLooper())
    private var lastInput = android.os.SystemClock.uptimeMillis()
    private var dimmed = false
    private val idleCheck = object : Runnable {
        override fun run() {
            val s = app.prefs.backlightSec
            if (!wheelMode && s > 0 && !dimmed && android.os.SystemClock.uptimeMillis() - lastInput > s * 1000L) {
                dimmed = true
                window.attributes = window.attributes.also { it.screenBrightness = 0.01f }
            }
            idleHandler.postDelayed(this, 1000)
        }
    }
    private fun wake() {
        // every touch and key event (a long scroll sends hundreds): background work such as the NAS tag scan waits while this is recent
        com.ipodemu.library.tags.UserActivity.last = android.os.SystemClock.elapsedRealtime()
        lastInput = android.os.SystemClock.uptimeMillis()
        if (dimmed) { dimmed = false; applyBrightness() }
    }
    override fun dispatchTouchEvent(ev: MotionEvent): Boolean { wake(); if (ev.actionMasked == MotionEvent.ACTION_DOWN) { val app = App.of(this); app.player.tapClock.touched(ev.eventTime); com.ipodemu.library.JellyfinNet.spare(app.prefs.jellyfinUrl) }; return super.dispatchTouchEvent(ev) }

    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
        wake()
        if (app.ui.pickerOpen && event.action == KeyEvent.ACTION_DOWN && event.repeatCount == 0) {
            when (event.keyCode) {
                KeyEvent.KEYCODE_BUTTON_L1, KeyEvent.KEYCODE_BUTTON_L2 -> { app.ui.stepPicker(-1); return true }
                KeyEvent.KEYCODE_BUTTON_R1, KeyEvent.KEYCODE_BUTTON_R2 -> { app.ui.stepPicker(1); return true }
            }
        }
        if (!wheelMode) PlayerKeys.translate(this, event)?.let { return it }
        // the click-wheel view never saw a bare PLAY or PAUSE key (PlayerKeys is not used there, KeyMapper only knows PLAY_PAUSE), so it fell through to
        // the system, which can send it to the app that last had the audio focus instead of this one
        if (wheelMode && com.ipodemu.input.MediaKeys.handles(event.keyCode)) {
            if (event.action == KeyEvent.ACTION_DOWN && event.repeatCount == 0 && com.ipodemu.input.MediaKeys.shouldToggle(event.keyCode, app.player.wantsToPlay)) app.player.toggle()
            return true
        }
        return super.dispatchKeyEvent(event)
    }

    override fun onKeyDown(keyCode: Int, event: KeyEvent): Boolean =
        (wheelMode && ipodView?.onKeyDownHw(keyCode, event) == true) || super.onKeyDown(keyCode, event)

    override fun onKeyUp(keyCode: Int, event: KeyEvent): Boolean =
        (wheelMode && ipodView?.onKeyUpHw(keyCode, event) == true) || super.onKeyUp(keyCode, event)

    override fun onGenericMotionEvent(event: MotionEvent): Boolean =
        (wheelMode && ipodView?.onHat(event) == true) || super.onGenericMotionEvent(event)

    // FLACie Web's changes (playlists, favourites, ratings) reach the open app within a few seconds (owner, 5 Nov; 3 Dec: "…"): a cheap stamp asked every 4 s, the account fetched only when it changed
    private val playlistPoll = object : Runnable {
        override fun run() { app.account.checkWebPlaylists(); idleHandler.postDelayed(this, 4_000L) }
    }
    override fun onPause() {
        idleHandler.removeCallbacks(idleCheck); (application as? com.ipodemu.App)?.account?.stopWatching()
        // the icon's long-press menu: Carry on names the song playing as the app leaves the screen (S2; set here, where Android doesn't rate-limit it)
        AppShortcuts.publish(app)
        super.onPause()
    }

    override fun onDestroy() {
        if (app.ui.permissions === permissionActions) app.ui.permissions = null
        ipodView?.release()
        ipodView = null
        super.onDestroy()
    }
}
