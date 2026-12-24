package com.ipodemu.library

/**
 * What the download log shows to whom (owner, 9 Dec, PLAN-2026-12-09-speed §4: "…"), as the web's DownloadWords does. An admin sees FLACie's own words: the sources, each source's story and where
 * the file went. Everyone else sees the song's state only, in whole words, and the log in Running, Failed and Downloaded. Pure.
 */
object DownloadLogView {
    private val percent = Regex("""\d{1,3}\s?%""")

    /** The sections, as (id, name). */
    fun sections(admin: Boolean): List<Pair<String, String>> =
        if (admin) listOf("running" to "Running", "failed" to "Failed", "soulseek" to "Soulseek", "lidarr" to "Lidarr", "open" to "Open sources")
        else listOf("running" to "Running", "failed" to "Failed", "done" to "Downloaded")

    fun sectionOf(r: DownloadRecord, admin: Boolean): String = when {
        !r.done -> "failed"
        !admin -> "done"
        r.source == "soulseek" -> "soulseek"
        r.source == "lidarr" -> "lidarr"
        else -> "open"
    }

    fun intro(admin: Boolean, webAvailable: Boolean): String =
        (if (admin) "Everything fetched for you, newest first, kept across restarts. Each download tries Soulseek first, then the free sources, then Lidarr; tap one to see what each source said."
        else "Everything fetched for you, newest first, kept across restarts.") +
            if (webAvailable) "" else " Set up FLACie Web to also see the server's downloads here."

    /** What the server's DownloadWords says of a full disk to everybody who can't make room. */
    const val SERVER_FULL = "The server has no room for new songs right now"

    /** A finished download's line. */
    fun message(r: DownloadRecord, admin: Boolean): String = when {
        admin -> r.message
        r.done -> "Ready to play"
        r.message.startsWith("The music disk is full") || r.message == SERVER_FULL -> SERVER_FULL
        else -> "Couldn't get this song"
    }

    /** A running download's line: the server already words its own for non-admins; the phone's own are worded here the same way. */
    fun runningMessage(message: String, admin: Boolean): String {
        if (admin) return message
        val m = message.trim().trimEnd('…', '.', ' ')
        if (m.startsWith("Making ") || m.startsWith("Couldn't make this version")) return m
        percent.find(m)?.let { return "Downloading " + it.value.replace(" ", "") }
        return when {
            m.contains("import", ignoreCase = true) || m.contains("scan", ignoreCase = true) || m.startsWith("Adding", ignoreCase = true) -> "Adding it to your library"
            m.startsWith("Downloading", ignoreCase = true) -> "Downloading"
            else -> "Looking for it"
        }
    }

    /** How far a running download has come, 0 to 1, for its cover filling with colour (the web's Come): its own percentage when it says one, else by what it is doing. */
    fun share(message: String): Float {
        percent.find(message)?.let { p -> return .25f + .6f * (p.value.filter(Char::isDigit).toIntOrNull() ?: 0).coerceIn(0, 100) / 100f }
        return when (runningMessage(message, admin = false)) { "Adding it to your library" -> .85f; "Downloading" -> .6f; else -> .25f }
    }

    /** The source chip, each source's story, the source being tried and where the file went: admins only. */
    fun showsSources(admin: Boolean) = admin
}
