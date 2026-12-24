package com.ipodemu.player

import android.content.ComponentName
import android.os.Handler
import android.os.Looper
import androidx.activity.ComponentActivity
import androidx.compose.runtime.snapshots.ObserverHandle
import androidx.compose.runtime.snapshots.Snapshot
import org.junit.rules.TestWatcher
import org.junit.runner.Description
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import java.util.concurrent.atomic.AtomicBoolean

/** The empty screen createComposeRule draws in. Only the debug build brings it along, so a beta's own test run (the release build) has to be told of it. Before the compose rule: order = 0.
 *  It also announces changed state for its own test: Compose keeps one waiting message for the whole run, Robolectric can throw that one away between two tests, and
 *  then no page after it comes to rest (24 Dec, LostAnnouncementTest). */
class BareScreen : TestWatcher() {
    private var news: ObserverHandle? = null

    override fun starting(description: Description) {
        val app = RuntimeEnvironment.getApplication()
        shadowOf(app.packageManager).addActivityIfNotPresent(ComponentName(app.packageName, ComponentActivity::class.java.name))
        val main = Handler(Looper.getMainLooper()); val waiting = AtomicBoolean(false)
        news = Snapshot.registerGlobalWriteObserver { if (waiting.compareAndSet(false, true)) main.post { waiting.set(false); Snapshot.sendApplyNotifications() } }
    }

    override fun finished(description: Description) { news?.dispose(); news = null }
}
