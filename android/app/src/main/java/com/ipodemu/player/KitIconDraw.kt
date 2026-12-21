package com.ipodemu.player

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Fill
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.vector.PathParser

/**
 * The phone's glyphs drawn from the one icon set (design/icons.json → KitIcons.kt): the same drawings as the web and the picture-in-picture
 * player (owner, 30 Nov: the shuffle was drawn three different ways). A glyph the web has no icon for keeps its own drawing ([PHONE_ONLY]).
 */
object KitIconDraw {
    /** Which shared icon each glyph is. */
    val name: Map<Glyph, String> = mapOf(
        Glyph.PLAY to "play", Glyph.PAUSE to "pause", Glyph.NEXT to "next", Glyph.PREV to "prev", Glyph.SHUFFLE to "shuffle",
        Glyph.REPEAT to "repeat", Glyph.REPEAT_ONE to "repeat-one", Glyph.HEART to "heart", Glyph.HEART_FILLED to "heart-fill",
        Glyph.SEARCH to "search", Glyph.QUEUE to "queue", Glyph.CHEVRON to "chevron-right", Glyph.BACK to "chevron-left", Glyph.MORE to "more",
        Glyph.CLOSE to "x", Glyph.NOTE to "note", Glyph.GEAR to "settings", Glyph.VOLUME to "volume-2", Glyph.CHECK to "check", Glyph.PLUS to "plus",
        Glyph.ALBUM to "albums", Glyph.ARTIST to "artists", Glyph.MIC to "mic", Glyph.LIST to "playlists", Glyph.STAR to "star", Glyph.DOWN to "chevron-down",
        Glyph.LYRICS to "lyrics", Glyph.DEVICES to "devices", Glyph.JAM to "jam", Glyph.INFO to "info", Glyph.CASSETTE to "retro", Glyph.DJ to "dj",
        Glyph.SHARE to "share", Glyph.CAR to "car", Glyph.EQ to "eq", Glyph.MOON to "moon", Glyph.SHIELD to "shield", Glyph.LOGOUT to "logout",
        Glyph.PENCIL to "pencil", Glyph.DOWNLOAD to "download", Glyph.HEADPHONES to "headphones", Glyph.IMPORT to "import",
        Glyph.WAVE to "wave", Glyph.REFRESH to "refresh", Glyph.RADIO to "radio", Glyph.HOME to "home",
        // kept on this phone: a phone with the arrow going into it, never the tray arrow of Download (item 37, owner: two names, two icons)
        Glyph.DOWNLOADED to "save-offline",
    )

    /** Glyphs only the phone has (the web has no such icon): the server marks, the iPod, and the clock. */
    val PHONE_ONLY = setOf(Glyph.CLOCK, Glyph.IPOD, Glyph.JELLYFIN, Glyph.PLEX, Glyph.NAS,
        // the signal chip (3n6): only the phone has a weak or no signal to show; the web streams in the browser
        Glyph.SIGNAL_WEAK, Glyph.SIGNAL_OFF)

    private val parsed = HashMap<String, List<Path>>()
    private fun paths(icon: String): List<Path>? =
        parsed[icon] ?: KitIcons.all[icon]?.paths?.map { PathParser().parsePathString(it).toPath() }?.also { parsed[icon] = it }

    /** Draws [g] from the shared set, in a square centred in the draw area; false when [g] has no shared icon. */
    fun draw(scope: DrawScope, g: Glyph, c: Color): Boolean {
        val icon = name[g] ?: return false
        val ps = paths(icon) ?: return false
        val solid = KitIcons.all[icon]!!.solid
        with(scope) {
            val s = minOf(size.width, size.height)
            translate((size.width - s) / 2, (size.height - s) / 2) {
                scale(s / 24f, s / 24f, pivot = androidx.compose.ui.geometry.Offset.Zero) {
                    val style = if (solid) Fill else Stroke(KitIcons.WEIGHT, cap = StrokeCap.Round, join = StrokeJoin.Round)
                    for (p in ps) drawPath(p, c, style = style)
                }
            }
        }
        return true
    }
}
