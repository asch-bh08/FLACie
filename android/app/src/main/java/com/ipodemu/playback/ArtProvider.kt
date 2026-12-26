package com.ipodemu.playback

import android.content.ContentProvider
import android.content.ContentValues
import android.database.Cursor
import android.net.Uri
import android.os.ParcelFileDescriptor
import com.ipodemu.App
import java.io.FileNotFoundException

/**
 * Covers for other apps (Android Auto, a head unit, the system media card): they cannot read this app's private files, so a cover is handed out as
 * content://com.ipodemu.art/<cover key>, read-only, one file per key, nothing else. A cover that is not on the phone yet is fetched while the car waits
 * (CoverWait): the car asks only once, and kept a blank square when told it was not there.
 */
class ArtProvider : ContentProvider() {
    override fun onCreate(): Boolean = true

    override fun openFile(uri: Uri, mode: String): ParcelFileDescriptor {
        if (mode != "r") throw FileNotFoundException("read only")
        val key = uri.lastPathSegment ?: throw FileNotFoundException()
        val ctx = context ?: throw FileNotFoundException()
        // a station's logo or the song on air's picture from the web (owner, 13 Dec, queue 1d0: covers on every item, stations too)
        // (a logo that can't be had or drawn is the radio mark, as a station with no logo has: seen on the car emulator, it was the FLACie logo)
        CarArt.urlOf(key)?.let { url -> return ParcelFileDescriptor.open(webFile(ctx, url) ?: CoverWait.place { fetchWeb(ctx, url) } ?: radioMark(ctx), ParcelFileDescriptor.MODE_READ_ONLY) }
        if (key.length > 400 || key.contains('/') || key.contains('\\') || key.contains("..")) throw FileNotFoundException()
        val art = App.of(ctx).art
        val file = CoverWait.file({ art.bestFile(key) }, { art.load(key, priority = com.ipodemu.library.Priority.VISIBLE) }, 5_000, online = App.of(ctx).player.online()) ?: placeholder(ctx).also { CarArt.missed(key) }
        return ParcelFileDescriptor.open(file, ParcelFileDescriptor.MODE_READ_ONLY)
    }

    /** The FLACie logo, for an album or artist the server has no picture of: the car otherwise draws an empty square in the grid. Made once, kept in the cache. */
    private fun placeholder(ctx: android.content.Context): java.io.File {
        val f = java.io.File(ctx.cacheDir, "car-placeholder.png")
        if (f.length() > 0) return f
        synchronized(ArtProvider::class.java) {
            if (f.length() > 0) return f
            val b = android.graphics.BitmapFactory.decodeResource(ctx.resources, com.ipodemu.R.mipmap.ic_launcher_art) ?: throw FileNotFoundException()
            val tmp = java.io.File(ctx.cacheDir, "car-placeholder.tmp")
            tmp.outputStream().use { b.compress(android.graphics.Bitmap.CompressFormat.PNG, 100, it) }
            tmp.renameTo(f)
        }
        return f
    }

