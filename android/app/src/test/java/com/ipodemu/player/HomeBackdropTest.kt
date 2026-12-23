package com.ipodemu.player

import org.junit.Assert.assertEquals
import org.junit.Test

/**
 * Home's background (owner, 20 Dec, 3c6: "…"): the cover's colour at the top, the
 * plain dark page by about the middle of the dial, never a solid colour. (The picture itself is over it since 22 Dec, 3z7: HomeCoverTest.)
 */
class HomeBackdropTest {
    // a folded Fold7 in dp at density 1: the dial is about as wide as the screen and starts under the 128 dp greeting
    @Test fun theColourIsGoneByTheMiddleOfTheDial() = assertEquals(128f + 360f / 2, HomeBackdrop.darkAt(widthPx = 360f, heightPx = 800f, density = 1f), 0.01f)

    @Test fun itScalesWithTheScreensDensity() = assertEquals(2.625f * 128f + 945f / 2, HomeBackdrop.darkAt(945f, 2100f, 2.625f), 0.01f)

    // a short or landscape screen: still dark by six tenths of the way down, so the foot of the page is always the plain dark round the bar
    @Test fun onAShortScreenItIsDarkBySixTenthsOfTheWayDown() = assertEquals(.6f * 400f, HomeBackdrop.darkAt(800f, 400f, 1f), 0.01f)
}
