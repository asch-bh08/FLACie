package com.ipodemu.player

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.ipodemu.App
import com.ipodemu.playback.DjChatty
import com.ipodemu.playback.DjSettings
import com.ipodemu.playback.DjStyle
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject

/**
 * The DJ's settings as Settings → DJ and the DJ panel both change them (owner, 1 Dec, item 18): shown at once, saved to FLACie Web (the account's own copy,
 * so the web, the car and Windows follow), put back with the reason when it can't be saved. One place, so the panel and Settings can't disagree.
 */
class DjEditor(private val app: App, private val scope: CoroutineScope) {
    private val web = com.ipodemu.library.FlacieWebClient(app.prefs)
    var dj by mutableStateOf(app.player.djSettings)
    var loaded by mutableStateOf(false)
    var message by mutableStateOf<String?>(null)
    private val saves = LevelBar.Saves()

    /** Loaded when the screen opens: what FLACie Web has now (or, when it can't be reached, the settings this phone saw last, with a note). */
    suspend fun load() {
        try {
            val s = withContext(Dispatchers.IO) { web.djSettings() }
            dj = s; loaded = true; message = null; app.player.djSettingsFetched(s)
        } catch (_: Exception) { message = "Couldn't reach FLACie Web: these are the settings this phone saw last." }
    }

    /** Saves [patch] and shows [shown] meanwhile. Only the latest save's answer is shown: an older one coming back late moved the volume bar back (owner, 2 Nov). */
    fun save(patch: JSONObject, shown: DjSettings) {
        val was = dj; dj = shown
        val n = saves.next()
        scope.launch {
            try {
                val s = withContext(Dispatchers.IO) { web.saveDjSettings(patch) }
                if (saves.isLatest(n)) { dj = s; message = null }
                app.player.djSettingsChanged(s)
            } catch (e: Exception) { if (saves.isLatest(n)) { dj = was; message = e.message ?: "Couldn't reach FLACie Web" } }
        }
    }

    /** One of the "Where" quick choices: the DJ on, talking in just those places. */
    fun where(phone: Boolean, auto: Boolean, webOn: Boolean, windows: Boolean) =
        save(JSONObject().put("enabled", true).put("phone", phone).put("auto", auto).put("web", webOn).put("windows", windows), dj.withWhere(phone, auto, webOn, windows))
}

/** What a "Where" quick choice does to the settings: the DJ on, and it talks in just the places given. */
fun DjSettings.withWhere(phone: Boolean, auto: Boolean, web: Boolean, windows: Boolean) = copy(enabled = true, phone = phone, auto = auto, web = web, windows = windows)

/** The editor for the screen it is called from, loaded once when there is a DJ to load (the phone knows FLACie Web and a Jellyfin account). */
@Composable
fun rememberDjEditor(app: App): DjEditor {
    val scope = androidx.compose.runtime.rememberCoroutineScope()
    val editor = remember { DjEditor(app, scope) }
    val available = app.player.djAvailable
    androidx.compose.runtime.LaunchedEffect(available) { if (available) editor.load() }
    return editor
}

/**
 * The DJ panel (item 18): the DJ button opens this sheet instead of flipping the DJ at once. The switch for this queue is what the button used to do and
 * lights it; under it, in one place, how often the DJ talks, when it skips, its voice and what it says between songs. They are the settings of
 * Settings → DJ, saved the same way ([DjEditor]); "All DJ settings" opens that section.
 */
fun djPanelSheet(app: App, nav: PlayerNav) = SheetSpec("DJ", null, emptyList(), icon = Glyph.DJ, body = { colours -> DjPanelBody(app, nav, colours) })

