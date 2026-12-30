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

/** 30 Dec, 4y7: Liked songs is a playlist's page, the covers across the top that fold into the bar, upright and beside its songs; no square or background of its own. */
class LikedIsAPlaylistPageTest {
    @Test fun itHasThePlaylistsTop() {
        val page = java.io.File("src/main/java/com/ipodemu/player/PlayerUi.kt").readText(); val full = page.substringAfter("private fun DetailFullPage(").substringBefore("\n}")
        org.junit.Assert.assertTrue("it folds as a playlist", "|| kind == DetailKind.FAVORITES" in full.substringAfter("val isList =").substringBefore("\n") && "fold = kind == DetailKind.ALBUM || isList" in full)
        org.junit.Assert.assertTrue("its covers across the top on a wide screen", "kind == DetailKind.FAVORITES" in page.substringAfter("internal fun bandCovers(").substringBefore("else ->"))
        org.junit.Assert.assertFalse("LikedFour" in page)
    }
}
