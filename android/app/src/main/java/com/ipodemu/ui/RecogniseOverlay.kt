package com.ipodemu.ui

import android.animation.ValueAnimator
import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.PixelFormat
import android.graphics.RectF
import android.graphics.Shader
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.provider.Settings
import android.text.TextUtils
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.ViewConfiguration
import android.view.WindowManager
import android.view.animation.OvershootInterpolator
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import kotlin.math.abs

/**
 * "What's this song?" over the app you're in (owner, 7 Dec, over TikTok: "…"; mockup approved the same evening). While it listens the screen's edges breathe in FLACie's amber and a pill at the bottom says so, with Stop;
 * the moment it's sure the pill grows into the song's card (its cover, Carry on, From the start, Open), the glow takes the cover's colour, and it
 * fades after 10 s or swipes away. Not found: says so for a moment, with Search when there's a name. Only the pill and card take touches: the glow is
 * a window touches pass through (Android lets them through an overlay drawn at 80% or less), so TikTok scrolls, pauses and skips underneath as usual.
 * Plain views, not Compose: a service has no lifecycle for Compose to hang on. Needs "Display over other apps"; without it the notification alone
 * says the answer, as before.
 */
class RecogniseOverlay(private val ctx: Context, private val onStop: () -> Unit) {
    private val wm = ctx.getSystemService(WindowManager::class.java)
    private val dp = ctx.resources.displayMetrics.density
    private fun Int.dp() = (this * dp).toInt()
    private val amber = Color.rgb(0xE9, 0xA1, 0x5B)
    private val ink = Color.rgb(0xF4, 0xEF, 0xE6)

    private var glow: Glow? = null
    private var pill: Swipe? = null
    private var bars: Bars? = null
    private var sub: TextView? = null
    private var closeAt = 0L
    private var answered = false
    /** Called once when everything has gone (faded, swiped, ✕, or [close]). */
    var onGone: () -> Unit = {}
    val showing get() = pill != null

    companion object {
        fun allowed(ctx: Context) = Settings.canDrawOverlays(ctx)
    }

    private fun params(w: Int, h: Int, touchable: Boolean) = WindowManager.LayoutParams(w, h, WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
        WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL or WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN or
            (if (touchable) 0 else WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE or WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS),
        PixelFormat.TRANSLUCENT).apply {
        if (Build.VERSION.SDK_INT >= 28) layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
    }

    /** The glow and the listening pill. */
    fun listening() {
        if (!allowed(ctx) || pill != null) return
        try {
            val g = Glow(ctx, amber)
            // touches go through an untrusted overlay only when it is drawn at 80% or less (Android 12+)
            wm.addView(g, params(WindowManager.LayoutParams.MATCH_PARENT, WindowManager.LayoutParams.MATCH_PARENT, false).apply { alpha = 0.8f })
            glow = g; g.breathe(true)
            // swiped away while it listens: the listening stops too, not just its pill (review, 8 Dec); once answered it only goes
            val p = Swipe(ctx) { if (answered) close() else onStop() }
            p.addView(row(listeningRow()))
            wm.addView(p, params(ctx.resources.displayMetrics.widthPixels - 24.dp(), WindowManager.LayoutParams.WRAP_CONTENT, true).apply {
                gravity = Gravity.BOTTOM or Gravity.CENTER_HORIZONTAL; y = 76.dp()
            })
            pill = p
            p.translationY = 160f * dp; p.alpha = 0f
            p.animate().translationY(0f).alpha(1f).setDuration(420).setInterpolator(OvershootInterpolator(1.1f)).start()
        } catch (e: Exception) { android.util.Log.w("FLACie", "recognise overlay: ${e.message}"); close() }
    }

    /** The time so far and the mic's level (0-1), each ~100 ms. */
    fun tick(text: String, level: Float) { sub?.text = text; bars?.level = level }

