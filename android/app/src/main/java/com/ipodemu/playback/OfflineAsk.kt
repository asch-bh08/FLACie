package com.ipodemu.playback

import com.ipodemu.library.HomeShelves
import com.ipodemu.library.Track
import com.ipodemu.library.primaryArtist
import java.text.Normalizer

/**
 * "Play X" understood on the phone when FLACie Web can't be reached (owner, 25 Nov: "…"). The same few rules as the server's VoiceParser (FLACie.Server/Alexa/VoiceMatcher.cs): play a song,
 * a song by an artist, an album, a playlist, an artist, shuffle the favourites or everything, and the plain controls (next, pause, carry on, louder,
 * quieter). With no signal only what is downloaded can play, so only that is looked in (and a match that is not downloaded is said so); with a signal
 * but no server, the whole library. The answer is a [DjAskAnswer] carried out like the server's, by paths on this phone, and always says why the
 * server was not asked. Pure, unit-tested.
 */
object OfflineAsk {
    /** Why the phone answered: no network at all, or the network is there but FLACie Web did not answer in time. */
    /** WEAK_SIGNAL: a network is there but too slow for the server's answer in time; the whole library can play, the downloaded songs first. */
    enum class Why { NO_SIGNAL, NO_SERVER, WEAK_SIGNAL }

    /** The server's "intent" of an answer made here: the conversation ends after it (a dead line is not listened on again). */
    const val INTENT = "Offline"

    /** How many songs a request queues at most. */
    const val MAX = 300
    /** A misheard title ("heads will role") still counts from this likeness up (0 to 1). */
    private const val LIKE = 0.75

    interface Lib {
        fun songs(): List<Track>
        /** Name to songs. */
        fun playlists(): List<Pair<String, List<Track>>>
        fun favourites(): List<Track>
        fun isDownloaded(path: String): Boolean
    }

    private val lead = Regex("^(?:(?:hey |ok |okay )?dj |please |can you |could you |would you |will you |i want to hear |i want to listen to |i would like to hear |i'd like to hear |id like to hear |possibly |put on |listen to |start playing |play )")
    private val playLed = Regex("^(?:(?:hey |ok |okay )?dj )?(?:please |can you |could you |would you |will you )*(?:play|put on|listen to|start playing|shuffle|i want to hear|i'd like to hear)\\b")
    private val next = Regex("^(?:skip|next|skip (?:this|it)|(?:skip )?(?:the )?(?:this )?next(?: song| track| one)?|skip (?:this )?(?:song|track|one)|(?:skip|go) to the next (?:song|track|one))$")
    private val pause = Regex("^(?:pause|stop)(?: (?:the )?(?:music|song|it|this))?$")
    private val resume = Regex("^(?:|resume|carry on|keep (?:playing|going)|continue|unpause|go on)(?: (?:the )?(?:music|song|it))?$")
    private val louder = Regex("\\b(?:louder|volume up|turn (?:it |the music |the volume )?up)\\b")
    private val quieter = Regex("\\b(?:quieter|softer|volume down|turn (?:it |the music |the volume )?down)\\b")
    private val favourites = Regex("^(?:my |the )?(?:favou?rites?|favs|faves|favou?rite songs|liked songs|loved songs|songs i (?:like|love)|hearted songs)$")
    private val downloads = Regex("^(?:my |the )?(?:downloads|downloaded (?:songs|music)|offline music|music on (?:my|the) phone)$")
    private val everything = Regex("^(?:(?:some |my |the )?(?:library|music|everything|all|songs|whole library)|anything|something)$")
    private val playlist = Regex("^(?:my |the )?(.+?)\\s+playlist$|^(?:my |the )?playlist\\s+(.+)$")
    private val album = Regex("^(?:the\\s+)?album\\s+(.+?)(?:\\s+by\\s+(.+))?$|^(.+?)\\s+album(?:\\s+by\\s+(.+))?$")
    private val song = Regex("^(?:the\\s+)?song\\s+(.+?)(?:\\s+by\\s+(.+))?$")
    private val byArtist = Regex("^(?:(?:a|any|some|me|the|all) )*(?:good |nice |new )?(?:songs?|music|tracks?|tunes?|something|anything|stuff)(?: good| nice| new)?\\s+by\\s+(.+)$")
    private val titleBy = Regex("^(.+?)\\s+by\\s+(.+)$")

