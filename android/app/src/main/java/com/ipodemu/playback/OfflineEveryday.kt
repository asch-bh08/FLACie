package com.ipodemu.playback

import com.ipodemu.library.Track
import com.ipodemu.library.primaryArtist

/**
 * (26 Dec, 4i7) The everyday asks of [OfflineAsk]: about the song playing, the controls beyond next and pause, repeat, up next, a playlist's edits, a feeling, a decade, "that Corona song", two things
 * in one breath. The server's DjEveryday, DjControls and DjChain know the same; without them the phone said "I couldn't reach the server" to "what album is this", which it can read itself. Pure, unit-tested.
 */
internal object OfflineEveryday {
    private val numbers = mapOf("a" to 1, "an" to 1, "one" to 1, "two" to 2, "three" to 3, "four" to 4, "five" to 5, "six" to 6, "seven" to 7, "eight" to 8, "nine" to 9, "ten" to 10, "eleven" to 11,
        "fifteen" to 15, "twenty" to 20, "thirty" to 30, "forty" to 40, "forty five" to 45, "fifty" to 50, "sixty" to 60, "half" to 50, "full" to 100, "max" to 100)
    private const val N = "(\\d{1,3}|" + "a|an|one|two|three|four|five|six|seven|eight|nine|ten|eleven|fifteen|twenty|thirty|forty five|forty|fifty|sixty|half|full|max)"
    private fun num(s: String) = s.toIntOrNull() ?: numbers[s] ?: 0
    private const val THIS = "(?:this|it|that)(?: (?:song|track|one|tune))?"

    private val polite = Regex("^(?:(?:hey |ok |okay )?dj |please |can you |could you |would you |will you |can we |possibly )+")
    private val hello = Regex("^(?:hello|hi|hiya|hey|yo|good (?:morning|afternoon|evening)|(?:are )?you there)(?: (?:dj|there))?$|^dj$")
    private val help = Regex("^(?:help|what (?:can|do) you do|what (?:else )?can i (?:say|ask)(?: you)?(?: for)?|how does this work)$")
    private val whatsNext = Regex("^(?:whats|what is|what's) (?:(?:playing|on|up|coming(?: up)?) )?next$")
    private val whoIsThis = Regex("^(?:whos|who is|who's|who) (?:is )?(?:this|that|singing|playing|the artist|it)(?: by)?$|^who (?:made|sings|sang|plays|did) (?:this|that|it)(?: song| one| track)?$")
    private val tellMe = Regex("^tell me (?:something |more |a bit )?about $THIS$")
    private val either = Regex("^(?:play |put on )(.+?),? or (?:play |maybe |some )?(.+)$")
    private val whatIsThis = Regex("^(?:whats|what is|what's) (?:(?:the )?name of )?(?:this|that|it|playing|on)(?: song| track| tune| one)?(?: called)?(?: now)?$|^(?:what|which) (?:song|track|tune) is (?:this|that|it|playing)$|^name (?:this|that) (?:song|tune|track)$")
    private val albumOf = Regex("^(?:what|which) album (?:is|s) $THIS(?: (?:on|from|off))?$|^what(?:'s| is|s) (?:this|the) album(?: called)?$")
    private val yearOf = Regex("^(?:what|which) year (?:is|was|did) $THIS(?: (?:from|made|released|come out|out))?$|^when (?:did|was|is) $THIS (?:come out|from|made|released)$|^how old is $THIS$")
    private val lengthOf = Regex("^how long is $THIS$")
    private val volumeTo = Regex("^(?:(?:set |turn |put )?(?:the )?volume (?:to |at |on |up to |down to )?|turn (?:it|the music) (?:up |down )?to )$N(?: ?%| percent)?$")
    private val mute = Regex("^(?:mute|silence)(?: (?:it|this|the music))?$")
    private val unmute = Regex("^(?:unmute|sound (?:back )?on)(?: (?:it|this|the music))?$")
    private val back = Regex("^(?:go|skip|jump|rewind)(?: back)?(?: it| this)?(?: by)? $N (seconds?|secs?|minutes?|mins?)$")
    private val on = Regex("^(?:(?:go|skip|jump) (?:forward|ahead|on)|fast forward)(?: by)? $N (seconds?|secs?|minutes?|mins?)$")
    private val rewind = Regex("^rewind(?: $THIS)?(?: a (?:bit|little))?$|^(?:go|skip) back a (?:bit|little)$")
    private val forward = Regex("^fast forward(?: $THIS)?(?: a (?:bit|little))?$|^(?:go|skip) forward a (?:bit|little)$")
    private val fromTop = Regex("^(?:start|play|restart)(?: $THIS| the song)?(?: (?:again|over|from the (?:start|beginning|top)))+$|^restart(?: $THIS| the song)?$|^from the (?:top|start|beginning)$")
    private val skipMany = Regex("^(?:skip|next)(?: the next)? $N (?:songs|tracks|tunes|ones)$")
    private val stopAfter = Regex("^(?:stop|pause|turn off)(?: the music| playing| it)? (?:after|at the end of) (?:this|the)(?: (song|track|one|album))?$")
    private val stopIn = Regex("^(?:stop|pause|turn off)(?: the music| playing| it)? (?:in|after) (half an hour|(?:an|one) hour|$N (?:minutes?|mins?|hours?))$")
    private val pauseBit = Regex("^pause (?:it |this )?for (?:a|one) (?:bit|sec|second|minute|moment|while)$")
    private val repeatThis = Regex("^(?:repeat|loop) (?:this|it|that)(?: (?:song|track|one))?$|^(?:put|play) $THIS on (?:repeat|(?:a )?loop)$|^(?:on repeat|repeat one)$")
    private val repeatAll = Regex("^repeat(?: on| all| everything| the (?:queue|list|playlist|album))?$|^turn repeat on$|^turn on repeat$")
    private val repeatOff = Regex("^(?:repeat off|stop (?:repeating|looping)(?: $THIS)?|(?:turn|switch) (?:off repeat|repeat off)|dont repeat|don't repeat)$")
    private val shuffleOn = Regex("^(?:shuffle on|turn (?:on shuffle|shuffle on)|shuffle (?:it|this|these|them|the queue))$")
    private val shuffleOff = Regex("^(?:shuffle off|(?:turn|switch) (?:off shuffle|shuffle off)|stop shuffling|in order|play (?:it|this|them) in order)$")
    private val dislike = Regex("^(?:i )?(?:(?:dont|don't|do not|really dont|really don't) like|hate|cant stand|can't stand) (?:this|it|that)(?: (?:song|track|one))?$|^(?:never|dont|don't|do not)(?: ever)? play $THIS(?: (?:again|any ?more|ever))*$|^thumbs down$")
    private val unlike = Regex("^(?:unlike|unheart|unsave|unfavou?rite) (?:this|it|that)(?: (?:song|track|one))?$|^(?:remove|take|delete) $THIS (?:from|out of|off) (?:my |the )?(?:liked songs|likes|favou?rites|favs)$")
    private val addThis = Regex("^(?:add|put|save|stick) $THIS (?:to|in|into|on) (?:my |the )?(.+?)(?: playlist)?$")
    private val removeThis = Regex("^(?:remove|take|delete) $THIS (?:from|out of|off) (?:my |the )?(.+?)(?: playlist)?$")
    private val rename = Regex("^rename (?:my |the )?(?:playlist )?(.+?)(?: playlist)? (?:to|as) (.+)$")
    private val addSong = Regex("^(?:add|put|save|stick) (?!(?:this|it|that)\\b)(.+) (?:to|in|into|on) (?:my |the )?(.+?)(?: playlist)?$")
    private val bass = Regex("^(?:turn )?(?:the )?(more|less|up|down)?(?: ?the)? ?(bass|treble)(?: (up|down))?$")
    private val hushAndPlay = Regex("^(?:shut up|be quiet|stop talking|shush|hush) and (?:just )?play(?: (?:the |some )?(?:music|songs?))?$")
    private val somePlaylist = Regex("^(?:play|put on|shuffle|open) (?:a|my|one of my|any|some) playlists?$")
    private val radio = Regex("^(?:play|put on|turn on) (?:the |some |a )?radio(?: station)?(?: on)?$")
    private val louderToo = Regex("^((?:play|put on) .+) (louder|quieter)$")

