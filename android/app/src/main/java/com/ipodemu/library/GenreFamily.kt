package com.ipodemu.library

/**
 * Which scenes a genre tag belongs to, so tags that name one scene in different words count as near ("Dance-Punk" is indie and electronic). The web's
 * FLACie.Core/GenreFamily.cs, word for word (4j9, 24 Dec).
 */
object GenreFamily {
    private val words = listOf(
        "indie" to listOf("indie"), "indie rock" to listOf("indie"), "indie pop" to listOf("indie"), "alternative rock" to listOf("indie", "rock"), "alternative" to listOf("indie", "rock"), "alt" to listOf("indie", "rock"), "post-punk" to listOf("indie"), "post punk" to listOf("indie"), "new wave" to listOf("indie", "electronic"),
        "dance-punk" to listOf("indie", "electronic"), "dance punk" to listOf("indie", "electronic"), "garage rock" to listOf("indie", "rock"), "britpop" to listOf("indie", "rock"),
        "new rave" to listOf("indie", "electronic"), "electroclash" to listOf("indie", "electronic"), "shoegaze" to listOf("indie"), "emo" to listOf("indie", "rock"), "indietronica" to listOf("indie", "electronic"),
        "electronic" to listOf("electronic"), "electronica" to listOf("electronic"), "electro" to listOf("electronic"), "edm" to listOf("electronic", "dance"), "house" to listOf("electronic", "dance"),
        "techno" to listOf("electronic", "dance"), "trance" to listOf("electronic", "dance"), "dance" to listOf("dance"), "eurodance" to listOf("dance", "electronic"), "big beat" to listOf("electronic", "dance"),
        "breakbeat" to listOf("electronic", "dance"), "drum and bass" to listOf("electronic", "dance"), "drum & bass" to listOf("electronic", "dance"), "dnb" to listOf("electronic", "dance"),
        "dubstep" to listOf("electronic", "dance"), "rave" to listOf("electronic", "dance"), "hardcore" to listOf("electronic", "dance"), "hardcore punk" to listOf("rock"), "post-hardcore" to listOf("rock"), "melodic hardcore" to listOf("rock"), "gabber" to listOf("electronic", "dance"), "synthpop" to listOf("electronic", "indie"),
        "synth-pop" to listOf("electronic", "indie"), "synth pop" to listOf("electronic", "indie"), "disco" to listOf("dance", "pop"), "nu-disco" to listOf("dance", "electronic"),
        "idm" to listOf("electronic"), "ambient" to listOf("electronic", "chill"), "downtempo" to listOf("electronic", "chill"), "trip hop" to listOf("electronic", "chill"), "trip-hop" to listOf("electronic", "chill"),
        "chillout" to listOf("chill", "electronic"), "lo-fi" to listOf("chill"), "lofi" to listOf("chill"), "garage" to listOf("electronic", "dance"),
        "pop" to listOf("pop"), "dance pop" to listOf("pop", "dance"), "dance-pop" to listOf("pop", "dance"), "electropop" to listOf("pop", "electronic"), "teen pop" to listOf("pop"), "k-pop" to listOf("pop"),
        "hip hop" to listOf("hiphop"), "hip-hop" to listOf("hiphop"), "rap" to listOf("hiphop"), "trap" to listOf("hiphop"), "grime" to listOf("hiphop"), "drill" to listOf("hiphop"),
        "r&b" to listOf("rnb"), "rnb" to listOf("rnb"), "soul" to listOf("rnb"), "funk" to listOf("rnb", "dance"), "neo soul" to listOf("rnb"),
        "rock" to listOf("rock"), "classic rock" to listOf("rock"), "hard rock" to listOf("rock"), "metal" to listOf("rock"), "heavy metal" to listOf("rock"), "punk" to listOf("rock", "indie"), "grunge" to listOf("rock"),
        "prog" to listOf("rock"), "folk" to listOf("folk"), "singer-songwriter" to listOf("folk"), "acoustic" to listOf("folk"), "country" to listOf("folk"), "americana" to listOf("folk"),
        "jazz" to listOf("jazz"), "blues" to listOf("blues"), "classical" to listOf("classical"), "reggae" to listOf("reggae"), "ska" to listOf("reggae"), "soundtrack" to listOf("soundtrack"), "score" to listOf("soundtrack"),
    ).sortedByDescending { it.first.length }
    private val known = java.util.concurrent.ConcurrentHashMap<String, List<String>>()

    /** The scenes of a tag; none for an empty or unknown one. The longest names first, each taking its words away: "Indie Rock" is indie, not rock as well. */
    fun of(genre: String): List<String> {
        val g = genre.trim().lowercase(); if (g.isEmpty()) return emptyList()
        known[g]?.let { return it }
        var padded = " " + g.replace('/', ' ').replace(',', ' ').replace(';', ' ') + " "; val found = LinkedHashSet<String>()
        for ((w, f) in words) { if (!padded.contains(" $w ")) continue; found.addAll(f); padded = padded.replace(" $w ", "  ") }
        return found.toList().also { if (known.size < 5_000) known[g] = it }
    }

    /** 1 for the same tag, 0.6 when they share a scene, 0 otherwise (or when either is unknown). */
    fun near(a: String, b: String): Double {
        if (a.isEmpty() || b.isEmpty()) return 0.0
        if (a.trim().equals(b.trim(), true)) return 1.0
        val y = of(b); return if (of(a).any { it in y }) 0.6 else 0.0
    }

    /** The same, but the more of their scenes two tags share the nearer: 0.6 when all, 0.45 for half, 0.4 for one of three (4j9, 25 Dec). */
    fun close(a: String, b: String): Double {
        val near = near(a, b); if (near == 0.0 || near == 1.0) return near
        val x = of(a); val y = of(b); val both = x.count { it in y }
        return 0.3 + 0.3 * both / (x.size + y.size - both)
    }

    private val plain = mapOf("rock" to "rock", "pop" to "pop", "indie" to "indie", "electronic" to "electronic", "electronica" to "electronic", "dance" to "dance", "hip hop" to "hiphop", "hip-hop" to "hiphop",
        "rap" to "hiphop", "r&b" to "rnb", "rnb" to "rnb", "folk" to "folk", "jazz" to "jazz", "blues" to "blues", "classical" to "classical", "reggae" to "reggae", "soundtrack" to "soundtrack")
    /** The scene a tag is the plain name of ("Rock", "Rap"), so its mix takes that whole scene; null for a tag that names something narrower. */
    fun whole(genre: String): String? = plain[genre.trim().lowercase()]
}
