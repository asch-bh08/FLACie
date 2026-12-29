package com.ipodemu.library

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import com.ipodemu.App
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException
import java.net.URLEncoder

/**
 * The app's account: a user on the Jellyfin server, which is the one thing every install of this self-hosted stack
 * already talks to. Signing in (Quick Connect code, or username + password) gets a user access token; the app's
 * "profile" -- every service connection (Jellyfin, Plex, NAS, Lidarr, Soulseek, file mover, ipodsync host) plus
 * playlists and favourites -- is kept server-side in that user's Jellyfin display preferences (client "ipodplayer",
 * one CustomPrefs entry holding JSON). A fresh install that signs in pulls it back and reconnects everything.
 *
 * Playlists are additionally mirrored as real Jellyfin playlists (the tracks that exist on Jellyfin), so they show up
 * in any Jellyfin client too; tracks that only exist as local files on one device stay in the profile, matched by
 * title + artist on the other device when it has the same song.
 *
 * Note: the profile holds the other services' API keys/passwords in plain JSON on the Jellyfin server, readable by
 * that user and server admins -- fine for a single-household homelab, not for a shared server.
 */
class AccountSync(private val app: App) {
    private val prefs get() = app.prefs
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val lock = Mutex()

    var busy by mutableStateOf(false); private set
    var status by mutableStateOf<String?>(null); private set
    /** Quick Connect code to approve in another Jellyfin client (Settings > Quick Connect), while waiting. */
    var quickCode by mutableStateOf<String?>(null); private set
    var signedIn by mutableStateOf(prefs.signedIn); private set
    /** Jellyfin turned this sign-in down (a 401 on the profile): Home says so with Sign in again, as the web's Home does. Cleared by a new sign-in. */
    var refused by mutableStateOf(false); private set
    /** Playlists (their id here) Jellyfin does not have as they are here, after a try that did not get through: that list's Share sheet says so (see ListsLate). */
    var late by mutableStateOf(prefs.playlistsLate); private set
    private val carried = java.util.concurrent.ConcurrentHashMap<String, String>()
    /** This Jellyfin cannot share a playlist (from before 10.9). */
    var cannotShare by mutableStateOf(false); private set
    @Volatile private var listsLeft = false
    /** Playlists whose sharing Jellyfin turned down (by their id here): the Share sheet says so. */
    var turnedDown by mutableStateOf<Set<String>>(emptySet()); private set
    private var qcJob: Job? = null
    /** The newest profile copy pulled; whatever other apps keep in it (FLACie Web's play history) is written back untouched. */
    @Volatile private var lastRemote: JSONObject? = null
    /** The account's copy on Jellyfin as this phone last read or wrote it, and the looks it had turned back then: a copy that differs was saved by another device. */
    @Volatile private var seenProfile: String? = null
    @Volatile private var seenLooks: Set<String>? = null
    private fun forgetAccountCopy() { agreed = null; heartless.clear(); lastRemote = null; seenProfile = null; seenLooks = null; readDto = null; there.clear() }
    /** The settings record the account's copy came in, as last read: a save goes back in it, instead of the whole of it being read once more for that (4q2). */
    @Volatile private var readDto: JSONObject? = null
    /** Each Jellyfin playlist as Jellyfin last said it is, or took it from here: nothing is asked or sent about one that is the same here (4q2). Read afresh by every full sync. */
    private val there = java.util.concurrent.ConcurrentHashMap<String, PlaylistMerge.Copy>()

    /** Goes up whenever somebody signs out: what a sync asked for before that is the account's before, and is put nowhere (4u4). */
    private val turn = java.util.concurrent.atomic.AtomicInteger()
    /** The [turn] of the sync that runs now ([lock]). */
    @Volatile private var mine = 0
    private fun stillMine() { if (turn.get() != mine) throw IOException("Signed out") }
    /** Whose the likes on this device are, also on one from before that was kept: then whoever was signed in last. */
    private fun ownerNow() = prefs.dataOwner.ifBlank { if (prefs.accountKind == "nas" && prefs.hasNasAccount) nasOwner(prefs.nasHost, prefs.nasUsername) else prefs.accountUserId }
    private fun nasOwner(host: String, user: String) = "nas:" + host.trim().lowercase() + "/" + user.trim().lowercase()
    /** [who] signs in: another account's favourites and playlists still on this device are never merged into this one's. */
    private fun nowOf(who: String, before: String) {
        if (before.isNotBlank() && before != who) { app.userData.clearPersonal(); app.forgetListens(); forgetAccountCopy() }
        prefs.dataOwner = who
    }

    // ---- sign in / out ------------------------------------------------------------------------------------------

    fun signInWithPassword(server: String, user: String, password: String) {
        val base = normalise(server)
        // one at a time: Sign in pressed twice asked twice; and Back while it asks is a no, whatever the answer (4s8)
        if (asking != null) return
        val mine = Any(); asking = mine
        run("Signing in…") { try {
            val body = JSONObject().put("Username", user).put("Pw", password)
            val (code, text) = http("POST", "$base/Users/AuthenticateByName", null, body.toString())
            if (code == 401) throw IOException("Wrong username or password")
            if (code !in 200..299) throw IOException("HTTP $code")
            synchronized(this) { if (asking !== mine) return@run; asking = null }
            finishSignIn(base, JSONObject(text))
        } finally { if (asking === mine) asking = null } }
    }
    /** The password sign-in the server is being asked about now. */
    @Volatile private var asking: Any? = null

    fun startQuickConnect(server: String) {
        val base = normalise(server)
        cancelQuickConnect()
        qcJob = scope.launch {
            try {
                busy = true; status = "Asking the server for a code…"
                val (ec, et) = http("GET", "$base/QuickConnect/Enabled", null, null)
                if (ec !in 200..299) throw IOException("Can't reach server (HTTP $ec)")
                if (!et.trim().equals("true", true)) throw IOException("Quick Connect is turned off on this server. Sign in with a password instead.")
                val (ic, it) = http("POST", "$base/QuickConnect/Initiate", null, null)
                if (ic !in 200..299) throw IOException("HTTP $ic")
                val init = JSONObject(it)
                val secret = init.getString("Secret")
                quickCode = init.getString("Code")
                status = "Waiting for approval…"
                val deadline = System.currentTimeMillis() + 5 * 60_000
                while (System.currentTimeMillis() < deadline) {
                    delay(1000)
                    val (cc, ct) = http("GET", "$base/QuickConnect/Connect?secret=$secret", null, null)
                    if (cc in 200..299 && JSONObject(ct).optBoolean("Authenticated")) {
                        val (ac, at) = http("POST", "$base/Users/AuthenticateWithQuickConnect", null, JSONObject().put("Secret", secret).toString())
                        if (ac !in 200..299) throw IOException("HTTP $ac")
                        quickCode = null
                        lock.withLock { finishSignIn(base, JSONObject(at)) }
                        return@launch
                    }
                }
                throw IOException("The code expired. Try again.")
            } catch (e: kotlinx.coroutines.CancellationException) {
                throw e
            } catch (e: Exception) {
                status = FriendlyError.of(e); quickCode = null
            } finally { busy = false }
        }
    }

    /** Out of a sign-in step, by code or by password: what is being asked is not wanted any more. */
    fun cancelQuickConnect() { qcJob?.cancel(); qcJob = null; quickCode = null; synchronized(this) { if (asking != null) { asking = null; busy = false } } }

    fun signOut() {
        // a station, a Jam and the open line are this account's: left now, without a restart (3s4)
        app.stations.leave(); if (app.jam.inJam) app.jam.leave()
        lineJob?.cancel(); lineJob = null; lineRev = ""
        // a sync still under way brings nothing of this account back, and no late save goes out under the next one
        turn.incrementAndGet(); pushJob?.cancel(); retryJob?.cancel()
        val owner = ownerNow()
        val base = prefs.accountServer; val token = prefs.accountToken
        if (base.isNotBlank()) scope.launch { try { http("POST", "$base/Sessions/Logout", token, null) } catch (_: Exception) {} }
        // a Jellyfin connection that was only borrowing the account's token goes with it
        if (prefs.jellyfinApiKey == token) { prefs.jellyfinApiKey = ""; prefs.jellyfinUrl = "" }
        prefs.accountServer = ""; prefs.accountToken = ""; prefs.accountUserId = ""; prefs.accountUserName = ""; prefs.accountSyncedAt = 0
        prefs.accountKind = "jellyfin"
        // the services came with the account; the next person on this device starts clean
        app.library.forgetAllServices()
        // and so do the favourites, playlists and history: they are in the account, and must not be merged into the next person's
        app.userData.clearPersonal(); app.forgetListens(); prefs.dataOwner = owner
        // the last profile pulled was this person's: its history must not go up with the next person's first push
        forgetAccountCopy()
        app.invites.signedOut()
        com.ipodemu.player.SavedStations.forget(); com.ipodemu.player.FrequentStations.forget()
        carried.clear(); late = emptySet(); prefs.playlistsLate = emptySet()
        signedIn = false; status = "Signed out"
        lineJob?.cancel(); lineJob = null
        app.connect.refresh()
    }

