package com.ipodemu.player

/**
 * The song menu's rows under the web's small mono labels (SongMenu.razor), in its order. The sheet draws the label in capitals over the first
 * row of each group, so the words here are the web's in sentence case.
 */
internal object SongMenuGroups {
    const val GO_TO = "Go to"
    const val SHARE_AND_SAVE = "Share and save"
    const val FOR_YOU = "For you and the DJ"
    const val MORE = "More"
    val ORDER = listOf(GO_TO, SHARE_AND_SAVE, FOR_YOU, MORE)

    /**
     * The rows in the web's group order, keeping their order inside a group. A row a caller adds with no group (a playlist's Move up, Move down,
     * Remove from playlist) sits under Share and save, where the web puts them.
     */
    fun arrange(rows: List<SheetItem>): List<SheetItem> =
        rows.map { if (it.group == null) it.under(SHARE_AND_SAVE) else it }.sortedBy { ORDER.indexOf(it.group).let { i -> if (i < 0) ORDER.size else i } }
}

/** The same row under [group]. */
internal fun SheetItem.under(group: String) = SheetItem(label, glyph, selected, group, tile, art, detail, onClick)