    // said around something to play
    private val led = "(?:play |put on |put |start |queue )?"
    private val onRepeat = Regex("^$led(.+?) (?:on repeat|on (?:a )?loop|over and over(?: again)?)$")
    private val shuffled = Regex("^$led(.+?) (?:shuffled|on shuffle|in (?:a )?random order)$")
    private val upNext = Regex("^(?:queue(?: up)? (.+)|(?:add|put) (.+?) (?:to|in|on) (?:the |my )?(?:queue|up next)|(?:play|put) (.+?) (?:next|after (?:this|that)(?: (?:song|one|track))?))$")
    private val thenCut = Regex(",? (?:and )?(?:then|after that|followed by)(?: play| put on)? ")
    private val mixOf = Regex("^(?:(?:play|put on|make|give|do)(?: me| us)? )?(?:a |some )?mix of (.+)$")
    private val thenRx = Regex("^(?:play |put on )?(.+?),? (?:and then|then|followed by|and after that|and play)(?: play)? (.+)$")
    private val doAndPlay = Regex("^(.+?) and (?:then )?((?:play|put on) .+)$")
    private val howMany = Regex("^(?:play |put on )?$N (?:songs?|tracks?|tunes?) (?:by|from|of) (.+)$|^(?:play |put on )?$N (.+) (?:songs|tracks|tunes)$")
    private val howLong = Regex("^(?:play |put on )?(half an hour|(?:an|one) hour|$N (?:minutes|mins|hours)) of (.+)$")
    private val without = Regex("^(?:play |put on )?(.+?),? (?:but not|but no|without|except(?: for)?|apart from|minus) (?:any )?(.+)$")
    private val anythingBut = Regex("^(?:play |put on )?(?:(?:anything|something|some music|music|songs|stuff) (?:but|except|other than|apart from|not|less|not (?:so|too|as)|(?:that|which) (?:isnt|isn't|is not)|thats not|that's not) |no )(?:any )?(.+?)(?: music| songs| stuff)?$")
    private val feeling = Regex("^(?:im|i'm|i am|i feel|were|we're|we are|its|it's|it is|feeling) (?:(?:feeling|really|so|very|just|a bit|kind of|going|off|having|doing|in|at|on|to|for|out|a|an|the|some|my) )*(road trip|\\S+)$")
    private val somethingElse = Regex("^(?:play |put on )?(?:(?:something|anything) (?:else|different)|(?:a )?(?:different|another) (?:song|track|tune|one))$")
    private val anyMusic = Regex("^(?:play |put on )?(?:me |us )?(?:(?:a|any|the|some|my) )?(?:(?:best|top|good|biggest) )?(?:songs?|tunes?|tracks?|hits|stuff|something good|something nice)(?: on)?$|^put (?:some )?(?:music|tunes|songs|something) on$|^(?:i'm|im|i am) bored$")
    private val latestBy = Regex("^(?:play |put on )?(?:the )?(?:latest|newest|new)(?: (song|track|single|one|album|stuff|songs))? (?:by|from|of) (.+)$")
    private val year = Regex("^(?:play |put on )?(?:(?:some|something|anything|songs|music|tunes|stuff|hits) )*(?:from |out of )?(?:the )?(?:year )?((?:19|20)\\d\\d)(?: (?:songs|music|tunes|hits))?$")
    private val decades = mapOf("fifties" to 1950, "sixties" to 1960, "seventies" to 1970, "eighties" to 1980, "nineties" to 1990, "noughties" to 2000)
    private val decadeRx = Regex("^(?:19|20)?(\\d)0'?s$")
    private val beforeDecade = Regex("^(?:play |put on )?(?:(?:some|something|anything|songs|music|tunes|stuff|hits|from|the|of) )*")

