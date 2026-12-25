package com.ipodemu.library

import java.io.File

/**
 * A table of FLACie Web's the phone keeps in a file, with the server's mark (ETag) of it in a second one beside it. Asked with that mark, the server says
 * "still the same" and nothing is sent, read in or drawn again (3y8, 23 Dec: every start fetched and read 1.8 MB twice over with 30,000 songs).
 */
class KeptTable(private val file: File) {
    class Answer(val raw: String, val mark: String?)
    private val markFile = File(file.path + ".mark")

    /** The mark of the kept table; null without one, or without the table itself. */
    fun mark(): String? = try { if (file.exists() && markFile.exists()) markFile.readText().trim().ifEmpty { null } else null } catch (_: Exception) { null }

    /**
     * Asks for the table and keeps it, when it is another one than the kept one. [loaded]: the kept one was read in this time, so "still the same" is
     * enough. [take] reads the new one in; when it can't, the kept one stays. The mark goes first and comes last: stopped half way, the next start fetches all of it.
     */
    fun refresh(loaded: Boolean, ask: (String?) -> Answer?, take: (String) -> Unit) {
        val a = ask(if (loaded) mark() else null) ?: return
        take(a.raw)
        markFile.delete()
        val tmp = File(file.path + ".tmp"); tmp.writeText(a.raw)
        // (Windows, where the tests run too, never renames onto a file that is there)
        if (!tmp.renameTo(file) && !(file.delete() && tmp.renameTo(file))) { tmp.delete(); return }
        a.mark?.let { markFile.writeText(it) }
    }
}
