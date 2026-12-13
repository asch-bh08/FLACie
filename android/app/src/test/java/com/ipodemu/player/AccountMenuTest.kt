package com.ipodemu.player

import org.junit.Assert.assertEquals
import org.junit.Test

/** More (the account menu) offers what the web's does (TopBar.razor, ONE APP 1f), in the same order: the places as a grid, Sign out apart at the end. */
class AccountMenuTest {
    @Test fun anAdministratorSeesTheWebsOrder() =
        assertEquals(listOf(AccountPick.ACCOUNT, AccountPick.SETTINGS, AccountPick.RADIO, AccountPick.JAM, AccountPick.IMPORT, AccountPick.CAR, AccountPick.AUDIO_TEST, AccountPick.RETRO,
            AccountPick.DASHBOARD, AccountPick.DOWNLOADS, AccountPick.SIGN_OUT), accountPicks(admin = true, signedIn = true))

    // Import is for everyone (owner, 30 Nov): only Server admin and Downloads are the administrators'
    @Test fun someoneElseHasImportButNoDashboardOrDownloads() =
        assertEquals(listOf(AccountPick.ACCOUNT, AccountPick.SETTINGS, AccountPick.RADIO, AccountPick.JAM, AccountPick.IMPORT, AccountPick.CAR, AccountPick.AUDIO_TEST, AccountPick.RETRO, AccountPick.SIGN_OUT),
            accountPicks(admin = false, signedIn = true))

    // nothing to import into without an account
    @Test fun signedOutThereIsNothingToSignOutOfOrImportInto() =
        assertEquals(listOf(AccountPick.ACCOUNT, AccountPick.SETTINGS, AccountPick.RADIO, AccountPick.CAR, AccountPick.AUDIO_TEST, AccountPick.RETRO), accountPicks(admin = false, signedIn = false))

    @Test fun anImportSaysHowFarItGot() {
        assertEquals("12 of 40", importJobLabel("running", 40, 12, 0))
        assertEquals("Done: all 40", importJobLabel("done", 40, 40, 0))
        assertEquals("Done: 37 of 40, 3 not found", importJobLabel("done", 40, 40, 3))
        assertEquals("Waiting for space", importJobLabel("waiting", 40, 0, 0))
    }
}
