package com.uzairbukhari.photon.ui

import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.Checkbox
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.uzairbukhari.photon.data.Device
import com.uzairbukhari.photon.data.FeedItem
import com.uzairbukhari.photon.data.Scenario
import com.uzairbukhari.photon.data.ScenarioPlug
import com.uzairbukhari.photon.data.ScenarioThen
import com.uzairbukhari.photon.data.ScenarioWhen
import com.uzairbukhari.photon.data.DO_TILES
import com.uzairbukhari.photon.data.THEN_TILES
import com.uzairbukhari.photon.data.WHEN_TILES
import com.uzairbukhari.photon.data.defaultThen
import com.uzairbukhari.photon.data.defaultWhen
import com.uzairbukhari.photon.data.scenarioSentence
import com.uzairbukhari.photon.data.scenarioStatusLabel
import com.uzairbukhari.photon.data.suggestScenarioName
import com.uzairbukhari.photon.data.whenText
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter

private val TimeFormat: DateTimeFormatter = DateTimeFormatter.ofPattern("h:mm a").withZone(ZoneId.of("Asia/Karachi"))
private val DayFormat: DateTimeFormatter = DateTimeFormatter.ofPattern("EEE d MMM", java.util.Locale.US).withZone(ZoneId.of("Asia/Karachi"))

/** "Today 3:40 PM", "Yesterday 9:05 AM" or "Sat 5 Dec 7:00 PM": the feed spans two days, so time alone is not enough. */
internal fun dayTimeOf(iso: String?): String = runCatching {
    val at = Instant.parse(iso)
    val zone = ZoneId.of("Asia/Karachi")
    val days = java.time.temporal.ChronoUnit.DAYS.between(at.atZone(zone).toLocalDate(), Instant.now().atZone(zone).toLocalDate())
    val day = when (days) { 0L -> "Today"; 1L -> "Yesterday"; else -> DayFormat.format(at) }
    "$day ${TimeFormat.format(at)}"
}.getOrDefault("")

private fun timeOf(iso: String?): String = runCatching { TimeFormat.format(Instant.parse(iso)) }.getOrDefault("")

private fun statusColor(status: String): Color = when (status) {
    "acting" -> Hues.Grid
    "paused", "sleeping", "off" -> Color(0xFF8E9AB3)
    else -> Color(0xFF58E1F7)
}

