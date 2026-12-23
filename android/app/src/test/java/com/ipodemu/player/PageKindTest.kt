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
        val page = java.io.File("src/main/java/com/ipodemu/player/PlayerUi.kt").readText(); val cover = java.io.File("src/main/java/com/ipodemu/player/FullPageUi.kt").readText()
        // the narrow page and the wide one both draw it, and it is the heart
        org.junit.Assert.assertTrue("else if (kind == \"Liked songs\") Box(" in page && "if (kind == \"Liked songs\") LikedHeart(" in page && "{ LikedHeart(Modifier.fillMaxSize()) }" in page)
        org.junit.Assert.assertTrue(cover.substringAfter("fun LikedHeart(").substringBefore("\n}").contains("GlyphIcon(Glyph.HEART_FILLED, Modifier.fillMaxSize(.4f)"))
    }
}
