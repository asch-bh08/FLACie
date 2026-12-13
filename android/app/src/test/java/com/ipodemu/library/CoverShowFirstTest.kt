package com.ipodemu.library

import org.junit.Assert.assertEquals
import org.junit.Test

/** Owner, 14 Dec: "covers and meta data taking 1-10 to load on phone it's really annoying and makes the app feel cheap". A cover saved on the
 *  phone shows at once, even when the server has a newer one; the newer one is fetched behind it. Only a cover never saved waits for the network. */
class CoverShowFirstTest {
    private fun idx(want: String?, stored: String?) = CoverIndex().apply { if (stored != null) saved("jfa", stored, null); if (want != null) noteWanted(mapOf("jfa" to want)) }

    @Test fun aSavedCoverWithTheServersTagShowsAndIsLeftAlone() =
        assertEquals(CoverPlan.SHOW, CoverPlan.forLoad(idx("t1", "t1"), "jfa", fileExists = true))
    @Test fun aSavedCoverTheServerHasReplacedShowsAtOnceAndIsRefreshedBehind() =
        assertEquals(CoverPlan.SHOW_THEN_REFRESH, CoverPlan.forLoad(idx("t2", "t1"), "jfa", fileExists = true))
    @Test fun aCoverNeverSavedWaitsForTheServer() =
        assertEquals(CoverPlan.FETCH_FIRST, CoverPlan.forLoad(idx("t1", null), "jfa", fileExists = false))
}
