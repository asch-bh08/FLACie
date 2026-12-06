package com.ipodemu.ui.widget

import com.ipodemu.player.DesignColour
import com.ipodemu.player.SleeveColours

/*
 * The home-screen widget's pure rules (owner, 6 Dec: "widgets", all sizes, customisable; mockups W1-W6 for the sizes, W7 for the customise
 * screen): which layout a size gets, what shows in it for the owner's switches, its colours, and how the switches are saved. Nothing here
 * touches Android, so each rule has a plain JVM test (WidgetModelTest); FlacieWidget.kt turns them into RemoteViews.
 */

/** The six default layouts of the mockups, by home-screen cells (columns x rows). */
enum class WidgetLayout(val cols: Int, val rows: Int) {
    W1(2, 1), W2(2, 2), W3(4, 1), W4(4, 2), W5(4, 3), W6(4, 4);

    val label: String get() = "$cols × $rows"
    /** The narrowest and shortest size (dp) this layout is drawn at: Android 12+ picks the biggest one that fits the widget's real size. */
    val minWidthDp: Int get() = if (cols >= 4) WidgetSizing.WIDE_DP else WidgetSizing.SMALLEST_DP
    val minHeightDp: Int get() = when (rows) { 1 -> WidgetSizing.SMALLEST_DP; 2 -> WidgetSizing.TWO_ROWS_DP; 3 -> WidgetSizing.THREE_ROWS_DP; else -> WidgetSizing.FOUR_ROWS_DP }

    companion object {
        /** The mockup's suggestion for a new widget (W4, 4 × 2: the controls and the listen button without taking half the screen). */
        val DEFAULT = W4
    }
}

object WidgetSizing {
    /**
     * Where one layout gives way to the next, in dp. The mockup's six sizes are 173 or 358 wide and 92, 196, 300 and 404 tall on a 412 dp phone;
     * each step sits where the bigger layout's parts first fit (W4's cover, progress and 48 dp controls need about 150; W5's two Up next rows about
     * 250; W6's bigger cover and four rows about 340), so a launcher with short cells shows the smaller layout whole rather than a cut-off big one.
     */
    const val SMALLEST_DP = 40
    const val WIDE_DP = 200
    const val TWO_ROWS_DP = 150
    const val THREE_ROWS_DP = 250
    const val FOUR_ROWS_DP = 340

    /** The layout for a widget [widthDp] wide and [heightDp] tall (what Android 11 reports; 12+ chooses from [WidgetLayout.minWidthDp] itself). */
    fun layoutFor(widthDp: Int, heightDp: Int): WidgetLayout {
        val wide = widthDp >= WIDE_DP
        return when {
            !wide && heightDp >= TWO_ROWS_DP -> WidgetLayout.W2
            !wide -> WidgetLayout.W1
            heightDp >= FOUR_ROWS_DP -> WidgetLayout.W6
            heightDp >= THREE_ROWS_DP -> WidgetLayout.W5
            heightDp >= TWO_ROWS_DP -> WidgetLayout.W4
            else -> WidgetLayout.W3
        }
    }
}

/** W7's colour choice: the cover's own colours, the app's (the Living Sleeve's default teal and orange), or see-through onto the wallpaper. */
enum class WidgetColour(val code: String, val label: String) {
    COVER("cover", "Cover colours"), THEME("theme", "Theme"), CLEAR("clear", "Transparent");
    companion object { fun of(code: String?) = values().firstOrNull { it.code == code } ?: COVER }
}

/** What the owner switched on in W7, per widget. Everything on, cover colours, 24 dp corners and a solid background by default (the mockup's DEF). */
data class WidgetSettings(
    val cover: Boolean = true,
    val title: Boolean = true,
    val controls: Boolean = true,
    val listen: Boolean = true,
    val upNext: Boolean = true,
    val dj: Boolean = true,
    val colour: WidgetColour = WidgetColour.COVER,
    val radius: Int = 24,
    val opacity: Int = 100,
) {
    /** One line for SharedPreferences: "v1;cover=1;title=1;...;colour=cover;radius=24;opacity=100". */
    fun encode(): String = listOf(
        "v1", "cover=${b(cover)}", "title=${b(title)}", "controls=${b(controls)}", "listen=${b(listen)}", "upnext=${b(upNext)}", "dj=${b(dj)}",
        "colour=${colour.code}", "radius=$radius", "opacity=$opacity",
    ).joinToString(";")

    companion object {
        const val MIN_RADIUS = 4; const val MAX_RADIUS = 40

        private fun b(v: Boolean) = if (v) "1" else "0"

        /** Reads [encode]'s line; anything missing or unreadable keeps its default (an older or damaged line still gives a working widget). */
        fun decode(s: String?): WidgetSettings {
            if (s.isNullOrBlank()) return WidgetSettings()
            val m = s.split(';').mapNotNull { p -> p.indexOf('=').takeIf { it > 0 }?.let { p.substring(0, it) to p.substring(it + 1) } }.toMap()
            val d = WidgetSettings()
            fun flag(k: String, def: Boolean) = when (m[k]) { "1" -> true; "0" -> false; else -> def }
            return WidgetSettings(
                cover = flag("cover", d.cover), title = flag("title", d.title), controls = flag("controls", d.controls), listen = flag("listen", d.listen),
                upNext = flag("upnext", d.upNext), dj = flag("dj", d.dj), colour = WidgetColour.of(m["colour"]),
                radius = (m["radius"]?.toIntOrNull() ?: d.radius).coerceIn(MIN_RADIUS, MAX_RADIUS),
                opacity = (m["opacity"]?.toIntOrNull() ?: d.opacity).coerceIn(0, 100),
            )
        }
    }
}

