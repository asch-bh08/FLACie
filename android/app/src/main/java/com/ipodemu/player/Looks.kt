package com.ipodemu.player

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue

/**
 * The new looks that can be turned back to how they were, one switch each (owner, 3 Dec: "add easy roll backs for each menu and what it looked
 * like before and what you changed"): the web's FLACie.Core.Looks, the same ids. A look turned off is kept in the account ("oldLooks"), so the web
 * and the phone follow each other. Each new look asks [on] where it is drawn; Settings > New looks has the switches; docs/rollbacks.md has each
 * one's before and after pictures and what changed.
 */
object Looks {
    class Look(val id: String, val name: String, val changed: String, val since: String)

    val all = listOf(
        Look("playlist", "Playlist page", "The playlist page in the DJ panel's look: its cover's colours, dark cards with an accent rim, matching buttons.", "b149.11"),
        Look("popups", "Menus, pop-ups and settings", "Every menu, pop-up, sheet and Settings panel in the DJ panel's look: the playing song's colours, chip choices, rows on soft cards, an accent rim.", "b149.11"),
        Look("volume", "Volume dial", "The Volume row opens a dial with Min, Max and numbers (it was Volume to max).", "b149.11"),
    )

    fun known(id: String) = all.any { it.id == id }

    /** The looks turned off, as Compose state (read where drawn, so a switch redraws at once); loaded from Prefs at start. */
    var off by mutableStateOf<Set<String>>(emptySet())

    fun on(id: String) = id !in off

    fun set(app: com.ipodemu.App, id: String, isOn: Boolean) {
        val now = if (isOn) off - id else off + id
        off = now; app.prefs.oldLooks = now; app.account.schedulePush()
    }
}
