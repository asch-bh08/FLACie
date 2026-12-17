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

    /** It listens in goes of [CLIP_MS] and stops at the first sure one, up to this many (owner, 7 Dec: "it said a random song at 24%, then I said
     *  listen again and it got it, but it was very clear the first time"): one go was too few for a sure answer through a phone's mic. */
    const val MAX_ROUNDS = 3

    /** Listening in checks (owner, 7 Dec: "speed it up, Google takes half a second sometimes"): the first check after this much sound, then one
     *  every [CHECK_EVERY_MS], each sending the last [WINDOW_MS]; it stops the moment one is sure, or after [MAX_LISTEN_MS]. */
    const val FIRST_CHECK_MS = 2_500L
    const val CHECK_EVERY_MS = 2_500L
    const val WINDOW_MS = 12_000L
    const val MAX_LISTEN_MS = 30_000L

    /** A guess less sure than this is not offered as the answer (the 24% one); the same song on top in two goes counts as found. */
    const val GUESS_MIN = 35

    /** Under this mic level the whole time, the mic "hears nothing" (headphones in, the phone in a pocket): said live under the bars (L2). */
    const val HEARS_SOMETHING = 0.12f

    /** One song the server heard: the library song's path (as the phone's library keys it), its words and cover, where in it the clip began
     *  ([atSec]) and how sure it is (0-100). */
    data class Hit(val path: String, val title: String, val artist: String, val album: String, val artKey: String?, val atSec: Double, val sure: Int,
        /** A song Shazam named that the library lacks ("outside:"), and its cover's web address. */
        val cover: String? = null) {
        val outside get() = path.startsWith("outside:")
    }

    /** The server's answer. [ready] false: it is still fingerprinting the library for the first time ([done] of [total] songs so far). */
    data class Reply(val ready: Boolean, val found: Hit?, val guesses: List<Hit>, val done: Int, val total: Int)

    /** The four answers R3 draws. */
    enum class View { LEARNING, FOUND, GUESSES, NOT_FOUND }

    fun parse(json: String): Reply {
        val o = JSONObject(json)
        val p = o.optJSONObject("progress")
        return Reply(
            ready = o.optBoolean("ready", true),
            // a song Shazam named that FLACie Web's library lacks ("outside", owner 7 Dec) comes as a found song the phone doesn't have: "Not in your
            // library", with its name and Search (or the phone's own copy, when the phone has it by name)
            found = o.optJSONObject("found")?.let(::hit) ?: o.optJSONObject("outside")?.let { x -> str(x, "title")?.let { t ->
                Hit("outside:$t", t, str(x, "artist") ?: "", str(x, "album") ?: "", null, x.optDouble("at", 0.0).takeIf { !it.isNaN() }?.coerceAtLeast(0.0) ?: 0.0, 95,
                    str(x, "cover")?.takeIf { it.startsWith("https://") }) } },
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
        r.found != null && have(r.found) -> View.FOUND
        r.guesses.any(have) -> View.GUESSES
        // still fingerprinting says so only when nothing was found: a song it has learnt is an answer even while it learns the rest (owner, 7 Dec:
        // it said "still learning your library" to a song it knew)
        !r.ready -> View.LEARNING
        else -> View.NOT_FOUND
    }

    /**
     * Every go so far as one answer: the latest sure match; else the same song on top in two goes (they agree: found, as sure as the surer of the
     * two); else the guesses of all the goes that are sure enough ([GUESS_MIN]), each song once, the surest first.
     */
    fun settle(replies: List<Reply>): Reply {
        val last = replies.lastOrNull() ?: return Reply(true, null, emptyList(), 0, 0)
        replies.lastOrNull { it.found != null }?.let { return it }
        // (a top guess under 20% doesn't count: checks of overlapping sound agree on weak ones too)
        replies.mapNotNull { it.guesses.firstOrNull()?.takeIf { g -> g.sure >= 20 } }.groupBy { it.path }.values.firstOrNull { it.size >= 2 }?.let { twice ->
            val best = twice.maxBy { it.sure }
            return Reply(true, best.copy(sure = twice.maxOf { it.sure }), emptyList(), last.done, last.total)
        }
        val guesses = replies.flatMap { it.guesses }.groupBy { it.path }.values.map { g -> g.maxBy { it.sure } }
            .filter { it.sure >= GUESS_MIN }.sortedByDescending { it.sure }.take(3)
        return Reply(replies.any { it.ready }, null, guesses, last.done, last.total)
    }

    /** Whether to listen another go: not sure yet, and goes left. */
    fun more(replies: List<Reply>, have: (Hit) -> Boolean): Boolean = replies.size < MAX_ROUNDS && view(settle(replies), have) != View.FOUND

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

    /** When the phone's own sound is listened to instead of the mic (Settings > Playback): with headphones in, always, or never. */
    const val OWN_HEADPHONES = 0
    const val OWN_ALWAYS = 1
    const val OWN_NEVER = 2

    /** Another app is playing here and the mic can't hear it (or the person always wants this way): Android asks first, each time. */
    fun ownSound(choice: Int, playing: Boolean, headphones: Boolean): Boolean = playing && (choice == OWN_ALWAYS || (choice == OWN_HEADPHONES && headphones))

    /** Nothing at all after three seconds: the app playing it keeps its sound to itself (some do), so the mic has a go instead. */
    fun hushed(loudest: Int, elapsedMs: Long): Boolean = elapsedMs >= 3_000 && loudest < 8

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

    /** The big words while it listens: what it is doing, so it's plain it's listening (owner, 7 Dec: "not very clear that it's listening"). */
    fun listenTitle(unsure: Int): String = if (unsure <= 0) "Listening…" else "Not sure yet, still listening…"
    /** The line under it: how long, and that it stops the moment it's sure. */
    fun listenSub(unsure: Int, elapsedMs: Long): String =
        "${(elapsedMs / 1000).coerceAtLeast(0)} s · " + if (unsure <= 0) "hold the phone near the music" else "it stops as soon as it's sure"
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

/** Hum to search (queue 1b5; the web's is in Recognise.razor): FLACie Web's /api/hum answer, the songs whose tune is closest, best first. */
object Hum {
    /** How long the mic takes a hum (the web's 12 s). */
    const val HUM_MS = 12_000L

    data class Hit(val path: String, val title: String, val artist: String, val artKey: String?, val sure: Int)

    fun parse(json: String): List<Hit> = try {
        val a = org.json.JSONObject(json).optJSONArray("songs") ?: org.json.JSONArray()
        (0 until a.length()).mapNotNull { i -> a.optJSONObject(i)?.let { o ->
            val p = o.optString("path"); if (p.isEmpty()) null
            else Hit(p, o.optString("title"), o.optString("artist"), if (o.isNull("artKey")) null else o.optString("artKey").ifEmpty { null }, o.optInt("sure"))
        } }.sortedByDescending { it.sure }
    } catch (_: Exception) { emptyList() }

    fun error(json: String): String? = try { org.json.JSONObject(json).optString("error").ifEmpty { null } } catch (_: Exception) { null }
}

/** FLACie Web's /api/hum, signed in as /api/recognise is. Blocking: call off the main thread. */
object HumWeb {
    /** The answer's text (409 is "not ready", with words); throws [RecogniseWeb.Failed] with the HTTP code otherwise. */
    fun send(prefs: Prefs, wav: ByteArray): String {
        val c = try { URL(prefs.flacieWebUrl.trimEnd('/') + "/api/hum").openConnection() as HttpURLConnection } catch (_: Exception) { throw RecogniseWeb.Failed(0) }
        try {
            c.connectTimeout = 6_000; c.readTimeout = 40_000
            c.requestMethod = "POST"; c.doOutput = true
            c.setRequestProperty("Content-Type", "audio/wav")
            c.setRequestProperty("X-Emby-Token", prefs.accountToken)
            c.setRequestProperty("X-Jellyfin-Server", prefs.accountServer.trimEnd('/'))
            c.setFixedLengthStreamingMode(wav.size)
            c.outputStream.use { it.write(wav) }
            val code = c.responseCode
            if (code == 409) return c.errorStream?.bufferedReader()?.use { it.readText() } ?: ""
            if (code != 200) throw RecogniseWeb.Failed(code)
            return c.inputStream.bufferedReader().use { it.readText() }
        } catch (e: RecogniseWeb.Failed) { throw e } catch (_: Exception) { throw RecogniseWeb.Failed(0) } finally { c.disconnect() }
    }
}
