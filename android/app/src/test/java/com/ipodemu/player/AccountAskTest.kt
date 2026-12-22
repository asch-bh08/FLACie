package com.ipodemu.player

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** 3t8: a tap on the profile button while the pages slide opens the arriving page's menu, and never one long after (the emulator's: phone-bits-android.mjs). */
class AccountAskTest {
    @Test fun aTapDuringTheSlideOpensIt() = assertTrue(AccountAsk.fresh(10_000L, 10_400L))
    @Test fun anOldTapOpensNothing() = assertFalse(AccountAsk.fresh(10_000L, 11_500L))
    @Test fun noTapOpensNothing() = assertFalse(AccountAsk.fresh(0L, 300L))
}
