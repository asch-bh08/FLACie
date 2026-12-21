package com.ipodemu

import org.junit.Assert.assertTrue
import org.junit.Test

/** Owner, 21 Dec (3m9): "…". Even out volume was off by default; now on until switched off (the web's LevelOn). */
class LevelDefaultTest {
    @Test fun evenOutVolumeIsOnByDefault() {
        assertTrue(LEVEL_DEFAULT)
        assertTrue("sp.getBoolean(\"levelVol\", LEVEL_DEFAULT)" in java.io.File("src/main/java/com/ipodemu/Prefs.kt").readText())
    }
}
