package com.ipodemu.player

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** The strip behind the player bar takes the same colour as the tab bar (owner, 18 Dec, 2h3: "…"). */
class PageGroundTest {
    // Home's colour fades to the plain dark page by the dial (owner, 20 Dec, 3c6), so round the bar and under it is the plain dark too (3c5)
    @Test fun homeEndsInThePlainDark() = assertNull(PageGround.art(null, Screen.Home, "song"))
    @Test fun aPagePaintedInACoverUsesThatCover() = assertEquals("album", PageGround.art("album", Screen.Detail(DetailKind.ALBUM, "a"), "song"))
    @Test fun otherPagesWithoutACoverStayPlain() = assertNull(PageGround.art(null, Screen.Settings, "song"))
}
