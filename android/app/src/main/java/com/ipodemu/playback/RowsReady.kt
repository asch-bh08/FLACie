package com.ipodemu.playback

import android.net.Uri
import androidx.annotation.OptIn
import androidx.media3.common.C
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.DataSpec
import androidx.media3.datasource.cache.CacheDataSource
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.sync.Semaphore
import kotlinx.coroutines.sync.withPermit
import kotlinx.coroutines.withContext

/**
 * A song of the library sounds at once (4r7, 27 Dec): the rows a list came to rest on have the start of their music on the phone before the finger comes down, so a
 * tap waits for no server. Only what the first seconds need: the file's own front, and the music behind its cover ([CoverSkip] jumps the cover too, as the
 * place behind it is there).
 */
@OptIn(UnstableApi::class)
object RowsReady {
    /** The front of a file: every note about it but its cover. */
    const val FRONT = 64L * 1024
    /** The music that has to be there: the player starts at 1.5 s, and the line has this long to bring the rest. */
    const val SOUND_MS = 3_000L
    private const val LEAST = 128L * 1024
    private const val MOST = 2L * 1024 * 1024
    /** A list is left alone until it has stood still this long. */
    const val REST_MS = 250L
    const val ROWS = 14
    private const val AT_ONCE = 2

    /** Bytes of the first [SOUND_MS] of a song of [size] and [durationMs], with room for a loud start. */
    fun soundBytes(size: Long, durationMs: Long): Long = if (size <= 0 || durationMs <= 0) 512L * 1024 else (size.toDouble() / durationMs * SOUND_MS * 1.3).toLong().coerceIn(LEAST, MOST)

    /** What of a file is needed besides its [front]: from where, to where. */
    fun rest(front: ByteArray, size: Long, durationMs: Long): LongRange {
        val at = CoverSkip.behindCover(front) ?: front.size.toLong(); val to = at + soundBytes(size, durationMs)
        return at until if (size > 0) minOf(to, maxOf(size, at)) else to
    }

    class Song(val url: String, val size: Long, val durationMs: Long)

    /** Makes [songs] ready, first ones first, [AT_ONCE] together; ends with the coroutine (the list moves on). */
    suspend fun warm(songs: List<Song>, source: () -> CacheDataSource) = coroutineScope {
        val gate = Semaphore(AT_ONCE)
        songs.map { s -> async { gate.withPermit { one(s, source) } } }.awaitAll()
    }

    private suspend fun one(s: Song, source: () -> CacheDataSource) {
        try {
            HeadWarm.cache(source(), s.url, FRONT)
            val front = withContext(Dispatchers.IO) { read(source(), s.url) } ?: return
            val r = rest(front, s.size, s.durationMs)
            if (r.first <= r.last) HeadWarm.cache(source(), s.url, r.last - r.first + 1, r.first)
        } catch (_: java.io.IOException) { }
    }
    private fun read(d: CacheDataSource, url: String): ByteArray? = try {
        d.open(DataSpec(Uri.parse(url), 0, FRONT)); val b = ByteArray(FRONT.toInt()); var n = 0
        while (n < b.size) { val k = d.read(b, n, b.size - n); if (k == C.RESULT_END_OF_INPUT) break; n += k }
        b.copyOf(n)
    } catch (_: java.io.IOException) { null } finally { try { d.close() } catch (_: java.io.IOException) { } }

    /** The rows on screen, by the keys the list gave them: the place in the list, then the song's path. */
    fun <T> seen(keys: List<Any>, songs: List<T>, pathOf: (T) -> String): List<T> = keys.mapNotNull { k ->
        val s = k as? String ?: return@mapNotNull null; val n = s.takeWhile { it in '0'..'9' }; songs.getOrNull(n.toIntOrNull() ?: -1)?.takeIf { s.length == n.length + pathOf(it).length && s.endsWith(pathOf(it)) }
    }.take(ROWS)
}