    // (24 Dec, 4i7) the same everyday words as the server's rules: a word said while thinking, a first sound the mic missed, a song not wanted, a like, more of the
    // same artist, a mood or a genre
    private val filler = Regex("\\b(?:um+|uh+|uhm+|erm+|hmm+) (?!(?:huh|oh)\\b)(?=\\S)")
    private val clipped = Regex("^(?:lay|ay|pay|ley) (?=\\S)")
    private val notThis = Regex("^(?:(?:nah|nope|no|ugh) )*not (?:this|that)(?: one| song| again)*$")
    private val likeIt = Regex("^(?:i )?(?:(?:really )?(?:like|love)|save|heart|favou?rite) (?:this|it|that)(?: (?:song|track|one|tune))?$|^(?:add|put|save) (?:this|it|that)(?: (?:song|track|one))? (?:to|in|into) (?:my |the )?(?:liked songs|likes|favou?rites|favs)$")
    private val moreOfThem = Regex("^(?:play )?(?:some )?(?:more|something else|another|another one|another song|something) (?:from|by|of) (?:them|him|her|theirs|his|hers|this artist|that artist|the same artist)$|^(?:their|his|her) (?:(?:other|best|top) )?(?:songs|stuff|music|tracks|tunes|hits)$")
    private val moodAsk = Regex("^(?:(?:something|some|anything|a bit of|songs|music) )*(?:for (?:the |a )?|to )?(.+?)(?: (?:music|songs|tunes|vibes|stuff))?$")
    // (25 Dec, 4i7) the server's rules for politeness after a name, noise or a change of mind before an ask, other words for "play", and the buttons
    private val manners = Regex("(?<!^play|^put on)(?: (?:please|thanks|thank you|mate|bruv|if you can|or whatever|then))+$")
    private val noise = Regex("^(?:(?:eh|yo|oh|yeah|so|like|no|nah|nope|actually|wait|sorry|ok|okay|right|alright|well) )+(?=(?:play|put on|i meant|i said|skip|next|stop|pause|bang|whack|chuck|stick|gimme|something)\\b)")
    private val slangPlay = Regex("^(?:(?:bang|whack|chuck|sling) on|i meant|i said|gimme|hit me with|lets have|let's have|i fancy) (?!(?:this|that|it)\\b)(?=\\S)")
    private val slangOn = Regex("^(?:stick|bang|whack|chuck|sling) (?!(?:this|that|it)\\b)(.+) on$")
    private val djOff = Regex("^(?:(?:dj )?(?:shut up|shush|hush)(?: dj)?|be quiet|stop talking|no more talking|dj off)$")
    private val previous = Regex("^(?:go back(?: a| one)?(?: song| track)?|previous(?: song| track)?|(?:(?:the|that) )?(?:previous|last) (?:song|track|one)(?: again)?)$")
    private val againFromTop = Regex("^(?:(?:this|that|it)(?: (?:song|track|one))? again|start (?:it |this )?again)$")
    private val whatever = Regex("^(?:whatever|surprise me|you pick)$")

    private val plainFeel = Regex("^(?:(?:a bit|a little|a|an|much|way|even|more|some|really|very|proper|old school|old|classic|good|nice|the|going) )+| only$")
    private val nothingNamed = Regex("^(?:(?:the|my|a|an|some|of|by|to|for|from|that|me|and)(?: |$))+$")

