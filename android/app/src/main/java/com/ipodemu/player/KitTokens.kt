// Made by design/gen.mjs from design/tokens.json: edit there, not here (the web's kit.css takes the same numbers).
package com.ipodemu.player

import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp

/** The play row's pieces at one size step (fixed sizes: never stretched to fill the row). */
class TransportSizes(val toggleW: Dp, val toggleH: Dp, val skipW: Dp, val skipH: Dp, val playW: Dp, val playH: Dp, val icon: Dp, val playIcon: Dp)

object KitTokens {
    val rButton = 16.dp; val rButtonSmall = 16.dp; val rSlot = 18.dp; val rCard = 22.dp; val rFormat = 5.dp; val rCover = 10.dp; val rInCard = 11.dp; val rCoverInRow = 8.dp
    val touch = 48.dp
    const val PRESS = 0.94f
    const val PRESS_ICON = 0.9f
    const val DISABLED = 0.45f
    /** The everyday moves in ms, as the web's --m-quick, --m-open and --m-page: going away or answering a press; a menu or pop-up; a page, sheet or list's rows. */
    const val MOTION_QUICK_MS = 160; const val MOTION_OPEN_MS = 240; const val MOTION_PAGE_MS = 300
    const val TIGHT_BELOW_W = 360f; const val TIGHT_BELOW_H = 640f
    val big = KitSizes(main = 56.dp, small = 44.dp, slot = 60.dp, icon = 52.dp, row = 72.dp, cover = 52.dp, coverR = 8.dp)
    val tight = KitSizes(main = 52.dp, small = 40.dp, slot = 52.dp, icon = 48.dp, row = 64.dp, cover = 44.dp, coverR = 8.dp)
    val transportBig = TransportSizes(toggleW = 48.dp, toggleH = 48.dp, skipW = 64.dp, skipH = 56.dp, playW = 88.dp, playH = 68.dp, icon = 24.dp, playIcon = 30.dp)
    val transportTight = TransportSizes(toggleW = 44.dp, toggleH = 44.dp, skipW = 56.dp, skipH = 48.dp, playW = 72.dp, playH = 56.dp, icon = 22.dp, playIcon = 26.dp)
    /** A phone on its side (shorter than 440 dp). */
    val transportShort = TransportSizes(toggleW = 44.dp, toggleH = 44.dp, skipW = 46.dp, skipH = 44.dp, playW = 56.dp, playH = 46.dp, icon = 22.dp, playIcon = 24.dp)
    const val SHORT_BELOW_H = 440f
    val rToggle = 18.dp; val rSkip = 18.dp; val rPlay = 22.dp
    const val ON_TINT = 0.22f
    val chipPadX = 16.dp; val chipGap = 8.dp; const val CHIP_TEXT = 15f; val chipIcon = 18.dp
    val rowGap = 12.dp; val rRow = 16.dp; val rowPadX = 8.dp
    /** The library mark's colour per format: Hi-Res, lossless, lossy (the web's --k-fmt-*). */
    val fmtHiRes = androidx.compose.ui.graphics.Color(0xFFFFC857); val fmtLossless = androidx.compose.ui.graphics.Color(0xFF4EE0A1); val fmtLossy = androidx.compose.ui.graphics.Color(0xFF5AA9FF)
    /** The glass under cards, slots and chips (ARGB). */
    val glassFill = androidx.compose.ui.graphics.Color(0x0FFFFFFF); val glassRim = androidx.compose.ui.graphics.Color(0x24FFFFFF)
    /** The five text styles (sp): title and section serif, body and small sans, label mono caps. */
    /** The type hierarchy (phone sizes in sp): display, title, section, item, body, meta, label, lyrics. */
    const val TYPE_DISPLAY = 34f; const val TYPE_TITLE = 30f; const val TYPE_SECTION = 24f; const val TYPE_ITEM = 15f; const val TYPE_BODY = 15f; const val TYPE_META = 13f; const val TYPE_LABEL = 11f; const val TYPE_LYRICS = 26f
    /** Spacing (dp): the page's side margin, between sections, inside a card, and the gaps 1-5. */
    val spacePage = 16.dp; val spaceSection = 28.dp; val spaceCard = 16.dp
    val gaps = listOf(4.dp, 8.dp, 12.dp, 16.dp, 24.dp)
    const val TITLE = 30f; const val SECTION = 24f; const val BODY = 15f; const val SMALL = 13f; const val LABEL = 11f; const val LABEL_TRACK = 0.12f
}
