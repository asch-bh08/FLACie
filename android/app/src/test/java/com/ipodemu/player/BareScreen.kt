package com.ipodemu.player

import android.content.ComponentName
import androidx.activity.ComponentActivity
import org.junit.rules.TestWatcher
import org.junit.runner.Description
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf

/** The empty screen createComposeRule draws in. Only the debug build brings it along, so a beta's own test run (the release build) has to be told of it. Before the compose rule: order = 0. */
class BareScreen : TestWatcher() {
    override fun starting(description: Description) {
        val app = RuntimeEnvironment.getApplication()
        shadowOf(app.packageManager).addActivityIfNotPresent(ComponentName(app.packageName, ComponentActivity::class.java.name))
    }
}