    // made once, not per ask: a pattern held outside Java's own memory costs 64 KB each time it is built (Track.kt: nonAlnum)
    private val punct = Regex("[.,!?;:\"]+")
    private val spaces = Regex("\\s+")
    private val playTwice = Regex("^(?:play )+(?=play \\S)")
    private val giveMe = Regex("^(play |put on |give )me (?=(?:some|something|anything|a|an|the)\\b)")
    private val splitAnd = Regex(" and (?:then )?")
    private val either = Regex("^(.+?) (?:and|or) (.+)$")
    private val creditSplit = Regex("\\s*(;|,|&|/|\\s+(feat\\.?|ft\\.?|featuring)\\s+)\\s*", RegexOption.IGNORE_CASE)
    /** A mood said, and Home's shelf for it (the server's DjAskRules.MoodWords and Feelings). */
    private val moods = listOf(
        "Relax" to "chill chilled relaxing relax calm mellow sleepy quiet soft easy sleep bedtime unwind slower slow calmer softer quieter mellower tired stressed sleeping asleep bed yoga reading bath background dinner", "Late night" to "sad moody dark rainy romantic night late raining lonely sadder heartbroken",
        "Workout" to "upbeat gym workout running energetic hype hyped pumped loud exercise run harder heavier faster lively livelier angry jog jogging lifting", "Party" to "party dance dancing bangers banger banging bouncy friends", "Feel good" to "happy cheerful summery sunny morning cooking bbq barbecue happier cleaning tidying beach sunshine",
        "Focus" to "focus study studying concentrate work revision revising homework coding",
    ).flatMap { (shelf, w) -> w.split(' ').map { it to shelf } }.toMap() + mapOf("feel good" to "Feel good", "late night" to "Late night", "laid back" to "Relax", "high energy" to "Workout", "working out" to "Workout", "wake me up" to "Workout", "driving" to "Workout", "car" to "Workout", "drive" to "Workout", "road trip" to "Workout")
    /** How a feeling is said back: "something for a run", not "something run". */
    private fun spoken(feel: String) = when (feel) {
        "gym", "party", "run", "jog", "workout" -> if (feel == "gym") "for the gym" else "for a $feel"
        "driving", "car", "drive", "road trip" -> "for the drive"
        "work", "study", "exercise", "sleep", "bedtime", "dinner", "cooking", "cleaning" -> "for $feel"
        "bed", "sleeping", "asleep", "tired", "stressed", "yoga", "reading", "bath", "background", "unwind" -> "chill"
        "banger", "bangers", "friends" -> "for a party"; "raining", "lonely", "heartbroken" -> "sad"; "beach", "sunshine", "bbq", "barbecue" -> "summery"
        "jogging", "lifting" -> "for a workout"; "revision", "revising", "homework", "coding", "studying", "concentrate" -> "to focus to"; "tidying" -> "for cleaning"
        else -> feel
    }
    private val genres = setOf("hip hop", "r&b", "rnb", "rock", "pop", "jazz", "rap", "metal", "punk", "indie", "alternative", "soul", "blues", "country", "classical", "electronic", "folk", "reggae", "grunge",
        "techno", "house", "funk", "disco", "ambient", "soundtrack", "edm", "lo-fi", "lofi", "acoustic", "garage", "drum and bass", "trance")

    private fun plainGenre(s: String) = s.lowercase().replace(" and ", "n").replace("&", "n").replace("-", "").replace(" ", "")
    /** The tag is the genre said, or the other name for it (rap and hip hop). */
    internal fun saysGenre(tag: String, said: String): Boolean {
        if (tag.isBlank()) return false
        val t = plainGenre(tag); val g = plainGenre(said)
        return t.contains(g) || (g == "rap" && t.contains("hiphop")) || (g == "hiphop" && tag.split(';', ',', '/', '|').any { it.trim().equals("rap", true) })
    }

    /** The same songs, no artist twice in a row wherever that can be (FLACie.Core's DjMix.Spread). */
    fun spread(songs: List<Track>, before: Track? = null): List<Track> {
        val left = songs.map { it to primaryArtist(it.artist) }.toMutableList(); val counts = left.groupingBy { it.second }.eachCount().toMutableMap()
        val out = ArrayList<Track>(left.size); var last = before?.let { primaryArtist(it.artist) }
        while (left.isNotEmpty()) {
            val most = counts.maxByOrNull { it.value }!!
            val i = (if (most.value * 2 > left.size && most.key != last) left.indexOfFirst { it.second == most.key } else left.indexOfFirst { it.second != last }).coerceAtLeast(0)
            val (t, a) = left.removeAt(i); counts[a] = counts.getValue(a) - 1; out.add(t); last = a
        }
        return out
    }

    /** A mix of [list]: a random order with no artist twice in a row, after [before] when that plays first; on a weak signal the downloaded songs first, each half mixed by itself. */
    internal fun mix(why: Why, lib: Lib, list: List<Track>, before: Track? = null): List<Track> {
        val l = list.shuffled(); val out = ArrayList<Track>()
        for (part in if (why == Why.WEAK_SIGNAL) l.partition { lib.isDownloaded(it.path) }.toList() else listOf(l)) out += spread(part.take(MAX - out.size), out.lastOrNull() ?: before)
        return out
    }

    /** [playing]: the song on now, for "like this" and "more by them". */
    fun answer(words: String, why: Why, lib: Lib, playing: Track? = null): DjAskAnswer {
        memo.set(Memo())
        try { return answer(words, why, lib, playing, 0) } finally { memo.remove() }
    }

    /** The names of one ask, worked out once each (26 Dec, 4i7): a big library was folded again for every way a name was tried, seconds of silence for a name it has not got. */
    internal class Memo { val folds = HashMap<String, String>(); val artists = HashMap<String, String>(); val sounds = HashMap<String, String>(); val cores = HashMap<String, String>() }
    internal val memo = ThreadLocal<Memo?>()
    internal fun artistKey(t: Track): String = memo.get()?.artists?.getOrPut(t.artist) { fold(primaryArtist(t.artist)) } ?: fold(primaryArtist(t.artist))

