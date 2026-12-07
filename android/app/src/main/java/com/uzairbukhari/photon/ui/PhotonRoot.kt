package com.uzairbukhari.photon.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.BatteryFull
import androidx.compose.material.icons.filled.Bolt
import androidx.compose.material.icons.filled.Devices
import androidx.compose.material.icons.filled.MoreHoriz
import androidx.compose.material.icons.filled.Payments
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.filled.Tune
import androidx.compose.material.icons.filled.WbSunny
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationRail
import androidx.compose.material3.NavigationRailItem
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.remember
import kotlinx.coroutines.launch
import androidx.compose.material3.Text
import android.Manifest
import android.content.Intent
import android.net.Uri
import android.os.Build
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.material3.Surface
import androidx.compose.material3.TextButton
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.Alignment
import androidx.compose.ui.platform.LocalContext
import com.uzairbukhari.photon.data.VersionInfo
import com.uzairbukhari.photon.update.UpdateChecker
import com.uzairbukhari.photon.work.Notifications
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import com.uzairbukhari.photon.Graph

private enum class Tab(val label: String, val icon: ImageVector) {
    Overview("Home", Icons.Filled.Home),
    Battery("Battery", Icons.Filled.BatteryFull),
    Grid("Grid", Icons.Filled.Bolt),
    Costs("Billing", Icons.Filled.Payments),
    Energy("Solar", Icons.Filled.WbSunny),
    Devices("Devices", Icons.Filled.Devices),
    Automations("Rules", Icons.Filled.Tune),
    Settings("Settings", Icons.Filled.Settings),
    More("More", Icons.Filled.MoreHoriz),
}

// Bottom bar: the main pages, then More for the rest.
private val mainTabs = listOf(Tab.Overview, Tab.Battery, Tab.Grid, Tab.Costs, Tab.More)
private val moreTabs = listOf(Tab.Energy, Tab.Devices, Tab.Automations, Tab.Settings)
private val railTabs = listOf(Tab.Overview, Tab.Battery, Tab.Grid, Tab.Costs, Tab.Energy, Tab.Devices, Tab.Automations, Tab.Settings)

@Composable
fun PhotonRoot(graph: Graph, startTab: String? = null) {
    val signedIn by graph.session.signedIn.collectAsStateWithLifecycle()
    Box(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background)) {
        if (signedIn) SignedInApp(graph, startTab) else {
            val model: LoginViewModel = viewModel(factory = LoginViewModel.factory(graph))
            LoginScreen(model)
        }
    }
}

