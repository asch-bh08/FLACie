package com.ipodemu.ui.widget

import android.content.Context
import android.content.res.ColorStateList
import android.graphics.Bitmap
import android.graphics.BitmapShader
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.RadialGradient
import android.graphics.RectF
import android.graphics.Shader
import android.graphics.Typeface
import android.os.Build
import android.text.SpannableString
import android.text.Spanned
import android.text.style.ForegroundColorSpan
import android.text.style.StyleSpan
import android.util.TypedValue
import android.view.View
import android.widget.RemoteViews
import com.ipodemu.App
import com.ipodemu.R
import com.ipodemu.player.SleeveColours
import com.ipodemu.player.SleeveText
import com.ipodemu.ui.AppShortcuts
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeoutOrNull

/** Turns the widget's rules (WidgetModel.kt) and the player's state into RemoteViews; also draws the customise screen's live preview. */
internal object WidgetRender {
    // RemoteViews carry their pictures through the launcher's process, with a limit on the total: the cover is kept to this many pixels a side
    // (sharp at the biggest place it is drawn, 96 dp, on most phones), Up next's to this
    private const val COVER_PX = 288
    private const val THUMB_PX = 84
    private const val BIGGEST_COVER_DP = 96

    private fun layoutRes(l: WidgetLayout) = when (l) {
        WidgetLayout.W1 -> R.layout.widget_w1
        WidgetLayout.W2 -> R.layout.widget_w2
        WidgetLayout.W3 -> R.layout.widget_w3
        else -> R.layout.widget_big
    }

    /** Reads the cover (fetched if it isn't on the phone yet, up to a few seconds) and Up next's covers (only those already on the phone). */
    fun loadArt(app: App, now: WidgetNow): WidgetArt {
        val raw = now.artKey?.let { k ->
            app.art.decodeDisk(k, thumb = false) ?: try { runBlocking { withTimeoutOrNull(6_000) { app.art.load(k) } } } catch (_: Exception) { null }
        }
        // the same colours as Now Playing's (rememberCoverColours): the cover shrunk to 24 x 24, then SleeveColours' rules
        val colours = raw?.let { b ->
            try {
                val small = Bitmap.createScaledBitmap(b, 24, 24, true)
                val px = IntArray(24 * 24); small.getPixels(px, 0, 24, 0, 0, 24, 24)
                if (small !== b) small.recycle()
                SleeveColours.extract(px)
            } catch (_: Exception) { null }
        }
        val density = app.resources.displayMetrics.density
        val coverPx = minOf(COVER_PX, (BIGGEST_COVER_DP * density).toInt())
        // square here: each widget rounds it to its own corners in build (WidgetLook.coverRadiusDp)
        val cover = raw?.let { rounded(it, coverPx, 0f) }
        val thumbs = HashMap<String, Bitmap>()
        for (r in now.upNext) {
            val k = r.artKey ?: continue
            if (k in thumbs) continue
            val b = try { app.art.decodeDisk(k, thumb = true) } catch (_: Exception) { null } ?: continue
            val px = minOf(THUMB_PX, (28 * density).toInt())
            thumbs[k] = rounded(b, px, 6 * density * px / (28 * density))
        }
        return WidgetArt(cover, colours, thumbs)
    }