    private suspend fun finishSignIn(base: String, auth: JSONObject) {
        val user = auth.getJSONObject("User")
        val before = ownerNow()
        prefs.accountServer = base
        prefs.accountToken = auth.getString("AccessToken")
        prefs.accountUserId = user.getString("Id")
        prefs.accountUserName = user.optString("Name")
        nowOf(prefs.accountUserId, before)
        if (!prefs.hasNasAccount || prefs.accountKind != "nas") prefs.accountKind = "jellyfin"
        signedIn = true; refused = false
        // (after the first sync: that brings FLACie Web's address)
        try { syncNow() } finally { watchFromNow() }
    }

    // ---- profile sync -------------------------------------------------------------------------------------------

    /** Pull + merge + push. Run at sign-in, at app start, and from Settings > Account > Sync now. */
    /** [background]: the sync at launch is nobody's wait, so its requests queue behind everything the screen is asking for (the covers). */
    /** The one at launch tries again after 20 s, 1 min and 3 min: the covers can crowd it out at first (SyncRetry). */
    /** After those it goes on every 5 minutes until one works (a server down for an hour used to leave Playlists empty until Sync now);
     * each try takes the lock on its own, so Sync now is never stuck behind the waiting. */
    fun sync(background: Boolean = false) {
        if (!prefs.signedIn) return
        if (!background) { run("Syncing…") { syncNow() }; return }
        if (retryJob?.isActive == true) return
        retryJob = scope.launch {
            try {
                kotlinx.coroutines.withContext(BackgroundWork) {
                    SyncRetry.attempt(listOf(20_000L, 60_000L, 180_000L), thenEvery = 300_000L) {
                        if (!prefs.signedIn) return@attempt
                        busy = true; status = "Syncing…"
                        try { lock.withLock { syncNow() } } catch (e: Exception) { status = FriendlyError.of(e); throw e } finally { busy = false }
                    }
                }
            } catch (_: Exception) { }
        }
    }
    private var retryJob: Job? = null

    private object BackgroundWork : kotlin.coroutines.AbstractCoroutineContextElement(Key) { object Key : kotlin.coroutines.CoroutineContext.Key<BackgroundWork> }

    private val watch = PlaylistWatch()
    @Volatile private var watching = false
    /**
     * Asks FLACie Web whether the account's playlists changed since the last look, and syncs when they did (owner, 5 Nov: "…"). The app calls this about every ten seconds while it is on screen, and when it comes back to it.
     */
    fun checkWebPlaylists() {
        if (!prefs.signedIn || watching) return
        watching = true
        scope.launch {
            try {
                val web = FlacieWebClient(prefs)
                if (!web.available) return@launch
                val rev = web.playlistsRev()
                if (watch.changed(rev)) { lock.withLock { syncNow() }; watch.taken(rev) }
            } catch (_: Exception) { } finally { watching = false }
        }
    }

    /**
     * The open line to FLACie Web while the app is on screen (owner, 3 Dec: "…"): one request
     * held by the server until the account changes, then the account is fetched and the next request made. A server without the line is asked every 4 s.
     */
    private var lineJob: Job? = null
    private var lineRev = ""
    fun startWatching() {
        onScreen = true
        if (!prefs.signedIn || lineJob?.isActive == true) return
        lineJob = scope.launch {
            var noLine = false
            while (isActive) {
                try {
                    val web = FlacieWebClient(prefs)
                    if (!web.available) { delay(30_000); continue }
                    val rev = if (noLine) { delay(4_000); web.playlistsRev() } else web.waitRev(lineRev)
                    if (rev != lineRev) {
                        if (watch.changed(rev)) { lock.withLock { syncNow() }; watch.taken(rev) }
                        lineRev = rev
                    }
                } catch (e: kotlinx.coroutines.CancellationException) { throw e }
                catch (_: FlacieWebClient.NoWait) { noLine = true }
                catch (_: Exception) { delay(5_000) }
            }
        }
    }
    fun stopWatching() { onScreen = false; lineJob?.cancel(); lineJob = null }
    @Volatile private var onScreen = false
    /**
     * Just signed in: the line is opened now, for this account. It was only opened when the app came to the screen, which is before the first sign-in, so
     * nothing changed elsewhere (a playlist somebody shared, a heart on the web) was heard until the app had been put away and opened again (2d1, 25 Dec).
     */
    private fun watchFromNow() { lineJob?.cancel(); lineJob = null; lineRev = ""; if (onScreen) startWatching() }

    private var pushJob: Job? = null
    /**
     * Debounced push after a local change (playlist edit, favourite, a service connected). One that fails is sent again by itself: it used to wait for the next change or
     * the next start of the app, so a playlist shared while the server was away reached nobody (25 Dec, 2d1). The later tries read the account first: it may have changed meanwhile.
     */
    fun schedulePush() {
        if (!prefs.signedIn) return
        pushJob?.cancel()
        pushJob = scope.launch {
            delay(400)
            var first = true
            try {
                SyncRetry.attempt(listOf(15_000L, 30_000L, 60_000L, 180_000L), thenEvery = 300_000L) {
                    if (!prefs.signedIn) return@attempt
                    val again = !first; first = false
                    try { lock.withLock { if (again) syncNow() else push() }; if (listsLeft) throw IOException("a playlist did not reach the server") }
                    catch (e: kotlinx.coroutines.CancellationException) { throw e }
                    catch (e: Exception) { status = FriendlyError.of(e, "Sync failed"); throw e }
                }
            } catch (_: Exception) { }
        }
    }

    /** The profile lives in every account this install has: the Jellyfin user's settings and a file on the NAS share.
     * The newest copy is merged in, then both are rewritten, so signing in with either later brings everything back
     * (a NAS sign-in restores the Jellyfin account and vice versa). */
    private suspend fun syncNow() {
        mine = turn.get()
        val own = if (prefs.hasJellyfinAccount) pull() else null
        val nas = if (prefs.hasNasAccount) try { pullNas() } catch (_: Exception) { null } else null
        // the NAS copy is shared by everyone with the same NAS login: another account's copy is never merged in (ProfileOwner)
        val remote = ProfileOwner.choose(own, nas, if (prefs.hasJellyfinAccount) prefs.accountUserId else null)
        stillMine()
        if (remote != null) lastRemote = remote
        val restored = if (remote != null) apply(remote) else 0
        if (own != null && remote === own) { seenProfile = own.toString(); seenLooks = looksOf(own) }
        // the server unreachable is a failed sync (tried again); anything else about its playlists is not worth failing the sync for
        if (prefs.hasJellyfinAccount) try { pullJellyfinPlaylists() } catch (e: IOException) { throw e } catch (_: Exception) {}
        tryHearts()
        // nothing to tell the account (most starts of the app): nothing is written, and it is not read a second time to be merged (4q2: the whole copy went over the
        // line three times down and once up at every start, on mobile data too, and the web was told to read it all again)
        if (own != null && remote === own && !prefs.hasNasAccount && listsSettled() && AccountCopy.same(buildProfile(), own)) {
            mirrorPlaylists()   // (says how each playlist stands; none of them has anything to send)
            prefs.accountSyncedAt = System.currentTimeMillis()
        } else save(heartsDone = true)
        moreHearts()
        status = "Synced" + if (restored > 0) ", restored $restored service connection${if (restored == 1) "" else "s"}" else ""
        // a sign-in (or a Jellyfin account restored from the NAS copy) brings Connect up
        kotlinx.coroutines.withContext(Dispatchers.Main) { app.connect.refresh(); if (onScreen) startWatching() }
        // FLACie Web just became known (a new sign-in): the DJ's settings are fetched now, not when a queue starts, so the first song played is not
        // already past when they say the DJ is on
        // the shuffle rules told to the DJ (favourites first, no artist twice in a row): the shuffle button follows them too (queue item 14)
        if (FlacieWebClient(prefs).available) try { app.player.shuffleRules = FlacieWebClient(prefs).shuffleRules() } catch (_: Exception) { }
        if (prefs.djSettings.isBlank() && FlacieWebClient(prefs).available) try {
            val s = FlacieWebClient(prefs).djSettings()
            kotlinx.coroutines.withContext(Dispatchers.Main) { app.player.djSettingsFetched(s) }
        } catch (_: Exception) { }
    }

