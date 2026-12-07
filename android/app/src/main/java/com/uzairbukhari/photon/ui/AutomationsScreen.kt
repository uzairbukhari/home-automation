package com.uzairbukhari.photon.ui

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.FloatingActionButton
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Tab
import androidx.compose.material3.TabRow
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.repeatOnLifecycle
import com.uzairbukhari.photon.data.AutomationRule
import com.uzairbukhari.photon.data.RuleEntry
import com.uzairbukhari.photon.data.describeAction
import com.uzairbukhari.photon.data.describeCondition
import kotlinx.coroutines.delay



@Composable
fun AutomationsScreen(model: AutomationsViewModel, scenarios: ScenariosViewModel, onMessage: (String) -> Unit) {
    val state by model.state.collectAsStateWithLifecycle()
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    var tab by rememberSaveable { mutableStateOf(0) }
    var editing by remember { mutableStateOf<AutomationRule?>(null) }
    var creating by remember { mutableStateOf(false) }
    val scState by scenarios.state.collectAsStateWithLifecycle()
    var scEditing by remember { mutableStateOf<com.uzairbukhari.photon.data.Scenario?>(null) }
    var scNew by remember { mutableStateOf(false) }
    var confirmScenario by remember { mutableStateOf<com.uzairbukhari.photon.data.Scenario?>(null) }
    var chooseKind by remember { mutableStateOf(false) }
    var confirmRule by remember { mutableStateOf<AutomationRule?>(null) }

    LaunchedEffect(lifecycle) {
        lifecycle.repeatOnLifecycle(Lifecycle.State.STARTED) {
            while (true) {
                model.load()
                scenarios.load()
                scenarios.loadFeed()
                delay(60_000)
            }
        }
    }
    LaunchedEffect(state.message) {
        state.message?.let { onMessage(it); model.dismissMessage() }
    }
    LaunchedEffect(scState.message) {
        if (scEditing == null && !scNew) scState.message?.let { onMessage(it); scenarios.dismissMessage() }
    }

    Box(Modifier.fillMaxSize()) {
        Column(Modifier.fillMaxSize().statusBarsPadding()) {
            Row(Modifier.fillMaxWidth().padding(start = 16.dp, end = 8.dp, top = 12.dp), verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Text("Rules", style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.SemiBold, color = MaterialTheme.colorScheme.onBackground)
                    val smartOn = scState.snapshot?.scenarios?.count { it.enabled } ?: 0
                    Text(
                        if (tab == 0 && state.snapshot.paused) "Device rules are paused" else if (tab == 0) "$smartOn power rules and ${state.snapshot.rules.count { it.rule.enabled }} device rules on" else "What the rules did",
                        style = MaterialTheme.typography.bodySmall,
                        color = if (tab == 0 && state.snapshot.paused) Hues.Warning else MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
                // The pause switch only affects device rules, so it only appears on that tab.
                if (tab == 0) {
                    Text("Pause device rules", color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.labelMedium)
                    Switch(checked = state.snapshot.paused, onCheckedChange = model::setPaused, enabled = !state.offline, modifier = Modifier.padding(horizontal = 8.dp))
                }
            }
            TabRow(selectedTabIndex = tab, containerColor = MaterialTheme.colorScheme.background) {
                listOf("Rules", "Activity").forEachIndexed { i, name -> Tab(selected = tab == i, onClick = { tab = i }, text = { Text(name) }) }
            }
            when {
                state.loading -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { CircularProgressIndicator() }
                tab == 0 -> AllRulesList(state, model, scState, scenarios, onEditPower = { scEditing = it }, onEditDevice = { editing = it })
                else -> ActivityFeedList(scenarios, Modifier.fillMaxSize())
            }
        }
        if (!state.offline && tab == 0) {
            FloatingActionButton(onClick = { chooseKind = true }, modifier = Modifier.align(Alignment.BottomEnd).padding(16.dp)) {
                Icon(Icons.Filled.Add, contentDescription = "New automation")
            }
        }
    }

    if (chooseKind) {
        androidx.compose.material3.AlertDialog(
            onDismissRequest = { chooseKind = false },
            title = { Text("New rule") },
            text = { Text("A power rule watches the battery, solar or grid and can change the power source. A device rule switches a device on or off.") },
            confirmButton = { TextButton(onClick = { chooseKind = false; scNew = true }) { Text("Power rule") } },
            dismissButton = { TextButton(onClick = { chooseKind = false; creating = true }) { Text("Device rule") } },
        )
    }

    if (scNew || scEditing != null) {
        val existingScenario = scEditing
        ScenarioEditor(
            initial = existingScenario ?: com.uzairbukhari.photon.data.blankScenario("sc-" + java.util.UUID.randomUUID().toString().take(8)),
            isNew = existingScenario == null,
            devices = state.devices,
            busy = scState.busy,
            onSave = { scenarios.save(it); scNew = false; scEditing = null },
            onDelete = { confirmScenario = existingScenario },
            onClose = { scNew = false; scEditing = null },
        )
    }

    confirmScenario?.let { target ->
        ConfirmDialog("Delete \"${target.name}\"?", "This power rule will stop watching your home. You can create it again later.", "Delete",
            onConfirm = { scenarios.delete(target.id); confirmScenario = null; scEditing = null },
            onDismiss = { confirmScenario = null })
    }
    confirmRule?.let { target ->
        ConfirmDialog("Delete \"${target.name}\"?", "This device rule will be removed.", "Delete",
            onConfirm = { model.delete(target); confirmRule = null; editing = null; model.clearSimulation() },
            onDismiss = { confirmRule = null })
    }

    if (creating || editing != null) {
        val existing = editing
        RuleEditor(
            initial = existing ?: blankRule(),
            devices = state.devices,
            isNew = existing == null,
            simulation = state.simulation,
            onSave = { model.save(it); creating = false; editing = null; model.clearSimulation() },
            onTest = model::simulate,
            onDelete = { confirmRule = existing },
            onClose = { creating = false; editing = null; model.clearSimulation() },
        )
    }
}

@Composable
private fun AllRulesList(
    state: AutomationsState, model: AutomationsViewModel, scState: ScenariosState, scenarios: ScenariosViewModel,
    onEditPower: (com.uzairbukhari.photon.data.Scenario) -> Unit, onEditDevice: (AutomationRule) -> Unit,
) {
    LazyColumn(Modifier.fillMaxSize(), contentPadding = androidx.compose.foundation.layout.PaddingValues(16.dp, 12.dp, 16.dp, 96.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        item { Text("Power rules", style = MaterialTheme.typography.titleSmall, color = MaterialTheme.colorScheme.onSurfaceVariant) }
        smartRuleItems(scState, scenarios, state.devices, onEditPower)
        item { Text(if (state.snapshot.paused) "Device rules (paused)" else "Device rules", style = MaterialTheme.typography.titleSmall, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(top = 8.dp)) }
        if (state.error != null && state.snapshot.rules.isEmpty()) item { Text(state.error, color = MaterialTheme.colorScheme.error) }
        if (state.snapshot.rules.isEmpty() && state.error == null) item {
            Text("No device rules yet. For example, turn off a heater when the battery gets low.", color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        items(state.snapshot.rules, key = { "d-" + it.rule.id }) { entry -> RuleCard(entry, model, enabled = !state.offline, onEditDevice) }
    }
}

@Composable
private fun RuleCard(entry: RuleEntry, model: AutomationsViewModel, enabled: Boolean, onEdit: (AutomationRule) -> Unit) {
    val rule = entry.rule
    Surface(Modifier.fillMaxWidth().clickable { onEdit(rule) }, shape = RoundedCornerShape(18.dp), color = MaterialTheme.colorScheme.surfaceContainer) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Text(rule.name, style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.onSurface)
                    Text(
                        when {
                            !rule.enabled -> "Off"
                            entry.state?.active == true -> "Active now"
                            else -> entry.state?.reason ?: "Waiting"
                        },
                        style = MaterialTheme.typography.bodySmall,
                        color = if (entry.state?.active == true && rule.enabled) Hues.Battery else MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
                Switch(checked = rule.enabled, onCheckedChange = { model.setEnabled(rule, it) }, enabled = enabled)
            }
            rule.conditions.forEach { Text("When " + describeCondition(it, model::deviceName), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant) }
            rule.actions.forEach { Text(describeAction(it, model::deviceName), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurface) }
        }
    }
}
