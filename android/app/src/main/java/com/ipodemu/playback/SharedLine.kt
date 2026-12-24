package com.ipodemu.playback

import android.net.Uri
import androidx.media3.common.C
import androidx.media3.common.PlaybackException
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.BaseDataSource
import androidx.media3.datasource.DataSourceException
import androidx.media3.datasource.DataSpec
import androidx.media3.datasource.HttpDataSource
import androidx.media3.datasource.HttpUtil
import okhttp3.Call
import okhttp3.Callback
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import java.io.IOException
import java.io.InputStream
import java.io.InterruptedIOException
import java.util.concurrent.CompletableFuture
import java.util.concurrent.ExecutionException

/**
 * A Jellyfin song read over the connections the rest of the app already has open to that server (its lists and covers: [com.ipodemu.library.JellyfinNet]), 4i2, 24 Dec.
 * Media3's own reader has connections of its own and gives one up each time a song is left half read, so every tap and every Next first made a new one: three trips to the
 * server and back before the song was even asked for. Everything else is as there: the same errors, the same ranges, no compression.
 * (Media3 has a reader like this in a library of its own; the web app's phone build names each library by hand, so this is the part of it that is needed.)
 */
@UnstableApi
class SharedLine(private val client: OkHttpClient) : BaseDataSource(true), HttpDataSource {
    private val headers = HttpDataSource.RequestProperties()
    private var spec: DataSpec? = null
    private var response: Response? = null
    private var body: InputStream? = null
    private var left = 0L
    private var opened = false

    override fun setRequestProperty(name: String, value: String) = headers.set(name, value)
    override fun clearRequestProperty(name: String) = headers.remove(name)
    override fun clearAllRequestProperties() = headers.clear()
    override fun getResponseCode(): Int = response?.code ?: -1
    override fun getResponseHeaders(): Map<String, List<String>> = response?.headers?.toMultimap() ?: emptyMap()
    override fun getUri(): Uri? = response?.let { Uri.parse(it.request.url.toString()) }

    override fun open(dataSpec: DataSpec): Long {
        spec = dataSpec; left = 0
        transferInitializing(dataSpec)
        val r = try { answer(client.newCall(request(dataSpec))) } catch (e: IOException) { throw HttpDataSource.HttpDataSourceException.createForIOException(e, dataSpec, HttpDataSource.HttpDataSourceException.TYPE_OPEN) }
        response = r
        if (!r.isSuccessful) {
            val h = r.headers.toMultimap()
            // asked from exactly its end on: nothing more to read, no error
            if (r.code == 416 && dataSpec.position == HttpUtil.getDocumentSize(r.header("Content-Range"))) {
                shut(); opened = true; transferStarted(dataSpec)
                return if (dataSpec.length != C.LENGTH_UNSET.toLong()) dataSpec.length else 0
            }
            val said = try { r.body?.bytes() ?: ByteArray(0) } catch (_: IOException) { ByteArray(0) }
            shut()
            throw HttpDataSource.InvalidResponseCodeException(r.code, r.message, if (r.code == 416) DataSourceException(PlaybackException.ERROR_CODE_IO_READ_POSITION_OUT_OF_RANGE) else null, h, dataSpec, said)
        }
        val b = r.body!!; body = b.byteStream()
        // a server that doesn't know ranges sends the whole song: read up to the place that was asked for
        val skip = if (r.code == 200) dataSpec.position else 0L
        left = SharedLineMath.toRead(dataSpec.length, b.contentLength(), skip)
        opened = true; transferStarted(dataSpec)
        try { skipTo(skip, dataSpec) } catch (e: IOException) {
            opened = false; transferEnded(); shut()
            throw e as? HttpDataSource.HttpDataSourceException ?: HttpDataSource.HttpDataSourceException.createForIOException(e, dataSpec, HttpDataSource.HttpDataSourceException.TYPE_OPEN)
        }
        return left
    }

    private fun request(d: DataSpec): Request {
        val b = Request.Builder().url(d.uri.toString().toHttpUrlOrNull() ?: throw java.net.MalformedURLException(d.uri.scheme ?: "no address"))
        for ((k, v) in headers.snapshot + d.httpRequestHeaders) b.header(k, v)
        HttpUtil.buildRangeRequestHeader(d.position, d.length)?.let { b.header("Range", it) }
        if (!d.isFlagSet(DataSpec.FLAG_ALLOW_GZIP)) b.header("Accept-Encoding", "identity")
        return b.get().build()
    }

    /** Asked on OkHttp's own thread: the player interrupts its loading thread when a song is skipped, and a thread interrupted while writing would spoil the connection all share. */
    private fun answer(call: Call): Response {
        val f = CompletableFuture<Response>()
        call.enqueue(object : Callback {
            override fun onFailure(call: Call, e: IOException) { f.completeExceptionally(e) }
            // (nobody waits any more: the answer is closed, or its connection would never be free again)
            override fun onResponse(call: Call, response: Response) { if (!f.complete(response)) response.close() }
        })
        try { return f.get() }
        catch (e: InterruptedException) { if (!f.cancel(true)) try { f.getNow(null)?.close() } catch (_: Exception) { }; call.cancel(); throw InterruptedIOException() }
        catch (e: ExecutionException) { throw e.cause as? IOException ?: IOException(e.cause) }
    }

    private fun skipTo(bytes: Long, d: DataSpec) {
        var n = bytes; val junk = ByteArray(8192)
        while (n > 0) {
            val r = body!!.read(junk, 0, minOf(n, junk.size.toLong()).toInt())
            if (Thread.currentThread().isInterrupted) throw InterruptedIOException()
            if (r == -1) throw HttpDataSource.HttpDataSourceException(d, PlaybackException.ERROR_CODE_IO_READ_POSITION_OUT_OF_RANGE, HttpDataSource.HttpDataSourceException.TYPE_OPEN)
            n -= r; bytesTransferred(r)
        }
    }

    override fun read(buffer: ByteArray, offset: Int, length: Int): Int {
        if (length == 0) return 0
        if (left == 0L) return C.RESULT_END_OF_INPUT
        val want = if (left == C.LENGTH_UNSET.toLong()) length else minOf(left, length.toLong()).toInt()
        val n = try { (body ?: return C.RESULT_END_OF_INPUT).read(buffer, offset, want) }
            catch (e: IOException) { throw HttpDataSource.HttpDataSourceException.createForIOException(e, spec!!, HttpDataSource.HttpDataSourceException.TYPE_READ) }
        if (n == -1) return C.RESULT_END_OF_INPUT
        if (left != C.LENGTH_UNSET.toLong()) left -= n
        bytesTransferred(n)
        return n
    }

    override fun close() { val was = opened; opened = false; shut(); if (was) transferEnded() }
    private fun shut() { try { body?.close() } catch (_: Exception) { }; try { response?.close() } catch (_: Exception) { }; body = null; response = null }
}

/** Pure, unit-tested. */
object SharedLineMath {
    /** The bytes to read: what was asked for ([asked]), else what the answer holds past [skip], else unknown (-1: a conversion is sent without its size). */
    fun toRead(asked: Long, answer: Long, skip: Long): Long = when { asked >= 0 -> asked; answer >= 0 -> (answer - skip).coerceAtLeast(0); else -> -1 }
}
