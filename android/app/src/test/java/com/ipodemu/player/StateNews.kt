package com.ipodemu.player

import android.os.Handler
import android.os.Looper
import androidx.compose.runtime.snapshots.ObserverHandle
import androidx.compose.runtime.snapshots.Snapshot
import org.junit.rules.TestWatcher
import org.junit.runner.Description
import java.util.concurrent.atomic.AtomicBoolean

/**
 * Changed state is announced from the main thread soon after it is written, as on a phone. Compose starts the part of itself that does so once a process, on the first
 * test's main thread, which Robolectric throws away after that test. From then on only a running screen announced anything: a look-up that ended after the screen
 * had closed left its news lying, and the compose rule, which waits for that at its end, waited 60 s and failed ("Compose did not get idle"). Before the compose
 * rule: order = 0.
 */
class StateNews : TestWatcher() {
    private var watch: ObserverHandle? = null
    override fun starting(description: Description) {
        val main = Handler(Looper.getMainLooper()); val asked = AtomicBoolean()
        watch = Snapshot.registerGlobalWriteObserver { if (asked.compareAndSet(false, true)) main.post { asked.set(false); Snapshot.sendApplyNotifications() } }
    }
    override fun finished(description: Description) { watch?.dispose() }
}