@Composable
private fun SignedInApp(graph: Graph, startTab: String? = null) {
    var tab by rememberSaveable { mutableStateOf(Tab.entries.firstOrNull { it.name == startTab } ?: Tab.Overview) }
    // Back from a More page returns to More, from anywhere else to Home, then leaves the app.
    androidx.activity.compose.BackHandler(enabled = tab != Tab.Overview) { tab = if (tab in moreTabs) Tab.More else Tab.Overview }
    val screens = androidx.compose.runtime.saveable.rememberSaveableStateHolder()
    val haptic = androidx.compose.ui.platform.LocalHapticFeedback.current
    val snackbar = remember { SnackbarHostState() }
    val scope = rememberCoroutineScope()
    val context = LocalContext.current
    val askNotifications = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { }
    LaunchedEffect(Unit) {
        if (Build.VERSION.SDK_INT >= 33 && !Notifications.canPost(context)) askNotifications.launch(Manifest.permission.POST_NOTIFICATIONS)
    }
    val scenarios: ScenariosViewModel = viewModel(factory = ScenariosViewModel.factory(graph))
    val devicesModel: DevicesViewModel = viewModel(factory = DevicesViewModel.factory(graph))
    // Unfolded inner screen (Galaxy Z Fold): a side rail and two-pane Home instead of the bottom bar.
    val wide = androidx.compose.ui.platform.LocalConfiguration.current.screenWidthDp >= 600
    var update by remember { mutableStateOf<VersionInfo?>(null) }
    LaunchedEffect(Unit) { update = UpdateChecker(graph.api).newer() }
    // Keeps the sign-in alive: the server renews the token when it is close to expiring.
    LaunchedEffect(Unit) { runCatching { graph.api.renewSession() } }
    LaunchedEffect(Unit) { com.uzairbukhari.photon.work.PushRegistration.register(context, graph) }
    Scaffold(
        snackbarHost = { SnackbarHost(snackbar) },
        containerColor = MaterialTheme.colorScheme.background,
        // Each screen pads itself for the status bar; Scaffold doing it too left a double gap at the top.
        contentWindowInsets = androidx.compose.foundation.layout.WindowInsets(0, 0, 0, 0),
        bottomBar = {
            if (!wide) NavigationBar(containerColor = MaterialTheme.colorScheme.surfaceContainer) {
                mainTabs.forEach { entry ->
                    NavigationBarItem(
                        selected = tab == entry || (entry == Tab.More && tab in moreTabs),
                        onClick = {
                            if (tab != entry) haptic.performHapticFeedback(androidx.compose.ui.hapticfeedback.HapticFeedbackType.ContextClick)
                            tab = entry
                        },
                        icon = { Icon(entry.icon, contentDescription = null) },
                        label = { Text(entry.label, maxLines = 1) },
                    )
                }
            }
        },
    ) { padding ->
        Row(Modifier.padding(padding).fillMaxSize()) {
        if (wide) NavigationRail(containerColor = MaterialTheme.colorScheme.surfaceContainer) {
            Spacer(Modifier.weight(1f))
            railTabs.forEach { entry ->
                NavigationRailItem(
                    selected = tab == entry,
                    onClick = {
                        if (tab != entry) haptic.performHapticFeedback(androidx.compose.ui.hapticfeedback.HapticFeedbackType.ContextClick)
                        tab = entry
                    },
                    icon = { Icon(entry.icon, contentDescription = null) },
                    label = { Text(entry.label, maxLines = 1) },
                )
            }
            Spacer(Modifier.weight(1f))
        }
        Column(Modifier.weight(1f).fillMaxSize()) {
          update?.let { info ->
            var progress by remember { mutableStateOf<Float?>(null) }
            var error by remember { mutableStateOf<String?>(null) }
            Surface(color = MaterialTheme.colorScheme.primaryContainer, modifier = Modifier.fillMaxWidth()) {
                Column(Modifier.padding(horizontal = 16.dp, vertical = 6.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text(
                            error ?: if (progress != null) "Downloading ${info.versionName}…" else "Update ${info.versionName} is ready",
                            Modifier.weight(1f),
                            color = MaterialTheme.colorScheme.onPrimaryContainer,
                        )
                        if (progress == null) {
                            TextButton(onClick = { update = null }) { Text("Later") }
                            TextButton(onClick = {
                                if (!com.uzairbukhari.photon.update.UpdateInstaller.ensureAllowed(context)) {
                                    error = "Allow installs from Photon, then tap Install again."
                                    return@TextButton
                                }
                                error = null
                                progress = 0f
                                scope.launch {
                                    try {
                                        val apk = com.uzairbukhari.photon.update.UpdateInstaller.download(context, UpdateChecker(graph.api).apkUrl(info)) { progress = it }
                                        com.uzairbukhari.photon.update.UpdateInstaller.install(context, apk)
                                    } catch (e: java.io.IOException) {
                                        error = e.message ?: "The download failed."
                                    }
                                    progress = null
                                }
                            }) { Text("Install") }
                        }
                    }
                    progress?.let { value ->
                        if (value >= 0f) androidx.compose.material3.LinearProgressIndicator(progress = { value }, modifier = Modifier.fillMaxWidth())
                        else androidx.compose.material3.LinearProgressIndicator(modifier = Modifier.fillMaxWidth())
                    }
                }
            }
          }
          Box(Modifier.weight(1f).fillMaxWidth(), contentAlignment = Alignment.TopCenter) {
          // Keeps screens readable when unfolded (Galaxy Z Fold inner display) instead of stretching edge to edge.
          Box(Modifier.widthIn(max = if (wide) 1200.dp else 720.dp).fillMaxSize()) {
            screens.SaveableStateProvider(tab.name) {
            when (tab) {
                Tab.More -> MoreScreen(moreTabs.map { MoreTile(it.label, it.icon) { tab = it } }, graph)
                Tab.Overview -> {
                    val model: OverviewViewModel = viewModel(factory = OverviewViewModel.factory(graph))
                    OverviewScreen(model, scenarios, devicesModel, wide, onOpenAutomations = { tab = Tab.Automations }, onMessage = { message -> scope.launch { snackbar.showSnackbar(message) } })
                }
                Tab.Energy, Tab.Battery, Tab.Grid, Tab.Costs -> {
                    val model: EnergyViewModel = viewModel(factory = EnergyViewModel.factory(graph))
                    EnergyScreen(
                        model,
                        when (tab) {
                            Tab.Battery -> EnergySection.Battery
                            Tab.Grid -> EnergySection.Grid
                            Tab.Costs -> EnergySection.Costs
                            else -> EnergySection.Solar
                        },
                    )
                }
                Tab.Devices -> {
                    val model = devicesModel
                    val tileDevices by graph.prefs.tileDevices.collectAsStateWithLifecycle()
                    DevicesScreen(model, tileDevices, onTile = { graph.prefs.addTileDevice(it) }) { message -> scope.launch { snackbar.showSnackbar(message) } }
                }
                Tab.Automations -> {
                    val model: AutomationsViewModel = viewModel(factory = AutomationsViewModel.factory(graph))
                    AutomationsScreen(model, scenarios) { message -> scope.launch { snackbar.showSnackbar(message) } }
                }
                Tab.Settings -> {
                    val model: SettingsViewModel = viewModel(factory = SettingsViewModel.factory(graph))
                    SettingsScreen(graph, model) { message -> scope.launch { snackbar.showSnackbar(message) } }
                }
            }
            }
          }
          }
        }
        }
    }
}
