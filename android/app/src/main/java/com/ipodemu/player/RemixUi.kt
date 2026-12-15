package com.ipodemu.player

import com.ipodemu.App
import com.ipodemu.library.FlacieWebClient
import com.ipodemu.library.JellyfinPaths
import com.ipodemu.library.Track
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.MainScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/**
 * "Make a version…" (the remix studio), as the web song menu's (parity list 1j): each style with Preview (10 s, heard on its own) and Make (the
 * whole song, saved beside the original; it is followed in Downloads). Only songs FLACie Web has in Jellyfin, on a server that can make versions.
 */
internal object RemixUi {
    private val scope = MainScope()
    private var previewPlayer: android.media.MediaPlayer? = null

    /** The Jellyfin song to remix: the track's own, else your library's copy of the same song (a song FLACie just downloaded plays from its
     *  download, not from Jellyfin: owner, 15 Dec, "Make a version" was missing on it) */
    fun itemOf(t: Track, find: (String, String) -> Track?): String? =
        JellyfinPaths.idOf(t.path) ?: find(t.title, t.artist)?.let { JellyfinPaths.idOf(it.path) }

    fun available(app: App, t: Track): Boolean = t.isMusic && !app.ui.guest && itemOf(t) { ti, ar -> app.library.findSong(ti, ar) } != null && FlacieWebClient(app.prefs).available

    fun open(app: App, nav: PlayerNav, t: Track) {
        val item = itemOf(t) { ti, ar -> app.library.findSong(ti, ar) } ?: return
        nav.sheet = SheetSpec("Make a version", "Asking FLACie Web…", emptyList())
        scope.launch {
            val styles = withContext(Dispatchers.IO) { try { FlacieWebClient(app.prefs).remixStyles() } catch (e: Exception) { null } }
            nav.sheet = when {
                styles == null -> SheetSpec("Make a version", "FLACie Web didn't answer. Try again in a minute.", listOf(SheetItem("Close", Glyph.CLOSE) { }))
                styles.isEmpty() -> SheetSpec("Make a version", "Making versions isn't set up on this server.", listOf(SheetItem("Close", Glyph.CLOSE) { }))
                else -> SheetSpec("Make a version", t.title, styles.map { st ->
                    SheetItem(st.name, Glyph.EQ, detail = st.about) { nav.sheet = styleSheet(app, nav, t, item, st) }
                })
            }
        }
    }

    private fun styleSheet(app: App, nav: PlayerNav, t: Track, item: String, st: FlacieWebClient.RemixStyle) = SheetSpec(st.name, st.about, listOf(
        SheetItem("Preview (10 seconds)", Glyph.PLAY) { preview(app, t, item, st) },
        SheetItem("Make it", Glyph.PLUS, detail = "The whole song, saved beside the original") { make(app, t, item, st) },
    ))

    private fun preview(app: App, t: Track, item: String, st: FlacieWebClient.RemixStyle) {
        app.ui.say("Making a ${st.name.lowercase()} preview of “${t.title}”")
        scope.launch {
            val c = FlacieWebClient(app.prefs)
            val id = withContext(Dispatchers.IO) { try { c.remixStart(item, st.id, preview = true) } catch (e: Exception) { null } }
            if (id == null) { app.ui.say("Couldn't make a preview"); return@launch }
            // about half a minute (a minute for a song never split before): asked how it is going every second
            var last = ""
            for (i in 0 until 240) {
                delay(1000)
                val s = withContext(Dispatchers.IO) { try { c.remixStatus(id) } catch (e: Exception) { null } }
                if (s == null || s.failed) { app.ui.say("Couldn't make a preview"); return@launch }
                if (s.done) { play(app, c, id, t); return@launch }
                if (s.words.isNotBlank() && s.words != last) { last = s.words; app.ui.say(s.words) }
            }
            app.ui.say("The preview is taking too long")
        }
    }

    private fun play(app: App, c: FlacieWebClient, id: String, t: Track) {
        val (url, headers) = c.remixPreview(id)
        if (app.player.isPlaying) app.player.pause()   // the preview is heard on its own, as on the web
        previewPlayer?.release()
        previewPlayer = android.media.MediaPlayer().apply {
            try {
                setDataSource(app, android.net.Uri.parse(url), headers)
                val v = com.ipodemu.playback.Loudness.preview(app.player.volume, com.ipodemu.library.AudioFacts.of(t)?.gainDb ?: Float.NaN, app.prefs.levelVolume)
                setVolume(v, v)
                setOnPreparedListener { it.start() }
                setOnCompletionListener { it.release(); if (previewPlayer === it) previewPlayer = null }
                prepareAsync()
                app.ui.say("Playing the preview")
            } catch (e: Exception) { release(); previewPlayer = null; app.ui.say("Couldn't play the preview") }
        }
    }

    private fun make(app: App, t: Track, item: String, st: FlacieWebClient.RemixStyle) {
        scope.launch {
            val id = withContext(Dispatchers.IO) { try { FlacieWebClient(app.prefs).remixStart(item, st.id, preview = false) } catch (e: Exception) { null } }
            app.ui.say(if (id == null) "Couldn't start it" else "Making “${t.title}” ${st.name.lowercase()}: it's in Downloads")
        }
    }
}