/** Dashboard A: what powers the home now, why, and which automations are watching or acting. */
@Composable
fun ModeCard(model: ScenariosViewModel, onOpenAutomations: () -> Unit) {
    val state by model.state.collectAsStateWithLifecycle()
    val data = state.snapshot ?: return
    val grid = data.mode == "grid"
    val known = data.mode != null
    val accent = if (grid) Hues.Grid else if (known) Hues.Discharging else Color(0xFF8E9AB3)
    val enabledCount = data.scenarios.count { it.enabled }
    val why = when {
        data.manual == "grid" -> "You chose Grid first. It stays until you pick Auto."
        data.manual == "battery" -> "You chose Battery first. Automations that change the source are paused."
        grid -> "${data.gridBy ?: "An automation"} moved the home to grid" + (data.gridSince?.let { " at ${timeOf(it)}" } ?: "") + ". It switches back by itself."
        known -> if (data.activeCount > 0) "Automations are acting." else "Auto. ${if (enabledCount == 0) "No" else enabledCount.toString()} automation${if (enabledCount == 1) " is" else "s are"} watching."
        else -> "Open Settings > Inverter once to read the current mode."
    }
    val pulse = rememberInfiniteTransition(label = "orb").animateFloat(0.25f, 0.75f, infiniteRepeatable(tween(1500), RepeatMode.Reverse), label = "orbAlpha")

    Surface(shape = RoundedCornerShape(22.dp), color = accent.copy(alpha = 0.10f), border = BorderStroke(1.dp, accent.copy(alpha = 0.45f))) {
        Column(Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Box(Modifier.size(44.dp), contentAlignment = Alignment.Center) {
                    Box(Modifier.size(44.dp).clip(CircleShape).background(accent.copy(alpha = pulse.value * 0.6f)))
                    Box(Modifier.size(30.dp).clip(CircleShape).background(accent))
                }
                Spacer(Modifier.width(14.dp))
                Column {
                    Text("POWER SOURCE NOW", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    Text(if (!known) "Not read yet" else if (grid) "Grid first" else "Battery first", style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.SemiBold, color = MaterialTheme.colorScheme.onSurface)
                }
            }
            Text(why, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                listOf("auto" to "Auto", "battery" to "Battery", "grid" to "Grid").forEach { (id, label) ->
                    val selected = data.manual == id
                    val modifier = Modifier.weight(1f).heightIn(min = 48.dp)
                    // Narrow cover displays (Galaxy Z Fold) have little room: trim the button padding and keep each label on one line.
                    val padding = androidx.compose.foundation.layout.PaddingValues(horizontal = 6.dp, vertical = 8.dp)
                    if (selected) Button(onClick = {}, modifier = modifier, contentPadding = padding) { Text(label, maxLines = 1, softWrap = false) }
                    else OutlinedButton(onClick = { model.setMode(id) }, modifier = modifier, enabled = !state.busy && data.writesEnabled, contentPadding = padding) { Text(label, maxLines = 1, softWrap = false) }
                }
            }
            state.pendingMode?.let { pending ->
                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                    Text(
                        "Switching to ${if (pending == "auto") "Auto" else if (pending == "grid") "Grid first" else "Battery first"} in a moment…",
                        Modifier.weight(1f), style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurface,
                    )
                    TextButton(onClick = model::undoMode) { Text("Undo") }
                }
            }
            if (!data.writesEnabled) Text("Changing the inverter is switched off on the server.", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            state.message?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = Hues.Warning) }
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text("Watching your home", style = MaterialTheme.typography.titleSmall, color = MaterialTheme.colorScheme.onSurface, modifier = Modifier.weight(1f))
                TextButton(onClick = onOpenAutomations) { Text("Manage") }
            }
            val shown = data.scenarios.filter { it.status != "off" }
            if (shown.isEmpty()) Text("Add your first automation. For example, protect the battery from big loads.", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.clickable(onClick = onOpenAutomations))
            shown.forEach { s ->
                val color = statusColor(s.status)
                Row(Modifier.fillMaxWidth().heightIn(min = 48.dp), verticalAlignment = Alignment.CenterVertically) {
                    Box(Modifier.size(10.dp).clip(CircleShape).background(color))
                    Spacer(Modifier.width(12.dp))
                    Column(Modifier.weight(1f)) {
                        Text(s.name, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.SemiBold, color = MaterialTheme.colorScheme.onSurface, maxLines = 2)
                        Text((if (s.state.active) s.state.reason else null) ?: ("When " + whenText(s.whenRule)), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 2)
                    }
                    Text(scenarioStatusLabel(s.status), Modifier.padding(start = 10.dp), style = MaterialTheme.typography.labelMedium, color = color, maxLines = 1, softWrap = false)
                }
            }
        }
    }
}

/** The power rules as items of a shared list. */
fun androidx.compose.foundation.lazy.LazyListScope.smartRuleItems(state: ScenariosState, model: ScenariosViewModel, devices: List<Device>, onEdit: (Scenario) -> Unit) {
    val data = state.snapshot
    if (data == null) item { Text(state.error ?: "Loading…", color = MaterialTheme.colorScheme.onSurfaceVariant) }
    if (data != null && !data.writesEnabled) item { Text("Changing the inverter is switched off on the server, so rules that change the power source will not act.", color = Hues.Warning, style = MaterialTheme.typography.bodySmall) }
    if (data != null && data.scenarios.isEmpty()) item { Text("Start with one that protects your battery. Tap + and pick: Big load, no sun, Run on grid, Undo when it clears.", color = MaterialTheme.colorScheme.onSurfaceVariant) }
    state.message?.let { msg -> item { Text(msg, color = Hues.Warning, style = MaterialTheme.typography.bodySmall) } }
    items(data?.scenarios ?: emptyList(), key = { "p-" + it.id }) { s ->
        Surface(Modifier.fillMaxWidth().clickable { onEdit(s) }, shape = RoundedCornerShape(18.dp), color = MaterialTheme.colorScheme.surfaceContainer, border = if (s.status == "acting") BorderStroke(1.dp, Hues.Grid.copy(alpha = 0.6f)) else null) {
            Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text(s.name, style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.onSurface)
                        Text(scenarioStatusLabel(s.status), style = MaterialTheme.typography.bodySmall, color = statusColor(s.status))
                    }
                    if (s.whenRule.kind == "away" && s.enabled) {
                        TextButton(onClick = { model.setAway(s.id, !s.state.away) }) { Text(if (s.state.away) "Away on" else "Away off") }
                    }
                    Switch(checked = s.enabled, onCheckedChange = { model.setEnabled(s, it) }, enabled = !state.busy)
                }
                Text((if (s.state.active) s.state.reason else null) ?: scenarioSentence(s, plugNames(s, devices)), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }
    }
}