    private fun answer(words: String, why: Why, lib: Lib, playing: Track?, depth: Int): DjAskAnswer {
        var s = words.trim().lowercase().replace('’', '\'').replace(punct, " ").replace(spaces, " ").trim()
        s = noise.replace(filler.replace(s, ""), "")
        s = slangOn.matchEntire(s)?.let { "play " + it.groupValues[1] } ?: slangPlay.replace(s, "play ")
        // said twice ("play play adele")
        s = playTwice.replace(s, "")
        val asked = playLed.containsMatchIn(s)
        s = manners.replace(s, "")
        s = giveMe.replace(s, "play ")
        // everything that is not simply a name to play (26 Dec, 4i7)
        if (depth < 3) OfflineEveryday.answer(s, why, lib, playing) { part -> answer(part, why, lib, playing, depth + 1) }?.let { return it }
        while (true) { val t = lead.replace(s, "").trim(); if (t == s) break; s = t }
        // ("lay the prodigy"; "lay lady lay" is a title, so only when nothing is called what was said)
        val cut = !asked && clipped.containsMatchIn(s) && lib.songs().none { fold(it.title) == fold(s) }
        if (cut) s = clipped.replace(s, "")
        if (asked && s.isNotEmpty() && nothingNamed.matches(s) && lib.songs().none { fold(it.title) == fold(s) }) return said(DjAskDo.NONE, MicTurn.NOT_CAUGHT)
        var shuffle = false
        if (s == "shuffle" || s.startsWith("shuffle ")) { shuffle = true; s = s.removePrefix("shuffle").trim().removePrefix("up ").trim() }

        // the plain controls first: they need nothing but the player
        if (!shuffle) {
            // two buttons in one breath ("turn it up and skip")
            val parts = s.split(splitAnd)
            if (parts.size > 1) parts.map(::button).let { found -> if (found.all { it != null }) return DjAskAnswer(found[0]!!, "", intent = INTENT, steps = found.map { DjAskStep(it!!) }) }
            button(s)?.let { return said(it, "") }
            if (previous.matches(s)) return control("previous", "")
            if (asked && againFromTop.matches(s)) return control("seek", "0")
            when {
                playing != null && likeIt.matches(s) -> return DjAskAnswer(DjAskDo.FAVOURITE, "${DjNames.title(playing.title)} is in your liked songs.", listOf(songOf(playing)), intent = INTENT)
            }
        }

        val offline = why == Why.NO_SIGNAL
        val weak = why == Why.WEAK_SIGNAL
        // on a weak line what is on the phone plays first (owner, 9 Dec: favourites that weren't downloaded, then silence and spinning)
        fun localFirst(list: List<Track>) = if (weak) OfflineFirst.list(list) { lib.isDownloaded(it.path) } else list
        val all = lib.songs()
        val pool = if (offline) all.filter { lib.isDownloaded(it.path) } else all
        fun can(list: List<Track>) = if (offline) list.filter { lib.isDownloaded(it.path) } else list

        // the favourites, everything, the downloads
        if (favourites.matches(s)) {
            val f = can(lib.favourites())
            return if (f.isEmpty()) said(DjAskDo.NONE, if (offline) "No signal, and none of your liked songs are downloaded." else "I couldn't reach the server, and you have no liked songs on this phone.")
            else play(localFirst(f.shuffled()), "Liked songs", true, when {
                offline -> "No signal: shuffling your liked songs from your downloads."
                weak -> "Weak signal: shuffling your liked songs, downloaded ones first."
                else -> "I couldn't reach the server: shuffling your liked songs." })
        }
        if (downloads.matches(s) || (shuffle && s.isEmpty()) || everything.matches(s) || whatever.matches(s)) {
            val list = if (downloads.matches(s)) all.filter { lib.isDownloaded(it.path) } else pool
            return if (list.isEmpty()) said(DjAskDo.NONE, if (offline) "No signal, and nothing is downloaded on this phone." else "I couldn't reach the server, and there's nothing on this phone to play.")
            else play(if (shuffle) localFirst(list.shuffled()) else mix(why, lib, list), if (offline || downloads.matches(s)) "Downloads" else "Your library", shuffle,
                if (offline) "No signal: shuffling your downloads." else if (weak) "Weak signal: shuffling your library, downloaded songs first." else "I couldn't reach the server: shuffling your library.")
        }
        if (s.isEmpty()) return generic(why)
        // the opening of the line: why the phone answered
        val because = because(why)

        // more of whoever is playing, that song itself left out
        if (playing != null && moreOfThem.matches(s)) {
            val who = primaryArtist(playing.artist)
            val more = pool.filter { it.path != playing.path && primaryArtist(it.artist) == who }
            return if (more.isEmpty()) said(DjAskDo.NONE, "${because}there's no more ${primaryArtistName(playing.artist)} ${if (offline) "in your downloads" else "on this phone"}.")
                else play(localFirst(more.shuffled()), primaryArtistName(playing.artist), true, "${because}more ${primaryArtistName(playing.artist)}.")
        }
        // a mood or a genre, unless something of theirs is called exactly that
        moodAsk.matchEntire(s)?.groupValues?.get(1)?.let { said ->
            // "a bit slower", "more upbeat", "old school dance", "a banger"
            val feel = plainFeel.replace(said, "").let { if (it in moods || it in genres) it else if (said == s && !asked) said else it }
            val g = feel.takeIf { it in genres }; val shelf = moods[feel]?.let { n -> HomeShelves.moods.first { it.name == n } }
            if (g == null && shelf == null) return@let
            if (feel == s && (findPlaylist(s, lib, exact = true) != null || findArtist(s, all, exact = true) != null || all.any { fold(it.title) == fold(s) })) return@let
            val fits = pool.filter { t -> if (g != null) saysGenre(t.genre, g) else shelf!!.genres.any { t.genre.contains(it, true) } }
            if (fits.isEmpty()) return said(DjAskDo.NONE, "${because}I can't find anything ${spoken(feel)} ${if (offline) "in your downloads" else "on this phone"}.")
            return play(mix(why, lib, fits).take(60), feel.replaceFirstChar { it.uppercase() }, false, "${because}something ${spoken(feel)}${if (offline) " from your downloads." else "."}")
        }

        // what kind of thing was named, when the words say ("my pop playlist", "the album X", "the song X by Y", "songs by X", "X by Y"); else a bare
        // name: a playlist or artist called exactly that, a song with that title (before an album of the same name: a single is "Heads Will Roll" too),
        // an album, then a near name. The first that has something to play wins; one with nothing on the phone is kept to say so
        val tries: List<() -> Found?> = listOf(
            { playlist.matchEntire(s)?.let { m -> findPlaylist((m.groupValues[1].ifEmpty { m.groupValues[2] }), lib, exact = false) } },
            { album.matchEntire(s)?.let { m -> if (m.groupValues[1].isNotEmpty()) findAlbum(m.groupValues[1], m.groupValues[2], all) else findAlbum(m.groupValues[3], m.groupValues[4], all) } },
            { song.matchEntire(s)?.let { m -> findSong(m.groupValues[1], m.groupValues[2], all, offline, lib) } },
            { byArtist.matchEntire(s)?.let { m -> findArtist(m.groupValues[1], all, exact = false) } },
            { findPlaylist(s, lib, exact = true) }, { findArtist(s, all, exact = true) },
            { titleBy.matchEntire(s)?.let { m -> findSong(m.groupValues[1], m.groupValues[2], all, offline, lib) } },
            { findSong(s, "", all, offline, lib) }, { findAlbum(s, "", all, exact = true) },
            { findPlaylist(s, lib, exact = false) }, { findArtist(s, all, exact = false) }, { findAlbum(s, "", all, exact = false) },
            // written as it was heard: what sounds like it, as the server does (DjAskEngine.HeardAs)
            { heardAs(s, all, offline, lib) },
            // artist and title in one breath without "by" ("the prodigy breathe"), part of an artist's name when only one has it ("timmy"), then the other ways to name a thing
            { bothNames(s, all, offline, lib) }, { partOfArtist(s, all) }, { twoArtists(s, all) },
            { if (s.startsWith("some ")) byEar(s.removePrefix("some "), all) else null },
        )
        var found: Found? = null
        for (f in tries) { val x = f() ?: continue; if (found == null) found = x; if (can(x.tracks).isNotEmpty()) { found = x; break } }

        if (found == null && depth < 3) for (other in OfflineEveryday.otherWords(s)) answer("play $other", why, lib, playing, depth + 1).takeIf { it.doThis != DjAskDo.NONE }?.let { return if (shuffle) it.copy(shuffle = true) else it }
        if (found == null) return if (asked || cut) said(DjAskDo.NONE, if (offline) "No signal, and I can't find $s in your downloads." else "I couldn't reach the server, and I can't find $s on this phone.")
            else generic(why)
        val playable = can(found.tracks)
        if (playable.isEmpty()) return said(DjAskDo.NONE, "No signal, and ${found.name} isn't downloaded.")
        val from = if (offline) " from your downloads." else "."
        val opening = because
        return when (found.kind) {
            Kind.SONG -> {
                // the song, then the rest of what is on the phone shuffled, so the music doesn't stop in a dead zone
                val first = playable.first()
                val rest = all.filter { lib.isDownloaded(it.path) && it.path != first.path }
                play(listOf(first) + mix(why, lib, rest, first), first.title, false, "${opening}playing ${DjNames.title(first.title)}$from")
            }
            Kind.ARTIST -> play(localFirst(playable.shuffled()), found.name, true, "${opening}shuffling ${found.name}$from")
            Kind.ALBUM, Kind.PLAYLIST -> play(playable, found.name, shuffle, "${opening}playing ${found.name}$from")
        }
    }