/** What one layout shows for one set of switches: the mockup's widget() rules, one place for the phone's RemoteViews and the customise preview. */
data class WidgetParts(
    val cover: Boolean, val coverDp: Int,
    val title: Boolean,
    val play: Boolean, val prevNext: Boolean, val progress: Boolean,
    val listen: Boolean, val dj: Boolean,
    /** W4 with both buttons on: the DJ sits at the end of the controls row (the top corner only has room for one 48 dp button beside a small cover). */
    val djInControls: Boolean,
    val upNext: Int,
) {
    companion object {
        fun of(layout: WidgetLayout, s: WidgetSettings): WidgetParts = when (layout) {
            // W1 2x1: the cover (or the song's name when the cover is off) and one button: play/pause, else the listen button
            WidgetLayout.W1 -> WidgetParts(s.cover, 64, s.title && !s.cover, s.controls, false, false, s.listen && !s.controls, false, false, 0)
            // W2 2x2: cover with the listen button beside it, then the name and play/pause
            WidgetLayout.W2 -> WidgetParts(s.cover, 76, s.title, s.controls, false, false, s.listen, false, false, 0)
            // W3 4x1: cover, name, previous/play/next; with the controls off the listen button takes their place
            WidgetLayout.W3 -> WidgetParts(s.cover, 64, s.title, s.controls, s.controls, false, s.listen && !s.controls, false, false, 0)
            // W4-W6: + progress, listen and the DJ; two Up next on 4x3, four and a bigger cover on 4x4
            else -> {
                val n = when (layout) { WidgetLayout.W5 -> 2; WidgetLayout.W6 -> 4; else -> 0 }
                val djLow = layout == WidgetLayout.W4 && s.listen && s.dj && s.controls
                WidgetParts(
                    s.cover, when (layout) { WidgetLayout.W4 -> 64; WidgetLayout.W5 -> 72; else -> 96 }, s.title,
                    s.controls, s.controls, s.controls, s.listen, s.dj, djLow, if (s.upNext) n else 0,
                )
            }
        }
    }
}

/**
 * The widget's colours (ARGB). [bg] are the background's gradient stops from the top-left corner, already at the chosen opacity; the cream kit
 * ink is the text on every one of them (they are all dark, or the wallpaper behind a dark scrim). [accent] fills play/pause and the progress.
 */
data class WidgetLook(
    val bg: IntArray, val accent: Int, val onAccent: Int,
    val ink: Int = INK, val dim: Int = DIM, val chip: Int = CHIP, val cream: Int = INK, val onCream: Int = ON_CREAM,
) {
    override fun equals(other: Any?) = other is WidgetLook && bg.contentEquals(other.bg) && accent == other.accent && onAccent == other.onAccent
    override fun hashCode() = bg.contentHashCode() * 31 + accent

    companion object {
        // the kit's cream ink on dark (LivingSleeve Ink / InkDim), the dark ink on cream, and the see-through chip behind the small buttons (#ffffff22)
        const val INK = 0xFFF4EFE6.toInt()
        const val DIM = 0xB8F4EFE6.toInt()
        const val ON_CREAM = 0xFF1A120C.toInt()
        const val CHIP = 0x22FFFFFF
        /** Theme: the Living Sleeve's own teal ground and orange (its default colours), the mockup's col-theme gradient. */
        val THEME_BG = intArrayOf(0xFF23545A.toInt(), 0xFF163A3F.toInt(), 0xFF0F2629.toInt())
        /** Transparent: the wallpaper under a light dark scrim, so cream text still reads (the mockup's #00000038). */
        const val CLEAR_SCRIM = 0x38000000

        fun of(colour: WidgetColour, cover: SleeveColours?, opacity: Int): WidgetLook {
            val o = opacity.coerceIn(0, 100)
            val sc = cover ?: SleeveColours.DEFAULT
            val stops = when (colour) {
                // the cover's darker field fading into its ground, as Now Playing's background does
                WidgetColour.COVER -> if (cover == null) THEME_BG else intArrayOf(cover.second, cover.ground, darker(cover.ground, .55))
                WidgetColour.THEME -> THEME_BG
                WidgetColour.CLEAR -> intArrayOf(CLEAR_SCRIM, CLEAR_SCRIM, CLEAR_SCRIM)
            }
            val accent = if (colour == WidgetColour.THEME) SleeveColours.DEFAULT.main else sc.main
            return WidgetLook(stops.map { withOpacity(it, o) }.toIntArray(), accent, DesignColour.readableOn(accent))
        }

        /** [c] with its alpha scaled by [percent] (0 = gone, 100 = as it was). */
        fun withOpacity(c: Int, percent: Int): Int {
            val a = ((c ushr 24) * percent.coerceIn(0, 100) + 50) / 100
            return (a shl 24) or (c and 0xFFFFFF)
        }

        private fun darker(c: Int, k: Double): Int {
            fun ch(s: Int) = ((c shr s and 255) * k).toInt().coerceIn(0, 255)
            return (c and 0xFF000000.toInt()) or (ch(16) shl 16) or (ch(8) shl 8) or ch(0)
        }

        /** The cover's corner: rounder with the widget's own corners, never past 14 dp (the mockup's min(14, r / 2 + 4)). */
        fun coverRadiusDp(widgetRadius: Int): Int = minOf(14, widgetRadius / 2 + 4)
    }
}
