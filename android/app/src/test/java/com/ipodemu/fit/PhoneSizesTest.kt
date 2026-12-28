package com.ipodemu.fit

import androidx.compose.ui.geometry.Rect
import org.junit.Assert.assertEquals
import org.junit.Test

class PhoneSizesTest {
    private fun b(n: String, x: Float, w: Float = 48f, h: Float = 48f, y: Float = 100f, parent: Int = 1, kind: String = "button") = PhoneSizes.Unit(n, parent, kind, Rect(x, y, x + w, y + h))
    private fun kinds(vararg u: PhoneSizes.Unit) = PhoneSizes.faults(u.toList()).map { it.substringBefore(" |") }

    @Test fun an_even_row_is_fine() = assertEquals(emptyList<String>(), kinds(b("a", 0f), b("b", 56f), b("c", 112f), b("d", 168f)))
    @Test fun one_gap_wider_than_the_others_is_said() = assertEquals(listOf("uneven-gap"), kinds(b("a", 0f), b("b", 56f), b("c", 112f), b("d", 190f)))
    @Test fun one_button_lower_than_the_others_is_said() = assertEquals(listOf("unequal"), kinds(b("a", 0f), b("b", 56f, h = 40f), b("c", 112f), b("d", 168f)))
    @Test fun a_big_play_button_among_small_ones_is_another_kind() = assertEquals(emptyList<String>(), kinds(b("a", 0f), b("play", 56f, 72f, 72f, 88f, kind = "big"), b("c", 136f), b("d", 192f)))
    @Test fun words_over_words_are_said() = assertEquals(1, PhoneSizes.overWords(listOf(b("Title", 0f, 200f, 24f), b("Artist", 0f, 200f, 20f, y = 112f))).size)
    @Test fun words_under_one_another_are_fine() = assertEquals(emptyList<String>(), PhoneSizes.overWords(listOf(b("Title", 0f, 200f, 24f), b("Artist", 0f, 200f, 20f, y = 122f), b("elsewhere", 0f, 200f, 24f, parent = 2))))
    @Test fun two_rows_are_judged_apart() = assertEquals(emptyList<String>(), kinds(b("a", 0f), b("b", 56f), b("c", 112f), b("d", 0f, y = 160f, h = 60f), b("e", 60f, y = 160f, h = 60f), b("f", 120f, y = 160f, h = 60f)))
}