    /** Other words for an ask it knows ("cheer me up" is something happy): the server's DjEveryday.SameAs, and what only the server's other rules know. */
    private val sameAs: List<Pair<Regex, String>> = listOf(
        Regex("^(?:i (?:cant|can't) hear (?:it|this|you)|crank (?:it|this|the music) up|crank up (?:the )?(?:volume|music)|pump (?:it|up the volume) ?(?:up)?|not loud enough)$") to "louder",
        Regex("^(?:(?:its|it's|this is|thats|that's) )?(?:too|way too|so) loud$") to "quieter",
        Regex("^(?:keep (?:this|that|the) vibe(?: going)?|more of (?:this|that|the same)|more like (?:this|that)|play (?:more like (?:this|that)|something (?:like (?:this|that)|similar)))$") to "play more by this artist",
        Regex("^play (?:the same|this|that) (?:artist|band|singer)$") to "play more by this artist",
        Regex("^play something new$") to "play something else",
        Regex("^not feeling (?:this|it)(?: one)?$") to "next",
        Regex("^(?:i need (?:some )?energy|wake me up|pump me up|get me going)$") to "play something energetic",
        Regex("^(?:cheer me up|make me happy|i need cheering up)$") to "play something happy",
        Regex("^(?:calm me down|help me (?:sleep|relax|unwind|chill(?: out)?|calm down|wind down)|i (?:cant|can't) sleep|i need to (?:relax|unwind|chill))$") to "play something chill",
        Regex("^(?:help me (?:focus|study|concentrate|work)|i need to (?:focus|study|concentrate|work))$") to "play something for focus",
        Regex("^(?:(?:i want to|i wanna|lets|let's|let us) (?:dance|party)|(?:lets|let's) get the party started)$") to "play party music",
        Regex("^play the (?:full|whole|entire) album$") to "play this album",
        Regex("^(?:turn (?:it|this|the music|the song) off|turn off(?: the music| the song)?|shut it off|switch (?:it|the music) off|stop playing(?: music)?)$") to "pause",
        Regex("^(?:turn (?:it|the volume|the music) all the way up|(?:full|max|maximum) volume)$") to "volume 100",
        Regex("^half volume$") to "volume 50",
        Regex("^(?:(?:skip|next)(?: (?:skip|next))+|boring|(?:im|i'm|i am) (?:sick|tired|bored) of (?:this|it)(?: (?:song|one|track))?|change (?:the|this) (?:song|track|tune|music)|change it)$") to "next",
        Regex("^play (?:some )?new (?:music|songs|tunes|stuff)$") to "play something new",
        Regex("^play more like (?:this|that) (?:artist|band|singer)$") to "play more like this",
        Regex("^stop talking (?:between|over|in between)(?: the| my)? (?:songs|music|tracks)$|^(?:turn|switch) (?:off the dj|the dj off)$") to "dj off",
        Regex("^(?:find|find me|search for|look for|look up) (?!.*\\b(?:playlist|lyrics|settings)\\b)(.+)$") to "play \$1",
        Regex("^(play .+?) from the (?:start|beginning|top)$") to "\$1",
        Regex("^((?:play|put on) .+?) (?:and then|then|and) (?:turn (?:it|the volume|the music) up|make it louder|volume up|louder)$") to "\$1 louder",
        Regex("^((?:play|put on) .+?) (?:and then|then|and) (?:turn (?:it|the volume|the music) down|make it quieter|volume down|quieter)$") to "\$1 quieter",
        Regex("^(play .+?) but (?:quietly|quieter|quiet)$") to "\$1 quieter",
        Regex("^(play .+?) but (?:louder|loud|loudly)$") to "\$1 louder",
        Regex("^(?:play )?(?:a |any )?random(?: (?:song|track|tune|music|one|songs))?$|^play (?:a |any )?random (?:song|track|tune|music|one|songs)$|^you (?:choose|decide)$") to "play music",
    )
    private val sleepTimer = Regex("^(?:set |start |put on )?(?:a |the )?sleep (?:timer(?: (?:for|of))?|in) $N (?:minutes?|mins?)$")
    private val sleepOff = Regex("^(?:cancel|stop|turn off|clear) (?:the |my )?sleep timer$|^sleep timer off$")
    private val sleepWhen = Regex("^(?:set |start |put on )?(?:a |the )?sleep timer$")
    private val djOn = Regex("^(?:turn (?:on the dj|the dj on)|dj on)$")
    private val thisAlbum = Regex("^(?:play|put on|shuffle) (?:the (?:rest of )?)?(?:this|that) album$")
    private val speed = listOf(Regex("^(?:slow (?:it|this) down|slow down)$") to "-", Regex("^(?:speed (?:it|this) up|speed up)$") to "+", Regex("^(?:back to )?(?:normal|regular) speed$") to "1")
    private val genreOf = Regex("^(?:what|which) (?:genre|kind of music|style|type of music) is $THIS$")
    private val have = Regex("^(?:do i have|have i got|have you got|do you have|is|are)(?: any| anything by| any songs by| some)? (.+?)(?: (?:in|on) (?:my|the) (?:library|phone|music))?$")
    private val howManySongs = Regex("^how many songs (?:do i have|have i got)$")
    private val openPage = Regex("^(?:open|show(?: me)?|go to) (?:the |my )?(library|settings|playlists|albums|artists|songs|downloads|home|search)$")