fun plugOptions(devices: List<Device>): List<Pair<ScenarioPlug, String>> = devices.flatMap { d ->
    d.capabilities.filter { it.writable && it.type == "Boolean" && it.code.startsWith("switch") }.map { ScenarioPlug(d.id, it.code) to d.label(it) }
}

private fun plugNames(s: Scenario, devices: List<Device>): List<String> {
    val options = plugOptions(devices)
    return (s.doRule.plugs ?: emptyList()).map { p -> options.firstOrNull { it.first == p }?.second ?: "Plug" }
}

@Composable
private fun Stepper(label: String, text: String, onMinus: () -> Unit, onPlus: () -> Unit) {
    Row(Modifier.fillMaxWidth().heightIn(min = 48.dp), verticalAlignment = Alignment.CenterVertically) {
        Text(label, Modifier.weight(1f), style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurface)
        OutlinedButton(onClick = onMinus, modifier = Modifier.size(48.dp), contentPadding = androidx.compose.foundation.layout.PaddingValues(0.dp)) { Text("−") }
        Text(text, Modifier.width(76.dp), style = MaterialTheme.typography.titleSmall, color = MaterialTheme.colorScheme.onSurface, textAlign = androidx.compose.ui.text.style.TextAlign.Center)
        OutlinedButton(onClick = onPlus, modifier = Modifier.size(48.dp), contentPadding = androidx.compose.foundation.layout.PaddingValues(0.dp)) { Text("+") }
    }
}

@Composable
private fun TileRow(labels: List<String>, selected: Int, onPick: (Int) -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        labels.chunked(3).forEachIndexed { rowIndex, row ->
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                row.forEachIndexed { i, label ->
                    val index = rowIndex * 3 + i
                    val on = index == selected
                    Surface(
                        Modifier.weight(1f).heightIn(min = 64.dp).clickable { onPick(index) },
                        shape = RoundedCornerShape(14.dp),
                        color = if (on) MaterialTheme.colorScheme.primary.copy(alpha = 0.14f) else MaterialTheme.colorScheme.surfaceContainer,
                        border = BorderStroke(1.5.dp, if (on) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.outline.copy(alpha = 0.4f)),
                    ) { Box(Modifier.padding(10.dp), contentAlignment = Alignment.BottomStart) { Text(label, style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.SemiBold, color = MaterialTheme.colorScheme.onSurface) } }
                }
                repeat(3 - row.size) { Spacer(Modifier.weight(1f)) }
            }
        }
    }
}