    /** It's sure: the pill becomes the song's card; [cover] tints the glow. Fades after 10 s. */
    fun found(title: String, artist: String, heard: String, carryOn: String, cover: Bitmap?, onCarry: () -> Unit, onStart: () -> Unit, onOpen: () -> Unit) {
        val p = pill ?: return
        answered = true
        val card = LinearLayout(ctx).apply { orientation = LinearLayout.VERTICAL }
        val top = LinearLayout(ctx).apply { orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER_VERTICAL }
        val art = ImageView(ctx).apply {
            scaleType = ImageView.ScaleType.CENTER_CROP; clipToOutline = true
            background = GradientDrawable().apply { cornerRadius = 14f * dp; setColor(Color.rgb(0x3a, 0x33, 0x2c)) }
            cover?.let { setImageBitmap(it) }
        }
        top.addView(art, LinearLayout.LayoutParams(64.dp(), 64.dp()))
        top.addView(texts(title, "$artist · from your library · heard at $heard", 19f), LinearLayout.LayoutParams(0, -2, 1f).apply { marginStart = 12.dp(); marginEnd = 8.dp() })
        top.addView(button("✕", false) { close() }.apply { contentDescription = "Close" }, LinearLayout.LayoutParams(-2, -2))
        card.addView(top)
        val acts = LinearLayout(ctx).apply { orientation = LinearLayout.HORIZONTAL }
        acts.addView(button("▶ $carryOn", true) { onCarry(); close() }, LinearLayout.LayoutParams(0, -2, 1.4f))
        acts.addView(button("From the start", false) { onStart(); close() }, LinearLayout.LayoutParams(0, -2, 1f).apply { marginStart = 6.dp() })
        acts.addView(button("Open", false) { onOpen(); close() }, LinearLayout.LayoutParams(0, -2, 0.8f).apply { marginStart = 6.dp() })
        card.addView(acts, LinearLayout.LayoutParams(-1, -2).apply { topMargin = 10.dp() })
        val timer = Timer(ctx, amber)
        card.addView(timer, LinearLayout.LayoutParams(-1, 3.dp()).apply { topMargin = 10.dp() })
        swap(p, row(card))
        glow?.let { g -> g.breathe(false); g.tint(cover?.let(::average) ?: amber) }
        fadeIn(10_000L, timer)
    }

    /** Not one of the library's: "Not in your library", or the song Shazam named with Search for it; gone in a few seconds (10 with a name). */
    fun missing(title: String, text: String, search: (() -> Unit)?) {
        val p = pill ?: return
        answered = true
        val r = LinearLayout(ctx).apply { orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER_VERTICAL }
        r.addView(logo(), LinearLayout.LayoutParams(36.dp(), 36.dp()))
        r.addView(texts(title, text, 18f), LinearLayout.LayoutParams(0, -2, 1f).apply { marginStart = 10.dp(); marginEnd = 8.dp() })
        if (search != null) r.addView(button("Find it", true) { search(); close() })
        swap(p, row(r))
        glow?.breathe(false)
        fadeIn(if (search != null) 10_000L else 2_500L, null)
    }

    /** Everything away (faded, swiped, a button, or the listening stopped with nothing to say). */
    fun close() {
        val p = pill; val g = glow
        pill = null; glow = null; bars = null; sub = null
        if (p == null && g == null) return
        fun remove(v: View?) { try { if (v?.isAttachedToWindow == true) wm.removeView(v) } catch (_: Exception) { } }
        g?.animate()?.alpha(0f)?.setDuration(300)?.withEndAction { remove(g) }?.start()
        p?.animate()?.alpha(0f)?.translationY(p.translationY + 40f * dp)?.setDuration(250)?.withEndAction { remove(p) }?.start()
        if (p == null) remove(g)
        onGone()
    }

    private fun fadeIn(ms: Long, timer: Timer?) {
        closeAt = System.currentTimeMillis() + ms
        timer?.run(ms)
        val p = pill ?: return
        // a touch on the card starts the time again
        p.onTouched = { closeAt = System.currentTimeMillis() + ms; timer?.run(ms) }
        fun check() { val q = pill ?: return; if (System.currentTimeMillis() >= closeAt) close() else q.postDelayed(::check, 250) }
        p.postDelayed(::check, 250)
    }

    private fun swap(p: Swipe, content: View) {
        p.animate().cancel()
        p.removeAllViews(); p.addView(content)
        content.alpha = 0f; content.scaleX = 0.96f; content.scaleY = 0.96f
        content.animate().alpha(1f).scaleX(1f).scaleY(1f).setDuration(320).setInterpolator(OvershootInterpolator(1.3f)).start()
        bars = null; sub = null
    }

    private fun listeningRow(): View {
        val r = LinearLayout(ctx).apply { orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER_VERTICAL }
        r.addView(logo(), LinearLayout.LayoutParams(36.dp(), 36.dp()))
        val t = texts("Listening…", "FLACie · stops as soon as it's sure", 19f)
        sub = t.getChildAt(1) as TextView
        r.addView(t, LinearLayout.LayoutParams(0, -2, 1f).apply { marginStart = 10.dp(); marginEnd = 8.dp() })
        val b = Bars(ctx, amber); bars = b
        r.addView(b, LinearLayout.LayoutParams(30.dp(), 24.dp()).apply { marginEnd = 8.dp() })
        r.addView(button("Stop", false) { android.util.Log.i("FLACie", "recognise overlay: Stop pressed"); onStop() })
        return r
    }

