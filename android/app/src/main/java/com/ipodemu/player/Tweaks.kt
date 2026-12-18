package com.ipodemu.player

import androidx.compose.ui.graphics.Color
import com.ipodemu.Prefs

/** Personal look-and-feel tweaks (Settings > Look and feel): an accent colour over the theme's own, tighter rows, and the small source badges on or off. Read by the theme and the list rows. */
object Tweaks {
    @Volatile var accent: Color? = null
    @Volatile var compact = false
    @Volatile var badges = true
    @Volatile var motion = true
    /** What moves by itself all the time (the breathing sleeve, the swaying rows): with [motion], and resting on battery saver. */
    @Volatile var ambient = true
    /** The phone's animator duration scale (Settings > Accessibility > Remove animations sets it to 0), read by MainActivity as it comes on screen. */
    @Volatile var systemScale = 1f
    /** Battery saver is on: the moving sleeve rests (9 Dec: it took up to a core with Now Playing open); the moves you cause stay (owner, 18 Dec). */
    @Volatile var powerSave = false

    /** Animations play when the app's own switch is on and the phone hasn't removed animations (the 1.0 bar: reduced motion respected). Battery saver
     *  used to switch them all off, so on a phone low on battery no page moved at all (owner, 18 Dec at 23%: "where's the animations when switchimg
     *  pages"); now it only rests what moves by itself ([ambientOn]). */
    @Suppress("UNUSED_PARAMETER")
    fun motionOn(appSwitch: Boolean, systemScale: Float, powerSave: Boolean = false): Boolean = appSwitch && systemScale > 0f
    fun ambientOn(motion: Boolean, powerSave: Boolean): Boolean = motion && !powerSave

    val ACCENTS: List<Pair<String, Int>> = listOf(
        "Default" to 0, "Red" to 0xFFFF4D4D.toInt(), "Orange" to 0xFFFF8A3D.toInt(), "Yellow" to 0xFFFFD23D.toInt(), "Green" to 0xFF3DDC84.toInt(),
        "Teal" to 0xFF2DD4BF.toInt(), "Blue" to 0xFF4D9BFF.toInt(), "Purple" to 0xFFA566FF.toInt(),
    )

    fun load(p: Prefs) {
        p.applySafeTouchDefaults()
        accent = p.accentColor.takeIf { it != 0 }?.let { Color(it) }
        compact = p.compactLists
        badges = p.showBadges
        motion = motionOn(p.motion, systemScale, powerSave)
        ambient = ambientOn(motion, powerSave)
    }
}
