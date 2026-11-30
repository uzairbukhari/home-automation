package com.uzairbukhari.photon.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.RadioButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.uzairbukhari.photon.data.InverterSetting
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter

private val GROUPS = listOf(
    "power" to "How your home is powered",
    "charging" to "Charging",
    "battery" to "Battery (installer settings, view only)",
)
private val DURATIONS: List<Pair<String, Int?>> = listOf("30 min" to 30, "1 hour" to 60, "2 hours" to 120, "I'll switch back" to null)
private val ClockFormat: DateTimeFormatter = DateTimeFormatter.ofPattern("HH:mm").withZone(ZoneId.of("Asia/Karachi"))

private fun clock(iso: String?): String = try { ClockFormat.format(Instant.parse(iso)) } catch (e: Exception) { "" }

private fun levelText(level: String) = when (level) {
    "safe" -> "Safe to change"
    "care" -> "Change with care"
    "installer" -> "Installer setting"
    else -> "View only"
}

private fun levelColor(level: String): Color = when (level) {
    "safe" -> Color(0xFF4ADE80)
    "care" -> Color(0xFFF5B544)
    "installer" -> Color(0xFFFF8A80)
    else -> Color(0xFFB6C3D6)
}

@Composable
private fun Hint(text: String, color: Color = MaterialTheme.colorScheme.onSurfaceVariant) =
    Text(text, style = MaterialTheme.typography.bodySmall, color = color)

