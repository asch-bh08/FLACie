package com.ipodemu.library

import java.io.File
import java.io.FileOutputStream
import java.nio.file.Files
import java.nio.file.StandardCopyOption

/**
 * The check "is this whole text JSON?" and the reading of it are one parse, not two (4i2, 25 Dec: offline.json was read into objects twice at every start). [close] when
 * the start is over: the owner keeps the file for good, and the objects of the last look would stay in memory with it.
 */
class OneParse {
    private var last: Pair<String, org.json.JSONObject>? = null
    private var open = true
    /** How many texts were read into objects (for the test). */
    var parses = 0; private set
    @Synchronized fun whole(text: String): Boolean { val o = parse(text); if (open) last = text to o; return true }
    /** The objects of [text]: those of the check when it was this very text. Throws when it is no JSON. */
    @Synchronized fun take(text: String): org.json.JSONObject = (last?.takeIf { it.first === text }?.second ?: parse(text)).also { last = null }
    @Synchronized fun close() { open = false; last = null }
    private fun parse(text: String): org.json.JSONObject { parses++; return org.json.JSONObject(text) }
}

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

    /** A damaged or unreadable list was put aside here once, now or in an earlier run: what the list that is kept now does not name may still be somebody's. */
    val setAside: Boolean get() = aside.exists() || away.any { it.exists() }
    /** Given what the file holds once it can be read after all: the owner takes it in, calls [adopted] and saves again. Nothing is written before that. Without it
     *  the next start of the app takes it in. */
    @Volatile var late: ((String) -> Unit)? = null
    private var given = false
    @Synchronized fun adopted() { unreadable = false; given = false }

    private val aside = File(file.path + ".damaged")
    // moved out of the way because it stayed unreadable, not because it was damaged: it may be whole, and is asked for at every start until it was joined
    private val away = listOf(File(file.path + ".away"), File(file.path + ".bak.away"))
    private var olderGiven = false
    private var since = 0L
    private var asideFirst = false   // what was read is the copy; the file itself can't be read and may be newer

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
        unreadable = false; given = false; asideFirst = false
        val (text, how) = look(file)
        if (how == How.GOOD) return text
        if (how == How.DAMAGED) putAside()
        val (kept, copyHow) = look(copy)
        if (copyHow == How.GOOD) { asideFirst = how == How.UNREADABLE; return kept }
        if (how == How.UNREADABLE || copyHow == How.UNREADABLE) since = now()
        unreadable = how == How.UNREADABLE || copyHow == How.UNREADABLE
        return null
    }

    /** What was moved aside in an earlier run because it could not be read, now that it can: the owner joins it right after [read]. The next save that
     *  succeeds holds it too, and only then it is let go. */
    @Synchronized fun older(): String? = away.firstNotNullOfOrNull { look(it).first }?.also { olderGiven = true }

    /** Signed out: the file, its copy and what was put aside go at once, so nothing of this person can come back for the next one. */
    @Synchronized fun discard() {
        for (f in listOf(file, copy, aside) + away) f.delete()
        unreadable = false; given = false; asideFirst = false; olderGiven = false
    }

    /** False when it was not written; the next save tries again. */
    @Synchronized fun write(text: String): Boolean {
        if (unreadable) {
            if (given) return false
            // readable again: taken in first. Still not after a while: it is moved aside, or nothing could ever be saved again
            val there = look(file).first ?: look(copy).first
            if (there != null) { late?.let { given = true; it(there) }; return false }
            if (now() - since < PATIENCE_MS) return false
            try { for ((f, to) in listOf(file, copy).zip(away)) if (f.exists()) Files.move(f.toPath(), to.toPath(), StandardCopyOption.REPLACE_EXISTING) } catch (_: Exception) { return false }
            unreadable = false; olderGiven = false
        }
        if (asideFirst) { try { if (file.exists()) Files.move(file.toPath(), aside.toPath(), StandardCopyOption.REPLACE_EXISTING) } catch (_: Exception) { }; asideFirst = false }
        return try {
            // the copy that was read is the only whole one: the file goes first, the copy after it, so one of the two always is
            swap(file, text)
            // (no room for the copy: an older one left there could bring back later what was deleted since)
            try { swap(copy, text) } catch (_: Exception) { copy.delete() }
            if (olderGiven) { olderGiven = false; away.forEach { it.delete() } }
            true
        } catch (_: Exception) { false }
    }

    private fun swap(to: File, text: String) {
        val tmp = File(to.path + ".tmp")
        FileOutputStream(tmp).use { it.write(text.toByteArray(Charsets.UTF_8)); it.fd.sync() }
        try { Files.move(tmp.toPath(), to.toPath(), StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING) }
        catch (_: java.nio.file.AtomicMoveNotSupportedException) { Files.move(tmp.toPath(), to.toPath(), StandardCopyOption.REPLACE_EXISTING) }
    }

    private fun putAside() { try { Files.copy(file.toPath(), aside.toPath(), StandardCopyOption.REPLACE_EXISTING) } catch (_: Exception) { } }

    private companion object { const val TRIES = 4; const val PATIENCE_MS = 60_000L }
}