    /** [src] cropped to a square [size] pixels a side with [radius] corners (RemoteViews can't clip a picture on Android 11). */
    private fun rounded(src: Bitmap, size: Int, radius: Float): Bitmap {
        val out = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
        val side = minOf(src.width, src.height).toFloat()
        val scale = size / side
        val m = android.graphics.Matrix().apply { setScale(scale, scale); postTranslate(-(src.width - side) / 2 * scale, -(src.height - side) / 2 * scale) }
        val p = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG).apply { shader = BitmapShader(src, Shader.TileMode.CLAMP, Shader.TileMode.CLAMP).apply { setLocalMatrix(m) } }
        Canvas(out).drawRoundRect(RectF(0f, 0f, size.toFloat(), size.toFloat()), radius, radius, p)
        return out
    }

    /** The background: [WidgetLook.bg]'s stops as a glow from the top-left corner (the mockup's radial gradient), small and stretched to fit. */
    fun background(look: WidgetLook): Bitmap {
        val n = 64
        val out = Bitmap.createBitmap(n, n, Bitmap.Config.ARGB_8888)
        val p = Paint().apply { shader = RadialGradient(0f, 0f, n * 1.45f, look.bg, floatArrayOf(0f, .55f, 1f), Shader.TileMode.CLAMP) }
        Canvas(out).drawRect(0f, 0f, n.toFloat(), n.toFloat(), p)
        return out
    }

    private fun vis(on: Boolean) = if (on) View.VISIBLE else View.GONE

    /**
     * One layout's RemoteViews. [clicks] false leaves the buttons dead (the customise screen's preview). Ids a layout doesn't have are skipped by
     * RemoteViews, so one binding serves all four layout files.
     */
    fun build(ctx: Context, layout: WidgetLayout, s: WidgetSettings, now: WidgetNow, art: WidgetArt, look: WidgetLook, bg: Bitmap, clicks: Boolean): RemoteViews {
        val p = WidgetParts.of(layout, s)
        val rv = RemoteViews(ctx.packageName, layoutRes(layout))
        val modern = Build.VERSION.SDK_INT >= 31
        rv.setImageViewBitmap(R.id.w_bg, bg)
        if (modern) rv.setViewOutlinePreferredRadius(android.R.id.background, s.radius.toFloat(), TypedValue.COMPLEX_UNIT_DIP)
        val nothing = now.title == null

        // cover
        rv.setViewVisibility(R.id.w_cover, vis(p.cover))
        if (p.cover) {
            if (art.cover != null) rv.setImageViewBitmap(R.id.w_cover, rounded(art.cover, art.cover.width, WidgetLook.coverRadiusDp(s.radius) * art.cover.width / BIGGEST_COVER_DP.toFloat())) else rv.setImageViewResource(R.id.w_cover, R.drawable.widget_cover_empty)
            rv.setContentDescription(R.id.w_cover, if (nothing) "Open FLACie" else "Open Now Playing: ${now.title} by ${now.artist}")
            if (modern) {
                rv.setViewLayoutWidth(R.id.w_cover, p.coverDp.toFloat(), TypedValue.COMPLEX_UNIT_DIP)
                rv.setViewLayoutHeight(R.id.w_cover, p.coverDp.toFloat(), TypedValue.COMPLEX_UNIT_DIP)
            }
        }

        // the song: kept in place when switched off (invisible), so the buttons stay where they were
        rv.setViewVisibility(R.id.w_text, if (p.title) View.VISIBLE else View.INVISIBLE)
        rv.setTextViewText(R.id.w_title, title(now.title ?: "Nothing playing", look.accent))
        rv.setTextViewText(R.id.w_artist, if (nothing) "Tap to open FLACie" else WidgetNow.artistLine(now.artist, now.live))
        rv.setTextColor(R.id.w_title, look.ink)
        rv.setTextColor(R.id.w_artist, look.dim)

        // buttons: play/pause in the cover's colour, the listen button cream (as the mockup), previous, next and the DJ on a faint chip
        val playRes = if (now.playing) R.drawable.ic_tile_pause else R.drawable.ic_tile_play
        button(rv, "play", p.play, look.accent, 255, playRes, look.onAccent, if (now.playing) "Pause" else "Play")
        button(rv, "prev", p.prevNext, 0xFFFFFFFF.toInt(), look.chip ushr 24, R.drawable.widget_ic_prev, look.ink, "Previous song")
        button(rv, "next", p.prevNext, 0xFFFFFFFF.toInt(), look.chip ushr 24, R.drawable.widget_ic_next, look.ink, "Next song")
        button(rv, "listen", p.listen, look.cream, 255, R.drawable.ic_tile_recognise, look.onCream, "What's this song?")
        button(rv, "dj", p.dj && !p.djInControls, 0xFFFFFFFF.toInt(), look.chip ushr 24, R.drawable.widget_ic_dj, look.ink, "Ask the DJ")
        button(rv, "dj2", p.djInControls, 0xFFFFFFFF.toInt(), look.chip ushr 24, R.drawable.widget_ic_dj, look.ink, "Ask the DJ")
        rv.setViewVisibility(R.id.w_controls, vis(p.play || p.prevNext || p.djInControls))

        // progress, as it was when the song or play state last changed
        rv.setViewVisibility(R.id.w_progress, vis(p.progress))
        if (p.progress) {
            rv.setProgressBar(R.id.w_progress, 1000, now.progress, false)
            if (modern) rv.setColorStateList(R.id.w_progress, "setProgressTintList", ColorStateList.valueOf(look.accent))
        }

        // Up next
        val rows = minOf(p.upNext, now.upNext.size)
        rv.setViewVisibility(R.id.w_upnext, vis(rows > 0))
        rv.setTextColor(R.id.w_upnext, look.dim)
        val rowIds = intArrayOf(R.id.w_uq1, R.id.w_uq2, R.id.w_uq3, R.id.w_uq4)
        val coverIds = intArrayOf(R.id.w_uq1_cover, R.id.w_uq2_cover, R.id.w_uq3_cover, R.id.w_uq4_cover)
        val textIds = intArrayOf(R.id.w_uq1_text, R.id.w_uq2_text, R.id.w_uq3_text, R.id.w_uq4_text)
        for (i in 0 until 4) {
            rv.setViewVisibility(rowIds[i], vis(i < rows))
            if (i >= rows) continue
            val r = now.upNext[i]
            rv.setViewVisibility(coverIds[i], vis(s.cover))
            val thumb = r.artKey?.let { art.thumbs[it] }
            if (thumb != null) rv.setImageViewBitmap(coverIds[i], thumb) else rv.setImageViewResource(coverIds[i], R.drawable.widget_cover_empty)
            rv.setTextViewText(textIds[i], upNextLine(r.title, r.artist, look.dim))
            rv.setTextColor(textIds[i], look.ink)
        }

        if (clicks) {
            // the cover, the song and the widget's own background open Now Playing (FLACie when nothing is queued)
            val np = if (now.hasQueue) WidgetUpdater.openApp(ctx, FlacieWidget.OPEN_NOW_PLAYING, 1) else WidgetUpdater.openApp(ctx, null, 2)
            rv.setOnClickPendingIntent(android.R.id.background, np)
            rv.setOnClickPendingIntent(R.id.w_cover, np)
            rv.setOnClickPendingIntent(R.id.w_text, np)
            // with nothing queued there is nothing to play: the button opens FLACie (as the Quick Settings tile does)
            rv.setOnClickPendingIntent(R.id.w_play, if (now.hasQueue) WidgetUpdater.player(ctx, WidgetActionReceiver.PLAY_PAUSE, 10) else WidgetUpdater.openApp(ctx, null, 2))
            rv.setOnClickPendingIntent(R.id.w_prev, WidgetUpdater.player(ctx, WidgetActionReceiver.PREV, 11))
            rv.setOnClickPendingIntent(R.id.w_next, WidgetUpdater.player(ctx, WidgetActionReceiver.NEXT, 12))
            // the same as the icon's long-press menu (AppShortcuts): the listen screen, which starts listening at once, and the DJ panel
            rv.setOnClickPendingIntent(R.id.w_listen, WidgetUpdater.openApp(ctx, AppShortcuts.RECOGNISE, 3))
            val dj = WidgetUpdater.openApp(ctx, AppShortcuts.DJ, 4)
            rv.setOnClickPendingIntent(R.id.w_dj, dj)
            rv.setOnClickPendingIntent(R.id.w_dj2, dj)
        }
        return rv
    }

    /** A button: its chip ([fill] at [alpha]) and icon ([ink]), or gone. Its name ([desc]) is what TalkBack reads. */
    private fun button(rv: RemoteViews, name: String, on: Boolean, fill: Int, alpha: Int, icon: Int, ink: Int, desc: String) {
        val (root, bg, ic) = when (name) {
            "play" -> Triple(R.id.w_play, R.id.w_play_bg, R.id.w_play_ic)
            "prev" -> Triple(R.id.w_prev, R.id.w_prev_bg, R.id.w_prev_ic)
            "next" -> Triple(R.id.w_next, R.id.w_next_bg, R.id.w_next_ic)
            "listen" -> Triple(R.id.w_listen, R.id.w_listen_bg, R.id.w_listen_ic)
            "dj" -> Triple(R.id.w_dj, R.id.w_dj_bg, R.id.w_dj_ic)
            else -> Triple(R.id.w_dj2, R.id.w_dj2_bg, R.id.w_dj2_ic)
        }
        rv.setViewVisibility(root, vis(on))
        if (!on) return
        rv.setInt(bg, "setColorFilter", fill or 0xFF000000.toInt())
        rv.setInt(bg, "setImageAlpha", alpha)
        rv.setImageViewResource(ic, icon)
        rv.setInt(ic, "setColorFilter", ink)
        rv.setContentDescription(root, desc)
    }

    /** The title as Now Playing sets it: the last word in italics, in the cover's colour (SleeveText.split). */
    private fun title(t: String, accent: Int): CharSequence {
        val (lead, last) = SleeveText.split(t)
        val s = SpannableString(lead + last)
        s.setSpan(StyleSpan(Typeface.ITALIC), lead.length, s.length, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
        s.setSpan(ForegroundColorSpan(accent), lead.length, s.length, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
        return s
    }

    private fun upNextLine(title: String, artist: String, dim: Int): CharSequence {
        if (artist.isBlank()) return title
        val s = SpannableString("$title · $artist")
        s.setSpan(ForegroundColorSpan(dim), title.length, s.length, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
        return s
    }
}
