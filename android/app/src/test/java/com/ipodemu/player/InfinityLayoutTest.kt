package com.ipodemu.player

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** Home's half circle (3r4, 22 Dec): five covers out at a time in an arc over the big one. */
class InfinityLayoutTest {
    @Test fun itLoopsAndThePickIsAtTheTop() {
        assertEquals(0f, DialLayout.offset(5, 5f, 22), 1e-4f)
        assertEquals(1f, DialLayout.offset(6, 5f, 22), 1e-4f)
        assertEquals(-1f, DialLayout.offset(21, 0f, 22), 1e-4f)
        val a = DialLayout.arc(336f)
        assertEquals("the pick stands over the middle", a.cx, DialLayout.x(a, 0f), 1e-3f); assertTrue("... and is the highest", DialLayout.y(a, 0f) < DialLayout.y(a, 1f))
        assertEquals(3, DialLayout.index(25f, 22))
        assertEquals(21, DialLayout.index(-1f, 22))
    }

    @Test fun fiveOutAndFewerWhenThereAreFewer() {
        fun out(n: Int) = (0 until n).count { DialLayout.alpha(DialLayout.offset(it, 0f, n), DialLayout.visible(n)) >= .99f }
        assertEquals(5, out(22)); assertEquals(5, out(5)); assertEquals(3, out(3)); assertEquals(2, out(2)); assertEquals(1, out(1)); assertEquals(4, out(4))
    }

    /** 4v0: grown, so the two upper covers put a corner behind the big one; never more than a fifth of them, and none meets its neighbour. */
    @Test fun nothingIsCutAndOnlyCornersLieBehind() {
        for (w in listOf(296f, 336f, 388f, 440f)) {
            val a = DialLayout.arc(w)
            val boxes = (-2..2).map { o ->
                val h = a.cover * DialLayout.scale(o.toFloat()) / 2; val x = DialLayout.x(a, o.toFloat()); val y = DialLayout.y(a, o.toFloat())
                floatArrayOf(x - h, y - h, x + h, y + h)
            }
            for (b in boxes) assertTrue("$w: a cover runs out of the box ${b.toList()}", b[0] >= 0 && b[1] >= 0 && b[2] <= w && b[3] <= a.height)
            val mid = floatArrayOf(a.cx - a.middle / 2, a.middleTop, a.cx + a.middle / 2, a.middleTop + a.middle)
            assertTrue("$w: the words touch the big cover", a.height - mid[3] >= 8f)
            assertTrue("$w: the big cover has half the width", a.middle >= w * .5f)
            fun behind(p: FloatArray, q: FloatArray) = maxOf(0f, minOf(p[2], q[2]) - maxOf(p[0], q[0])) * maxOf(0f, minOf(p[3], q[3]) - maxOf(p[1], q[1])) / ((p[2] - p[0]) * (p[3] - p[1]))
            for (i in boxes.indices) { assertTrue("$w: ${behind(boxes[i], mid)} of cover $i is behind the big one", behind(boxes[i], mid) <= .2f); if (i > 0) assertEquals("$w: covers $i meet", 0f, behind(boxes[i], boxes[i - 1]), .001f) }
        }
    }

    /** 24 Dec: a spin lands on another cover, never on an empty playlist while another has songs. */
    @Test fun aSpinLandsOnSomethingThatPlays() {
        val songs = listOf(5, 0, 3, 0, 0)
        val on = (1..300).map { DialLayout.surprise(songs.size, 0) { songs[it] > 0 } }.toSet()
        org.junit.Assert.assertEquals(setOf(2), on)
        org.junit.Assert.assertEquals(setOf(0, 2), (1..300).map { DialLayout.surprise(songs.size, 1) { songs[it] > 0 } }.toSet())
        org.junit.Assert.assertEquals("nothing else to choose", 1, DialLayout.surprise(2, 0) { false })
    }
}