@Composable
private fun DjPanelBody(app: App, nav: PlayerNav, c: SheetColours) {
    val ed = rememberDjEditor(app)
    val dj = ed.dj
    if (!app.player.djAvailable) {
        Small("The DJ needs FLACie Web. Open FLACie Web in a browser once, signed in to the same Jellyfin account, and this phone finds it by itself.",
            Modifier.padding(horizontal = 24.dp, vertical = 8.dp), color = c.dim, maxLines = 5)
        return
    }
    // the button's own state: this queue's switch, else the playlist's, else what Settings say (so it follows a change made below)
    var flips by remember { mutableIntStateOf(0) }
    val on = remember(dj, flips) { app.player.djOn }
    DjSwitchRow("DJ", if (on) "On for what's playing now" else "Off for what's playing now", on, c) { app.player.flipDj(); flips++ }
    // What's this song? from the DJ too (owner, 6 Dec: "the button beside the DJ"): the panel closes and the listen screen opens
    if (RecogniseWeb.available(app.prefs)) Row(Modifier.lively().fillMaxWidth().heightIn(min = 56.dp).semantics { role = Role.Button }.clickable { nav.sheet = null; app.ui.recogniseOpen = true }
        .padding(horizontal = 24.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(16.dp)) {
        GlyphIcon(Glyph.WAVE, Modifier.size(22.dp), c.accent())
        Column(Modifier.weight(1f)) {
            Body("What's this song?", color = c.ink, weight = if (Looks.on("popups")) FontWeight.Bold else FontWeight.Medium, maxLines = 2)
            Small("Listens for ten seconds and finds it in your library", color = c.dim, maxLines = 3)
        }
        GlyphIcon(Glyph.CHEVRON, Modifier.size(18.dp), c.dim)
    }
    DjGroup("How often it talks", c)
    DjChoices(DjChatty.entries.map { it.label }, dj.chatty.ordinal, c) { i -> val n = DjChatty.entries[i]; ed.save(JSONObject().put("chatty", n.wire), dj.copy(chatty = n)) }
    DjSwitchRow("Talk after skips", "Off: quiet for a couple of songs after a skip", dj.talkAfterSkips, c) {
        ed.save(JSONObject().put("talkAfterSkips", !dj.talkAfterSkips), dj.copy(talkAfterSkips = !dj.talkAfterSkips))
    }
    DjGroup("Its voice", c)
    DjChoices(DjStyle.entries.map { it.label }, dj.style.ordinal, c) { i -> val n = DjStyle.entries[i]; ed.save(JSONObject().put("style", n.wire), dj.copy(style = n)) }
    DjLevelRow("DJ volume", "How loud the DJ's voice is", dj.volume, c.ink, c.dim, c.accent(), side = 24.dp) { v -> ed.save(JSONObject().put("volume", v), dj.copy(volume = v)) }
    DjLevelRow("Music under the DJ", "How loud the song stays while the DJ talks", dj.duck, c.ink, c.dim, c.accent(), side = 24.dp) { v -> ed.save(JSONObject().put("duck", v), dj.copy(duck = v)) }
    DjSwitchRow("Device voice", "This phone's own voice instead of the DJ's", dj.deviceVoice, c) {
        ed.save(JSONObject().put("deviceVoice", !dj.deviceVoice), dj.copy(deviceVoice = !dj.deviceVoice))
    }
    DjGroup("Between songs", c)
    DjSwitchRow("Announce the first song", "When a playlist or album starts", dj.firstSong, c) {
        ed.save(JSONObject().put("firstSong", !dj.firstSong), dj.copy(firstSong = !dj.firstSong))
    }
    DjSwitchRow("Talk before the song", "Off: it talks over the song's intro", dj.before, c) { ed.save(JSONObject().put("before", !dj.before), dj.copy(before = !dj.before)) }
    DjSwitchRow("Captions", "Show its words on screen", dj.captions, c) { ed.save(JSONObject().put("captions", !dj.captions), dj.copy(captions = !dj.captions)) }
    DjSwitchRow("Cue sound", "A soft swoosh before it speaks", dj.cue, c) { ed.save(JSONObject().put("cue", !dj.cue), dj.copy(cue = !dj.cue)) }
    DjGroup("Where the DJ talks", c)
    DjSwitchRow("On for new queues", "What a new queue starts with", dj.enabled, c) { ed.save(JSONObject().put("enabled", !dj.enabled), dj.copy(enabled = !dj.enabled)) }
    DjSwitchRow("Phone", null, dj.phone, c) { ed.save(JSONObject().put("phone", !dj.phone), dj.copy(phone = !dj.phone)) }
    DjSwitchRow("Android Auto", null, dj.auto, c) { ed.save(JSONObject().put("auto", !dj.auto), dj.copy(auto = !dj.auto)) }
    DjSwitchRow("Web", null, dj.web, c) { ed.save(JSONObject().put("web", !dj.web), dj.copy(web = !dj.web)) }
    DjSwitchRow("Windows", null, dj.windows, c) { ed.save(JSONObject().put("windows", !dj.windows), dj.copy(windows = !dj.windows)) }
    ed.message?.let { Small(it, Modifier.padding(horizontal = 24.dp, vertical = 8.dp), color = c.dim, maxLines = 4) }
    // the same place as the button's long press: Now Playing slides away and Settings opens at the DJ section
    Row(Modifier.lively().fillMaxWidth().heightIn(min = 56.dp).semantics { role = Role.Button }.clickable { nav.sheet = null; openDjSettings(nav) }.padding(horizontal = 24.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(16.dp)) {
        Body("All DJ settings", Modifier.weight(1f), color = c.accent(), weight = FontWeight.SemiBold)
        GlyphIcon(Glyph.CHEVRON, Modifier.size(18.dp), c.accent())
    }
}

@Composable
private fun DjGroup(text: String, c: SheetColours) =
    if (Looks.on("popups")) PopGroup(text, c.dim, Modifier.padding(start = 24.dp, top = 16.dp, bottom = 6.dp))
    else Label(text, Modifier.padding(start = 24.dp, top = 14.dp, bottom = 4.dp), color = c.dim)

@Composable
private fun DjSwitchRow(title: String, desc: String?, on: Boolean, c: SheetColours, onClick: () -> Unit) {
    Row(Modifier.lively().fillMaxWidth().heightIn(min = 56.dp).semantics(mergeDescendants = true) { role = Role.Switch; stateDescription = if (on) "On" else "Off" }
        .clickable(onClick = onClick).padding(horizontal = 24.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(16.dp)) {
        Column(Modifier.weight(1f)) {
            Body(title, color = c.ink, weight = if (Looks.on("popups")) FontWeight.Bold else FontWeight.Medium, maxLines = 2)
            if (desc != null) Small(desc, color = c.dim, maxLines = 3)
        }
        // the "popups" look: the cover's colour, as the web DJ pop-up's switches
        Switch(on, accent = if (Looks.on("popups")) c.accent() else null)
    }
}

@Composable
private fun DjChoices(labels: List<String>, picked: Int, c: SheetColours, onPick: (Int) -> Unit) {
    // the web's DJ pop-up: one segmented bar (the "popups" look); off: the outlined chips
    if (Looks.on("popups")) { PopSegmented(labels, picked, c.accent(), c.ink, Modifier.padding(horizontal = 24.dp, vertical = 4.dp), onPick = onPick); return }
    @OptIn(androidx.compose.foundation.layout.ExperimentalLayoutApi::class)
    androidx.compose.foundation.layout.FlowRow(Modifier.fillMaxWidth().padding(horizontal = 24.dp, vertical = 4.dp),
        horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        labels.forEachIndexed { i, l -> DesignChip(l, i == picked, { onPick(i) }) }
    }
}
