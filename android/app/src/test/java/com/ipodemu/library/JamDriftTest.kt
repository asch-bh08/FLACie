package com.ipodemu.library

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** Owner, 20 Dec, 3h2: after pause and play a Jam could drift apart. A second after the group unpauses this phone checks where it is against where the
 *  group is, and seeks back into line when it is off by more than a little (the web's JamDrift, the same numbers). */
class JamDriftTest {
    @Test fun in_line_is_left_alone() = assertNull(JamDrift.fix(61_000, 60_900, 150))
    @Test fun behind_seeks_to_the_group() = assertEquals(61_000L, JamDrift.fix(61_000, 60_500, 150))
    @Test fun ahead_seeks_back() = assertEquals(61_000L, JamDrift.fix(61_000, 61_500, 150))
    @Test fun the_group_moves_on_from_the_unpause() = assertEquals(61_200L, JamDrift.expected(60_000, 1_000, 2_200))
    @Test fun before_the_unpause_it_has_not_moved() = assertEquals(60_000L, JamDrift.expected(60_000, 5_000, 4_000))
}
