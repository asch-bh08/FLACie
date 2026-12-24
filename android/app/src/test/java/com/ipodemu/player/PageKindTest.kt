package com.ipodemu.player

import org.junit.Assert.assertEquals
import org.junit.Test

/** Owner, 21 Dec (3m0): albums, playlists, artists and Liked songs easy to tell apart; each page says what it is, as the web's (3m0-page-kinds.spec.ts). */
class PageKindTest {
    @Test fun anAlbumSaysItsYear() = assertEquals("Album · 2017", PageKind.label(DetailKind.ALBUM, 2017))
    /** 24 Dec: beside its songs an album with a year had no Share, no Keep offline and no way to its artist. */
    @Test fun anAlbumWithItsYearIsAnAlbum() { assertEquals(true, isKind(PageKind.label(DetailKind.ALBUM, 1980), "Album")); assertEquals(true, isKind(PageKind.label(DetailKind.ALBUM, 0), "Album")); assertEquals(false, isKind("Albums", "Album")) }
    @Test fun yourPlaylistIsAPlaylist() = assertEquals("Playlist", PageKind.label(DetailKind.USER, 0))
    @Test fun likedSongsSaysSo() = assertEquals("Liked songs", PageKind.label(DetailKind.FAVORITES, 0))
    @Test fun anArtistSaysSo() = assertEquals("Artist", PageKind.label(DetailKind.ARTIST, 0))
}

/** Liked songs' cover is made of its songs' covers with the heart on the corner (4i3, 24 Dec; before that the heart was the whole cover, 3m0): every top of the page draws both. */
class LikedHeartCoverTest {
    /** 4e0 (23 Dec): on a phone on its side the big cover is drawn before the top bar, so it lies behind it; under the bar it began with an edge and cut the account's circle in half. */
    @Test fun theBigCoverLiesBehindTheBar() {
        val page = java.io.File("src/main/java/com/ipodemu/player/PlayerUi.kt").readText()
        val cover = page.indexOf("DetailKind.FAVORITES && look != null && tracks.isNotEmpty()"); val bar = page.indexOf("if (!fullPage) TopBar(if (heroPage)")
        org.junit.Assert.assertTrue("cover at $cover, bar at $bar", cover in 1 until bar && "PageCover(" !in page.substring(bar))
    }
    @Test fun likedSongsHasItsCoversAndTheHeart() {
        val page = java.io.File("src/main/java/com/ipodemu/player/PlayerUi.kt").readText(); val cover = java.io.File("src/main/java/com/ipodemu/player/FullPageUi.kt").readText()
        // the upright page and both wide ones draw the covers, and each gives its Play cover the heart's mark
        org.junit.Assert.assertEquals(2, page.split("LikedCovers(").size - 1); org.junit.Assert.assertEquals(2, page.split("liked = kind == \"Liked songs\")").size - 1)
        org.junit.Assert.assertTrue("if (liked) LikedCovers(mosaic, art," in cover && "liked = liked) {" in cover && "if (liked && play != null) LikedMark(disc)" in cover)
        org.junit.Assert.assertTrue(cover.substringAfter("fun LikedHeart(").substringBefore("\n}").contains("GlyphIcon(Glyph.HEART_FILLED, Modifier.fillMaxSize(.4f)"))
    }
}
