package com.ipodemu.player

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/** When the greeting is said in Home's search box and how big (4j5, 25 Dec). Pure, unit-tested. */
internal object HelloTime {
    const val HELLO_MS = 4000L
    const val WEEK_MS = 3000L
    /** Away from Home this long, or another part of the day: it is said again. Going to an album and back is not. */
    const val AGAIN_MS = 30 * 60_000L
    val HELLO_SIZES = listOf(22f, 20f, 18f, 16f, 14f)
    val WEEK_SIZES = listOf(15f, 14f, 13f)

    fun due(saidAt: Long, said: String, now: Long, greeting: String): Boolean = saidAt == 0L || now - saidAt >= AGAIN_MS || said != greeting

    /** The first of [words] that stands whole on one line at one of [sizes], biggest first; null: none does, and nothing is said (never cut). */
    fun fit(words: List<String>, sizes: List<Float>, fits: (String, Float) -> Boolean): Pair<String, Float>? {
        for (w in words) for (s in sizes) if (fits(w, s)) return w to s
        return null
    }
}

/** What was said last, while the app is open. */
private object HelloSaid { var at = 0L; var words = "" }

/**
 * Home's greeting, then the week's listening, inside the search box where [hint] stands, each for a few seconds, then the box is itself again (4j5).
 * Nothing on the page moves for it. A tap goes to the box as always; [quiet] (typing) ends it at once. A wide screen has its greeting beside the songs.
 */
@Composable
internal fun SearchHello(quiet: Boolean, hint: @Composable () -> Unit) {
    if (LocalConfiguration.current.screenWidthDp >= 600) { hint(); return }
    val hello = greeting()
    var step by remember { mutableStateOf(0) }
    var due by remember { mutableStateOf(!quiet && HelloTime.due(HelloSaid.at, HelloSaid.words, System.currentTimeMillis(), hello)) }
    // back on the screen after a while: a music app stays open for days, and it was said only when the app started anew (25 Dec)
    SeenEffect { if (HelloTime.due(HelloSaid.at, HelloSaid.words, System.currentTimeMillis(), greeting())) due = true }
    if (!due || quiet) { if (due) LaunchedEffect(Unit) { due = false; step = 0 }; hint(); return }
    val (hi, line) = helloWords(null)
    val week = com.ipodemu.library.ListeningWeek.short(line)
    LaunchedEffect(Unit) {
        kotlinx.coroutines.delay(500)
        HelloSaid.at = System.currentTimeMillis(); HelloSaid.words = hello
        step = 1; kotlinx.coroutines.delay(HelloTime.HELLO_MS)
        step = 2; kotlinx.coroutines.delay(HelloTime.WEEK_MS)
        step = 0; kotlinx.coroutines.delay(400); due = false
    }
    AnimatedContent(if (step == 2 && week.isEmpty()) 0 else step, Modifier.fillMaxSize(), contentAlignment = Alignment.CenterStart, label = "hello", transitionSpec = {
        (fadeIn(tween(350)) + slideInVertically(tween(350)) { it / 3 }) togetherWith (fadeOut(tween(250)) + slideOutVertically(tween(250)) { -it / 3 })
    }) { s ->
        Box(Modifier.fillMaxSize(), contentAlignment = Alignment.CenterStart) {
            when (s) {
                1 -> OneLine(listOf(hi, hello).distinct(), HelloTime.HELLO_SIZES, serif = true)
                2 -> OneLine(week, HelloTime.WEEK_SIZES, serif = false)
                else -> hint()
            }
        }
    }
}

/** The longest of [words] that fits whole on one line. */
@Composable
private fun OneLine(words: List<String>, sizes: List<Float>, serif: Boolean) {
    val measurer = rememberTextMeasurer()
    fun text(w: String): AnnotatedString = if (serif) greetingTitle(w) else AnnotatedString(w)
    fun style(size: Float) = TextStyle(color = Color.White, fontSize = size.sp, fontFamily = if (serif) DesignFonts.serif else DesignFonts.sans, fontWeight = if (serif) FontWeight.Normal else FontWeight.Medium)
    BoxWithConstraints(Modifier.fillMaxSize(), contentAlignment = Alignment.CenterStart) {
        // some room before the box's round end: "Good morning" is wider than "Good evening" and touched it on a 320 dp screen with big letters
        val wide = constraints.maxWidth - with(LocalDensity.current) { 10.dp.roundToPx() }; val high = constraints.maxHeight
        val it = remember(words, wide, high) {
            HelloTime.fit(words, sizes) { w, s -> measurer.measure(text(w), style(s), softWrap = false, maxLines = 1).size.let { m -> m.width <= wide && m.height <= high } }
        } ?: return@BoxWithConstraints
        BasicText(text(it.first), style = style(it.second), softWrap = false, maxLines = 1)
    }
}
