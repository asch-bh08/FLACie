package com.ipodemu.library

import android.os.Looper
import com.ipodemu.App
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import java.net.ServerSocket
import java.util.concurrent.CopyOnWriteArrayList

/** 4s8 (27 Dec): Sign in pressed twice asks the server once; Back while it is asked means no, whatever the server answers after that; and it can be tried again at once. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class SignInOnceTest {
    private val app get() = RuntimeEnvironment.getApplication() as App
    private val asked = CopyOnWriteArrayList<String>()
    private val socket = ServerSocket(0)
    private val url = "http://127.0.0.1:${socket.localPort}"
    init { Thread { while (!socket.isClosed) try { val s = socket.accept(); Thread { try { s.use {
        val i = s.getInputStream().bufferedReader(); val first = i.readLine(); asked += first
        if ("AuthenticateByName" in first) Thread.sleep(500)
        val out = if ("AuthenticateByName" in first) """{"AccessToken":"t","User":{"Id":"one","Name":"u"}}""" else "{}"
        s.getOutputStream().apply { write("HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: ${out.length}\r\nConnection: close\r\n\r\n$out".toByteArray()); flush() }
        Thread.sleep(50)
    } } catch (_: Exception) { } }.start() } catch (_: Exception) { } }.start() }
    // the door to Jellyfin is one for the whole test run: tests with a server that is away leave its breaker open for up to a minute, and then the sign-in is refused without being asked (beta 149.124)
    @org.junit.Before fun aDoorNobodyHasClosed() {
        fun put(name: String, v: Any) = JellyfinGate::class.java.getDeclaredField(name).run { isAccessible = true; set(JellyfinNet.gate, v) }
        put("breaker", BreakerState.CLOSED); put("consecutiveFailures", 0); put("openUntil", 0L); put("probing", false)
    }
    @After fun close() { app.account.stopWatching(); socket.close() }
    private fun signIns() = asked.count { "AuthenticateByName" in it }
    private fun rest(ms: Long) { val end = System.currentTimeMillis() + ms; while (System.currentTimeMillis() < end) { shadowOf(Looper.getMainLooper()).idle(); Thread.sleep(10) } }
    private fun until(done: () -> Boolean) { val end = System.currentTimeMillis() + 30_000; while (!done() && System.currentTimeMillis() < end) rest(20); assertTrue("asked: $asked", done()) }

    @Test fun pressedTwiceAsksOnce() {
        app.account.signInWithPassword(url, "u", "p"); app.account.signInWithPassword(url, "u", "p")
        until { app.account.signedIn }; rest(1500)
        assertEquals(1, signIns())
    }

    @Test fun backWhileItAsksMeansNo() {
        app.account.signInWithPassword(url, "u", "p"); until { signIns() == 1 }
        app.account.cancelQuickConnect()   // (what every way out of a sign-in step calls)
        rest(1500); assertFalse("signed in after Back", app.account.signedIn); assertFalse(app.account.busy)
        app.account.signInWithPassword(url, "u", "p"); until { app.account.signedIn }
    }
}