    /** The pill's dark, amber-ringed body round [content]. */
    private fun row(content: View): View = FrameLayout(ctx).apply {
        background = GradientDrawable().apply { cornerRadius = 30f * dp; setColor(Color.rgb(0x14, 0x12, 0x10)); setStroke((1.5f * dp).toInt(), amber) }
        elevation = 14f * dp
        setPadding(12.dp(), 10.dp(), 12.dp(), 10.dp())
        addView(content)
    }

    /** FLACie's own faces, as everywhere in the app (3v0). */
    private fun face(id: Int, old: Typeface): Typeface = try { androidx.core.content.res.ResourcesCompat.getFont(ctx, id) ?: old } catch (_: Exception) { old }

    private fun logo() = TextView(ctx).apply {
        text = "F"; gravity = Gravity.CENTER; setTextColor(Color.WHITE); textSize = 16f; typeface = face(com.ipodemu.R.font.instrument_serif_regular, Typeface.SERIF)
        background = GradientDrawable(GradientDrawable.Orientation.TL_BR, intArrayOf(Color.rgb(0xFF, 0x5C, 0x7A), Color.rgb(0x6C, 0x4C, 0xFF))).apply { cornerRadius = 11f * dp }
        importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
    }

    /** A title in FLACie's italic serif over a smaller line; both roll when too long, never cut with "…" (owner, 7 Dec). */
    private fun texts(title: String, line: String, size: Float) = LinearLayout(ctx).apply {
        orientation = LinearLayout.VERTICAL
        addView(rolling(title, size, face(com.ipodemu.R.font.instrument_serif_italic, Typeface.create(Typeface.SERIF, Typeface.ITALIC)), ink))
        addView(rolling(line, 12f, face(com.ipodemu.R.font.archivo_variable, Typeface.DEFAULT), Color.argb(0xC0, 0xF4, 0xEF, 0xE6)))
    }

    private fun rolling(s: String, size: Float, face: Typeface, color: Int) = TextView(ctx).apply {
        text = s; textSize = size; typeface = face; setTextColor(color)
        isSingleLine = true; ellipsize = TextUtils.TruncateAt.MARQUEE; marqueeRepeatLimit = -1; isSelected = true; setHorizontallyScrolling(true)
    }

    private fun button(label: String, main: Boolean, click: () -> Unit) = TextView(ctx).apply {
        text = label; gravity = Gravity.CENTER; textSize = 13f; typeface = Typeface.create(face(com.ipodemu.R.font.archivo_variable, Typeface.DEFAULT), 700, false)
        setTextColor(if (main) Color.rgb(0x1A, 0x12, 0x0C) else ink)
        // shrinks a little before it would cut a word, and may take two lines
        maxLines = 2
        if (Build.VERSION.SDK_INT >= 26) setAutoSizeTextTypeUniformWithConfiguration(10, 13, 1, android.util.TypedValue.COMPLEX_UNIT_SP)
        background = GradientDrawable().apply { cornerRadius = 14f * dp; setColor(if (main) amber else Color.argb(0x1C, 0xFF, 0xFF, 0xFF)) }
        setPadding(12.dp(), 10.dp(), 12.dp(), 10.dp())
        minHeight = 44.dp(); minWidth = 44.dp()
        isClickable = true; isFocusable = true
        setOnClickListener { click() }
    }

    /** A cover's colour, for the glow: the picture shrunk to one pixel, lifted if it's very dark. */
    private fun average(b: Bitmap): Int = try {
        val c = Bitmap.createScaledBitmap(b, 1, 1, true).getPixel(0, 0)
        val hsv = FloatArray(3); Color.colorToHSV(c, hsv); hsv[1] = maxOf(hsv[1], 0.45f); hsv[2] = maxOf(hsv[2], 0.75f); Color.HSVToColor(hsv)
    } catch (_: Exception) { amber }

    /** The edges of the screen glowing, breathing while it listens. */
    private class Glow(ctx: Context, private var color: Int) : View(ctx) {
        private val paint = Paint(Paint.ANTI_ALIAS_FLAG)
        private val d = ctx.resources.displayMetrics.density
        private var anim: ValueAnimator? = null
        fun tint(c: Int) { color = c; invalidate() }
        fun breathe(on: Boolean) {
            anim?.cancel(); alpha = 1f
            if (on) anim = ValueAnimator.ofFloat(1f, 0.55f).apply {
                duration = 1100; repeatMode = ValueAnimator.REVERSE; repeatCount = ValueAnimator.INFINITE
                addUpdateListener { alpha = it.animatedValue as Float }; start()
            }
        }
        override fun onDetachedFromWindow() { anim?.cancel(); super.onDetachedFromWindow() }
        override fun onDraw(c: Canvas) {
            val w = width.toFloat(); val h = height.toFloat(); val e = 46f * d
            val strong = Color.argb(190, Color.red(color), Color.green(color), Color.blue(color)); val none = Color.argb(0, Color.red(color), Color.green(color), Color.blue(color))
            fun edge(x0: Float, y0: Float, x1: Float, y1: Float, r: RectF) { paint.shader = LinearGradient(x0, y0, x1, y1, strong, none, Shader.TileMode.CLAMP); c.drawRect(r, paint) }
            edge(0f, 0f, 0f, e, RectF(0f, 0f, w, e))
            edge(0f, h, 0f, h - e, RectF(0f, h - e, w, h))
            edge(0f, 0f, e, 0f, RectF(0f, 0f, e, h))
            edge(w, 0f, w - e, 0f, RectF(w - e, 0f, w, h))
        }
    }

