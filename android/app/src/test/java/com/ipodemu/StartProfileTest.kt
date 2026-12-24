package com.ipodemu

import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

/** The app opens from compiled code after an update (4i2): the profile names all of FLACie, and the library that hands it to Android does so on today's phones. */
class StartProfileTest {
    private val rules = File("src/main/baseline-prof.txt").readLines().map { it.trim() }.filter { it.isNotEmpty() && !it.startsWith("#") }

    @Test fun allOfFlacieIsInIt() {
        assertTrue("its methods", "HSPLcom/ipodemu/**;->**(**)**" in rules)
        assertTrue("its classes", "Lcom/ipodemu/**;" in rules)
    }

    @Test fun everyRuleIsWrittenTheWayTheBuildReadsIt() {
        val method = Regex("""HSPL[\w/]+/\*\*;->\*\*\(\*\*\)\*\*"""); val type = Regex("""L[\w/]+/\*\*;""")
        for (r in rules) assertTrue(r, method.matches(r) || type.matches(r))
    }

    /** Up to 1.3.1 profileinstaller does nothing at all on Android 15 and later (its MAX_SUPPORTED_SDK is 34): the profile was in the app and never used. */
    @Test fun theInstallerKnowsAndroid15AndLater() {
        val v = Regex("""androidx\.profileinstaller:profileinstaller:(\d+)\.(\d+)""").find(File("build.gradle.kts").readText())!!.groupValues
        assertTrue("profileinstaller ${v[1]}.${v[2]} is too old", v[1].toInt() > 1 || v[2].toInt() >= 4)
    }
}