    private fun button(s: String): DjAskDo? = when {
        next.matches(s) || notThis.matches(s) -> DjAskDo.NEXT
        pause.matches(s) -> DjAskDo.PAUSE
        resume.matches(s) -> DjAskDo.RESUME
        djOff.matches(s) -> DjAskDo.DJOFF
        s.split(' ').size <= 6 && louder.containsMatchIn(s) -> DjAskDo.VOLUMEUP
        s.split(' ').size <= 6 && quieter.containsMatchIn(s) -> DjAskDo.VOLUMEDOWN
        else -> null
    }
    internal fun control(what: String, arg: String) = DjAskAnswer(DjAskDo.CONTROL, "", intent = INTENT, steps = listOf(DjAskStep(DjAskDo.CONTROL, title = what, playlist = arg)))

    // what OfflineEveryday needs of it
    internal fun because(why: Why) = when (why) { Why.NO_SIGNAL -> "No signal: "; Why.WEAK_SIGNAL -> "Weak signal: "; Why.NO_SERVER -> "I couldn't reach the server: " }
    internal fun where(why: Why) = if (why == Why.NO_SIGNAL) "in your downloads" else "on this phone"
    internal fun pool(why: Why, lib: Lib) = if (why == Why.NO_SIGNAL) lib.songs().filter { lib.isDownloaded(it.path) } else lib.songs()
    internal fun likes(s: String) = likeIt.matches(s)
    internal fun isGenre(s: String) = s in genres || s == "dance"
    internal fun isMood(s: String) = s in moods || s in genres
    internal fun playlistOf(name: String, lib: Lib) = (findPlaylist(name, lib, exact = false) ?: fold(name).takeIf { it.length >= 3 }?.let { q -> lib.playlists().filter { " $q " in " ${fold(it.first)} " }.singleOrNull()?.let { Found(Kind.PLAYLIST, it.first, it.second) } })?.let { it.name to it.tracks }
    internal fun by(name: String, all: List<Track>) = (findArtist(name, all, exact = false) ?: partOfArtist(name, all))?.tracks.orEmpty()
    /** Something of theirs is called exactly this. */
    internal fun isNamed(name: String, lib: Lib): Boolean { val q = fold(name); return q.isNotEmpty() && (lib.songs().any { fold(it.title) == q || fold(it.album) == q || artistKey(it) == q } || lib.playlists().any { fold(it.first) == q }) }
    /** What stays when [no] (an artist, a genre or a mood) is not wanted; null when it is none of these. */
    internal fun kept(no: String, all: List<Track>): ((Track) -> Boolean)? {
        findArtist(no, all, exact = true)?.let { f -> val out = f.tracks.mapTo(HashSet()) { it.path }; return { it.path !in out } }
        if (isGenre(no)) return { !saysGenre(it.genre, no) }
        moods[no]?.let { n -> val shelf = HomeShelves.moods.first { it.name == n }; return { t -> shelf.genres.none { t.genre.contains(it, true) } } }
        return by(no, all).takeIf { it.isNotEmpty() }?.let { l -> val out = l.mapTo(HashSet()) { it.path }; return { it.path !in out } }
    }
    private fun bothNames(s: String, all: List<Track>, offline: Boolean, lib: Lib): Found? {
        val w = s.split(' ')
        for (i in w.size - 1 downTo 1) {
            val a = w.take(i).joinToString(" "); val b = w.drop(i).joinToString(" ")
            for ((who, title) in listOf(a to b, b to a)) findArtist(who, all, exact = true)?.let { f -> findSong(title, "", f.tracks, offline, lib)?.let { return it } }
        }
        return null
    }
    /** "adele and kendrick", "adele or kendrick": both, when each is somebody of theirs. */
    private fun twoArtists(s: String, all: List<Track>): Found? {
        val m = either.matchEntire(s) ?: return null
        val a = findArtist(m.groupValues[1], all, exact = true) ?: partOfArtist(m.groupValues[1], all) ?: return null
        val b = findArtist(m.groupValues[2], all, exact = true) ?: partOfArtist(m.groupValues[2], all) ?: return null
        return Found(Kind.ARTIST, "${a.name} and ${b.name}", a.tracks + b.tracks)
    }
    private fun partOfArtist(s: String, all: List<Track>): Found? {
        val q = fold(s); if (q.length < 4) return null
        return all.mapTo(LinkedHashSet(), ::artistKey).filter { " $q " in " $it " }.singleOrNull()?.let { findArtist(it, all, exact = true) }
            // a first name as it sounds ("kendrik")
            ?: DjSoundsLike.key(s).takeIf { q.length >= 6 && ' ' !in q && it.length >= 5 }?.let { k -> all.mapTo(LinkedHashSet(), ::artistKey).filter { ' ' in it && DjSoundsLike.key(it.substringBefore(' ')) == k }.singleOrNull()?.let { findArtist(it, all, exact = true) } }
    }

