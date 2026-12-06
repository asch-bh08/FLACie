package com.ipodemu.player

import com.ipodemu.Prefs
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import kotlin.math.log10

/**
 * "What's this song?" (owner, 6 Dec: "like Shazam or Google's music AI: listen to songs playing on the device itself and identify them, then play
 * that song, the same remix version"). The phone records ten seconds from the mic and FLACie Web matches it against the library's fingerprints
 * (POST /api/recognise, RecogniseService on the server; the web has the same, Recognise.razor). This is the pure part, unit-tested: the reply read
 * into what the screen shows, which of the four answers it is, and the words and times on it. The screen is RecogniseUi.kt.
 */
object Recognise {
    /** How long it listens: ten seconds is what the fingerprints need through a phone's mic with noise (27 of 27 real songs found, 6 Dec). */
    const val CLIP_MS = 10_000L

    /** Under this mic level the whole time, the mic "hears nothing" (headphones in, the phone in a pocket): said live under the bars (L2). */
    const val HEARS_SOMETHING = 0.12f

    /** One song the server heard: the library song's path (as the phone's library keys it), its words and cover, where in it the clip began
     *  ([atSec]) and how sure it is (0-100). */
    data class Hit(val path: String, val title: String, val artist: String, val album: String, val artKey: String?, val atSec: Double, val sure: Int)

    /** The server's answer. [ready] false: it is still fingerprinting the library for the first time ([done] of [total] songs so far). */
    data class Reply(val ready: Boolean, val found: Hit?, val guesses: List<Hit>, val done: Int, val total: Int)

    /** The four answers R3 draws. */
    enum class View { LEARNING, FOUND, GUESSES, NOT_FOUND }

    fun parse(json: String): Reply {
        val o = JSONObject(json)
        val p = o.optJSONObject("progress")
        return Reply(
            ready = o.optBoolean("ready", true),
            found = o.optJSONObject("found")?.let(::hit),
            guesses = (o.optJSONArray("guesses") ?: JSONArray()).let { a -> (0 until a.length()).mapNotNull { a.optJSONObject(it)?.let(::hit) } }.take(3),
            done = p?.optInt("done", 0) ?: 0, total = p?.optInt("total", 0) ?: 0,
        )
    }

    private fun hit(o: JSONObject): Hit? {
        val path = str(o, "path") ?: return null
        return Hit(path, str(o, "title") ?: "", str(o, "artist") ?: "", str(o, "album") ?: "", str(o, "artKey"),
            o.optDouble("at", 0.0).takeIf { !it.isNaN() }?.coerceAtLeast(0.0) ?: 0.0, o.optInt("sure", 0).coerceIn(0, 100))
    }

    // a JSON null is "null" to optString: no cover, not a cover called "null"
    private fun str(o: JSONObject, k: String): String? = if (!o.has(k) || o.isNull(k)) null else o.optString(k).takeIf { it.isNotEmpty() }

    /**
     * Which answer to show. [have]: whether this phone's library has the song (the server only knows library songs, but the phone's library can
     * be behind it); a song it lacks can't be played, so it is no answer here. A found song the phone lacks is not a guess either: "Not in your
     * library" says so plainly.
     */
    fun view(r: Reply, have: (Hit) -> Boolean): View = when {
        !r.ready -> View.LEARNING
        r.found != null && have(r.found) -> View.FOUND
        r.guesses.any(have) -> View.GUESSES
        else -> View.NOT_FOUND
    }

    /** "1:42": a time in a song, as Now Playing writes it. */
    fun clock(sec: Double): String {
        val s = sec.toLong().coerceAtLeast(0)
        return "${s / 60}:" + (s % 60).let { if (it < 10) "0$it" else "$it" }
    }