    /** [w]: what was said, tidied but whole. Null: the names ([OfflineAsk]) know better. [again] asks a part of it. */
    fun answer(w0: String, why: OfflineAsk.Why, lib: OfflineAsk.Lib, playing: Track?, again: (String) -> DjAskAnswer): DjAskAnswer? {
        if (w0 == "dj off") return OfflineAsk.said(DjAskDo.DJOFF, "")
        if (w0 == "dj on") return OfflineAsk.said(DjAskDo.DJON, "")
        val w = polite.replace(w0, "")
        if (w.isEmpty() || w.length > 120) return null
        val say = OfflineAsk::said; val control = OfflineAsk::control
        fun steps(line: String, vararg s: DjAskStep) = DjAskAnswer(s[0].doThis, line, intent = OfflineAsk.INTENT, steps = s.toList())
        fun step(d: DjAskDo) = DjAskStep(d)

        val named = Regex("^(?:play|put on) ").replace(w, "").let { OfflineAsk.isNamed(it, lib) }
        if (!named) for ((rx, ask) in sameAs) if (rx.matches(w)) rx.replace(w, ask).let { if (it != w) return again(it) }
        sleepTimer.matchEntire(w)?.let { m -> val n = num(m.groupValues[1]); if (n > 0) return control("sleep", "$n").copy(say = "I'll stop in $n ${if (n == 1) "minute" else "minutes"}.") }
        if (sleepOff.matches(w)) return control("sleep", "off").copy(say = "The sleep timer is off.")
        if (sleepWhen.matches(w)) return say(DjAskDo.NONE, "For how long? Say stop in 30 minutes.")
        if (djOn.matches(w)) return say(DjAskDo.DJON, "")
        speed.firstOrNull { it.first.matches(w) }?.let { return control("speed", it.second) }
        openPage.matchEntire(w)?.let { return control("open", it.groupValues[1]) }
        if (genreOf.matches(w)) return say(DjAskDo.NONE, if (playing == null) "Nothing's playing right now." else if (playing.genre.isBlank()) "Its genre isn't written down." else "It's ${playing.genre.trim()}.")
        if (howManySongs.matches(w)) return say(DjAskDo.NONE, lib.songs().size.let { if (it == 1) "You've got 1 song." else "You've got $it songs." })
        if (playing != null && thisAlbum.matches(w) && playing.album.isNotBlank()) {
            val l = OfflineAsk.pool(why, lib).filter { it.album == playing.album && it.albumArtist == playing.albumArtist }.sortedWith(compareBy({ it.discNo }, { it.trackNo }))
            if (l.isNotEmpty()) return OfflineAsk.play(l, playing.album, w.startsWith("shuffle"), "${OfflineAsk.because(why)}playing ${playing.album}.")
        }
        have.matchEntire(w)?.let { m ->
            val asked = m.groupValues[1]; val q = OfflineAsk.fold(asked); val songs = lib.songs()
            val theirs = songs.filter { OfflineAsk.artistKey(it) == q }
            if (theirs.isNotEmpty()) return say(DjAskDo.NONE, "Yes, ${theirs.size} ${if (theirs.size == 1) "song" else "songs"} by ${theirs[0].artist}.")
            songs.firstOrNull { OfflineAsk.fold(it.title) == q }?.let { return say(DjAskDo.NONE, "Yes, ${DjNames.title(it.title)}, by ${DjNames.who(it.artist)}.") }
            if (!w.startsWith("is ") && !w.startsWith("are ")) return say(DjAskDo.NONE, "I can't see $asked in your library.")
        }

        // about the song on now, from its own tags
        if (w == "play") return say(DjAskDo.RESUME, "")
        if (hello.matches(w)) return say(DjAskDo.NONE, "Hello. What shall I play?")
        if (help.matches(w)) return say(DjAskDo.NONE, "Ask me for a song, an artist, a playlist or a mood. Or say skip, louder, or add this to a playlist.")
        if (DjConversation.isGoodbye(w)) return say(DjAskDo.NONE, "Anytime.")
        if (whatsNext.matches(w)) return control("whatsnext", "")
        val fact = when { whoIsThis.matches(w) -> 0; whatIsThis.matches(w) -> 1; albumOf.matches(w) -> 2; yearOf.matches(w) -> 3; lengthOf.matches(w) -> 4; else -> -1 }
        if (fact >= 0) {
            val t = playing ?: return say(DjAskDo.NONE, "Nothing's playing right now.")
            val secs = (t.durationMs / 1000).toInt()
            return say(DjAskDo.NONE, when (fact) {
                0 -> "That's ${DjNames.who(t.artist)}."
                1 -> "This is ${DjNames.title(t.title)}, by ${DjNames.who(t.artist)}."
                2 -> if (t.album.isBlank()) "Its album isn't written down." else "It's from ${t.album.trim()}."
                3 -> if (t.year in 1900..2100) "It's from ${t.year}." else "Its year isn't written down."
                else -> if (secs <= 0) "Its length isn't written down." else if (secs < 60) "$secs seconds." else "${secs / 60} ${if (secs < 120) "minute" else "minutes"}${if (secs % 60 == 0) "" else " ${secs % 60}"}."
            })
        }

        if (tellMe.matches(w)) return say(DjAskDo.NONE, if (playing == null) "Nothing's playing right now." else "This is ${DjNames.title(playing.title)}, by ${DjNames.who(playing.artist)}" +
            (if (playing.album.isBlank()) "" else ", from ${playing.album.trim()}") + (if (playing.year in 1900..2100) ", ${playing.year}." else "."))

        // the controls
        volumeTo.matchEntire(w)?.let { m ->
            val n = num(m.groupValues[1]); val up = w.startsWith("turn ") && " up to " in w && n in 1..11
            return control("volume", (if (up) n * 10 else n).coerceIn(0, 100).toString())
        }
        if (mute.matches(w)) return control("volume", "0")
        if (unmute.matches(w)) return control("volume", "back")
        fun secs(m: MatchResult) = num(m.groupValues[1]) * if (m.groupValues[2].startsWith("m")) 60 else 1
        back.matchEntire(w)?.let { return control("skip", "-${secs(it)}") }
        on.matchEntire(w)?.let { return control("skip", "${secs(it)}") }
        if (rewind.matches(w)) return control("skip", "-15")
        if (forward.matches(w)) return control("skip", "30")
        if (fromTop.matches(w)) return control("seek", "0")
        skipMany.matchEntire(w)?.let { m -> val n = num(m.groupValues[1]); if (n in 2..10) return steps("", *Array(n) { step(DjAskDo.NEXT) }) }
        stopAfter.matchEntire(w)?.let { m -> val a = m.groupValues[1] == "album"; return control("sleep", if (a) "album" else "song").copy(say = "I'll stop after this ${if (a) "album" else "song"}.") }
        stopIn.matchEntire(w)?.let { m -> val n = minutes(m.groupValues[1]); if (n > 0) return control("sleep", "$n").copy(say = "I'll stop in $n ${if (n == 1) "minute" else "minutes"}.") }
        if (pauseBit.matches(w)) return say(DjAskDo.PAUSE, "")
        if (repeatOff.matches(w)) return steps("Repeat's off.", DjAskStep(DjAskDo.REPEAT, title = "off"))
        if (repeatThis.matches(w)) return steps("Repeating this song.", DjAskStep(DjAskDo.REPEAT, title = "one"))
        if (repeatAll.matches(w)) return steps("Repeat's on.", DjAskStep(DjAskDo.REPEAT, title = "all"))
        if (shuffleOff.matches(w)) return steps("Shuffle's off.", DjAskStep(DjAskDo.SHUFFLE, shuffle = false))
        if (shuffleOn.matches(w)) return steps("Shuffle's on.", DjAskStep(DjAskDo.SHUFFLE, shuffle = true))
        bass.matchEntire(w)?.let { m ->
            val less = m.groupValues[1] in setOf("less", "down") || m.groupValues[3] == "down"
            if (m.groupValues[1].isNotEmpty() || m.groupValues[3].isNotEmpty()) return control("eq", m.groupValues[2] + if (less) "-" else "+").copy(say = "${if (less) "Less" else "More"} ${m.groupValues[2]}.")
        }
        if (hushAndPlay.matches(w)) return steps("", step(DjAskDo.DJOFF), step(DjAskDo.RESUME))
        if (dislike.matches(w)) return say(DjAskDo.NEXT, "Fair enough, skipped.")

        // the song playing and their playlists (kept on the phone, sent on when the server is back)
        if (unlike.matches(w)) return if (playing == null) say(DjAskDo.NONE, "Nothing's playing right now.")
            else DjAskAnswer(DjAskDo.UNFAVOURITE, "${DjNames.title(playing.title)} is out of your liked songs.", listOf(OfflineAsk.songOf(playing)), intent = OfflineAsk.INTENT)
        if (!OfflineAsk.likes(w)) (addThis.matchEntire(w) ?: removeThis.matchEntire(w))?.let { m ->
            if (m.groupValues[1].let { it == "queue" || it == "up next" }) return@let
            if (playing == null) return say(DjAskDo.NONE, "Nothing's playing right now.")
            val (name, songs) = OfflineAsk.playlistOf(m.groupValues[1], lib) ?: return say(DjAskDo.NONE, "I can't find a playlist called ${m.groupValues[1]}.")
            val out = removeThis.matches(w); val inIt = songs.any { it.path == playing.path }
            if (out != inIt) return say(DjAskDo.NONE, if (out) "${DjNames.title(playing.title)} isn't in $name." else "${DjNames.title(playing.title)} is in $name already.")
            return steps(if (out) "${DjNames.title(playing.title)} is out of $name." else "Added ${DjNames.title(playing.title)} to $name.",
                DjAskStep(if (out) DjAskDo.REMOVEFROMPLAYLIST else DjAskDo.ADDTOPLAYLIST, listOf(OfflineAsk.songOf(playing)), playlist = name))
        }
        rename.matchEntire(w)?.let { m ->
            val old = OfflineAsk.playlistOf(m.groupValues[1], lib)?.first ?: return@let
            val to = m.groupValues[2].split(' ').joinToString(" ") { it.replaceFirstChar { c -> c.uppercase() } }
            if (lib.playlists().any { it.first != old && it.first.equals(to, true) }) return say(DjAskDo.NONE, "You already have a playlist called $to.")
            return steps("Done, it's called $to now.", DjAskStep(DjAskDo.RENAMEPLAYLIST, title = to, playlist = old))
        }
        addSong.matchEntire(w)?.let { m ->
            val (name, songs) = OfflineAsk.playlistOf(m.groupValues[2], lib) ?: return@let
            val a = again("play " + m.groupValues[1])
            if (a.doThis != DjAskDo.PLAY || a.shuffle || a.songs[0].title != a.title) return say(DjAskDo.NONE, "I can't find ${m.groupValues[1]} ${OfflineAsk.where(why)}.")
            val song = a.songs[0]
            return if (songs.any { it.path == song.path }) say(DjAskDo.NONE, "${DjNames.title(song.title)} is in $name already.") else steps("Added ${DjNames.title(song.title)} to $name.", DjAskStep(DjAskDo.ADDTOPLAYLIST, listOf(song), playlist = name))
        }
        if (somePlaylist.matches(w)) lib.playlists().filter { it.second.isNotEmpty() }.let { l ->
            if (l.size == 1) return again("play my ${l[0].first} playlist")
            if (l.isNotEmpty()) return say(DjAskDo.NONE, "Which one? Say play and its name: ${l.take(3).joinToString { it.first }}.")
        }
        if (radio.matches(w)) return say(DjAskDo.NONE, if (why == OfflineAsk.Why.NO_SIGNAL) "The radio needs a signal." else "I couldn't reach the server for the radio.")

        // a name of theirs said whole is that name, whatever the words mean otherwise ("Then He Kissed Me", "Without Me")
        val name = Regex("^(?:play|put on) ").replace(w, "")
        if (OfflineAsk.isNamed(name, lib)) return null

        fun plays(a: DjAskAnswer) = a.doThis == DjAskDo.PLAY && a.songs.isNotEmpty()
        /** The songs meant: a song's answer carries the rest of the phone's music behind it. */
        fun meant(a: DjAskAnswer) = if (a.songs[0].title == a.title && !a.shuffle) a.songs.take(1) else a.songs
        onRepeat.matchEntire(w)?.let { m ->
            val a = again("play " + m.groupValues[1]); if (!plays(a)) return a
            return a.copy(say = a.say.trimEnd('.') + ", on repeat.", steps = a.allSteps + DjAskStep(DjAskDo.REPEAT, title = if (meant(a).size == 1) "one" else "all"))
        }
        // "adele or kendrick": one of the two
        either.matchEntire(w)?.let { m -> m.groupValues.drop(1).shuffled().map { again("play $it") }.firstOrNull { plays(it) }?.let { return it } }
        shuffled.matchEntire(w)?.let { return again("shuffle " + it.groupValues[1]) }
        // "a mix of country and dance": both, one after the other
        mixOf.matchEntire(w)?.groupValues?.get(1)?.split(" and ")?.takeIf { l -> l.all { OfflineAsk.isMood(it) } }?.let { kinds ->
            val got = kinds.map { again("play something $it") }; val some = got.filter(::plays)
            if (some.size < 2) return some.firstOrNull() ?: got[0]
            val by = lib.songs().associateBy { it.path }; val both = kinds.joinToString(" and ")
            return OfflineAsk.play(OfflineAsk.mix(why, lib, some.flatMap { it.songs }.mapNotNull { by[it.path] }.distinctBy { it.path }), both.replaceFirstChar { it.uppercase() }, false, "${OfflineAsk.because(why)}a mix of $both.")
        }
        upNext.matchEntire(w)?.let { m ->
            val what = m.groupValues.drop(1).first { it.isNotEmpty() }
            // "queue humble then breathe": each in its turn (the rest of the phone's music came in between)
            val row = what.split(thenCut)
            if (row.size in 2..10) row.map { again("play $it") }.takeIf { it.all(::plays) }?.let { got ->
                val l = got.flatMap { a -> meant(a).let { if (a.shuffle) it.shuffled() else it }.take(20) }.distinctBy { it.path }
                return DjAskAnswer(DjAskDo.UPNEXT, got.joinToString(", then ") { DjNames.title(it.title) } + ", up next.", l, got[0].title, intent = OfflineAsk.INTENT)
            }
            val a = again("play $what"); if (!plays(a)) return a
            val l = meant(a).let { if (a.shuffle) it.shuffled() else it }.take(20)
            return DjAskAnswer(DjAskDo.UPNEXT, if (l.size == 1) "${DjNames.title(l[0].title)} by ${DjNames.who(l[0].artist)} is next." else "${a.title} is next.", l, a.title, intent = OfflineAsk.INTENT)
        }
        louderToo.matchEntire(w)?.let { m ->
            val a = again(m.groupValues[1])
            return a.copy(steps = a.allSteps + step(if (m.groupValues[2] == "louder") DjAskDo.VOLUMEUP else DjAskDo.VOLUMEDOWN))
        }
        doAndPlay.matchEntire(w)?.let { m ->
            if (w.startsWith("play ") || w.startsWith("put on ")) return@let
            val a = again(m.groupValues[1]); val b = again(m.groupValues[2])
            if (a.doThis != DjAskDo.NONE && a.doThis != DjAskDo.PLAY) return b.copy(steps = a.allSteps + b.allSteps)
        }
        thenRx.matchEntire(w)?.let { m ->
            val a = again("play " + m.groupValues[1]); val b = again("play " + m.groupValues[2])
            if (!plays(a)) return a
            if (!plays(b)) return a.copy(say = "${a.say} I can't find ${m.groupValues[2]} to play after it.")
            val both = meant(a) + meant(b); val have = both.mapTo(HashSet()) { it.path }
            return a.copy(songs = (both + a.songs.filter { it.path !in have }).take(OfflineAsk.MAX), title = "${a.title}, then ${b.title}", shuffle = false, say = "${a.say.trimEnd('.')}, then ${DjNames.title(b.title)}.")
        }
        howMany.matchEntire(w)?.let { m ->
            val g = m.groupValues; val a = again("play " + g[2].ifEmpty { g[4] }); if (!plays(a)) return a
            return a.copy(songs = (if (a.shuffle) a.songs.shuffled() else a.songs).take(num(g[1].ifEmpty { g[3] }).coerceAtLeast(1)))
        }
        val all = OfflineAsk.pool(why, lib)
        howLong.matchEntire(w)?.let { m ->
            val a = again("play " + m.groupValues.last()); if (!plays(a)) return a
            var left = minutes(m.groupValues[1]) * 60_000L; val by = all.associateBy { it.path }
            return a.copy(songs = (if (a.shuffle) a.songs.shuffled() else a.songs).takeWhile { s -> (left > 0).also { left -= by[s.path]?.durationMs ?: 200_000L } })
        }
        val because = OfflineAsk.because(why)
        (without.matchEntire(w)?.let { it.groupValues[1] to it.groupValues[2] } ?: anythingBut.matchEntire(w)?.let { "" to it.groupValues[1] })?.let { (what, no) ->
            val fits = OfflineAsk.kept(no, all) ?: return@let
            if (what.isEmpty()) return OfflineAsk.play(OfflineAsk.mix(why, lib, all.filter(fits)), "No $no", false, "${because}here's some music, nothing $no.")
            val a = again("play $what"); if (!plays(a)) return a
            val by = all.associateBy { it.path }; val left = a.songs.filter { s -> by[s.path]?.let(fits) ?: true }
            return if (left.isEmpty()) say(DjAskDo.NONE, "${because}nothing's left without $no.") else a.copy(songs = left, say = "${a.say.trimEnd('.')}, leaving out $no.")
        }
        if (feeling.matchEntire(w)?.groupValues?.get(1)?.let { OfflineAsk.isMood(it) } == true) return again("play something " + feeling.matchEntire(w)!!.groupValues[1])
        if (somethingElse.matches(w)) {
            val other = all.filter { playing == null || primaryArtist(it.artist) != primaryArtist(playing.artist) }
            if (other.isNotEmpty()) return OfflineAsk.play(OfflineAsk.mix(why, lib, other), "Something different", false, "${because}something different.")
        }
        if (anyMusic.matches(w)) return again("play music")
        latestBy.matchEntire(w)?.let { m ->
            val theirs = OfflineAsk.by(m.groupValues[2], all).filter { it.year > 0 }; val top = theirs.maxByOrNull { it.year } ?: return again("play " + m.groupValues[2])
            val l = if (m.groupValues[1] in setOf("song", "track", "single", "one")) listOf(top) else theirs.filter { it.year == top.year && it.album == top.album }.sortedWith(compareBy({ it.discNo }, { it.trackNo }))
            return OfflineAsk.play(l, top.album.ifBlank { top.title }, false, "${because}the newest I've got by ${top.artist}.")
        }
        // a year, or a decade with a genre or not
        fun era(from: Int, to: Int, called: String, also: (Track) -> Boolean): DjAskAnswer {
            val l = all.filter { it.year in from..to && also(it) }
            return if (l.isEmpty()) say(DjAskDo.NONE, "${because}I can't find anything from $called ${OfflineAsk.where(why)}.")
                else OfflineAsk.play(OfflineAsk.mix(why, lib, l), called.removePrefix("the ").replaceFirstChar { it.uppercase() }, false, "${because}music from $called.")
        }
        year.matchEntire(w)?.let { m -> val y = m.groupValues[1].toInt(); return era(y, y, "$y") { true } }
        val rest = beforeDecade.replace(w, "").split(' ')
        val at = rest.indexOfFirst { it in decades || decadeRx.matches(it) }
        if (at >= 0) {
            val d = decades[rest[at]] ?: (decadeRx.matchEntire(rest[at])!!.groupValues[1].toInt() * 10).let { if (rest[at].startsWith("20") && rest[at].length > 4) 2000 + it else if (it < 30 && !rest[at].startsWith("19")) 2000 + it else 1900 + it }
            val kind = rest.filterIndexed { i, x -> i != at && x !in setOf("music", "songs", "tunes", "hits", "stuff", "the", "some", "old", "vibes") }.joinToString(" ")
            if (kind.isEmpty() || OfflineAsk.isGenre(kind)) return era(d, d + 9, "the ${d % 100}s".replace("the 0s", "the 2000s") + if (kind.isEmpty()) "" else " ($kind)") { kind.isEmpty() || OfflineAsk.saysGenre(it.genre, kind) }
        }
        return null
    }