    /** Five bars moving with what the mic hears. */
    private class Bars(ctx: Context, color: Int) : View(ctx) {
        var level = 0f
        private val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply { this.color = color }
        private val start = System.nanoTime()
        init { importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_NO }
        override fun onDraw(c: Canvas) {
            val t = (System.nanoTime() - start) / 1e9f
            val bw = width / 9f
            for (i in 0 until 5) {
                val wave = 0.5f + 0.5f * kotlin.math.sin(t * 6f + i * 1.3f)
                val hgt = height * (0.2f + 0.8f * (0.35f * wave + 0.65f * level.coerceIn(0f, 1f) * (0.6f + 0.4f * wave)))
                val x = i * 2 * bw; val y = (height - hgt) / 2
                c.drawRoundRect(x, y, x + bw, y + hgt, bw / 2, bw / 2, paint)
            }
            postInvalidateOnAnimation()
        }
    }

    /** The card's 10 s running out. */
    private class Timer(ctx: Context, private val color: Int) : View(ctx) {
        private val paint = Paint(Paint.ANTI_ALIAS_FLAG)
        private var from = 0L; private var ms = 1L
        fun run(ms: Long) { from = System.currentTimeMillis(); this.ms = ms; invalidate() }
        override fun onDraw(c: Canvas) {
            val left = (1f - (System.currentTimeMillis() - from) / ms.toFloat()).coerceIn(0f, 1f)
            paint.color = Color.argb(0x22, 0xFF, 0xFF, 0xFF); c.drawRoundRect(0f, 0f, width.toFloat(), height.toFloat(), height / 2f, height / 2f, paint)
            paint.color = color; c.drawRoundRect(0f, 0f, width * left, height.toFloat(), height / 2f, height / 2f, paint)
            if (left > 0f) postInvalidateOnAnimation()
        }
    }

    /** The pill: a sideways swipe takes it away (it follows the finger, goes past a third or with a flick), as the mini bar does. */
    private class Swipe(ctx: Context, private val gone: () -> Unit) : FrameLayout(ctx) {
        var onTouched: () -> Unit = {}
        private val slop = ViewConfiguration.get(ctx).scaledTouchSlop
        private var downX = 0f; private var downY = 0f; private var dragging = false; private var lastX = 0f; private var lastT = 0L; private var speed = 0f
        override fun onInterceptTouchEvent(e: MotionEvent): Boolean {
            when (e.actionMasked) {
                MotionEvent.ACTION_DOWN -> { android.util.Log.i("FLACie", "recognise overlay: pill touched at ${e.x.toInt()},${e.y.toInt()}"); downX = e.rawX; downY = e.rawY; lastX = e.rawX; lastT = e.eventTime; dragging = false; onTouched() }
                MotionEvent.ACTION_MOVE -> if (abs(e.rawX - downX) > slop && abs(e.rawX - downX) > abs(e.rawY - downY)) { dragging = true; return true }
            }
            return false
        }
        @android.annotation.SuppressLint("ClickableViewAccessibility")
        override fun onTouchEvent(e: MotionEvent): Boolean {
            when (e.actionMasked) {
                MotionEvent.ACTION_DOWN -> { downX = e.rawX; lastX = e.rawX; lastT = e.eventTime; onTouched(); return true }
                MotionEvent.ACTION_MOVE -> {
                    val dt = (e.eventTime - lastT).coerceAtLeast(1); speed = (e.rawX - lastX) / dt; lastX = e.rawX; lastT = e.eventTime
                    translationX = e.rawX - downX; alpha = 1f - (abs(translationX) / width).coerceIn(0f, 0.8f)
                }
                MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
                    val far = abs(translationX) > width / 3f || abs(speed) > 1.2f
                    if (far) animate().translationX(if (translationX + speed >= 0) width.toFloat() * 1.2f else -width * 1.2f).alpha(0f).setDuration(180).withEndAction { gone() }.start()
                    else animate().translationX(0f).alpha(1f).setDuration(200).start()
                    dragging = false
                }
            }
            return true
        }
    }
}