    private enum class Kind { SONG, ALBUM, PLAYLIST, ARTIST }
    private class Found(val kind: Kind, val name: String, val tracks: List<Track>)

    internal fun songOf(t: Track) = DjAskSong(t.path, t.filePath, t.title, t.artist, t.album)
    internal fun said(d: DjAskDo, say: String) = DjAskAnswer(d, say, intent = INTENT)
    private fun generic(why: Why) = said(DjAskDo.NONE, if (why == Why.NO_SIGNAL) "No signal. I can play your downloads: say play and a song, album, artist or playlist." else "I couldn't reach the server.")
    internal fun play(list: List<Track>, title: String, shuffle: Boolean, say: String) = DjAskAnswer(DjAskDo.PLAY, say,
        list.take(MAX).map(::songOf), title, shuffle, intent = INTENT)

    /** Lower case, no accents, "&" is "and", no punctuation, no leading "the": how a name is compared with what was heard. */
    fun fold(s: String): String = memo.get()?.folds?.getOrPut(s) { foldNow(s) } ?: foldNow(s)
    private val marks = Regex("\\p{Mn}+")
    private fun foldNow(s: String): String {
        var f = s.lowercase()
        if (f.any { it.code > 127 }) f = marks.replace(Normalizer.normalize(f, Normalizer.Form.NFD), "")
        val b = StringBuilder(f.length); var gap = false
        for (c in f) when {
            c == '&' || c == '+' -> { if (b.isNotEmpty()) b.append(' '); b.append("and"); gap = true }
            c == '\'' || c == '\u2019' -> { }
            c.isLetter() || Character.getType(c).let { it == Character.DECIMAL_DIGIT_NUMBER.toInt() || it == Character.LETTER_NUMBER.toInt() || it == Character.OTHER_NUMBER.toInt() } -> { if (gap && b.isNotEmpty()) b.append(' '); gap = false; b.append(c) }
            else -> gap = true
        }
        f = b.toString()
        return if (f.startsWith("the ") && f.length > 4) f.substring(4) else f
    }

