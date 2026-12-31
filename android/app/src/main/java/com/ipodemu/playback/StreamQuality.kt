package com.ipodemu.playback

/**
 * Lower quality on a weak signal (F5), pure and unit-tested. The measured throughput of the streams picks the version of the NEXT songs: under [LOW_BPS] Jellyfin's
 * Opus 128k conversion, above [HIGH_BPS] the original FLAC, in between whatever is in use. It is only looked at between songs (a song never changes version while
 * it plays), and a song kept on the phone is never converted ([PlaySource]). Only for "Streaming quality: Automatic"; Always full and Data saver stay as chosen.
 */
object StreamQuality {
    enum class Pick { FLAC, OPUS }

    const val LOW_BPS = 1_500_000L
    const val HIGH_BPS = 4_000_000L
    /** The bitrate of the small version. */
    const val OPUS_BPS = 128_000

    /** Fewer bytes than this downloaded and the meter is still guessing (its start value is an average for the country, which can read as a weak line). */
    const val MIN_MEASURED_BYTES = 2L * 1024 * 1024

    /** The version to use from the measurement [bps] (bits per second; 0 or less: nothing measured), given the one in use. Not before [MIN_MEASURED_BYTES] were [measuredBytes]. */
    fun pick(bps: Long, current: Pick, measuredBytes: Long = Long.MAX_VALUE, heldAtBytes: Long = 0): Pick = when {
        bps <= 0 || measuredBytes - heldAtBytes < MIN_MEASURED_BYTES -> current
        bps < LOW_BPS -> Pick.OPUS
        bps > HIGH_BPS -> Pick.FLAC
        else -> current
    }

    /** Whether [uri] is the Opus conversion ([com.ipodemu.library.JellyfinPaths.opusUrl]). */
    fun isOpusUri(uri: String) = uri.contains("/universal") && uri.contains("AudioCodec=opus")

    /** The small copy is made while it is sent, so its length is not known and there is no jumping in it: every seek began the song again, and a live station
     *  went back to its first seconds up to four times (seen 31 Dec on a weak line). Only the copy that is whole on the phone, or one the player says it can
     *  jump in, is left as it is. */
    fun jumpNeedsOther(uri: String, seekable: Boolean, whole: Boolean) = isOpusUri(uri) && !seekable && !whole

    /** A song on the Opus copy that failed to load or play is tried once more on the original stream; the copy is only a saving, never a reason to go silent. */
    fun retryOnFlac(uri: String, alreadyRetried: Boolean) = isOpusUri(uri) && !alreadyRetried

    /** The server answers, but cannot make the small copy (its converter is missing or fails: a 500, not the 502 to 504 of a server that is away). After one
     *  quick second try the original plays ([retryOnFlac]). It was asked for again for over two minutes like a lost line, so on a weak line every song
     *  stayed silent, was put back, and the next one did the same (the weak walk, 27 Dec). */
    fun copyWontCome(uri: String, httpCode: Int, errorCount: Int) = isOpusUri(uri) && httpCode in 500..599 && httpCode !in 502..504 && errorCount >= 2

    /** A line known to be weak (failures, a network Android has not validated, a slow measurement: [SignalState]) streams the small copy at once,
     *  rather than first trying a lossless file it can't keep up with (owner, 9 Dec: "…"). A good line
     *  keeps what the measurement chose, so it goes back to full quality once the meter has seen a fast line. */
    fun withSignal(measured: Pick, signal: SignalState): Pick = if (signal == SignalState.ONLINE) measured else Pick.OPUS

    /** Whether streamed songs are converted to Opus now: only when Settings says Automatic (0) and the line is weak. */
    fun opusNow(setting: Int, auto: Pick): Boolean = setting == 0 && auto == Pick.OPUS
}