    /**
     * Where "Carry on" starts the song: where the clip began, plus the time since (the recording and the answer took ~12 s, and the song kept
     * playing on the other speaker), so the phone picks up where the room is now. Not past the last two seconds of the song.
     */
    fun carryOnMs(atSec: Double, sinceClipStartMs: Long, durationMs: Long): Long {
        val ms = (atSec * 1000).toLong() + sinceClipStartMs.coerceAtLeast(0)
        return if (durationMs > 4_000) ms.coerceIn(0, durationMs - 2_000) else ms.coerceAtLeast(0)
    }

    /** The mic's loudest moment since the last look (MediaRecorder.getMaxAmplitude, 0-32767) as 0-1 on a decibel scale: -50 dB and below is 0. */
    fun level(maxAmplitude: Int): Float {
        if (maxAmplitude <= 0) return 0f
        val db = 20 * log10(maxAmplitude.coerceAtMost(32767) / 32767.0)
        return ((db + 50) / 50).toFloat().coerceIn(0f, 1f)
    }

    /** What the meter under the bars says (L2): the last second or so of [levels] decides. */
    fun hears(levels: List<Float>): Boolean = levels.takeLast(12).any { it >= HEARS_SOMETHING }

    /** "Still learning your library: 3,200 of 14,400 songs" while the server fingerprints the library for the first time. */
    fun learning(done: Int, total: Int): String =
        if (total <= 0) "Still learning your library" else "Still learning your library: ${n(done)} of ${n(total)} songs"
    private fun n(v: Int) = String.format(java.util.Locale.UK, "%,d", v)

    /** The line over the found song: how sure, in the words of R3's top bar. */
    fun foundLine(sure: Int): String = if (sure > 0) "Found it · $sure% sure" else "Found it"

    /** What a failed check says, from the HTTP code (0 = no answer at all). */
    fun problem(code: Int): String = when (code) {
        0 -> "Can't check without FLACie Web. Is the phone online?"
        401, 403 -> "FLACie Web didn't know this phone. Sign in again in Settings."
        429 -> "Too many tries in a row. Wait a moment and try again."
        400 -> "The recording didn't come through. Try again."
        else -> "FLACie Web couldn't check it ($code). Try again."
    }

    /** "0:04 · listening up to 0:10" under the bars. */
    fun listenLine(elapsedMs: Long): String = clock(elapsedMs / 1000.0) + " · listening up to " + clock(CLIP_MS / 1000.0)
}

/** FLACie Web's /api/recognise: the recording up, the answer back. Signed in as WaveAnalyzer's calls are (the account's Jellyfin token and server). */
object RecogniseWeb {
    class Failed(val code: Int) : Exception("recognise $code")

    fun available(prefs: Prefs) = prefs.flacieWebUrl.isNotBlank() && prefs.hasJellyfinAccount

    /** Blocking: call off the main thread. Throws [Failed] with the HTTP code (0 when the server couldn't be reached). */
    fun send(prefs: Prefs, audio: ByteArray, mime: String = "audio/mp4"): Recognise.Reply {
        val c = try { URL(prefs.flacieWebUrl.trimEnd('/') + "/api/recognise").openConnection() as HttpURLConnection } catch (_: Exception) { throw Failed(0) }
        try {
            // the server decodes and matches the clip (a second or two, longer while it is busy fingerprinting): a generous read timeout
            c.connectTimeout = 6_000; c.readTimeout = 40_000
            c.requestMethod = "POST"; c.doOutput = true
            c.setRequestProperty("Content-Type", mime)
            c.setRequestProperty("X-Emby-Token", prefs.accountToken)
            c.setRequestProperty("X-Jellyfin-Server", prefs.accountServer.trimEnd('/'))
            c.setFixedLengthStreamingMode(audio.size)
            c.outputStream.use { it.write(audio) }
            val code = c.responseCode
            if (code != 200) throw Failed(code)
            return Recognise.parse(c.inputStream.bufferedReader().use { it.readText() })
        } catch (e: Failed) { throw e } catch (_: Exception) { throw Failed(0) } finally { c.disconnect() }
    }
}