    /** The title without what is in brackets or after " - " ("Heads Will Roll (A-Trak Remix)" is "heads will roll"). */
    private val brackets = Regex("\\s*[(\\[].*?[)\\]]")
    private fun core(title: String) = if (title.none { it == '(' || it == '[' } && " - " !in title) fold(title) else memo.get()?.cores?.getOrPut(title) { coreNow(title) } ?: coreNow(title)
    private fun coreNow(title: String) = fold(title.replace(brackets, "").substringBefore(" - "))

    /** How alike two folded names are, 0 to 1 (letter pairs in common). */
    fun like(a: String, b: String): Double {
        if (a == b) return 1.0
        if (a.length < 2 || b.length < 2) return 0.0
        // each pair of [b] uses up one of [a]'s
        val used = BooleanArray(a.length - 1); var common = 0
        for (i in 0 until b.length - 1) for (j in used.indices) if (!used[j] && a[j] == b[i] && a[j + 1] == b[i + 1]) { used[j] = true; common++; break }
        return 2.0 * common / (a.length - 1 + b.length - 1)
    }

    /** [like], or 0 at once when their lengths alone keep them under 0.6 (no name that far off is ever taken). */
    private fun near(a: String, b: String): Double = if (a != b && 2.0 * (minOf(a.length, b.length) - 1) / (a.length + b.length - 2).coerceAtLeast(1) < 0.6) 0.0 else like(a, b)
    private fun artistLike(want: String, t: Track): Double = maxOf(near(fold(want), artistKey(t)), near(fold(want), fold(t.artist)))

