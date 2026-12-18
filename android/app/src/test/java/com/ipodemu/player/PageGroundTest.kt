package com.ipodemu.player

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** The strip behind the player bar takes the same colour as the tab bar (owner, 18 Dec, 2h3: "the black border around the now playing bar"). */
class PageGroundTest {
    @Test fun homeUsesThePlayingSongsCover() = assertEquals("song", PageGround.art(null, Screen.Home, "song"))
    @Test fun aPagePaintedInACoverUsesThatCover() = assertEquals("album", PageGround.art("album", Screen.Home, "song"))
    @Test fun otherPagesWithoutACoverStayPlain() = assertNull(PageGround.art(null, Screen.Settings, "song"))
}