    private fun minutes(s: String): Int = when { s == "half an hour" -> 30; s.endsWith(" hour") -> 60; else -> num(s.substringBeforeLast(' ')) * if (s.contains("hour")) 60 else 1 }

    private val aSongBy = Regex("^(?:(?:a|any|another|one|some|the|all|anything|something) )*(?:(?:next|best|top|biggest|good|nice|new|else|the) )*(?:songs?|tracks?|tunes?|one|hits|stuff|music|good|nice|else|anything|something) (?:by|from|of) (.+)$")
    private val bestOf = Regex("^(?:the )?(?:best|top|biggest)(?: (?:songs?|hits))? (?:by|from|of) (.+)$")
    private val thatSong = Regex("^that (.+?) (?:song|track|tune|one)(?: (?:called )?(.+))?$")
    private val allOf = Regex("^all (?:the |my |of )*(.+?)(?: songs| tracks| tunes| music| stuff)?$")
    private val called = Regex("^(?:the |my |a )?(?:playlist|song|artist|band) (?:called|named) (.+)$")
    private val theOne = Regex("^the (.+) (?:one|playlist)$")
    private val possessive = Regex("^(.+?)'s (.+)$")

    /** Other ways to say a name, tried once the words themselves name nothing here ("that corona song", "the prodigy breathe" is [OfflineAsk]'s). */
    fun otherWords(s: String): List<String> = listOfNotNull(
        thatSong.matchEntire(s)?.let { m -> if (m.groupValues[2].isEmpty()) m.groupValues[1] else "${m.groupValues[2]} by ${m.groupValues[1]}" },
        bestOf.matchEntire(s)?.groupValues?.get(1), aSongBy.matchEntire(s)?.groupValues?.get(1), called.matchEntire(s)?.groupValues?.get(1), allOf.matchEntire(s)?.groupValues?.get(1),
        theOne.matchEntire(s)?.groupValues?.get(1), possessive.matchEntire(s)?.let { "${it.groupValues[2]} by ${it.groupValues[1]}" }).filter { it.isNotBlank() && it != s }
}
