package com.ipodemu

import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class TestAppTest {
    @Test fun everyTestStartsTheAppThatLoadsAndroidsPartsFirst() { assertTrue("" + RuntimeEnvironment.getApplication().javaClass, RuntimeEnvironment.getApplication() is TestApp) }
}
