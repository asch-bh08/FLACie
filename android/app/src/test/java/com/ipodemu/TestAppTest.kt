package com.ipodemu

import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.FixMethodOrder
import org.junit.Test
import org.junit.runner.RunWith
import org.junit.runners.MethodSorters
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import java.lang.ref.WeakReference

@FixMethodOrder(MethodSorters.NAME_ASCENDING)
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class TestAppTest {
    @Test fun everyTestStartsTheAppThatLoadsAndroidsPartsFirst() { assertTrue("" + RuntimeEnvironment.getApplication().javaClass, RuntimeEnvironment.getApplication() is TestApp) }

    // 1 Jan: 201 apps of tests long over filled the memory, and the run never ended. An app that is over can be cleared away
    @Test fun leaves_1_anAppBehind() { first = WeakReference(RuntimeEnvironment.getApplication()) }
    @Test fun leaves_2_anotherTestInBetween() { }
    @Test fun leaves_3_andTheFirstIsGone() {
        val until = System.nanoTime() + 20_000_000_000L
        while (first?.get() != null && System.nanoTime() < until) { System.gc(); Thread.sleep(100) }
        assertNull("the app of a test that is over is still held: its memory is never given back", first?.get())
    }

    private companion object { var first: WeakReference<Any>? = null }
}
