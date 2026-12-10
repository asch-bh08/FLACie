package com.ipodemu.player

/**
 * What a song's title says about the recording, for Song info (owner, 10 Dec: "real info like year etc, remix etc"): its version ("Remix by
 * Skrillex", "Radio edit", "Live at Wembley", "Remastered 2011") and who is featured. Read from the brackets and a " - " tail of the title, and from
 * "feat." in the artist. A bracket that is not a version (a subtitle) is left alone. The server's twin is FLACie.Core/SongVersion.cs: same rules.
 */
object SongVersion {
    data class Facts(val version: String, val featuring: String)

    private val bracket = Regex("[(\\[]([^)\\]]+)[)\\]]")
    private val dashTail = Regex("\\s+-\\s+([^-]+)$")
    private val feat = Regex("^(feat\\.?|ft\\.?|featuring|with)\\s+(.+)$", RegexOption.IGNORE_CASE)
    private val artistFeat = Regex("\\s+(feat\\.?|ft\\.?|featuring)\\s+(.+)$", RegexOption.IGNORE_CASE)
    private val byWhom = Regex("^(.+?)\\s+(remix|mix|edit|rework|bootleg|flip|vip|dub|refix|version|cut)$", RegexOption.IGNORE_CASE)
    private val remaster = Regex("remaster", RegexOption.IGNORE_CASE)
    private val year = Regex("\\b(19|20)\\d{2}\\b")
    private val plain = Regex("^(live|acoustic|instrumental|a ?cappella|acapella|demo|unplugged|slowed|sped up|nightcore|clean|explicit|remix|edit|mono|stereo|piano|orchestral)\\b", RegexOption.IGNORE_CASE)

    /** Words before "Mix", "Edit" ... that name a kind of version, not a remixer ("Extended Mix" is not a mix by someone called Extended). */
    private val generic = setOf(
        "extended", "radio", "original", "club", "album", "single", "clean", "explicit", "dirty", "acoustic", "instrumental", "short", "long", "dub", "vocal",
        "main", "full", "edited", "censored", "uncensored", "live", "studio", "alternate", "alternative", "special", "bonus", "deluxe", "mono", "stereo", "remastered",
        "12''", "7''", "12 inch", "7 inch", "tv", "video", "director's", "extended club", "radio edit", "piano", "orchestral", "slowed", "sped up",
    )

    /** The words of a version that read in lower case after the first ("Acoustic Version" → "Acoustic version"); a place stays as written. */
    private val lowerable = setOf(
        "mix", "edit", "version", "remix", "reverb", "cut", "dub", "instrumental", "acoustic", "radio", "extended", "original", "club", "live", "slowed", "sped", "up",
        "mono", "stereo", "demo", "unplugged", "vocal", "session", "sessions", "take", "recording", "edition", "remaster", "remastered", "single", "album",
    )

    fun of(title: String, artist: String): Facts {
        val parts = bracket.findAll(title).map { it.groupValues[1].trim() }.toMutableList()
        dashTail.find(bracket.replace(title, "").trimEnd())?.let { parts += it.groupValues[1].trim() }
        var version = ""; var featuring = ""
        for (p in parts) {
            val f = feat.find(p)
            if (f != null) { if (featuring.isEmpty()) featuring = f.groupValues[2].trim(); continue }
            if (version.isEmpty()) version = name(p)
        }
        if (featuring.isEmpty()) artistFeat.find(artist)?.let { featuring = it.groupValues[2].trim() }
        return Facts(version, featuring)
    }

    private fun name(p: String): String {
        if (remaster.containsMatchIn(p)) return year.find(p)?.let { "Remastered " + it.value } ?: "Remastered"
        byWhom.find(p)?.let { b ->
            val who = b.groupValues[1].trim(); val kind = b.groupValues[2].lowercase()
            if (who.lowercase() in generic || (year.containsMatchIn(who) && who.length <= 4)) return sentence(p)
            return (if (kind == "vip") "VIP" else kind.replaceFirstChar { it.uppercase() }) + " by " + who
        }
        if (p.equals("vip", ignoreCase = true)) return "VIP"
        if (plain.containsMatchIn(p)) return sentence(p)
        return ""
    }

    private fun sentence(p: String): String {
        val words = p.split(' ').filter { it.isNotEmpty() }.mapIndexed { i, w -> if (i > 0 && w.lowercase() in lowerable) w.lowercase() else w }
        return words.joinToString(" ").replaceFirstChar { it.uppercase() }
    }
}