    // ---- the NAS copy of the profile ------------------------------------------------------------------------------

    private fun nasProfilePath() = ".flacie/profile-${prefs.nasUsername.ifBlank { "guest" }.lowercase().replace(Regex("[^a-z0-9._-]"), "_")}.json"

    private fun pullNas(): JSONObject? = NasSmb.readText(prefs.nasUsername, prefs.nasPassword, prefs.nasDomain, prefs.nasHost, prefs.nasShare, nasProfilePath())
        ?.let { try { JSONObject(it) } catch (_: Exception) { null } }

    private fun pushNas(profile: JSONObject) =
        NasSmb.writeText(prefs.nasUsername, prefs.nasPassword, prefs.nasDomain, prefs.nasHost, prefs.nasShare, nasProfilePath(), profile.toString(2))

    /** Sign in with a NAS login: the share must be reachable with these credentials. Its profile (if any) is pulled. */
    fun signInWithNas(host: String, share: String, folder: String, user: String, password: String, domain: String) = run("Connecting to $host…") {
        val (ok, info) = NasDirectClient().testConnection(host.trim(), share.trim(), folder.trim(), user.trim(), password, domain.trim())
        if (!ok) { status = "Could not sign in: ${info ?: "the NAS didn't accept that login"}"; return@run }
        val before = ownerNow()
        prefs.nasHost = host.trim(); prefs.nasShare = share.trim(); prefs.nasFolder = folder.trim()
        prefs.nasUsername = user.trim(); prefs.nasPassword = password; prefs.nasDomain = domain.trim()
        prefs.accountKind = "nas"
        nowOf(nasOwner(host, user), before)
        signedIn = prefs.signedIn
        try { syncNow() } finally { watchFromNow() }
        app.library.reconnectAll()
    }

    private fun prefsUrl(): String {
        val uid = URLEncoder.encode(prefs.accountUserId, "UTF-8")
        return "${prefs.accountServer}/DisplayPreferences/$PREFS_ID?userId=$uid&client=$CLIENT"
    }

    private suspend fun pull(): JSONObject? {
        val (code, text) = http("GET", prefsUrl(), prefs.accountToken, null)
        if (code == 401) {
            // signed in with the NAS: a Jellyfin token from an old profile copy has expired; drop it, keep the NAS session
            if (prefs.accountKind == "nas") { prefs.accountServer = ""; prefs.accountToken = ""; prefs.accountUserId = ""; prefs.accountUserName = ""; return null }
            signedIn = false; refused = true; throw IOException("Session expired. Sign in again.")
        }
        if (code !in 200..299) throw IOException("HTTP $code")
        val dto = JSONObject(text); readDto = dto
        val raw = dto.optJSONObject("CustomPrefs")?.optString(PREFS_KEY)?.takeIf { it.isNotBlank() && it != "null" } ?: return null
        return try { JSONObject(raw) } catch (_: Exception) { null }
    }

    /**
     * A save goes over the account's whole copy, so what another device saved since this phone last read it is taken in first, as FLACie Web does before
     * it saves (3s4): a heart pressed in the car used to write over a playlist made on the web meanwhile. Only what has its own rule for two sides;
     * the connections set up here stay as they are.
     */
    private suspend fun foldIn() {
        val now = pull() ?: return
        stillMine()
        val text = now.toString()
        if (text == seenProfile) return
        lastRemote = now
        takeLists(now)
        val looks = looksOf(now)
        // a switch set here since the last read, and only now being saved, stays
        if (looks != null && seenLooks != null && looks != seenLooks && prefs.oldLooks == seenLooks) setLooks(looks)
        seenLooks = looks; seenProfile = text
    }

    private fun looksOf(r: JSONObject): Set<String>? = r.optJSONArray("oldLooks")?.let { a -> List(a.length()) { a.optString(it) }.filter { com.ipodemu.player.Looks.known(it) }.toSet() }

    private suspend fun setLooks(theirs: Set<String>) {
        if (theirs == prefs.oldLooks) return
        prefs.oldLooks = theirs
        kotlinx.coroutines.withContext(Dispatchers.Main) { com.ipodemu.player.Looks.off = theirs }
    }

    private suspend fun push() { mine = turn.get(); save(); moreHearts() }

    private suspend fun save(heartsDone: Boolean = false) {
        var failure: Exception? = null; var jfFailed = false
        // (the account could not be read: it is not written over either, and the next try does both)
        readDto = null
        if (prefs.hasJellyfinAccount) try { foldIn() } catch (e: kotlinx.coroutines.CancellationException) { throw e } catch (e: Exception) { failure = e; jfFailed = true; listsNotTried() }
        if (!heartsDone && !jfFailed) tryHearts()
        val profile = buildProfile()
        stillMine()
        if (prefs.hasNasAccount) try { pushNas(profile) } catch (e: Exception) { failure = e }
        if (prefs.hasJellyfinAccount && !jfFailed) try { pushJellyfin(profile); seenProfile = profile.toString(); seenLooks = looksOf(profile) } catch (e: Exception) { failure = e }
        failure?.let { throw it }
        // (the profile as it was sent: a song added while it was on its way is a change since)
        profile.optJSONArray("playlists")?.let { app.userData.held.set(remoteLists(it).map { l -> l.id to l.copy() }) }
        prefs.accountSyncedAt = System.currentTimeMillis()
        // FLACie Web reads the account again now, so an open web page shows the change at once (owner, 3 Dec: "…")
        try { FlacieWebClient(prefs).takeIf { it.available }?.accountChanged() } catch (_: Exception) { }
    }

    private fun asTried(id: String, name: String, paths: List<String>, pub: Boolean, with: List<String>, mtime: Long) = ListsLate.Tried(id, ListsLate.stamp(name, paths, pub, with), mtime)

    /** The account could not be read, so no playlist was sent either: those changed here since are late, and their Share sheets say so. */
    private fun listsNotTried() {
        val ud = app.userData
        val tried = synchronized(ud) { ud.playlists.filter { !it.theirs }.map { asTried(it.id, it.name, it.paths.toList(), it.pub, it.with, it.mtime) } }
        late = ListsLate.after(tried, tried.map { it.id }.toSet(), carried, late, prefs.accountSyncedAt).also { prefs.playlistsLate = it }
    }

    private suspend fun pushJellyfin(profile: JSONObject) {
        mirrorPlaylists()
        PlaylistMerge.withNewIds(profile, synchronized(app.userData) { app.userData.playlists.associate { it.id to it.jfId } })
        val dto = readDto ?: run {
            val (gc, gt) = http("GET", prefsUrl(), prefs.accountToken, null)
            if (gc !in 200..299) throw IOException("HTTP $gc")
            JSONObject(gt)
        }
        readDto = null
        val custom = dto.optJSONObject("CustomPrefs") ?: JSONObject()
        custom.put(PREFS_KEY, profile.toString())
        dto.put("CustomPrefs", custom).put("Client", CLIENT)
        val (pc, _) = http("POST", prefsUrl(), prefs.accountToken, dto.toString())
        if (pc !in 200..299) throw IOException("HTTP $pc")
    }

    private fun buildProfile(): JSONObject {
        val p = prefs
        val ud = app.userData
        val by = app.library.byPath()
        fun meta(path: String): JSONObject {
            val o = JSONObject().put("p", path)
            val t = by[path]
            val m = ud.meta[path]
            o.put("t", t?.title ?: m?.first ?: "").put("a", t?.artist ?: m?.second ?: "")
            return o
        }
        val services = JSONObject()
        // the account's own token doesn't need saving: a new install gets its own at sign-in
        if (p.jellyfinUrl.isNotBlank() && p.jellyfinApiKey.isNotBlank() && p.jellyfinApiKey != p.accountToken)
            services.put("jellyfin", JSONObject().put("url", p.jellyfinUrl).put("key", p.jellyfinApiKey))
        if (p.plexUrl.isNotBlank()) services.put("plex", JSONObject().put("url", p.plexUrl).put("token", p.plexToken))
        if (p.nasHost.isNotBlank()) services.put("nas", JSONObject().put("host", p.nasHost).put("share", p.nasShare).put("folder", p.nasFolder)
            .put("user", p.nasUsername).put("pass", p.nasPassword).put("domain", p.nasDomain))
        if (p.lidarrUrl.isNotBlank()) services.put("lidarr", JSONObject().put("url", p.lidarrUrl).put("key", p.lidarrApiKey))
        if (p.slskdUrl.isNotBlank()) services.put("slskd", JSONObject().put("url", p.slskdUrl).put("key", p.slskdApiKey).put("path", p.slskdDownloadPath))
        if (p.fileMoverUrl.isNotBlank()) services.put("filemover", JSONObject().put("url", p.fileMoverUrl).put("key", p.fileMoverApiKey))
        if (p.jamendoClientId.isNotBlank()) services.put("jamendo", JSONObject().put("id", p.jamendoClientId))
        services.put("opensources", JSONObject().put("archive", p.openArchive).put("audius", p.openAudius).put("jamendo", p.openJamendo).put("ytdl", p.openYtdl).put("order", JSONArray(p.openSources.fullOrder())))
        services.put("shareplaylists", p.sharePlaylists)
        if (p.syncHost.isNotBlank()) services.put("synchost", p.syncHost)
        if (p.flacieWebUrl.isNotBlank()) services.put("flacieweb", JSONObject().put("url", p.flacieWebUrl))
        val lists = JSONArray()
        synchronized(ud) {
            ud.playlists.forEach { pl ->
                lists.put(JSONObject().put("id", pl.id).put("n", pl.name).put("m", pl.mtime).put("jf", pl.jfId ?: JSONObject.NULL).put("pub", pl.pub).put("with", JSONArray(pl.with))
                    .put("tracks", JSONArray().also { a -> pl.paths.forEach { a.put(meta(it)) } }))
            }
        }
        // the Jellyfin sign-in travels too, so signing in with only the NAS brings the Jellyfin account back
        val account = if (p.hasJellyfinAccount) JSONObject().put("server", p.accountServer).put("userId", p.accountUserId)
            .put("user", p.accountUserName).put("token", p.accountToken) else JSONObject.NULL
        val built = JSONObject().put("v", 2).put("updated", System.currentTimeMillis()).put("services", services).put("account", account)
            .put("favorites", JSONArray().also { a -> ud.favorites.toList().forEach { a.put(meta(it).put("w", ud.favAt[it] ?: 0L)) } })
            // removals too, with their time, so other devices take them away instead of bringing them back (FavoriteSync)
            .put("favgone", JSONArray().also { a -> ud.favGone.toList().forEach { g -> val m = if (g.t.isBlank()) meta(g.p) else null; a.put(JSONObject().put("p", g.p).put("t", m?.optString("t") ?: g.t).put("a", m?.optString("a") ?: g.a).put("w", g.w)) } })
            .put("ratings", ud.ratings.toJson())
            // the recent searches follow the account, as on the web (owner, 3 Dec: "…")
            .put("searches", JSONArray(p.recentSearches))
            // the looks turned back to the old ones (player/Looks): the web follows them, and the other way round
            .put("oldLooks", JSONArray(p.oldLooks.toList()))
            .put("playlists", lists)
            .put("deleted", JSONArray(ud.deletedPlaylists.toList()))
            .put("hidden", JSONArray(p.hiddenPlaylists.toList()))
            // the phone's plays go up into the shared history too (merged with what the web last wrote, so neither side's plays are lost)
            .put("history", JSONArray().also { a ->
                val remote = lastRemote?.optJSONArray("history")?.let { h -> List(h.length()) { h.optJSONObject(it) }.filterNotNull().map { HistorySync.Entry(it.optString("p"), it.optString("t"), it.optString("a"), it.optLong("w")) } } ?: emptyList()
                HistorySync.merge(ud.history(), remote).forEach { e -> a.put(JSONObject().put("p", e.p).put("t", e.t).put("a", e.a).put("w", e.w)) }
            })
        // anything else in the shared profile (FLACie Web keeps the play history there) goes back as it was
        HeartSync.later(agreed, lastRemote?.optJSONObject(HeartSync.KEY), p.accountUserId)?.let { built.put(HeartSync.KEY, it) }
        lastRemote?.let { r -> r.keys().forEach { k -> if (k != HeartSync.KEY && !built.has(k)) built.put(k, r.get(k)) } }
        return built
    }

    /** Merges a pulled profile in. Services only fill in what this device doesn't have yet (never overwrites a
     * connection set up here); playlists merge by id, newest edit wins; favourites are a union. Returns how many
     * service connections were restored. */
    private suspend fun apply(r: JSONObject): Int {
        val p = prefs
        var restored = 0
        val s = r.optJSONObject("services") ?: JSONObject()
        fun take(blank: Boolean, key: String, set: (JSONObject) -> Unit) { if (blank) s.optJSONObject(key)?.let { set(it); restored++ } }
        if (!p.hasJellyfinAccount) r.optJSONObject("account")?.let { a ->
            if (a.optString("token").isNotBlank()) {
                p.accountServer = a.optString("server"); p.accountUserId = a.optString("userId"); p.accountUserName = a.optString("user"); p.accountToken = a.optString("token")
                restored++
                rebindToThisDevice()
            }
        }
        take(p.jellyfinUrl.isBlank(), "jellyfin") { p.jellyfinUrl = it.optString("url"); p.jellyfinApiKey = it.optString("key") }
        take(p.plexUrl.isBlank(), "plex") { p.plexUrl = it.optString("url"); p.plexToken = it.optString("token") }
        take(p.nasHost.isBlank(), "nas") { p.nasHost = it.optString("host"); p.nasShare = it.optString("share"); p.nasFolder = it.optString("folder"); p.nasUsername = it.optString("user"); p.nasPassword = it.optString("pass"); p.nasDomain = it.optString("domain") }
        take(p.lidarrUrl.isBlank(), "lidarr") { p.lidarrUrl = it.optString("url"); p.lidarrApiKey = it.optString("key") }
        take(p.slskdUrl.isBlank(), "slskd") { p.slskdUrl = it.optString("url"); p.slskdApiKey = it.optString("key"); it.optString("path").takeIf { v -> v.isNotBlank() }?.let { v -> p.slskdDownloadPath = v } }
        take(p.fileMoverUrl.isBlank(), "filemover") { p.fileMoverUrl = it.optString("url"); p.fileMoverApiKey = it.optString("key") }
        s.optJSONObject("jamendo")?.optString("id")?.takeIf { it.isNotBlank() }?.let { p.jamendoClientId = it }
        // the shared setup wins for the on/off switches and the order (this device may have been set up before the profile had them)
        s.optJSONObject("opensources")?.let { o ->
            p.openArchive = o.optBoolean("archive", true); p.openAudius = o.optBoolean("audius", true); p.openJamendo = o.optBoolean("jamendo", true); p.openYtdl = o.optBoolean("ytdl", false)
            o.optJSONArray("order")?.let { a -> p.openOrder = List(a.length()) { i -> a.optString(i) }.joinToString(",") }
        }
        if (s.has("shareplaylists")) p.sharePlaylists = s.optBoolean("shareplaylists", true)
        if (p.syncHost.isBlank() && s.optString("synchost").isNotBlank()) p.syncHost = s.optString("synchost")
        s.optJSONObject("flacieweb")?.optString("url")?.takeIf { it.isNotBlank() }?.let { p.flacieWebUrl = it }
        // no Jellyfin connection of its own: the account's server + user token is one
        if (p.jellyfinUrl.isBlank() && p.hasJellyfinAccount) { p.jellyfinUrl = p.accountServer; p.jellyfinApiKey = p.accountToken; restored++ }

        // the account's recent searches (the web's and other phones'), this phone's own first, ten at most
        r.optJSONArray("searches")?.let { a -> val theirs = List(a.length()) { a.optString(it) }.filter { it.isNotBlank() }
            p.recentSearches = (p.recentSearches + theirs).distinctBy { it.lowercase() }.take(10) }
        // the looks turned back on the web or another phone (the account's list wins: it is a few switches, last one set counts)
        looksOf(r)?.let { setLooks(it) }
        takeLists(r)
        if (restored > 0) app.library.reconnectAll()
        return restored
    }

    /** The account's favourites, playlists, ratings and plays, merged with this phone's: each has its own rule for a change on both sides. */
    private suspend fun takeLists(r: JSONObject) {
        val p = prefs
        val favs = r.optJSONArray("favorites") ?: JSONArray()
        val incomingFavs = List(favs.length()) { favs.getJSONObject(it) }.map { FavoriteSync.Fav(it.optString("p"), it.optString("t"), it.optString("a"), it.optLong("w")) }
        val goneArr = r.optJSONArray("favgone") ?: JSONArray()
        val incomingGone = List(goneArr.length()) { goneArr.getJSONObject(it) }.map { FavoriteSync.Fav(it.optString("p"), it.optString("t"), it.optString("a"), it.optLong("w")) }
        val pls = r.optJSONArray("playlists") ?: JSONArray()
        val incoming = remoteLists(pls)
        val deleted = r.optJSONArray("deleted")?.let { a -> List(a.length()) { a.getString(it) } } ?: emptyList()
        // old on-device playlists hidden on another install stay hidden here
        r.optJSONArray("hidden")?.let { a -> p.hiddenPlaylists = p.hiddenPlaylists + List(a.length()) { a.getString(it) } }
        val incomingRatings = app.userData.ratings.parse(r.optJSONArray("ratings"))
        // the play history FLACie Web keeps: merged with this phone's plays, so Recently Played (and the car's) follows the account
        val hist = r.optJSONArray("history") ?: JSONArray()
        val incomingHistory = List(hist.length()) { hist.optJSONObject(it) }.filterNotNull().map { HistorySync.Entry(it.optString("p"), it.optString("t"), it.optString("a"), it.optLong("w")) }.filter { it.p.isNotEmpty() }
        kotlinx.coroutines.withContext(Dispatchers.Main) {
            stillMine()
            app.userData.mergeRemote(incomingFavs, incomingGone, incoming, deleted); app.userData.mergeRatings(incomingRatings)
            app.userData.setHistory(HistorySync.merge(app.userData.history(), incomingHistory))
        }
        app.userData.held.set(incoming.map { it.id to it.copy() })
    }

    /**
     * A token that came out of the shared profile was issued to whichever device signed in first, and Jellyfin ties sessions to the
     * token's device: Connect and Jams would then talk as that other device. Mint one for this install by approving our own Quick
     * Connect request with the borrowed token (no password involved). If anything fails the borrowed token is kept.
     */
    private suspend fun rebindToThisDevice() {
        val base = prefs.accountServer; val old = prefs.accountToken
        try {
            val (ic, it) = http("POST", "$base/QuickConnect/Initiate", null, null)
            if (ic !in 200..299) return
            val init = JSONObject(it)
            val (ac, _) = http("POST", "$base/QuickConnect/Authorize?code=${init.getString("Code")}", old, null)
            if (ac !in 200..299) return
            val (rc, rt) = http("POST", "$base/Users/AuthenticateWithQuickConnect", null, JSONObject().put("Secret", init.getString("Secret")).toString())
            if (rc !in 200..299) return
            val fresh = JSONObject(rt).getString("AccessToken")
            prefs.accountToken = fresh
            if (prefs.jellyfinApiKey == old) prefs.jellyfinApiKey = fresh
        } catch (_: Exception) { }
    }

    private fun remoteLists(pls: JSONArray): List<RemotePlaylist> = List(pls.length()) { i ->
        val o = pls.getJSONObject(i); val tr = o.optJSONArray("tracks") ?: JSONArray()
        RemotePlaylist(o.getString("id"), o.optString("n"), o.optLong("m"), if (o.isNull("jf")) null else o.optString("jf").ifBlank { null },
            List(tr.length()) { j -> tr.getJSONObject(j).let { Triple(it.optString("p"), it.optString("t"), it.optString("a")) } },
            // no "pub": a playlist from before per-person playlists, public as the owner asked
            o.optBoolean("pub", true), o.optJSONArray("with")?.let { w -> List(w.length()) { w.getString(it) } } ?: emptyList())
    }

    class RemotePlaylist(val id: String, val name: String, val mtime: Long, val jfId: String?, val tracks: List<Triple<String, String, String>>,
                         val pub: Boolean = true, val with: List<String> = emptyList()) {
        fun copy() = PlaylistSync.Copy(name, mtime, pub, with, tracks.map { (p, t, a) -> PlaylistSync.Song(p, t, a) })
    }

    // ---- Jellyfin playlist mirror --------------------------------------------------------------------------------

    private val jfIdRe = Regex("/Audio/([0-9a-fA-F]{32})/stream")

    /** The Jellyfin item id for a playlist entry: straight from a Jellyfin stream path, or by title + artist among
     * the Jellyfin tracks (a local file of a song the server also has). Null = not on Jellyfin. */
    private fun jellyfinIdFor(path: String): String? {
        val byPath = app.library.byPath()
        // until the Jellyfin songs are loaded nothing counts as gone (a playlist must never be emptied by a sync that ran too early)
        val loaded = app.library.jellyfinTracks.isNotEmpty()
        return PlaylistMerge.mirrorId(path, isLive = { !loaded || byPath.containsKey(path) }) {
            val t = byPath[path]
            val m = app.userData.meta[path]
            val key = t?.matchKey ?: m?.let { matchKey(it.first, it.second) }
            key?.let { app.library.jellyfinByKey()[it] }?.let { hit -> jfIdRe.find(hit.path)?.groupValues?.get(1) }
        }
    }


    // ---- the account's hearts in Jellyfin (4u8) --------------------------------------------------------------------

    /** What the hearts and the liked songs agreed on last, as this phone last worked it out; the profile carries it. */
    @Volatile private var agreed: JSONObject? = null
    @Volatile private var heartsLeft = false
    /** Songs Jellyfin took no heart for: not sent again before the next start. */
    private val heartless: MutableSet<String> = java.util.concurrent.ConcurrentHashMap.newKeySet()
    @Volatile private var heartTries = 0

    /** A UserDataChanged message: every play sends one, so only a heart that is not as agreed counts. */
    fun heardHearts(data: JSONObject?) {
        if (data == null || !prefs.hasJellyfinAccount || FlacieWebClient(prefs).available) return
        val uid = prefs.accountUserId
        if (data.optString("UserId").isNotBlank() && HeartSync.norm(data.optString("UserId")) != HeartSync.norm(uid)) return
        val was = HeartSync.agreedOf(HeartSync.later(agreed, lastRemote?.optJSONObject(HeartSync.KEY), uid), uid) ?: return
        val list = data.optJSONArray("UserDataList") ?: return
        if ((0 until list.length()).mapNotNull { list.optJSONObject(it) }.any { it.has("IsFavorite") && app.library.jellyfinTrack(HeartSync.norm(it.optString("ItemId"))) != null &&
                (HeartSync.norm(it.optString("ItemId")) in was.ids) != it.optBoolean("IsFavorite") }) schedulePush()
    }

    /** The hearts after the first [HeartSync.AT_ONCE]; the account is saved in between, so nothing is worked out twice when the app is closed meanwhile. */
    private suspend fun moreHearts() { var rounds = 0; while (heartsLeft && rounds++ < 100) save() }

    /** Hearts that did not get through fail nothing else of the sync; they are tried again in a minute, three times at most, and at every later sync. */
    private suspend fun tryHearts() {
        heartsLeft = false
        // with a FLACie Web the server does it, for every device
        if (!prefs.hasJellyfinAccount || FlacieWebClient(prefs).available) return
        try { hearts(); heartTries = 0 } catch (e: kotlinx.coroutines.CancellationException) { throw e } catch (_: Exception) {
            stillMine()
            if (heartTries++ < 3) { val whose = mine; scope.launch { delay(60_000); if (turn.get() == whose) schedulePush() } }
        }
    }

    private suspend fun hearts() {
        val base = prefs.accountServer; val token = prefs.accountToken; val uid = prefs.accountUserId; val ud = app.userData
        val was = HeartSync.agreedOf(HeartSync.later(agreed, lastRemote?.optJSONObject(HeartSync.KEY), uid), uid)
        val streamBase = prefs.jellyfinUrl.ifBlank { base }.trimEnd('/')
        fun heart(o: JSONObject): HeartSync.Heart {
            val id = HeartSync.norm(o.getString("Id")); val t = app.library.jellyfinTrack(id)
            return HeartSync.Heart(id, t?.path ?: "$streamBase/Audio/$id/stream?static=true", t?.title ?: o.optString("Name"),
                t?.artist ?: o.optJSONArray("Artists")?.optString(0)?.ifBlank { null } ?: o.optString("AlbumArtist"))
        }
        val there = LinkedHashMap<String, HeartSync.Heart>(); var start = 0
        while (true) {
            val (c, t) = http("GET", "$base/Users/$uid/Items?IncludeItemTypes=Audio&Recursive=true&Filters=IsFavorite&SortBy=SortName&EnableImages=false&StartIndex=$start&Limit=1000", token, null)
            if (c !in 200..299) throw IOException("HTTP $c")
            val page = JSONObject(t); val items = page.optJSONArray("Items")
            // (a list that is not one, or only part of one, says nothing of what is hearted)
            if (items == null || !page.has("TotalRecordCount")) throw IOException("Jellyfin gave no list of favourites.")
            for (i in 0 until items.length()) heart(items.getJSONObject(i)).let { there[it.id] = it }
            start += items.length()
            if (start >= page.getInt("TotalRecordCount")) break
            if (items.length() == 0) throw IOException("Jellyfin gave only part of the favourites.")
        }
        // the list alone takes nothing away: each missing song is asked for itself (a song Jellyfin no longer has is no un-like either)
        val unhearted = ArrayList<HeartSync.Heart>()
        if (was != null && there.isNotEmpty()) for (some in was.ids.filter { it !in there }.chunked(50)) {
            val (c, t) = http("GET", "$base/Users/$uid/Items?Ids=${some.joinToString(",")}&EnableUserData=true&EnableImages=false", token, null)
            if (c !in 200..299) throw IOException("HTTP $c")
            val items = JSONObject(t).optJSONArray("Items") ?: continue
            for (i in 0 until items.length()) { val o = items.getJSONObject(i); val d = o.optJSONObject("UserData") ?: continue
                if (d.has("IsFavorite")) heart(o).let { if (d.getBoolean("IsFavorite")) there[it.id] = it else unhearted += it } }
        }
        val hearts = there.values.toList(); val now = System.currentTimeMillis()
        val by = app.library.byPath()
        fun info(p: String) = by[p]?.let { it.title to it.artist } ?: ud.meta[p] ?: ("" to "")
        val plan = kotlinx.coroutines.withContext(Dispatchers.Main) {
            stillMine()
            val likes = ud.favorites.toList().map { p -> val (t, a) = info(p); FavoriteSync.Fav(p, t, a, ud.favAt[p] ?: 0L) }
            val gone = ud.favGone.map { g -> if (g.t.isBlank()) info(g.p).let { (t, a) -> g.copy(t = t, a = a) } else g }
            if (was == null) keepLikesBefore(uid, likes, gone, hearts)
            HeartSync.plan(likes, gone, was, hearts, unhearted, now) { jellyfinIdFor(it.p) }.also {
                if (it.added.isNotEmpty() || it.gone.isNotEmpty()) ud.mergeRemote(it.added, it.gone, emptyList(), emptyList(), ::info)
            }
        }
        val put = ArrayList<String>(); val took = ArrayList<String>(); var failed: Exception? = null
        val toPut = plan.put.filter { it !in heartless }; val wantPut = toPut.take(HeartSync.AT_ONCE); val wantTake = plan.take.take(HeartSync.AT_ONCE)
        try {
            for (id in wantPut) { stillMine(); if (setHeart(base, token, uid, id, true)) put += id else heartless += id }
            for (id in wantTake) { stillMine(); if (setHeart(base, token, uid, id, false)) took += id }
        } catch (e: kotlinx.coroutines.CancellationException) { throw e } catch (e: Exception) { failed = e }
        stillMine()
        val after = HeartSync.after(plan, was, hearts, put, took, now)
        if (was == null || after.ids != was.ids || plan.added.isNotEmpty() || plan.gone.isNotEmpty()) agreed = HeartSync.toJson(uid, after)
        failed?.let { throw it }
        heartsLeft = toPut.size > wantPut.size || took.isNotEmpty() && plan.take.size > wantTake.size
    }

    /** The newer endpoint first; false when Jellyfin does not have the song. */
    private suspend fun setHeart(base: String, token: String, uid: String, id: String, on: Boolean): Boolean {
        for (path in listOf("/UserFavoriteItems/$id?userId=$uid", "/Users/$uid/FavoriteItems/$id")) {
            val (c, _) = http(if (on) "POST" else "DELETE", base + path, token, null)
            if (c in 200..299) return true
            if (c != 404 && c != 400 && c != 405) throw IOException("HTTP $c")
        }
        return false
    }

    /** Both lists as they were before they were first joined, kept once on this phone. When that cannot be written, nothing is joined. */
    private fun keepLikesBefore(uid: String, likes: List<FavoriteSync.Fav>, gone: List<FavoriteSync.Fav>, hearts: List<HeartSync.Heart>) {
        val file = java.io.File(app.filesDir, "likes-before-${HeartSync.norm(uid).filter { it.isLetterOrDigit() }}.json")
        if (file.exists()) return
        fun list(l: List<FavoriteSync.Fav>) = JSONArray().also { a -> l.forEach { a.put(JSONObject().put("p", it.p).put("t", it.t).put("a", it.a).put("w", it.w)) } }
        val text = JSONObject().put("at", System.currentTimeMillis()).put("favorites", list(likes)).put("favgone", list(gone))
            .put("hearts", JSONArray().also { a -> hearts.forEach { a.put(JSONObject().put("id", it.id).put("t", it.title).put("a", it.artist)) } }).toString()
        val part = java.io.File(file.path + ".part"); part.writeText(text)
        if (!part.renameTo(file)) throw IOException("The liked songs could not be kept aside.")
    }

    /** How many of its songs Jellyfin does not have, so the people it is shared with do not get them; 0 while the songs are not read yet. */
    fun notOnJellyfin(pl: UserPlaylist): Int = if (app.library.jellyfinTracks.isEmpty()) 0 else pl.paths.toList().count { jellyfinIdFor(it) == null }

    /** The account user's own playlists on the server (made in Jellyfin or mirrored from here), as playable paths. */
    private suspend fun pullJellyfinPlaylists() {
        there.clear()
        val base = prefs.accountServer; val token = prefs.accountToken; val uid = prefs.accountUserId
        val (c, t) = http("GET", "$base/Users/$uid/Items?IncludeItemTypes=Playlist&Recursive=true&SortBy=SortName", token, null)
        if (c !in 200..299) return
        val arr = JSONObject(t).optJSONArray("Items") ?: return
        val byId = HashMap<String, Track>()
        for (tr in app.library.jellyfinTracks) jfIdRe.find(tr.path)?.let { byId[it.groupValues[1]] = tr }
        val streamBase = prefs.jellyfinUrl.ifBlank { base }.trimEnd('/')
        val out = ArrayList<Triple<String, String, List<Pair<String, Pair<String, String>>>>>()
        val theirs = HashSet<String>()
        val toMe = HashSet<String>()
        val sharing = HashMap<String, Pair<Boolean, List<String>>>(); val unread = HashSet<String>()
        for (i in 0 until arr.length()) {
            val pl = arr.getJSONObject(i)
            if (pl.optString("MediaType").let { it.isNotEmpty() && it != "Audio" }) continue
            val id = pl.getString("Id")
            // whose it is (1y5 gap, 18 Dec): someone else's shared or public playlist is played here, never changed on the server
            val (pc, pt) = http("GET", "$base/Playlists/$id", token, null)
            val (uc, ut) = if (pc in 200..299) http("GET", "$base/Playlists/$id/Users/$uid", token, null) else 0 to ""
            if (!PlaylistMerge.ownedByMe(pc, pt, uc, ut, uid)) theirs += id
            // a public one sits with yours; only one shared with you by name stays apart (3d2, 19-20 Dec)
            if (PlaylistMerge.sharedToMe(pc, pt, uid)) toMe += id
            PlaylistMerge.sharingOf(pc, pt)?.let { sharing[id] = it }
            val (ic, it2) = http("GET", "$base/Playlists/$id/Items?userId=$uid", token, null)
            if (ic !in 200..299) { unread += id; continue }
            val items = JSONObject(it2).optJSONArray("Items") ?: JSONArray()
            sharing[id]?.let { (pub, with) -> there[id] = PlaylistMerge.Copy(pl.optString("Name"), List(items.length()) { items.getJSONObject(it).optString("Id") }, pub, with.map { PlaylistMerge.plainId(it) }.toSet()) }
            val tracks = (0 until items.length()).map { items.getJSONObject(it) }.filter { it.optString("Type") == "Audio" }.map { o ->
                val tid = o.getString("Id")
                val artist = o.optString("AlbumArtist").ifEmpty { o.optJSONArray("Artists")?.optString(0).orEmpty() }
                (byId[tid]?.path ?: "$streamBase/Audio/$tid/stream?static=true") to (o.optString("Name") to artist)
            }
            out += Triple(id, pl.optString("Name").ifBlank { "Playlist" }, tracks)
        }
        val since = prefs.accountSyncedAt
        kotlinx.coroutines.withContext(Dispatchers.Main) { stillMine(); app.userData.mergeJellyfin(out, since, theirs, toMe, sharing, unread) }
        // who made the ones others share (4k5): only asked when there are any, and never worth failing the sync for
        if (theirs.isNotEmpty() && FlacieWebClient(prefs).available) try { val said = FlacieWebClient(prefs).listMakers(); kotlinx.coroutines.withContext(Dispatchers.Main) { app.listMakers.take(uid, said) } }
            catch (e: kotlinx.coroutines.CancellationException) { throw e } catch (_: Exception) { }
    }

    /** The people a playlist is shared with, as Jellyfin takes them: they can play it. One who was allowed to change it in Jellyfin ([editors]) still is, as on the web. */
    private fun shares(pl: UserPlaylist, editors: Set<String> = emptySet()) = JSONArray().also { a -> pl.with.forEach { a.put(JSONObject().put("UserId", it).put("CanEdit", PlaylistMerge.plainId(it) in editors)) } }

    /** The Jellyfin playlist FLACie Web has just made for this one, asked for right before making it here; null when there is none. With [made], the one just made here: only one that is older. */
    private suspend fun copyThere(name: String, ids: List<String>, made: String? = null): String? {
        val base = prefs.accountServer; val token = prefs.accountToken; val uid = prefs.accountUserId; val ud = app.userData
        val (c, t) = http("GET", "$base/Users/$uid/Items?IncludeItemTypes=Playlist&Recursive=true&SortBy=SortName&Fields=DateCreated", token, null)
        if (c !in 200..299) throw IOException("HTTP $c")   // (not known: tried again, never made twice)
        val taken = (synchronized(ud) { ud.playlists.mapNotNull { it.jfId } } + synchronized(ud.deletedPlaylistJf) { ud.deletedPlaylistJf.toList() }).map { PlaylistMerge.plainId(it) }.toSet()
        val all = JSONObject(t).optJSONArray("Items") ?: return null
        val mineAt = if (made == null) "" else (0 until all.length()).map { all.getJSONObject(it) }.firstOrNull { PlaylistMerge.plainId(it.optString("Id")) == PlaylistMerge.plainId(made) }?.optString("DateCreated") ?: return null
        for (i in 0 until all.length()) {
            val o = all.getJSONObject(i); val id = o.optString("Id")
            if (o.optString("Name") != name || id.isEmpty() || PlaylistMerge.plainId(id) in taken) continue
            if (made != null && !PlaylistMerge.madeBefore(o.optString("DateCreated"), id, mineAt, made)) continue
            val (pc, pt) = http("GET", "$base/Playlists/$id", token, null); val (uc, ut) = http("GET", "$base/Playlists/$id/Users/$uid", token, null)
            if (PlaylistMerge.isCopyOf(ids, pc, pt, uc, ut, uid)) return id
        }
        return null
    }

    private fun asCopy(pl: UserPlaylist, name: String, ids: List<String>) = PlaylistMerge.Copy(name, ids, pl.pub, pl.with.map { PlaylistMerge.plainId(it) }.toSet())

    /** Is there nothing to write to Jellyfin about any playlist: each is there as it is here, or has nothing to be there for, and no delete waits. */
    private fun listsSettled(): Boolean {
        val ud = app.userData
        if (synchronized(ud.deletedPlaylistJf) { ud.deletedPlaylistJf.isNotEmpty() }) return false
        return synchronized(ud) { ud.playlists.map { it to it.paths.toList() } }.all { (pl, paths) ->
            if (pl.theirs) return@all true
            val ids = paths.mapNotNull { jellyfinIdFor(it) }
            pl.jfId?.let { there[it] == asCopy(pl, pl.name, ids) } ?: (!pl.pub && pl.with.isEmpty() && !PlaylistMerge.makesCopy(ids.size, true, false, 0))
        }
    }

    private suspend fun mirrorPlaylists() {
        val base = prefs.accountServer; val token = prefs.accountToken; val uid = prefs.accountUserId
        // the stored ids point at playlists on the account's server; a different Jellyfin can't be mirrored to
        val ud = app.userData
        var left = false
        fun answered(c: Int) { if (c >= 500 || c == 429 || c <= 0) left = true }
        // each tombstone stays until Jellyfin says the playlist is gone (done or 404): one dropped after a failed delete let the next sync bring it back
        val tombs = synchronized(ud.deletedPlaylistJf) { ud.deletedPlaylistJf.toList() }
        if (tombs.isNotEmpty()) {
            val stay = PlaylistMerge.sendDeletes(tombs) { dead -> try { http("DELETE", "$base/Items/$dead", token, null).first.also { answered(it) } } catch (e: IOException) { left = true; throw e } }
            synchronized(ud.deletedPlaylistJf) { ud.deletedPlaylistJf.removeAll(tombs.filter { it !in stay }.toSet()) }
            ud.touchedExternally()
        }
        val snapshot = synchronized(ud) { ud.playlists.map { Triple(it, it.name, it.paths.toList()) } }
        var mirrored = 0; var old = false; val no = HashSet<String>()
        // (as each was when tried: a change made while this runs is for the next try)
        val tried = snapshot.filter { !it.first.theirs }.map { (pl, name, paths) -> asTried(pl.id, name, paths, pl.pub, pl.with, pl.mtime) }
        val failed = HashSet<String>()
        for ((pl, name, paths) in snapshot) {
            // someone else's playlist: its songs, name and sharing are theirs to change (Jellyfin refuses most of it anyway)
            if (pl.theirs) continue
            // (403: turned down, 404: gone, 405: too old; all said or repaired otherwise)
            fun said(c: Int) { answered(c); if (c !in 200..299 && c != 403 && c != 404 && c != 405) failed += pl.id }
            // a song the playlist lists twice is in the Jellyfin copy twice: an imported playlist is exactly its source (owner, 7 Nov)
            val ids = paths.mapNotNull { jellyfinIdFor(it) }
            try {
                // (an empty one, or one with none of its songs on Jellyfin, is made too once somebody is to see it, as on the web; not before the songs are read)
                val known = paths.isEmpty() || app.library.jellyfinTracks.isNotEmpty(); val makes = PlaylistMerge.makesCopy(ids.size, known, pl.pub, pl.with.size)
                var jf = pl.jfId ?: if (makes) copyThere(name, ids) else null
                val here = asCopy(pl, name, ids)
                // (as Jellyfin has it: each playlist was read again and its name and people written again at every start and with every heart; 4q2)
                if (jf != null && there[jf] == here) { mirrored++; continue }
                if (jf != null) {
                    there.remove(jf)
                    val (c, t) = http("GET", "$base/Playlists/$jf/Items?userId=$uid", token, null)
                    said(c)
                    if (c == 404) jf = null
                    else if (c in 200..299) {
                        val items = JSONObject(t).optJSONArray("Items") ?: JSONArray()
                        var songsRefused = false
                        fun songs(c: Int) { said(c); if (c !in 200..299) songsRefused = true }
                        val have = List(items.length()) { items.getJSONObject(it) }
                        if (have.map { it.optString("Id") } != ids) {
                            val entries = have.map { it.optString("PlaylistItemId") }.filter { it.isNotBlank() }
                            // (a fault halfway leaves the copy short: it counts as not sent, so the next try puts the songs back)
                            if (entries.isNotEmpty()) songs(http("DELETE", "$base/Playlists/$jf/Items?entryIds=${entries.joinToString(",")}", token, null).first)
                            if (ids.isNotEmpty()) songs(http("POST", "$base/Playlists/$jf/Items?ids=${ids.joinToString(",")}&userId=$uid", token, null).first)
                        }
                        // each playlist's own Make public and people (owner, 17 Dec, 1y5/2d1); Jellyfin refuses it for someone else's playlist, and older Jellyfin ignores it
                        // (who may change it is asked for first; when that cannot be read now nothing of the sharing is written, or it would be taken from them)
                        val (ec, et) = if (pl.with.isEmpty()) 404 to "" else http("GET", "$base/Playlists/$jf", token, null)
                        said(ec); if (ec >= 500 || ec == 429 || ec <= 0) continue
                        val (sc, _) = http("POST", "$base/Playlists/$jf", token, JSONObject().put("Name", name).put("IsPublic", pl.pub).put("Users", shares(pl, PlaylistMerge.editorsOf(ec, et))).toString())
                        said(sc); if (sc == 404 || sc == 405) old = true; if (sc == 403) no += pl.id
                        if (sc in 200..299 && pl.id !in failed && !songsRefused) there[jf] = here
                    }
                }
                if (jf == null && ids.isEmpty() && (pl.pub || pl.with.isNotEmpty()) && !known) { left = true; failed += pl.id }
                if (jf == null && makes) {
                    val body = JSONObject().put("Name", name).put("Ids", JSONArray(ids)).put("UserId", uid).put("MediaType", "Audio").put("IsPublic", pl.pub).put("Users", shares(pl))
                    val (c, t) = http("POST", "$base/Playlists", token, body.toString())
                    said(c); if (c == 403) no += pl.id
                    if (c in 200..299) jf = JSONObject(t).optString("Id").ifBlank { null }
                    // FLACie Web made one in that same moment: the older one stays, the one made here just now goes (and what differs is written on the next go)
                    val first = jf?.let { try { copyThere(name, ids, it) } catch (_: IOException) { null } catch (_: org.json.JSONException) { null } }
                    if (first != null && http("DELETE", "$base/Items/$jf", token, null).first in 200..299) { jf = first; left = true; failed += pl.id }
                }
                if (jf != pl.jfId) { pl.jfId = jf; ud.touchedExternally() }
                if (jf != null) mirrored++
            } catch (e: Exception) { if (e is kotlinx.coroutines.CancellationException) throw e; left = true; failed += pl.id /* offline: the profile copy still carries it; tried again */ }
        }
        listsLeft = left; cannotShare = old; turnedDown = no
        late = ListsLate.after(tried, failed, carried, late, prefs.accountSyncedAt).also { prefs.playlistsLate = it }
        lastMirrored = mirrored
        try { moveDjSwitches() } catch (_: Exception) { /* FLACie Web unreachable: tried again on the next sync */ }
    }

    /**
     * The DJ's playlist switch knows a playlist by its Jellyfin id once it has one, else by the app's own id: a playlist made here that has just been
     * given its Jellyfin id takes its switch along (or the switch would be lost). Checked on every sync, so a move that failed is tried again.
     */
    private suspend fun moveDjSwitches() {
        if (prefs.flacieWebUrl.isBlank()) return
        val ud = app.userData
        fun moves(s: com.ipodemu.playback.DjSettings) = synchronized(ud) { ud.playlists.mapNotNull { p -> p.jfId?.takeIf { it != p.id && p.id in s.playlists }?.let { p.id to it } } }
        // the copy on the phone says whether there is anything to move; the server's own copy says what
        if (moves(com.ipodemu.playback.DjSettings.parseOrDefault(prefs.djSettings)).isEmpty()) return
        val web = FlacieWebClient(prefs)
        var s = web.djSettings()
        for ((local, jf) in moves(s)) {
            // the Jellyfin id's own entry (set on the web, say) wins over the old one
            if (jf !in s.playlists) web.setDjPlaylist(jf, s.playlists[local])
            s = web.setDjPlaylist(local, null)
            val now = s
            kotlinx.coroutines.withContext(Dispatchers.Main) { app.player.djPlaylistMoved(local, jf, now) }
        }
    }
    @Volatile var lastMirrored = 0; private set


    // ---- sharing ------------------------------------------------------------------------------------------------

    /** Other people on the account's server, to share a playlist with: every user for an admin, else the ones shown on
     * the server's sign-in screen. Calls back on the main thread with (id, name) pairs, or an error message. */
    fun otherUsers(done: (List<Pair<String, String>>, String?) -> Unit) {
        scope.launch {
            val r = try {
                val base = prefs.accountServer; val token = prefs.accountToken
                var (c, t) = http("GET", "$base/Users", token, null)
                if (c !in 200..299) { val p = http("GET", "$base/Users/Public", token, null); c = p.first; t = p.second }
                if (c !in 200..299) throw IOException("HTTP $c")
                val a = JSONArray(t)
                List(a.length()) { a.getJSONObject(it) }.map { it.optString("Id") to it.optString("Name") }
                    .filter { it.first.isNotBlank() && it.first != prefs.accountUserId } to null
            } catch (e: Exception) { emptyList<Pair<String, String>>() to FriendlyError.of(e, "Couldn't list users") }
            kotlinx.coroutines.withContext(Dispatchers.Main) { done(r.first, r.second) }
        }
    }

    /** Shares the Jellyfin copy of a playlist with [userId] (Jellyfin 10.9+); it shows in their Jellyfin and FLACie. */
    fun sharePlaylist(jfId: String, userId: String, canEdit: Boolean, done: (String) -> Unit) {
        scope.launch {
            val msg = try {
                val (c, _) = http("POST", "${prefs.accountServer}/Playlists/$jfId/Users/$userId", prefs.accountToken, JSONObject().put("CanEdit", canEdit).toString())
                if (c in 200..299) "Shared" else if (c == 404) "This server is too old to share playlists (needs Jellyfin 10.9)" else "Couldn't share (HTTP $c)"
            } catch (e: Exception) { FriendlyError.of(e, "Couldn't share") }
            kotlinx.coroutines.withContext(Dispatchers.Main) { done(msg) }
        }
    }
    // ---- plumbing -----------------------------------------------------------------------------------------------

    private fun run(msg: String, block: suspend () -> Unit) {
        scope.launch {
            busy = true; status = msg
            try { lock.withLock { block() } } catch (e: Exception) { status = FriendlyError.of(e) } finally { busy = false }
        }
    }

    private fun normalise(server: String): String {
        val s = server.trim().trimEnd('/')
        return if (s.startsWith("http://") || s.startsWith("https://")) s else "https://$s"
    }

    private fun authHeader(token: String?): String =
        "MediaBrowser Client=\"$CLIENT\", Device=\"${android.os.Build.MODEL.replace("\"", "")}\", DeviceId=\"${prefs.deviceId}\", Version=\"$VERSION\"" +
            (token?.let { ", Token=\"$it\"" } ?: "")

    /** Every request to the Jellyfin server goes through the one gate ([JellyfinNet]): shared slots, back-off on 5xx/429 (GET only, twice at most), a breaker. */
    private suspend fun http(method: String, url: String, token: String?, body: String?): Pair<Int, String> {
        val headers = mapOf("Authorization" to authHeader(token))
        val prio = if (kotlin.coroutines.coroutineContext[BackgroundWork.Key] != null) Priority.BACKGROUND else Priority.VISIBLE
        val r = if (method == "GET") JellyfinNet.gate.execute(GateRequest("GET", url, headers, kind = "account"), prio)
        else JellyfinNet.send(method, url, headers, body?.toByteArray(Charsets.UTF_8), if (body != null) "application/json" else null, prio, "account")
        return r.code to r.text
    }

    companion object {
        const val CLIENT = "ipodplayer"
        const val PREFS_ID = "ipodplayer"
        const val PREFS_KEY = "ipodplayer.profile"
        const val VERSION = "0.8"
    }
}
