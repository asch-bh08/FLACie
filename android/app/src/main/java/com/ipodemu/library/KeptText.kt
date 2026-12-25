package com.ipodemu.library

import java.io.File
import java.io.FileOutputStream
import java.nio.file.Files
import java.nio.file.StandardCopyOption

/**
 * A file the phone can't do without (likes, playlists, what is saved offline), as text (4k3, 24 Dec; the server's twin is KeptFile in SafeFile.cs). Written
 * whole or not at all, with a good copy beside it (.bak). Damaged: kept aside, and the copy is used. It can't be read just now: nothing is written over it
 * until it can, because what was started with nothing would be saved as "nothing". [whole] says whether a text is a complete one; it may throw.
 * [open] reads the file (the tests give one that fails).
 */
class KeptText(private val file: File, private val whole: (String) -> Boolean, private val open: (File) -> String = { it.readText() },
               private val now: () -> Long = { System.nanoTime() / 1_000_000 }) {
    private val copy = File(file.path + ".bak")
    /** The file is there and could not be read, nor its copy. */
    @Volatile var unreadable = false; private set

    private var since = 0L

    private enum class How { MISSING, GOOD, DAMAGED, UNREADABLE }

    private fun look(f: File): Pair<String?, How> {
        if (!f.exists()) return null to How.MISSING
        var text: String? = null
        for (go in 1..TRIES) try { text = open(f); break } catch (_: java.io.IOException) { if (go < TRIES) Thread.sleep(20L * go) }
        if (text == null) return null to How.UNREADABLE
        return if (try { whole(text) } catch (_: Exception) { false }) text to How.GOOD else null to How.DAMAGED
    }

    /** What was saved, or null: never anything, damaged with no copy, or [unreadable]. */
    @Synchronized fun read(): String? {
        unreadable = false
        val (text, how) = look(file)
        if (how == How.GOOD) return text
        if (how == How.DAMAGED) aside()
        val (kept, copyHow) = look(copy)
        if (copyHow == How.GOOD) return kept
        if (how == How.UNREADABLE || copyHow == How.UNREADABLE) since = now()
        unreadable = how == How.UNREADABLE || copyHow == How.UNREADABLE
        return null
    }

    /** False when it was not written; the next save tries again. */
    @Synchronized fun write(text: String): Boolean {
        if (unreadable) {
            // readable again: the next start takes it in. Still not after a while: it is moved aside, or nothing could ever be saved again
            if (now() - since < PATIENCE_MS || look(file).second == How.GOOD || look(copy).second == How.GOOD) return false
            try { for (f in listOf(file, copy)) if (f.exists()) Files.move(f.toPath(), File(f.path + ".damaged").toPath(), StandardCopyOption.REPLACE_EXISTING) } catch (_: Exception) { return false }
            unreadable = false
        }
        return try {
            // the copy that was read is the only whole one: the file goes first, the copy after it, so one of the two always is
            swap(file, text)
            try { swap(copy, text) } catch (_: Exception) { }
            true
        } catch (_: Exception) { false }
    }

    private fun swap(to: File, text: String) {
        val tmp = File(to.path + ".tmp")
        FileOutputStream(tmp).use { it.write(text.toByteArray(Charsets.UTF_8)); it.fd.sync() }
        try { Files.move(tmp.toPath(), to.toPath(), StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING) }
        catch (_: java.nio.file.AtomicMoveNotSupportedException) { Files.move(tmp.toPath(), to.toPath(), StandardCopyOption.REPLACE_EXISTING) }
    }

    private fun aside() { try { Files.copy(file.toPath(), File(file.path + ".damaged").toPath(), StandardCopyOption.REPLACE_EXISTING) } catch (_: Exception) { } }

    private companion object { const val TRIES = 4; const val PATIENCE_MS = 60_000L }
}