@Composable
fun InverterPage(model: InverterViewModel, onMessage: (String) -> Unit) {
    val state by model.state.collectAsStateWithLifecycle()
    LaunchedEffect(Unit) { model.load() }
    var minutes by remember { mutableStateOf<Int?>(60) }
    var expanded by remember { mutableStateOf<String?>(null) }
    var editing by remember { mutableStateOf<InverterSetting?>(null) }

    val data = state.data
    if (data == null) {
        if (state.error != null) {
            Text(state.error ?: "", color = MaterialTheme.colorScheme.error)
            OutlinedButton(onClick = { model.load(fresh = true) }) { Text("Try again") }
        } else {
            CircularProgressIndicator()
            Hint("Reading your inverter…")
        }
        return
    }

    if (!data.writesEnabled) Hint("Changing settings is switched off on the server, so this page is view only. Set INVERTER_WRITES_ENABLED=true in Vercel to switch it on.", Color(0xFFF5B544))
    else if (!data.chargeLimitSet) Hint("The two charging-speed settings stay view only until you set your battery's maximum charge current (INVERTER_MAX_CHARGE_A) in Vercel.", Color(0xFFF5B544))
    state.error?.let { Text(it, color = MaterialTheme.colorScheme.error) }
    state.note?.let { Hint(it, MaterialTheme.colorScheme.primary) }

    // Run home on grid
    Surface(Modifier.fillMaxWidth(), shape = RoundedCornerShape(16.dp), color = MaterialTheme.colorScheme.surfaceContainer) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            val mode = data.gridMode
            Text(if (mode.active) "Running home on grid" else "Run home on grid", style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.onSurface)
            Hint(
                if (mode.active) (if (mode.until != null) "Back to battery at ${clock(mode.until)}" else "Stays on grid until you switch back")
                else "Save the battery while the oven or geyser is on",
            )
            Hint(if (mode.active) "Change the end time" else "Back to battery after")
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                DURATIONS.take(3).forEach { (label, value) ->
                    if (minutes == value) Button(onClick = { minutes = value }, contentPadding = androidx.compose.foundation.layout.PaddingValues(horizontal = 10.dp)) { Text(label, style = MaterialTheme.typography.labelMedium) }
                    else OutlinedButton(onClick = { minutes = value }, contentPadding = androidx.compose.foundation.layout.PaddingValues(horizontal = 10.dp)) { Text(label, style = MaterialTheme.typography.labelMedium) }
                }
            }
            val (labelLast, valueLast) = DURATIONS.last()
            if (minutes == valueLast) Button(onClick = { minutes = valueLast }) { Text(labelLast) } else OutlinedButton(onClick = { minutes = valueLast }) { Text(labelLast) }
            if (mode.active) {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Button(onClick = { model.stopGrid() }, enabled = !state.busy) { Text("Back to battery now") }
                    OutlinedButton(onClick = { model.startGrid(minutes) }, enabled = !state.busy) { Text("Update time") }
                }
            } else {
                Button(onClick = { model.startGrid(minutes) }, enabled = !state.busy && data.writesEnabled) { Text("Run on grid") }
            }
            Hint("Switches Power source order to Grid first, then back to Battery first. If you forget, the server switches back for you.")
        }
    }

    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        Hint("Read from the inverter at ${clock(data.readAt)}")
        TextButton(onClick = { model.load(fresh = true) }, enabled = !state.busy && !state.loading) { Text("Read again") }
    }

    GROUPS.forEach { (group, title) ->
        val rows = data.settings.filter { it.group == group }
        if (rows.isEmpty()) return@forEach
        Text(title.uppercase(), style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
        Surface(Modifier.fillMaxWidth(), shape = RoundedCornerShape(16.dp), color = MaterialTheme.colorScheme.surfaceContainer) {
            Column(Modifier.padding(horizontal = 16.dp, vertical = 6.dp)) {
                rows.forEach { setting ->
                    Column(Modifier.padding(vertical = 8.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                Row(verticalAlignment = Alignment.CenterVertically) {
                                    Text(setting.label, style = MaterialTheme.typography.bodyLarge, fontWeight = FontWeight.Medium, color = MaterialTheme.colorScheme.onSurface)
                                    TextButton(onClick = { expanded = if (expanded == setting.id) null else setting.id }) { Text("ⓘ") }
                                }
                                Text(levelText(setting.level), style = MaterialTheme.typography.labelSmall, color = levelColor(setting.level))
                            }
                            Text(setting.display, style = MaterialTheme.typography.bodyLarge, fontWeight = FontWeight.SemiBold, color = MaterialTheme.colorScheme.onSurface)
                            if (data.writesEnabled && setting.editable) TextButton(onClick = { editing = setting }, enabled = !state.busy) { Text("Change") }
                        }
                        if (expanded == setting.id) {
                            Hint(setting.help)
                            Hint("⚠ " + setting.warning, Color(0xFFF5B544))
                            Hint("DessMonitor name: " + setting.tech)
                        }
                    }
                }
            }
        }
    }

    Text("RECENT CHANGES", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
    Surface(Modifier.fillMaxWidth(), shape = RoundedCornerShape(16.dp), color = MaterialTheme.colorScheme.surfaceContainer) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            if (data.changes.isEmpty()) Hint("No changes made from the app yet.")
            data.changes.forEach { change ->
                Column {
                    Text("${change.label}: ${change.fromText ?: "?"} → ${change.toText}", style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurface)
                    Hint(
                        (when (change.status) { "confirmed" -> "Confirmed by inverter"; "failed" -> "Did not go through"; else -> "Sent, not confirmed" }) +
                            " · " + clock(change.at) +
                            (when (change.source) { "switch-back" -> " · automatic switch-back"; "grid-mode" -> " · Run home on grid"; else -> "" }),
                    )
                }
            }
        }
    }
    Hint("Changes travel through DessMonitor's cloud to the inverter's WiFi logger and can take up to 30 seconds. Every change is read back to confirm it.")

    val target = editing
    if (target != null) {
        var pick by remember(target.id) { mutableStateOf(target.key ?: "") }
        AlertDialog(
            onDismissRequest = { editing = null },
            title = { Text(target.label) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Hint(target.help)
                    target.options.forEach { option ->
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            RadioButton(selected = pick == option.key, onClick = { pick = option.key }, enabled = option.allowed)
                            Column {
                                Text(option.label, style = MaterialTheme.typography.bodyMedium, color = if (option.allowed) MaterialTheme.colorScheme.onSurface else MaterialTheme.colorScheme.onSurfaceVariant)
                                option.note?.let { Hint(it) }
                            }
                        }
                    }
                    if (target.level == "care") Hint("⚠ " + target.warning, Color(0xFFF5B544))
                }
            },
            confirmButton = {
                Button(onClick = { editing = null; model.change(target.id, pick, target.key) }, enabled = pick.isNotEmpty() && pick != target.key && !state.busy) { Text("Change now") }
            },
            dismissButton = { TextButton(onClick = { editing = null }) { Text("Cancel") } },
        )
    }
}
