package com.ipodemu.player

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** ONE APP (29 Nov): an upright tablet or open Fold is a tall phone, with the tab bar, as on the web; the rail is for landscape and square screens. */
class NavRailRuleTest {
    @Test fun uprightTabletAndFoldGetTheTabBar() {
        assertFalse(NavRailRule.useRail(768f, 1024f))
        assertFalse(NavRailRule.useRail(800f, 1280f))
        assertFalse(NavRailRule.useRail(690f, 829f))
        assertFalse(NavRailRule.useRail(390f, 844f))
    }
    @Test fun landscapeSquareAndVeryWideUprightGetTheRail() {
        assertTrue(NavRailRule.useRail(1024f, 768f))
        assertTrue(NavRailRule.useRail(844f, 390f))
        assertTrue(NavRailRule.useRail(720f, 720f))
        assertTrue(NavRailRule.useRail(1200f, 1600f))
    }
}
