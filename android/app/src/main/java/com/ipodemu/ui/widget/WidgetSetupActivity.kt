package com.ipodemu.ui.widget

import android.appwidget.AppWidgetManager
import android.content.Intent
import android.os.Bundle
import android.widget.FrameLayout
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.systemBarsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.semantics.ProgressBarRangeInfo
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.progressBarRangeInfo
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.setProgress
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.view.WindowCompat
import com.ipodemu.App
import com.ipodemu.player.Body
import com.ipodemu.player.CloseX
import com.ipodemu.player.Kit
import com.ipodemu.player.Label
import com.ipodemu.player.SleeveColours
import com.ipodemu.player.Small
import com.ipodemu.player.SmallButton
import com.ipodemu.player.Switch
import com.ipodemu.player.Title
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlin.math.roundToInt

/**
 * W7, the widget's customise screen (owner, 6 Dec: "customisable"; mockup W7): opens when the widget is added and from the launcher's
 * reconfigure. Parts on and off, the colour, corners and background opacity, with a live preview that is the real widget (the same RemoteViews,
 * drawn here) so nobody has to guess. Back or the X keeps what the widget had; Done saves and redraws it.
 */
class WidgetSetupActivity : ComponentActivity() {
    private var id = AppWidgetManager.INVALID_APPWIDGET_ID

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        id = intent?.extras?.getInt(AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID) ?: AppWidgetManager.INVALID_APPWIDGET_ID
        // leaving without Done: a widget being added isn't placed (Android's rule); one being changed keeps what it had
        setResult(RESULT_CANCELED, Intent().putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, id))
        if (id == AppWidgetManager.INVALID_APPWIDGET_ID) { finish(); return }
        WindowCompat.setDecorFitsSystemWindows(window, false)
        val app = App.of(this)
        val start = WidgetStore.get(this, id)
        val layout = WidgetUpdater.layoutOf(this, id)
        setContent { SetupScreen(app, start, layout, onDone = ::done, onBack = ::finish) }
    }

    private fun done(s: WidgetSettings) {
        WidgetStore.put(this, id, s)
        WidgetUpdater.refresh(this, intArrayOf(id))
        setResult(RESULT_OK, Intent().putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, id))
        finish()
    }
}

// FLACie's own orange (the Living Sleeve's default) for the switches and sliders, as the mockup tints them
private val Accent = Color(SleeveColours.DEFAULT.main)
private val Ink = Color(WidgetLook.INK)
private val Dim = Color(WidgetLook.DIM)

/** The mockup's six sizes (dp on a 412 dp phone): the preview draws the chosen one at that size, smaller on a narrow phone. */
private fun previewDp(l: WidgetLayout): Pair<Int, Int> = when (l) {
    WidgetLayout.W1 -> 173 to 92; WidgetLayout.W2 -> 173 to 196; WidgetLayout.W3 -> 358 to 92
    WidgetLayout.W4 -> 358 to 196; WidgetLayout.W5 -> 358 to 300; WidgetLayout.W6 -> 358 to 404
}

