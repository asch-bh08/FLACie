package com.ipodemu.player

import org.junit.Assert.assertEquals
import org.junit.Test

/** The picture at the top opens your account (3r8, 22 Dec; the web's TopBar.razor) and one row of shortcuts (4a2); every feature also lives in Library, Devices or Settings. */
class AccountMenuTest {
    @Test fun signedInItIsTheShortcutsTheAccountAndSignOut() = assertEquals(listOf(AccountPick.RADIO, AccountPick.JAM, AccountPick.CAR, AccountPick.ACCOUNT, AccountPick.SIGN_OUT), accountPicks(signedIn = true))
    @Test fun signedOutThereIsNoJamAndNothingToSignOutOf() = assertEquals(listOf(AccountPick.RADIO, AccountPick.CAR, AccountPick.ACCOUNT), accountPicks(signedIn = false))

    // each feature the menu used to hold has its new place
    @Test fun everyFeatureHasAPlace() {
        fun src(f: String) = java.io.File("src/main/java/com/ipodemu/player/$f").readText()
        for ((file, name) in listOf("Modern.kt" to "nav.push(Screen.Radio)", "Modern.kt" to "LibTile(\"Import music\"", "DevicesUi.kt" to "\"Car mode\"", "DevicesUi.kt" to "else \"Jam\"",
            "SettingsUi.kt" to "SettingsIndexRow(Glyph.HEADPHONES, \"Audio test\"", "SettingsUi.kt" to "SettingsIndexRow(Glyph.CASSETTE, \"Retro\"",
            "SettingsUi.kt" to "SettingsIndexRow(Glyph.DOWNLOAD, \"Downloads\"", "SettingsUi.kt" to "SettingsIndexRow(Glyph.GEAR, \"Server admin\""))
            org.junit.Assert.assertTrue("$name in $file", name in src(file))
    }

    @Test fun anImportSaysHowFarItGot() {
        assertEquals("12 of 40", importJobLabel("running", 40, 12, 0))
        assertEquals("Done: all 40", importJobLabel("done", 40, 40, 0))
        assertEquals("Done: 37 of 40, 3 not found", importJobLabel("done", 40, 40, 3))
        assertEquals("Waiting for space", importJobLabel("waiting", 40, 0, 0))
    }
}
