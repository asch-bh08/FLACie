package com.ipodemu.playback

/**
 * A name as the ear hears it (24 Dec, 4i7): the twin of FLACie.Core's DjSoundsLike, for when the phone understands a request by itself ([OfflineAsk]). Speech
 * recognition writes what a name sounds like, not how it is spelt: letters said one by one are written out, numbers become words, and every run of vowels
 * counts as one. Pure, unit-tested against the same names as the server's.
 */
object DjSoundsLike {
    private val spelt = mapOf('b' to "bee", 'c' to "see", 'd' to "dee", 'f' to "ef", 'g' to "jee", 'h' to "aich", 'j' to "jay", 'k' to "kay", 'l' to "el", 'm' to "em", 'n' to "en", 'p' to "pee",
        'q' to "kew", 'r' to "ar", 's' to "es", 't' to "tee", 'v' to "vee", 'w' to "doubleyou", 'x' to "ex", 'z' to "zed")
    private val digits = listOf("zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine")
    private val vowels = Regex("[aeiouy]+")
    private val doubled = Regex("(.)\\1+")
    private val softC = Regex("c(?=[eiy])")
    private val softG = Regex("g(?=[eiy])")
    private val hardC = Regex("c(?!h)")

    /** The rough sound of [name], or "" for nothing to hear. */
    fun key(name: String): String = OfflineAsk.memo.get()?.sounds?.getOrPut(name) { keyNow(name) } ?: keyNow(name)
    private fun keyNow(name: String): String {
        val b = StringBuilder()
        for (w in OfflineAsk.fold(name).split(' ')) {
            if (w.isEmpty() || w == "the") continue
            if (w.length <= 3 && w.all { it in spelt }) w.forEach { b.append(spelt[it]) }
            else w.forEach { b.append(if (it in '0'..'9') digits[it - '0'] else it.toString()) }
        }
        var s = b.toString().replace("ph", "f").replace("ck", "k").replace("wh", "w").replace("kn", "n").replace("qu", "kw").replace("x", "ks").replace("z", "s")
        s = hardC.replace(softG.replace(softC.replace(s, "s"), "j"), "k")
        return doubled.replace(vowels.replace(s, "a"), "$1")
    }

    /** How alike two sounds are, 0 to 1. */
    fun alike(a: String, b: String): Double {
        if (a.isEmpty() || b.isEmpty()) return 0.0
        val most = maxOf(a.length, b.length)
        if (kotlin.math.abs(a.length - b.length) * 2 > most) return 0.0
        return 1.0 - distance(a, b).toDouble() / most
    }

    /** The one of [names] that sounds like [said]: at least [least] alike and clearly nearer than any other; null when none is, or two are as near. */
    fun nearest(said: String, names: Iterable<String>, least: Double): String? {
        val key = key(said)
        if (key.length < 5) return null   // too short to tell apart by ear (Halo and Hello)
        var best: String? = null; var bestKey: String? = null; var top = 0.0; var second = 0.0
        for (n in names) {
            val k = key(n); val x = alike(key, k)
            if (x > top) { if (k != bestKey) second = top; best = n; bestKey = k; top = x }
            else if (x > second && k != bestKey) second = x
        }
        return best.takeIf { top >= least && top - second >= 0.04 }
    }

    private fun distance(a: String, b: String): Int {
        var prev = IntArray(b.length + 1) { it }; var cur = IntArray(b.length + 1)
        for (i in 1..a.length) {
            cur[0] = i
            for (j in 1..b.length) cur[j] = minOf(cur[j - 1] + 1, prev[j] + 1, prev[j - 1] + if (a[i - 1] == b[j - 1]) 0 else 1)
            val t = prev; prev = cur; cur = t
        }
        return prev[b.length]
    }
}
