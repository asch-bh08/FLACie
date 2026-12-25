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
        assertEquals(-Math.PI / 2, DialLayout.angle(0f), 1e-9)
        assertEquals(3, DialLayout.index(25f, 22))
        assertEquals(21, DialLayout.index(-1f, 22))
    }

    @Test fun fiveOutAndFewerWhenThereAreFewer() {
        fun out(n: Int) = (0 until n).count { DialLayout.alpha(DialLayout.offset(it, 0f, n), DialLayout.visible(n)) >= .99f }
        assertEquals(5, out(22)); assertEquals(5, out(5)); assertEquals(3, out(3)); assertEquals(2, out(2)); assertEquals(1, out(1)); assertEquals(4, out(4))
    }

    @Test fun nothingIsCutAndNothingOverlaps() {
        for (w in listOf(296f, 336f, 388f, 440f)) {
            val a = DialLayout.arc(w)
            val boxes = (-2..2).map { o ->
                val h = a.cover * DialLayout.scale(o.toFloat()) / 2; val t = DialLayout.angle(o.toFloat())
                val x = a.cx + a.radius * Math.cos(t).toFloat(); val y = a.cy + a.radius * Math.sin(t).toFloat()
                floatArrayOf(x - h, y - h, x + h, y + h)
            }
            for (b in boxes) assertTrue("$w: a cover runs out of the box ${b.toList()}", b[0] >= 0 && b[1] >= 0 && b[2] <= w && b[3] <= a.height)
            val mid = floatArrayOf(a.cx - a.middle / 2, a.middleTop, a.cx + a.middle / 2, a.middleTop + a.middle)
            assertTrue("$w: the big cover is cut", mid[3] <= a.height)
            // nothing touches the big cover: clear space to every cover round it, the words under the arc start below it (4b1)
            for (b in boxes) { val dx = maxOf(b[0] - mid[2], mid[0] - b[2]); val dy = maxOf(b[1] - mid[3], mid[1] - b[3]); assertTrue("$w: only ${maxOf(dx, dy)} dp to the big cover", maxOf(dx, dy) >= 8f) }
            assertTrue("$w: the words touch it", a.height - mid[3] >= 8f)
            fun meet(p: FloatArray, q: FloatArray) = minOf(p[2], q[2]) - maxOf(p[0], q[0]) > 4f && minOf(p[3], q[3]) - maxOf(p[1], q[1]) > 4f
            for (i in boxes.indices) { assertTrue("$w: cover $i under the big one", !meet(boxes[i], mid)); if (i > 0) assertTrue("$w: covers $i meet", !meet(boxes[i], boxes[i - 1])) }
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
