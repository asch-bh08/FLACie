package com.ipodemu.fit

import androidx.compose.runtime.MutableState
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsNode
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isRoot
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.test.core.app.ActivityScenario
import com.ipodemu.App
import com.ipodemu.ui.MainActivity
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/**
 * 4d5 (23 Dec): every step of the sign-in screen, at the smallest phone, with big text, on its side and in a wide window: the name is there, whole and
 * over nothing; no button or words are cut or off the screen; every button and box can be brought wholly into sight. The "keyboard" sizes are the height
 * a phone has left above an open keyboard (the real keyboard is walked on the emulator, signin-steps-android.mjs).
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class SignInFitTest {
    @get:Rule val rule = createEmptyComposeRule()

    @Test fun small() = walk("w320dp-h640dp-xhdpi")
    @Test fun smallBigText() = walk("w320dp-h640dp-xhdpi", 1.3f)
    @Test fun s22BigText() = walk("w360dp-h780dp-xxhdpi", 1.3f)
    @Test fun side() = walk("w780dp-h360dp-land-xxhdpi")
    @Test fun sideBigText() = walk("w780dp-h360dp-land-xxhdpi", 1.3f)
    @Test fun foldOpenBigText() = walk("w750dp-h832dp-xxhdpi", 1.3f)
    @Test fun tabletBigText() = walk("w1280dp-h800dp-land-xhdpi", 1.3f)
    @Test fun smallKeyboard() = walk("w320dp-h360dp-xhdpi")
    @Test fun keyboardBigText() = walk("w360dp-h420dp-xxhdpi", 1.3f)

    private fun walk(qualifiers: String, font: Float = 1f) {
        RuntimeEnvironment.setQualifiers(qualifiers)
        if (font != 1f) RuntimeEnvironment.setFontScale(font)
        val app = RuntimeEnvironment.getApplication() as App
        app.prefs.welcomed = true; app.prefs.adminGuided = true
        app.ui.setLogin("")
        val found = ArrayList<String>()
        ActivityScenario.launch(MainActivity::class.java).use {
            settle()
            look("start", listOf("Sign in with Jellyfin", "Sign in with a NAS", "Music on this phone"), found)
            tap(hasText("Sign in with Jellyfin"))
            look("server", listOf("Its address", "Continue: Sign in with Quick Connect", "Use a password instead", "Back"), found)
            tap(hasText("Use a password instead"))
            look("password", listOf("Address", "Username", "Password", "Sign in", "Use a code instead", "Back"), found)
            tap(hasContentDescription("Back")); tap(hasContentDescription("Back"))
            tap(hasText("Sign in with a NAS"))
            look("nas", listOf("Address", "Shared folder", "Folder inside it, if there is one", "Username", "Password", "Sign in", "Back"), found)
            tap(hasContentDescription("Back"))
            tap(hasText("Music on this phone"))
            look("phone", listOf("Allow access and start", "Start without access", "Back"), found)
            tap(hasContentDescription("Back"))
            // the code's page shows when a server hands out a code: put one in as it would
            code(app, "123456")
            settle()
            look("code", listOf("Use a password instead", "Back"), found)
        }
        if (found.isNotEmpty()) throw AssertionError("sign-in at $qualifiers, text $font:\n" + found.joinToString("\n"))
    }

    @Suppress("UNCHECKED_CAST")
    private fun code(app: App, code: String) = rule.runOnUiThread {
        val f = app.account.javaClass.getDeclaredField("quickCode\$delegate").apply { isAccessible = true }
        (f.get(app.account) as MutableState<String?>).value = code
    }

    private fun settle() { rule.mainClock.advanceTimeBy(1500); rule.waitForIdle() }

    private fun tap(m: SemanticsMatcher) {
        val n = rule.onNode(m)
        try { n.performScrollTo() } catch (_: AssertionError) { }   // not in anything that scrolls
        n.performClick(); settle()
    }

    private fun look(step: String, wanted: List<String>, found: MutableList<String>) {
        val d = (RuntimeEnvironment.getApplication() as App).resources.displayMetrics
        val c = PhoneFit.Ctx(step, d.density, d.widthPixels.toFloat(), d.heightPixels.toFloat())
        fun nodes() = rule.onAllNodes(isRoot(), useUnmergedTree = true).fetchSemanticsNodes().flatMap { PhoneFit.all(it) }
        found += PhoneFit.check(rule.onAllNodes(isRoot(), useUnmergedTree = true).fetchSemanticsNodes(), c)
        for (w in wanted) {
            val m = hasContentDescription(w).or(hasText(w) and SemanticsMatcher.keyIsDefined(SemanticsActions.OnClick))
            val all = rule.onAllNodes(m)
            val count = all.fetchSemanticsNodes().size
            if (count == 0) { found += "$step: \"$w\" is not there"; continue }
            val one = all[count - 1]
            try { one.performScrollTo() } catch (_: AssertionError) { }
            rule.waitForIdle()
            val n = one.fetchSemanticsNode()
            if (!whole(n, c)) found += "$step: \"$w\" cannot be brought wholly into sight (${n.boundsInRoot} of ${n.size}, screen ${c.widthPx} x ${c.heightPx})"
        }
        val name = rule.onAllNodes(hasText("FLACie"), useUnmergedTree = true)
        if (name.fetchSemanticsNodes().size != 1) { found += "$step: the name is there ${name.fetchSemanticsNodes().size} times"; return }
        try { name[0].performScrollTo() } catch (_: AssertionError) { }
        rule.waitForIdle()
        val n = name[0].fetchSemanticsNode()
        if (!whole(n, c)) found += "$step: the name is not whole (${n.boundsInRoot} of ${n.size})"
        for (o in nodes()) {
            if (o.id == n.id || o.config.getOrNull(SemanticsProperties.Text) == null) continue
            val i = o.boundsInRoot.intersect(n.boundsInRoot)
            if (i.width > 1f && i.height > 1f) found += "$step: the name is over ${PhoneFit.name(o)}"
        }
    }

    private fun whole(n: SemanticsNode, c: PhoneFit.Ctx) = n.boundsInRoot.let { b ->
        b.width >= n.size.width - 2f && b.height >= n.size.height - 2f && b.left >= -1f && b.top >= -1f && b.right <= c.widthPx + 1f && b.bottom <= c.heightPx + 1f
    }
}
