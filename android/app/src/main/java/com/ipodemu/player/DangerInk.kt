package com.ipodemu.player

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.luminance

/**
 * Delete, leave and sign out are red wherever they stand, as on the web (27 Dec, 4r8): buttons and a sheet's rows ask here, so no screen can forget it.
 * The red is the web's --danger, its light-theme one on a light ground.
 */
internal object DangerInk {
    private val WORDS = Regex("^(Delete|Leave|Sign out)\\b")
    fun applies(label: String) = WORDS.containsMatchIn(label)
    /** The red for [label] beside [ink], or null: it keeps the ink. */
    fun of(label: String, ink: Color): Color? = if (!applies(label)) null else if (ink.luminance() < .5f) Color(0xFFB3261E) else Color(0xFFFF7A8A)
}