private fun clamp(v: Int, lo: Int, hi: Int) = maxOf(lo, minOf(hi, v))
private fun minutesOf(t: String?): Int = ((t ?: "00:00").take(2).toIntOrNull() ?: 0) * 60 + ((t ?: "00:00").drop(3).toIntOrNull() ?: 0)
private fun hhmm(minutes: Int): String { val m = ((minutes % 1440) + 1440) % 1440; return "%02d:%02d".format(m / 60, m % 60) }
private fun clockText(t: String?): String { val m = minutesOf(t); val h = m / 60; return "${if (h % 12 == 0) 12 else h % 12}:%02d ${if (h < 12) "AM" else "PM"}".format(m % 60) }
private fun kwText(w: Int?): String { val v = (w ?: 0) / 1000.0; return "%.1f kW".format(v) }

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ScenarioEditor(initial: Scenario, isNew: Boolean, devices: List<Device>, busy: Boolean, onSave: (Scenario) -> Unit, onDelete: () -> Unit, onClose: () -> Unit) {
    var draft by remember { mutableStateOf(initial) }
    val options = remember(devices) { plugOptions(devices) }
    val w = draft.whenRule
    val doIndex = DO_TILES.indexOfFirst { it.kind == draft.doRule.kind && (it.id == "charge") == (draft.preset == "charge") }.let { if (it < 0) 0 else it }
    val wantsPlugs = draft.doRule.kind == "plugs_off" || draft.doRule.kind == "plugs_on"
    fun setWhen(next: ScenarioWhen) { draft = draft.copy(whenRule = next) }

    ModalBottomSheet(onDismissRequest = onClose, sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true), containerColor = MaterialTheme.colorScheme.surface) {
        Column(Modifier.navigationBarsPadding().verticalScroll(rememberScrollState()).padding(horizontal = 16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Text(if (isNew) "New automation" else "Edit automation", style = MaterialTheme.typography.titleLarge, color = MaterialTheme.colorScheme.onSurface)

            Text("1  WHEN", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
            TileRow(WHEN_TILES.map { it.label }, WHEN_TILES.indexOfFirst { it.kind == w.kind }) { setWhen(defaultWhen(WHEN_TILES[it].kind)) }
            when (w.kind) {
                "heavy_load" -> {
                    Stepper("Home load above", kwText(w.loadW), { setWhen(w.copy(loadW = clamp((w.loadW ?: 1500) - 100, 500, 10000))) }, { setWhen(w.copy(loadW = clamp((w.loadW ?: 1500) + 100, 500, 10000))) })
                    Stepper("and solar below", kwText(w.solarBelowW), { setWhen(w.copy(solarBelowW = clamp((w.solarBelowW ?: 300) - 100, 0, 5000))) }, { setWhen(w.copy(solarBelowW = clamp((w.solarBelowW ?: 300) + 100, 0, 5000))) })
                }
                "battery_low" -> {
                    Stepper("Act at", "${w.soc}%", { setWhen(w.copy(soc = clamp((w.soc ?: 40) - 5, 5, 85))) }, { setWhen(w.copy(soc = clamp((w.soc ?: 40) + 5, 5, 85))) })
                    Stepper("Back to normal at", "${w.resumeSoc}%", { setWhen(w.copy(resumeSoc = clamp((w.resumeSoc ?: 60) - 5, (w.soc ?: 40) + 5, 100))) }, { setWhen(w.copy(resumeSoc = clamp((w.resumeSoc ?: 60) + 5, (w.soc ?: 40) + 5, 100))) })
                }
                "time" -> {
                    Stepper("From", clockText(w.start), { setWhen(w.copy(start = hhmm(minutesOf(w.start) - 30))) }, { setWhen(w.copy(start = hhmm(minutesOf(w.start) + 30))) })
                    Stepper("Until", clockText(w.end), { setWhen(w.copy(end = hhmm(minutesOf(w.end) - 30))) }, { setWhen(w.copy(end = hhmm(minutesOf(w.end) + 30))) })
                    Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                        listOf("S", "M", "T", "W", "T", "F", "S").forEachIndexed { d, label ->
                            val on = (w.days ?: emptyList()).contains(d)
                            FilterChip(selected = on, onClick = { val days = w.days ?: emptyList(); setWhen(w.copy(days = if (on) days - d else days + d)) }, label = { Text(label) })
                        }
                    }
                }
                "cloudy" -> {
                    Stepper("Solar below", kwText(w.solarBelowW), { setWhen(w.copy(solarBelowW = clamp((w.solarBelowW ?: 500) - 100, 0, 5000))) }, { setWhen(w.copy(solarBelowW = clamp((w.solarBelowW ?: 500) + 100, 0, 5000))) })
                    Stepper("Battery below", "${w.socBelow}%", { setWhen(w.copy(socBelow = clamp((w.socBelow ?: 50) - 5, 5, 100))) }, { setWhen(w.copy(socBelow = clamp((w.socBelow ?: 50) + 5, 5, 100))) })
                    Stepper("From", clockText(w.from), { setWhen(w.copy(from = hhmm(minutesOf(w.from) - 30))) }, { setWhen(w.copy(from = hhmm(minutesOf(w.from) + 30))) })
                    Stepper("Until", clockText(w.to), { setWhen(w.copy(to = hhmm(minutesOf(w.to) - 30))) }, { setWhen(w.copy(to = hhmm(minutesOf(w.to) + 30))) })
                }
                "surplus" -> {
                    Stepper("Spare solar above", kwText(w.surplusW), { setWhen(w.copy(surplusW = clamp((w.surplusW ?: 1500) - 100, 300, 5000))) }, { setWhen(w.copy(surplusW = clamp((w.surplusW ?: 1500) + 100, 300, 5000))) })
                    Stepper("Battery over", "${w.socAbove}%", { setWhen(w.copy(socAbove = clamp((w.socAbove ?: 90) - 5, 20, 100))) }, { setWhen(w.copy(socAbove = clamp((w.socAbove ?: 90) + 5, 20, 100))) })
                    Stepper("From", clockText(w.from), { setWhen(w.copy(from = hhmm(minutesOf(w.from) - 30))) }, { setWhen(w.copy(from = hhmm(minutesOf(w.from) + 30))) })
                    Stepper("Until", clockText(w.to), { setWhen(w.copy(to = hhmm(minutesOf(w.to) - 30))) }, { setWhen(w.copy(to = hhmm(minutesOf(w.to) + 30))) })
                }
                "grid_fail" -> Text("Detected from the inverter's grid voltage. No settings needed.", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                else -> Text("After saving, use the Away switch on the list when you leave.", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }

            Text("2  DO", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
            TileRow(DO_TILES.map { it.label }, doIndex) { i ->
                val tile = DO_TILES[i]
                draft = draft.copy(
                    preset = if (tile.id == "charge") "charge" else null,
                    doRule = draft.doRule.copy(kind = tile.kind, plugs = if (tile.kind == "plugs_off" || tile.kind == "plugs_on") draft.doRule.plugs else null),
                    thenRule = if (tile.kind == "notify") ScenarioThen("leave") else draft.thenRule,
                )
            }
            if (wantsPlugs) {
                if (options.isEmpty()) Text("No switchable plugs found yet.", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                options.forEach { (plug, label) ->
                    val on = (draft.doRule.plugs ?: emptyList()).contains(plug)
                    Row(Modifier.fillMaxWidth().heightIn(min = 48.dp).clickable { val list = draft.doRule.plugs ?: emptyList(); draft = draft.copy(doRule = draft.doRule.copy(plugs = if (on) list - plug else list + plug)) }, verticalAlignment = Alignment.CenterVertically) {
                        Checkbox(checked = on, onCheckedChange = null)
                        Spacer(Modifier.width(8.dp))
                        Text(label, color = MaterialTheme.colorScheme.onSurface)
                    }
                }
            }

            if (draft.doRule.kind != "notify") {
                Text("3  THEN", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                TileRow(THEN_TILES.map { it.label }, THEN_TILES.indexOfFirst { it.kind == draft.thenRule.kind }) { draft = draft.copy(thenRule = defaultThen(THEN_TILES[it].kind)) }
                val t = draft.thenRule
                if (t.kind == "clear" && w.kind != "time" && w.kind != "away") Stepper("Wait after it clears", "${t.holdMinutes ?: 10} min", { draft = draft.copy(thenRule = t.copy(holdMinutes = clamp((t.holdMinutes ?: 10) - 5, 0, 120))) }, { draft = draft.copy(thenRule = t.copy(holdMinutes = clamp((t.holdMinutes ?: 10) + 5, 0, 120))) })
                if (t.kind == "after") Stepper("Undo after", "${t.minutes ?: 60} min", { draft = draft.copy(thenRule = t.copy(minutes = clamp((t.minutes ?: 60) - 15, 5, 1440))) }, { draft = draft.copy(thenRule = t.copy(minutes = clamp((t.minutes ?: 60) + 15, 5, 1440))) })
            }

            Surface(shape = RoundedCornerShape(16.dp), color = MaterialTheme.colorScheme.surfaceContainerHigh) {
                Column(Modifier.fillMaxWidth().padding(14.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text(scenarioSentence(draft, (draft.doRule.plugs ?: emptyList()).map { p -> options.firstOrNull { it.first == p }?.second ?: "Plug" }), style = MaterialTheme.typography.bodyLarge, color = MaterialTheme.colorScheme.onSurface)
                    Text("Rules are checked every 5 minutes, so a reaction can take up to 5 minutes.", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
            OutlinedTextField(value = draft.name, onValueChange = { draft = draft.copy(name = it.take(80)) }, label = { Text("Name") }, placeholder = { Text(suggestScenarioName(draft)) }, singleLine = true, modifier = Modifier.fillMaxWidth())
            Row(Modifier.fillMaxWidth().heightIn(min = 48.dp), verticalAlignment = Alignment.CenterVertically) {
                Text("Tell me each time it acts", Modifier.weight(1f), color = MaterialTheme.colorScheme.onSurface)
                Switch(checked = draft.notify, onCheckedChange = { draft = draft.copy(notify = it) })
            }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Button(onClick = { onSave(draft.copy(name = draft.name.trim().ifBlank { suggestScenarioName(draft) })) }, enabled = !busy, modifier = Modifier.weight(1f).height(52.dp)) { Text(if (isNew) "Turn on" else "Save") }
                if (!isNew) OutlinedButton(onClick = onDelete, enabled = !busy, modifier = Modifier.height(52.dp)) { Text("Delete") }
            }
            Spacer(Modifier.height(24.dp))
        }
    }
}

@Composable
fun ActivityFeedList(model: ScenariosViewModel, modifier: Modifier = Modifier) {
    val state by model.state.collectAsStateWithLifecycle()
    val feed = state.feed
    val items = (feed?.items ?: emptyList()).filter { !state.onlyAttention || it.severity == "attention" }
    androidx.compose.foundation.lazy.LazyColumn(modifier, contentPadding = androidx.compose.foundation.layout.PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        item {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                FilterChip(selected = state.onlyAttention, onClick = { model.setOnlyAttention(!state.onlyAttention) }, label = { Text(if (feed == null) "Loading…" else if (feed.attention > 0) "${feed.attention} need${if (feed.attention == 1) "s" else ""} attention" else "Nothing needs attention") })
                FilterChip(selected = state.routine, onClick = { model.setRoutine(!state.routine) }, label = { Text(if (state.routine) "Hide routine checks" else "Show routine checks") })
            }
        }
        if (feed != null && items.isEmpty()) item { Text(if (state.onlyAttention) "No problems in the last 48 hours." else "Nothing has happened yet. When an automation acts, it will show up here.", color = MaterialTheme.colorScheme.onSurfaceVariant) }
        items(items, key = { it.id }) { FeedRow(it) }
        if (feed?.nextBefore != null) item { TextButton(onClick = { model.loadFeed(append = true) }) { Text("Show earlier") } }
    }
}

@Composable
private fun FeedRow(item: FeedItem) {
    val attention = item.severity == "attention"
    val color = when (item.severity) { "attention" -> Color(0xFFEF4444); "action" -> MaterialTheme.colorScheme.primary; else -> Color(0xFF8E9AB3) }
    Surface(shape = RoundedCornerShape(14.dp), color = if (attention) Color(0xFFEF4444).copy(alpha = 0.10f) else MaterialTheme.colorScheme.surfaceContainer, border = if (attention) BorderStroke(1.dp, Color(0xFFEF4444).copy(alpha = 0.5f)) else null, modifier = Modifier.alpha(if (item.severity == "info") 0.75f else 1f)) {
        Row(Modifier.fillMaxWidth().padding(12.dp), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Box(Modifier.padding(top = 5.dp).size(10.dp).clip(CircleShape).background(color))
            Column(Modifier.weight(1f)) {
                Text(item.title, style = MaterialTheme.typography.titleSmall, color = MaterialTheme.colorScheme.onSurface)
                if (item.detail.isNotBlank()) Text(item.detail, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
            Text(dayTimeOf(item.at), style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
}

