package com.ipodemu.player

import org.junit.Assert.assertEquals
import org.junit.Test

/** Owner, 21 Dec (3m0): albums, playlists, artists and Liked songs easy to tell apart; each page says what it is, as the web's (3m0-page-kinds.spec.ts). */
class PageKindTest {
    @Test fun anAlbumSaysItsYear() = assertEquals("Album · 2017", PageKind.label(DetailKind.ALBUM, 2017))
    @Test fun yourPlaylistIsAPlaylist() = assertEquals("Playlist", PageKind.label(DetailKind.USER, 0))
    @Test fun likedSongsSaysSo() = assertEquals("Liked songs", PageKind.label(DetailKind.FAVORITES, 0))
    @Test fun anArtistSaysSo() = assertEquals("Artist", PageKind.label(DetailKind.ARTIST, 0))
}

/** Liked songs' cover is the heart, as the web's .liked-cover (3m0): both tops of the page draw LikedHeart, which has the heart on it (its own file since 4e0). */
class LikedHeartCoverTest {
    @Test fun likedSongsHasTheHeartCover() {
        val dir = "src/main/java/com/ipodemu/player"; val page = java.io.File("$dir/PlayerUi.kt").readText(); val heart = java.io.File("$dir/FullPageUi.kt").readText().substringAfter("fun LikedHeart(", "").take(700)
        org.junit.Assert.assertTrue("the wide top", Regex("""else if \(kind == "Liked songs"\) Box\(.*LikedHeart\(""").containsMatchIn(page)); org.junit.Assert.assertTrue("the narrow top", "if (kind == \"Liked songs\") LikedHeart(" in page)
        org.junit.Assert.assertTrue("the heart itself", "GlyphIcon(Glyph.HEART_FILLED" in heart)
    }
}
