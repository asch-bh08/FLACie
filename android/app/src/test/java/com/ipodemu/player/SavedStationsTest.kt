package com.ipodemu.player

import com.ipodemu.library.LiveRadio
import org.junit.Assert.assertEquals
import org.junit.Test

/** A station starred with no signal stays starred when the server's older list comes in, and one taken off stays off (22 Dec, 3v2). */
class SavedStationsTest {
    private fun st(id: String) = LiveRadio.Station(id, id, "http://radio.test/$id", "", emptyList(), "", "", "", "", 0, 0)
    private fun ids(l: List<LiveRadio.Station>) = l.map { it.id }

    @Test fun savedWithNoSignalStays() = assertEquals(listOf("a", "b"), ids(SavedStations.merged(listOf(st("a")), listOf(st("a"), st("b")), mapOf("b" to true))))
    @Test fun takenOffWithNoSignalStaysOff() = assertEquals(listOf("b"), ids(SavedStations.merged(listOf(st("a"), st("b")), listOf(st("b")), mapOf("a" to false))))
    @Test fun nothingTwiceOnceTheServerHasIt() = assertEquals(listOf("a", "b"), ids(SavedStations.merged(listOf(st("a"), st("b")), listOf(st("b")), mapOf("b" to true))))
    @Test fun anotherDevicesChangesComeThrough() = assertEquals(listOf("c"), ids(SavedStations.merged(listOf(st("c")), listOf(st("a")), emptyMap())))
}
