package com.ipodemu.library

/**
 * One song at a link (owner, 8 Nov: "import single songs from a link, like SoundCloud remixes"): a SoundCloud track or a YouTube video, cleaned to the
 * address FLACie Web's yt-dlp service fetches, or a page on one of [moreSites] (10 Dec), sent as it is. Sets, playlists and profiles are not one song.
 * Twin of FLACie.Core `PlaylistLinks.SongLink` / `MoreSongSites`: keep the lists the same (and the helper's LINK_SITES).
 */
object SongLinks {
    data class Song(val url: String, val service: String)

    private val soundCloud = Regex("""^https://(?:www\.|m\.)?soundcloud\.com/([A-Za-z0-9_-]+)/([A-Za-z0-9_-]+)/?(?:[?#].*)?$""", RegexOption.IGNORE_CASE)
    private val youTube = Regex("""^https://(?:(?:www\.|m\.|music\.)?youtube\.com/watch\?(?:[^#]*&)?v=|youtu\.be/)([A-Za-z0-9_-]{11})(?:[?&#].*)?$""", RegexOption.IGNORE_CASE)
    private val notTracks = setOf("sets", "tracks", "albums", "reposts", "likes", "followers", "following", "popular-tracks", "comments")
    private val notUsers = setOf("discover", "search", "you", "stream", "charts")

    /** Sites FLACie Web's helper takes a song from with yt-dlp's own extractor for that site (host, name); a subdomain counts. */
    val moreSites = listOf(
        "bandcamp.com" to "Bandcamp", "mixcloud.com" to "Mixcloud", "audiomack.com" to "Audiomack", "audius.co" to "Audius", "hearthis.at" to "hearthis.at",
        "archive.org" to "Internet Archive", "jamendo.com" to "Jamendo", "newgrounds.com" to "Newgrounds",
        "tiktok.com" to "TikTok", "instagram.com" to "Instagram", "x.com" to "X", "twitter.com" to "X", "reddit.com" to "Reddit", "redd.it" to "Reddit",
        "facebook.com" to "Facebook", "fb.watch" to "Facebook", "tumblr.com" to "Tumblr", "pinterest.com" to "Pinterest", "pin.it" to "Pinterest",
        "snapchat.com" to "Snapchat", "9gag.com" to "9GAG", "imgur.com" to "Imgur",
        "vimeo.com" to "Vimeo", "dailymotion.com" to "Dailymotion", "dai.ly" to "Dailymotion", "twitch.tv" to "Twitch", "kick.com" to "Kick",
        "bilibili.com" to "Bilibili", "b23.tv" to "Bilibili", "nicovideo.jp" to "Niconico", "nico.ms" to "Niconico", "streamable.com" to "Streamable",
        "odysee.com" to "Odysee", "rumble.com" to "Rumble", "vk.com" to "VK", "ok.ru" to "OK",
    )

    /** The site's name when [url] is an https page (not the home page) on one of [moreSites] or a subdomain, with no user or port; else null. */
    fun moreSite(url: String): String? {
        val u = try { java.net.URI(url) } catch (_: Exception) { return null }
        if (u.scheme != "https" || u.rawUserInfo != null || u.port != -1 || u.host == null || u.path.orEmpty().trim('/').isEmpty()) return null
        val h = u.host.lowercase()
        return moreSites.firstOrNull { (host, _) -> h == host || h.endsWith(".$host") }?.second
    }

    fun of(text: String?): Song? {
        val u = text?.trim().orEmpty()
        if (u.isEmpty() || ' ' in u) return null
        soundCloud.matchEntire(u)?.let { m ->
            val (user, track) = m.destructured
            if (track.lowercase() !in notTracks && user.lowercase() !in notTracks && user.lowercase() !in notUsers) return Song("https://soundcloud.com/$user/$track", "SoundCloud")
        }
        youTube.matchEntire(u)?.let { m -> if (!u.contains("list=", ignoreCase = true)) return Song("https://www.youtube.com/watch?v=${m.groupValues[1]}", "YouTube") }
        return moreSite(u)?.let { Song(u, it) }
    }
}
