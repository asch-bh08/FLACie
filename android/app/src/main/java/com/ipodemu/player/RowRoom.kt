package com.ipodemu.player

/**
 * How wide a list's rows really are. A song row drops its badges and moves Hi-Res under the title when there's little room; it judged that by
 * the screen, so in a side column of an unfolded Fold (a wide screen, a 290 dp column) it kept them all and drew "Song 48" one letter wide
 * (2e0, 18 Dec). A side column says its width with [LocalRowRoom]; a row with none is as wide as the screen.
 */
object RowRoom {
    /** Under this many dp the row is a phone's: badges go, Hi-Res moves under the title. */
    const val NARROW = 520
    fun width(room: Int?, screen: Int): Int = room ?: screen
    fun narrow(room: Int?, screen: Int): Boolean = width(room, screen) < NARROW
    /** A side column narrower than this lets the row's time step aside (it's in the song's menu and on Now Playing), as a narrow phone does with big text. */
    const val TIME_ROOM = 340
    fun keepsTime(room: Int?): Boolean = room == null || room >= TIME_ROOM
}

/** The width (dp) of the column a list is drawn in, when narrower than the screen; null = the screen's. */
val LocalRowRoom = androidx.compose.runtime.staticCompositionLocalOf<Int?> { null }