@Composable
private fun SetupScreen(app: App, start: WidgetSettings, startLayout: WidgetLayout, onDone: (WidgetSettings) -> Unit, onBack: () -> Unit) {
    var s by remember { mutableStateOf(start) }
    var size by remember { mutableStateOf(startLayout) }
    val now = remember { WidgetNow.of(app.player) }
    var art by remember { mutableStateOf(WidgetArt(null, null, emptyMap())) }
    LaunchedEffect(Unit) { art = withContext(Dispatchers.IO) { WidgetUpdater.artFor(app, now) } }

    Column(Modifier.fillMaxSize().background(Kit.bg).systemBarsPadding().verticalScroll(rememberScrollState()).padding(horizontal = 16.dp)) {
        Row(Modifier.fillMaxWidth().heightIn(min = 56.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            CloseX(onBack, tint = Ink, label = "Close without saving")
            Title("Customise widget", Modifier.weight(1f), color = Ink)
            SmallButton("Done", { onDone(s) }, selected = true)
        }
        Preview(app, size, s, now, art)

        Label("Size", Modifier.padding(top = 16.dp, bottom = 4.dp), color = Dim)
        Small("The preview's size. On the home screen the widget changes layout as you resize it.", color = Dim, maxLines = 3)
        for (row in WidgetLayout.values().toList().chunked(3)) Row(Modifier.fillMaxWidth().padding(top = 6.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            for (l in row) SmallButton(l.label, { size = l }, Modifier.weight(1f), selected = size == l)
        }

        Label("What shows", Modifier.padding(top = 20.dp, bottom = 4.dp), color = Dim)
        SwitchRow("Cover", null, s.cover) { s = s.copy(cover = it) }
        SwitchRow("Song and artist", null, s.title) { s = s.copy(title = it) }
        SwitchRow("Play controls", "Previous, play/pause, next", s.controls) { s = s.copy(controls = it) }
        SwitchRow("What's this song? button", null, s.listen) { s = s.copy(listen = it) }
        SwitchRow("Up next", "On 4 × 3 and 4 × 4", s.upNext) { s = s.copy(upNext = it) }
        SwitchRow("Ask the DJ button", "On 4 × 2 and bigger", s.dj) { s = s.copy(dj = it) }

        Label("Colour", Modifier.padding(top = 20.dp, bottom = 4.dp), color = Dim)
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            for (c in WidgetColour.values()) SmallButton(c.label, { s = s.copy(colour = c) }, Modifier.weight(1f), selected = s.colour == c)
        }

        SliderRow("Corner roundness", "${s.radius}", s.radius, WidgetSettings.MIN_RADIUS..WidgetSettings.MAX_RADIUS) { s = s.copy(radius = it) }
        SliderRow("Background opacity", "${s.opacity}%", s.opacity, 0..100) { s = s.copy(opacity = it) }

        Small("Updates only when the song changes, to save battery.", Modifier.padding(top = 12.dp, bottom = 24.dp), color = Dim, maxLines = 2)
    }
}

/** The widget itself, drawn from the same RemoteViews the home screen gets (buttons dead here), on a stand-in wallpaper so Transparent shows. */
@Composable
private fun Preview(app: App, layout: WidgetLayout, s: WidgetSettings, now: WidgetNow, art: WidgetArt) {
    BoxWithConstraints(
        Modifier.fillMaxWidth().padding(top = 8.dp).clip(RoundedCornerShape(24.dp))
            .background(Brush.linearGradient(listOf(Color(0xFF2E4B66), Color(0xFF6B5585), Color(0xFFC98E6A))))
            .semantics { contentDescription = "Live preview of the widget, ${layout.label}" },
        contentAlignment = Alignment.Center,
    ) {
        val k = ((maxWidth.value - 32f) / 358f).coerceAtMost(1f)
        val (w, h) = previewDp(layout)
        // the tallest size sets the box, so the page doesn't jump as sizes are tried
        Box(Modifier.height((404 * k + 32).dp), contentAlignment = Alignment.Center) {
            AndroidView(
                factory = { FrameLayout(it) },
                update = { f ->
                    try {
                        val look = WidgetLook.of(s.colour, art.colours, s.opacity)
                        val rv = WidgetRender.build(app, layout, s, now, art, look, WidgetRender.background(look), clicks = false)
                        f.removeAllViews()
                        f.addView(rv.apply(f.context, f))
                    } catch (e: Exception) { android.util.Log.w("FLACie", "widget preview: ${e.message}") }
                },
                modifier = Modifier.size((w * k).dp, (h * k).dp),
            )
        }
    }
}

/** One part on or off: the whole 56 dp row is the switch (TalkBack reads its name and state). */
@Composable
private fun SwitchRow(title: String, sub: String?, on: Boolean, onChange: (Boolean) -> Unit) {
    Row(
        Modifier.fillMaxWidth().heightIn(min = 56.dp).toggleable(on, role = Role.Switch, onValueChange = onChange),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(Modifier.weight(1f)) {
            Body(title, color = Ink)
            if (sub != null) Small(sub, color = Dim)
        }
        Switch(on, accent = Accent)
    }
}

/** A number picked by sliding (or tapping along the line); 48 dp tall to touch, TalkBack can set it too. */
@Composable
private fun SliderRow(title: String, shown: String, value: Int, range: IntRange, onChange: (Int) -> Unit) {
    val change by rememberUpdatedState(onChange)
    var width by remember { mutableIntStateOf(1) }
    val span = (range.last - range.first).coerceAtLeast(1)
    fun at(x: Float) = (range.first + (x / width).coerceIn(0f, 1f) * span).roundToInt()
    Row(Modifier.fillMaxWidth().padding(top = 16.dp), verticalAlignment = Alignment.CenterVertically) {
        Body(title, Modifier.weight(1f), color = Ink)
        Body(shown, color = Dim)
    }
    val f = (value - range.first).toFloat() / span
    Box(
        Modifier.fillMaxWidth().height(48.dp).onSizeChanged { width = it.width.coerceAtLeast(1) }
            .pointerInput(range) { detectTapGestures { change(at(it.x)) } }
            .pointerInput(range) { detectHorizontalDragGestures { c, _ -> c.consume(); change(at(c.position.x)) } }
            .semantics {
                contentDescription = title
                progressBarRangeInfo = ProgressBarRangeInfo(value.toFloat(), range.first.toFloat()..range.last.toFloat(), steps = 0)
                setProgress { v -> change(v.roundToInt().coerceIn(range)); true }
            },
        contentAlignment = Alignment.CenterStart,
    ) {
        Box(Modifier.fillMaxWidth().height(4.dp).clip(RoundedCornerShape(2.dp)).background(Kit.surface3))
        Box(Modifier.fillMaxWidth(f.coerceIn(0f, 1f)).height(4.dp).clip(RoundedCornerShape(2.dp)).background(Accent))
        Box(Modifier.offset { IntOffset(((width - 22.dp.roundToPx()) * f).roundToInt(), 0) }.size(22.dp).clip(CircleShape).background(Color.White))
    }
    Spacer(Modifier.height(2.dp))
}