    private fun findSong(title: String, artist: String, all: List<Track>, offline: Boolean, lib: Lib): Found? {
        val q = fold(title); if (q.isEmpty()) return null
        var best: Track? = null; var bestScore = 0.0
        for (t in all) {
            val full = fold(t.title); val c = core(t.title)
            var s = near(q, full); if (c != full) s = maxOf(s, near(q, c))
            if (s < LIKE) continue
            // the main version over a remix or a live one, unless those words were said
            if (full != c && full != q) s -= 0.05
            if (artist.isNotBlank()) { val a = artistLike(artist, t); if (a < 0.6) continue; s = s * 0.6 + a * 0.4 }
            // with no signal, the copy on the phone
            if (offline && lib.isDownloaded(t.path)) s += 0.1
            if (s > bestScore) { best = t; bestScore = s }
        }
        return best?.let { Found(Kind.SONG, it.title, listOf(it)) }
    }

    private fun findArtist(name: String, all: List<Track>, exact: Boolean): Found? {
        val q = fold(name); if (q.isEmpty()) return null
        val by = all.groupBy(::artistKey)
        val key = by.keys.firstOrNull { it == q } ?: if (exact) null else by.keys.maxByOrNull { near(q, it) }?.takeIf { near(q, it) >= 0.8 }
        val list = key?.let { by[it] } ?: return null
        return Found(Kind.ARTIST, list.groupingBy { primaryArtistName(it.artist) }.eachCount().maxBy { it.value }.key, list)
    }

    /** The artist or the song that sounds like what was said ("SD kid", "billy eyelash"), the artist's own songs first when "by" was said. */
    private fun heardAs(s: String, all: List<Track>, offline: Boolean, lib: Lib): Found? {
        val by = titleBy.matchEntire(s)
        if (by != null) {
            val who = findArtist(by.groupValues[2], all, exact = false) ?: byEar(by.groupValues[2], all) ?: return null
            val title = DjSoundsLike.nearest(by.groupValues[1], who.tracks.map { it.title.substringBefore(" - ") }.distinct(), 0.7) ?: by.groupValues[1]
            return findSong(title, "", who.tracks, offline, lib)
        }
        return byEar(s, all) ?: DjSoundsLike.nearest(s, all.map { it.title.substringBefore(" - ") }.distinct(), 0.84)?.let { findSong(it, "", all, offline, lib) }
    }
    private fun byEar(name: String, all: List<Track>): Found? =
        DjSoundsLike.nearest(name, all.mapTo(HashSet()) { it.artist }.mapTo(LinkedHashSet()) { primaryArtist(it) }, 0.77)?.let { findArtist(it, all, exact = true) }

    private fun primaryArtistName(a: String) = a.split(creditSplit).firstOrNull { it.isNotBlank() }?.trim() ?: a

    private fun findAlbum(name: String, artist: String, all: List<Track>, exact: Boolean = false): Found? {
        val q = fold(name); if (q.isEmpty()) return null
        val by = all.filter { it.album.isNotBlank() && (artist.isBlank() || artistLike(artist, it) >= 0.6 || like(fold(artist), fold(it.albumArtist)) >= 0.6) }.groupBy { fold(it.album) }
        val key = by.keys.firstOrNull { it == q } ?: if (exact) null else by.keys.maxByOrNull { near(q, it) }?.takeIf { near(q, it) >= 0.8 }
        val list = key?.let { by[it] } ?: return null
        return Found(Kind.ALBUM, list.first().album, list.sortedWith(compareBy({ it.discNo }, { it.trackNo })))
    }

    private fun findPlaylist(name: String, lib: Lib, exact: Boolean): Found? {
        val q = fold(name); if (q.isEmpty()) return null
        val lists = lib.playlists()
        val p = lists.firstOrNull { fold(it.first) == q } ?: if (exact) null else (lists.maxByOrNull { like(q, fold(it.first)) }?.takeIf { like(q, fold(it.first)) >= 0.8 }
            ?: DjSoundsLike.key(name).takeIf { it.length >= 3 }?.let { k -> lists.filter { DjSoundsLike.key(it.first) == k }.singleOrNull() })
        return p?.let { Found(Kind.PLAYLIST, it.first, it.second) }
    }
}
