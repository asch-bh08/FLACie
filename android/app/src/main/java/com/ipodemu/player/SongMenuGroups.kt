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
internal fun SheetItem.under(group: String) = SheetItem(label, glyph, selected, group, tile, art, detail, onClick).also { it.enabled = enabled }

/** The song menu, short first (4d7, picked 23 Dec: C): which rows are the everyday ones, and the order of the rest behind [MORE], as the web's SongMenu.razor. */
internal object SongMenuShort {
    const val MORE = "More for this song"
    /** What is behind [MORE], in a few words: the DJ only where [rest] has it. */
    fun what(rest: List<SheetItem>) = if (rest.any { it.label.startsWith("The DJ") }) "Save, radio, rate, the DJ, info" else "Save, radio, rate, info"
    val EVERYDAY = listOf("Go to artist", "Go to album", "Share")
    /** Those of [rows], one list with no headings in it. */
    fun everyday(rows: List<SheetItem>): List<SheetItem> = rows.filter { it.label in EVERYDAY }.map { it.named(it.label) }
    /** By how each begins: an offline row changes its words with what it does now. */
    private val ORDER = listOf("Start a radio", "Save offline", "Save again", "Stop saving", "Remove from offline", "Make a version", "Rate", "The DJ and this song", "Not for me", "Song info", "Fix the match", "✦ Hi-Res", "Select")
    private val STEPS = listOf("The DJ and this song", "Not for me", "Song info", "Fix the match", "✦ Hi-Res", "Save offline")
    fun opens(label: String) = STEPS.any { label.startsWith(it) }

    /** The rows behind More in order, each once: Rate is the stars themselves here (a row with [SheetItem.stars]), so the long menu's own Rate stays out. A row nobody thought of comes last, never lost. */
    fun rest(rows: List<SheetItem>): List<SheetItem> = rows.filter { it.label !in EVERYDAY && (it.label != "Rate" || it.stars >= 0) }
        .map { if (it.label.endsWith("…")) it.named(it.label.dropLast(1)) else it.named(it.label) }
        .sortedBy { r -> ORDER.indexOfFirst { r.label.startsWith(it) }.let { if (it < 0) ORDER.size else it } }

    /** A playlist's own rows (a caller adds them with no group): To top first, then Up, Down and Remove. */
    fun bar(extra: List<SheetItem>): List<SheetItem> = extra.filter { it.group == null }.sortedBy { BAR.keys.indexOf(it.label).let { i -> if (i < 0) BAR.size else i } }
    val BAR = linkedMapOf("Move to top" to "To top", "Move up" to "Up", "Move down" to "Down", "Remove from playlist" to "Remove", "Remove from the queue" to "Remove")

    /** [item] opens a sheet of its own, and that one comes back by [back] and keeps the song's cover colours ([colour]). */
    fun step(nav: PlayerNav, item: SheetItem, colour: String?, back: () -> Unit) = SheetItem(item.label, item.glyph, item.selected, null, item.tile, item.art, item.detail) {
        val was = nav.sheet; item.onClick(); nav.sheet?.let { if (it !== was && it.back == null) { it.back = back; it.colourOf = it.colourOf ?: colour } }
    }.also { it.opens = true; it.value = item.value; it.words = item.words; it.icon = item.icon; it.enabled = item.enabled }
}

/** The same row, without a group and under another name. */
private fun SheetItem.named(name: String) = SheetItem(name, glyph, selected, null, tile, art, detail, onClick).also { it.stars = stars; it.onStars = onStars; it.opens = opens; it.enabled = enabled; it.value = value; it.words = words; it.icon = icon }
