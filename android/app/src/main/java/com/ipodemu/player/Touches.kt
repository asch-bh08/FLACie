package com.ipodemu.player

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.AnimationVector1D
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.spring
import androidx.compose.foundation.IndicationNodeFactory
import androidx.compose.foundation.interaction.FocusInteraction
import androidx.compose.foundation.interaction.HoverInteraction
import androidx.compose.foundation.interaction.Interaction
import androidx.compose.foundation.interaction.InteractionSource
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.PressInteraction
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.ContentDrawScope
import androidx.compose.ui.layout.Measurable
import androidx.compose.ui.layout.MeasureResult
import androidx.compose.ui.layout.MeasureScope
import androidx.compose.ui.node.DelegatableNode
import androidx.compose.ui.node.DrawModifierNode
import androidx.compose.ui.node.LayoutModifierNode
import androidx.compose.ui.node.ModifierNodeElement
import androidx.compose.ui.node.invalidateDraw
import androidx.compose.ui.unit.Constraints
import kotlinx.coroutines.Job
import kotlinx.coroutines.channels.BufferOverflow
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.launch

/**
 * Whether a row or a card is pressed or focused, noted as the touch tells it (24 Dec, 4i2). Compose's own way listens to the touches with a coroutine each, started for
 * every row that scrolls in, and hardly any row is ever touched. For everything else it is the usual source of touches.
 */
class Touches : MutableInteractionSource {
    var pressed by mutableStateOf(false); private set
    var focused by mutableStateOf(false); private set
    /** Where the last press was. */
    var at by mutableStateOf(Offset.Unspecified); private set
    /** Called as a press begins (true) and as the last one ends. */
    internal var onPress: ((Boolean) -> Unit)? = null
    /** How far a cover leans to the finger, 0 to 1; null until it is first pressed ([pressLift]). */
    internal var lean by mutableStateOf<Animatable<Float, AnimationVector1D>?>(null)

    private var presses = emptyList<PressInteraction.Press>()
    private var focuses = 0
    private val told = MutableSharedFlow<Interaction>(extraBufferCapacity = 16, onBufferOverflow = BufferOverflow.DROP_OLDEST)
    override val interactions get() = told
    override suspend fun emit(interaction: Interaction) { note(interaction); told.emit(interaction) }
    override fun tryEmit(interaction: Interaction): Boolean { note(interaction); return told.tryEmit(interaction) }

    private fun note(i: Interaction) {
        when (i) {
            is PressInteraction.Press -> { presses = presses + i; at = i.pressPosition }
            is PressInteraction.Release -> presses = presses - i.press
            is PressInteraction.Cancel -> presses = presses - i.press
            is FocusInteraction.Focus -> focuses++
            is FocusInteraction.Unfocus -> if (focuses > 0) focuses--
        }
        focused = focuses > 0
        val now = presses.isNotEmpty(); if (now != pressed) { pressed = now; onPress?.invoke(now) }
    }
}

/**
 * A cover card dips a little while pressed and springs back (as the web's covers lift on press). It leans towards the finger, with a light sliding to where it is
 * (owner's pick 10A, gentler, 17 Dec; the web's does it under the mouse). No layer, animation or coroutine until it is first pressed (4i2).
 */
fun Modifier.pressLift(src: Touches, to: Float = 0.96f): Modifier = this then LiftElement(src, to) then ShineElement(src)

private data class LiftElement(val src: Touches, val to: Float) : ModifierNodeElement<LiftNode>() {
    override fun create() = LiftNode(src, to)
    override fun update(node: LiftNode) { node.to = to; node.follow(src) }
}
private class LiftNode(var src: Touches, var to: Float) : Modifier.Node(), LayoutModifierNode {
    private var job: Job? = null
    private val heard: (Boolean) -> Unit = { go(it) }
    override fun onAttach() { src.onPress = heard }
    override fun onDetach() { if (src.onPress === heard) src.onPress = null; src.lean = null }
    fun follow(s: Touches) { if (s === src) return; if (src.onPress === heard) src.onPress = null; src = s; if (isAttached) s.onPress = heard }

    private fun go(down: Boolean) {
        if (!Tweaks.motion) return
        val k = src.lean ?: Animatable(0f).also { src.lean = it }
        job?.cancel()
        job = coroutineScope.launch { k.animateTo(if (down) 1f else 0f, if (Lively.on) spring(dampingRatio = .45f, stiffness = 420f) else spring(dampingRatio = Spring.DampingRatioMediumBouncy, stiffness = Spring.StiffnessMedium)) }
    }

    override fun MeasureScope.measure(measurable: Measurable, constraints: Constraints): MeasureResult {
        val p = measurable.measure(constraints)
        return layout(p.width, p.height) {
            val lean = src.lean
            if (lean == null) p.place(0, 0) else p.placeWithLayer(0, 0) {
                val k = lean.value; val at = src.at
                val s = 1f - (1f - to) * k; scaleX = s; scaleY = s
                if (Lively.on && k != 0f && at != Offset.Unspecified && size.width > 0f) {
                    val (x, y) = LivelyRules.lean(at.x / size.width, at.y / size.height, size.width > 260 * density)
                    rotationX = x * k; rotationY = y * k; cameraDistance = 10f
                }
            }
        }
    }
}

/** The light on it, inside the leaning layer so it leans along. */
private data class ShineElement(val src: Touches) : ModifierNodeElement<ShineNode>() {
    override fun create() = ShineNode(src)
    override fun update(node: ShineNode) { node.src = src }
}
private class ShineNode(var src: Touches) : Modifier.Node(), DrawModifierNode {
    override fun ContentDrawScope.draw() {
        drawContent()
        val k = src.lean?.value ?: return; val at = src.at
        if (Lively.on && k > .01f && at != Offset.Unspecified) drawRect(Brush.radialGradient(listOf(Color(0x52FFFFFF), Color.Transparent), at, size.maxDimension * .52f), alpha = k.coerceIn(0f, 1f))
    }
}

/**
 * What Compose shows on a pressed or focused button (a shade over it), in a round shape of its own: a row's heart and ⋯ were cut round with a layer each only
 * for that shade, and a layer for every button of every row is work each time one scrolls in (4i2).
 */
object RoundShade : IndicationNodeFactory {
    override fun create(interactionSource: InteractionSource): DelegatableNode = ShadeNode(interactionSource)
    override fun equals(other: Any?) = other === this
    override fun hashCode() = 41
}
private class ShadeNode(private val src: InteractionSource) : Modifier.Node(), DrawModifierNode {
    private var downs = 0; private var over = 0
    override fun onDetach() { downs = 0; over = 0 }   // (as LivelyNode: the next song of a reused row starts unpressed)
    private fun shade() = if (downs > 0) .3f else if (over > 0) .1f else 0f
    override fun onAttach() {
        coroutineScope.launch {
            src.interactions.collect { i ->
                val was = shade()
                when (i) {
                    is PressInteraction.Press -> downs++
                    is PressInteraction.Release, is PressInteraction.Cancel -> downs--
                    is FocusInteraction.Focus, is HoverInteraction.Enter -> over++
                    is FocusInteraction.Unfocus, is HoverInteraction.Exit -> over--
                }
                if (was != shade()) invalidateDraw()
            }
        }
    }
    override fun ContentDrawScope.draw() {
        drawContent()
        val a = shade()
        if (a > 0f) drawRoundRect(Color.Black.copy(alpha = a), cornerRadius = CornerRadius(size.minDimension / 2))
    }
}