    /**
     * A web picture as a PNG the car can draw (a station's logo is often an icon file it can't), kept in the cache by its address. Only an address FLACie handed
     * out ([CarArt]) is fetched; null when it can't be had, so the car gets the FLACie logo instead of an empty square.
     */
    private fun webFile(ctx: android.content.Context, url: String): java.io.File? = webPlace(ctx, url).takeIf { it.length() > 0 }
    private fun webPlace(ctx: android.content.Context, url: String) =
        java.io.File(java.io.File(ctx.cacheDir, "car-web"), java.security.MessageDigest.getInstance("SHA-1").digest(url.toByteArray()).joinToString("") { "%02x".format(it) } + ".png")
    private fun fetchWeb(ctx: android.content.Context, url: String): java.io.File? {
        val f = webPlace(ctx, url); val dir = f.parentFile!!
        if (!CarArt.allowed(url) || !App.of(ctx).player.online()) return null
        return try {
            val c = java.net.URL(url).openConnection() as java.net.HttpURLConnection
            c.connectTimeout = 4_000; c.readTimeout = 6_000; c.setRequestProperty("User-Agent", "FLACie/1.0")
            val bytes = try { c.inputStream.use { input ->
                // at most 3 MB (a logo is a few KB): a wrong address can't fill the phone's memory
                val out = java.io.ByteArrayOutputStream(); val buf = ByteArray(16 * 1024)
                while (out.size() < 3 * 1024 * 1024) { val n = input.read(buf); if (n < 0) break; out.write(buf, 0, n) }
                out.toByteArray()
            } } finally { c.disconnect() }
            val b = android.graphics.BitmapFactory.decodeByteArray(bytes, 0, bytes.size) ?: return null
            // a tiny favicon is drawn up to a car tile's size, so it isn't a smudge in the corner
            val side = 320
            val square = android.graphics.Bitmap.createBitmap(side, side, android.graphics.Bitmap.Config.ARGB_8888)
            val canvas = android.graphics.Canvas(square)
            val scale = minOf(side.toFloat() / b.width, side.toFloat() / b.height)
            val w = b.width * scale; val h = b.height * scale
            canvas.drawBitmap(b, null, android.graphics.RectF((side - w) / 2, (side - h) / 2, (side + w) / 2, (side + h) / 2), android.graphics.Paint(android.graphics.Paint.FILTER_BITMAP_FLAG))
            dir.mkdirs()
            val tmp = java.io.File(dir, f.name + ".tmp")
            tmp.outputStream().use { square.compress(android.graphics.Bitmap.CompressFormat.PNG, 100, it) }
            if (!tmp.renameTo(f)) { tmp.delete(); return null }
            f
        } catch (_: Exception) { null }
    }

    /** The radio mark in light grey on near-black, a car tile's size. Made once, kept in the cache. */
    private fun radioMark(ctx: android.content.Context): java.io.File {
        val f = java.io.File(ctx.cacheDir, "car-radio-mark.png")
        if (f.length() > 0) return f
        synchronized(ArtProvider::class.java) {
            if (f.length() > 0) return f
            val d = androidx.core.content.ContextCompat.getDrawable(ctx, com.ipodemu.R.drawable.ic_car_radio) ?: return placeholder(ctx)
            val side = 320
            val b = android.graphics.Bitmap.createBitmap(side, side, android.graphics.Bitmap.Config.ARGB_8888)
            val c = android.graphics.Canvas(b)
            c.drawColor(0xFF202124.toInt())
            d.setTint(0xFFB0B0B0.toInt()); d.setBounds(side / 4, side / 4, side * 3 / 4, side * 3 / 4); d.draw(c)
            val tmp = java.io.File(ctx.cacheDir, "car-radio-mark.tmp")
            tmp.outputStream().use { b.compress(android.graphics.Bitmap.CompressFormat.PNG, 100, it) }
            tmp.renameTo(f)
        }
        return f
    }

    override fun getType(uri: Uri): String = "image/*"
    override fun query(uri: Uri, projection: Array<out String>?, selection: String?, selectionArgs: Array<out String>?, sortOrder: String?): Cursor? = null
    override fun insert(uri: Uri, values: ContentValues?): Uri? = null
    override fun delete(uri: Uri, selection: String?, selectionArgs: Array<out String>?): Int = 0
    override fun update(uri: Uri, values: ContentValues?, selection: String?, selectionArgs: Array<out String>?): Int = 0

    companion object {
        // under the app's id (the manifest says ${applicationId}.art): two installed apps can't share one address
        val AUTHORITY = com.ipodemu.BuildConfig.APPLICATION_ID + ".art"
        /** The address of a cover for other apps, or null when there is no key. */
        fun uri(key: String?): Uri? = key?.takeIf { it.isNotEmpty() }?.let { Uri.parse("content://$AUTHORITY/" + Uri.encode(it)) }
    }
}
