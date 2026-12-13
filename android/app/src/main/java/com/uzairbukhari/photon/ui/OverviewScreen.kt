package com.uzairbukhari.photon.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.platform.LocalContext
import com.uzairbukhari.photon.data.withLive
import com.uzairbukhari.photon.work.HomeLink
import kotlinx.coroutines.awaitCancellation
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.heightIn
import com.uzairbukhari.photon.data.AppSettings
import com.uzairbukhari.photon.data.asBoolean
import com.uzairbukhari.photon.ui.flow.Flows
import com.uzairbukhari.photon.ui.flow.EnergySnapshot
import com.uzairbukhari.photon.ui.flow.allocateFlows
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.roundToInt
import java.util.Locale
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.offset
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.runtime.setValue
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.mutableStateOf
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.ui.draw.alpha
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.repeatOnLifecycle
import com.uzairbukhari.photon.data.ProviderStatus
import com.uzairbukhari.photon.data.SolarLatest
import com.uzairbukhari.photon.ui.flow.EnergyFlow
import com.uzairbukhari.photon.ui.flow.energySnapshot
import kotlinx.coroutines.delay

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun OverviewScreen(
    model: OverviewViewModel, scenarios: ScenariosViewModel, devices: DevicesViewModel, wide: Boolean,
    onOpenAutomations: () -> Unit, onMessage: (String) -> Unit = {},
) {
    val state by model.state.collectAsStateWithLifecycle()
    val live by model.live.state.collectAsStateWithLifecycle()
    val context = LocalContext.current
    var showConnections by rememberSaveable { mutableStateOf(false) }
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    // Reload on open, then shortly after each expected 5-minute collection while the screen is visible.
    LaunchedEffect(lifecycle) {
        lifecycle.repeatOnLifecycle(Lifecycle.State.STARTED) {
            while (true) {
                model.load()
                delay(nextPollDelayMs(parseInstant(model.state.value.latest?.updatedAt)))
            }
        }
    }

    // Live view ends the moment this screen leaves the foreground (another app, screen off, another tab).
    LaunchedEffect(lifecycle) {
        lifecycle.repeatOnLifecycle(Lifecycle.State.STARTED) {
            try { awaitCancellation() } finally { model.live.stop() }
        }
    }

    LaunchedEffect(state.notice) {
        state.notice?.let { onMessage(it); model.dismissNotice() }
    }

    LaunchedEffect(lifecycle) {
        lifecycle.repeatOnLifecycle(Lifecycle.State.STARTED) {
            while (true) {
                devices.load()
                delay(120_000)
            }
        }
    }

    LaunchedEffect(lifecycle) {
        lifecycle.repeatOnLifecycle(Lifecycle.State.STARTED) {
            while (true) {
                scenarios.load()
                delay(30_000)
            }
        }
    }

    val toggleLive = {
        if (live.on) model.live.stop()
        else if (HomeLink.wifi(context) == null) onMessage("Live values need your home Wi-Fi.")
        else model.live.start { HomeLink.wifi(context) }
    }

    PullToRefreshBox(isRefreshing = state.refreshing, onRefresh = { model.load(pull = true) }, modifier = Modifier.fillMaxSize()) {
        Column(
            Modifier.fillMaxSize().statusBarsPadding().verticalScroll(rememberScrollState()).padding(horizontal = 16.dp, vertical = 12.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            Header(state, live, onRefresh = model::refreshFromInverter, onToggleConnections = { showConnections = !showConnections })
            when {
                state.loading -> Row(Modifier.fillMaxWidth().padding(48.dp), horizontalArrangement = Arrangement.Center) { CircularProgressIndicator() }
                state.latest == null -> Banner(state.error ?: "No readings yet.", MaterialTheme.colorScheme.error)
                else -> {
                    val values = live.values
                    // Live readings replace the saved ones for display only; nothing is stored.
                    if (live.on && values != null) Content(state.latest!!.withLive(values, live.atMillis), state.copy(offline = false), showConnections, scenarios, devices, wide, onOpenAutomations, live, toggleLive)
                    else Content(state.latest!!, state, showConnections, scenarios, devices, wide, onOpenAutomations, live, toggleLive)
                }
            }
        }
    }
}

/**
 * The Live control sits with the animation it drives: a pill above the scene (Go live, Linking, then a pulsing LIVE),
 * and the whole scene gets a soft green frame while readings are streaming.
 */
@Composable
private fun LiveScene(live: LiveUi, onToggle: () -> Unit, scene: @Composable () -> Unit) {
    val streaming = live.on && live.values != null
    val pulse by rememberInfiniteTransition(label = "live-dot").animateFloat(
        initialValue = 0.35f, targetValue = 1f,
        animationSpec = infiniteRepeatable(tween(900), RepeatMode.Reverse), label = "live-dot-alpha",
    )
    val frame = if (streaming) Modifier.border(2.dp, Hues.Battery.copy(alpha = 0.55f), RoundedCornerShape(28.dp)) else Modifier
    Column(Modifier.fillMaxWidth().then(frame).padding(if (streaming) 4.dp else 0.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.Center, verticalAlignment = Alignment.CenterVertically) {
            val container = if (streaming) Hues.Battery.copy(alpha = 0.16f) else MaterialTheme.colorScheme.surfaceContainerHigh
            val content = if (streaming) Hues.Battery else MaterialTheme.colorScheme.onSurface
            Row(
                Modifier.heightIn(min = 40.dp).clip(CircleShape).background(container).clickable(onClick = onToggle).padding(horizontal = 16.dp),
                verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                when {
                    streaming -> Box(Modifier.size(9.dp).alpha(pulse).clip(CircleShape).background(Hues.Battery))
                    live.on -> CircularProgressIndicator(Modifier.size(16.dp), strokeWidth = 2.dp, color = content)
                    else -> Icon(Icons.Filled.PlayArrow, contentDescription = null, tint = content, modifier = Modifier.size(18.dp))
                }
                Text(
                    when { streaming -> "LIVE · tap to stop"; live.on -> "Linking… up to a minute · tap to cancel"; else -> "Go live" },
                    style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.SemiBold, color = content,
                )
            }
        }
        if (live.on && !streaming && live.message?.startsWith("Join") == true) {
            Text(live.message.orEmpty(), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.error, modifier = Modifier.fillMaxWidth())
        }
        scene()
    }
}

@Composable
private fun Header(state: OverviewState, live: LiveUi, onRefresh: () -> Unit, onToggleConnections: () -> Unit) {
    val haptic = LocalHapticFeedback.current
    val observed = parseInstant(state.latest?.updatedAt)
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f)) {
            Text("Home", style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.SemiBold, color = MaterialTheme.colorScheme.onBackground)
            val subtitle = when {
                live.on && live.values != null -> "Live · updating every few seconds"
                state.offline -> "Offline · saved ${freshnessLabel(state.savedAtMillis).removePrefix("Updated ")}"
                state.latest != null -> freshnessLabel(observed)
                else -> ""
            }
            Text(subtitle, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        ConnectionChip(state.providers, onToggleConnections)
        IconButton(onClick = { haptic.performHapticFeedback(HapticFeedbackType.ContextClick); onRefresh() }, enabled = !state.refreshing) {
            Icon(Icons.Filled.Refresh, contentDescription = "Collect new readings now", tint = MaterialTheme.colorScheme.primary)
        }
    }
}

@Composable
private fun Content(
    latest: SolarLatest, state: OverviewState, showConnections: Boolean, scenarios: ScenariosViewModel,
    devices: DevicesViewModel, wide: Boolean, onOpenAutomations: () -> Unit, live: LiveUi, onToggleLive: () -> Unit,
) {
    val observed = parseInstant(latest.updatedAt)
    val fresh = !latest.stale && !isStale(observed) && !state.offline
    val snapshot = energySnapshot(latest, fresh)
    val flows = allocateFlows(snapshot.solarW, snapshot.homeW, snapshot.batteryW)
    val verdict = homeVerdict(latest, snapshot, flows, state.settings)

    VerdictCard(verdict)
    if (wide) {
        // Unfolded screen: the scene on the left, everything you act on beside it.
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(20.dp)) {
            Column(Modifier.weight(1.15f), verticalArrangement = Arrangement.spacedBy(16.dp)) {
                LiveScene(live, onToggleLive) { EnergyFlow(snapshot, latest.today, lastReading = observed?.let { clockTime(it) }) }
            }
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(16.dp)) {
                HomeDetails(latest, state, scenarios, devices, fresh, onOpenAutomations)
            }
        }
    } else {
        LiveScene(live, onToggleLive) { EnergyFlow(snapshot, latest.today, lastReading = observed?.let { clockTime(it) }) }
        HomeDetails(latest, state, scenarios, devices, fresh, onOpenAutomations)
    }

    if (showConnections && state.providers.isNotEmpty()) {
        Text("Connections", style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.onBackground)
        state.providers.forEach { ProviderRow(it) }
    }
    if (latest.device.name.isNotBlank()) {
        Text(
            "${latest.device.name} · ${latest.device.serial}",
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
    }
    Spacer(Modifier.height(8.dp))
}

@Composable
private fun HomeDetails(
    latest: SolarLatest, state: OverviewState, scenarios: ScenariosViewModel, devices: DevicesViewModel,
    fresh: Boolean, onOpenAutomations: () -> Unit,
) {
    ModeCard(scenarios, onOpenAutomations)
    TonightCard(latest, state)
    FavouriteDevices(devices)
    TodayRow(latest, fresh)
}

/** One line on what is powering the home right now. */
internal data class Verdict(val kind: String, val title: String, val detail: String)

internal fun homeVerdict(latest: SolarLatest, s: EnergySnapshot, f: Flows, settings: AppSettings): Verdict {
    val soc = latest.value("battery_soc")
    val gridUp = latest.value("grid_voltage")?.let { it >= 100.0 }
    val battery = if (soc == null) "" else "Battery ${soc.roundToInt()}%" +
        batteryStatus(soc, latest.batteryWatts(), s.fresh, settings.capacity, settings.threshold).let { if (it == "Resting") " · resting" else " · ${it.replaceFirstChar { c -> c.lowercase() }}" }
    val grid = when (gridUp) { true -> "Grid is on"; false -> "Grid is off"; null -> "" }
    val detail = listOf(battery, grid).filter { it.isNotEmpty() }.joinToString(" · ")
    return when {
        !s.fresh -> Verdict("stale", "Waiting for fresh readings", "Showing the last reading. $detail".trim())
        f.grid > ACTIVE_W -> Verdict("grid", "Running on grid", "Grid ${"%.2f".format(Locale.US, f.grid / 1000)} kW. $detail".trim())
        s.batteryW < -ACTIVE_W -> Verdict("battery", "Running on battery", detail)
        s.solarW > ACTIVE_W -> Verdict("solar", "Running on solar", detail)
        else -> Verdict("quiet", "Quiet right now", detail)
    }
}

@Composable
private fun VerdictCard(v: Verdict) {
    val accent = when (v.kind) {
        "solar" -> Hues.Solar
        "battery" -> Hues.Discharging
        "grid" -> Hues.Grid
        "stale" -> Hues.Warning
        else -> MaterialTheme.colorScheme.onSurfaceVariant
    }
    Surface(Modifier.fillMaxWidth(), shape = RoundedCornerShape(20.dp), color = MaterialTheme.colorScheme.surfaceContainer) {
        Column(Modifier.padding(horizontal = 16.dp, vertical = 14.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Text("RIGHT NOW", style = MaterialTheme.typography.labelSmall, color = accent, fontWeight = FontWeight.SemiBold)
            Text(v.title, style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.SemiBold, color = MaterialTheme.colorScheme.onSurface)
            if (v.detail.isNotBlank()) Text(v.detail, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
}

@Composable
private fun TonightCard(latest: SolarLatest, state: OverviewState) {
    val soc = latest.value("battery_soc") ?: return
    val typical = remember(state.heatmap) { typicalFromHeatmap(state.heatmap) }
    val now = java.time.LocalTime.now(java.time.ZoneId.of("Asia/Karachi"))
    val forecast = typical?.let { batteryTonight(soc, state.settings.capacity, state.settings.threshold, now.hour + now.minute / 60.0, it) }
    val (title, detail) = tonightText(forecast)
    val accent = if (forecast?.runsOutAt != null) Hues.Warning else Hues.Charging
    Surface(Modifier.fillMaxWidth(), shape = RoundedCornerShape(20.dp), color = MaterialTheme.colorScheme.surfaceContainer) {
        Column(Modifier.padding(horizontal = 16.dp, vertical = 14.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Text(title, style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.SemiBold, color = accent)
            Text(detail, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
}

@Composable
private fun FavouriteDevices(model: DevicesViewModel) {
    val state by model.state.collectAsStateWithLifecycle()
    val favourites = state.devices.filter { it.id in state.favorites && it.mainSwitch != null }
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text("Favourite devices", style = MaterialTheme.typography.titleSmall, color = MaterialTheme.colorScheme.onBackground)
        if (favourites.isEmpty()) {
            Text(
                if (state.loading) "Loading devices…" else "Star a device in More > Devices and it shows up here for one-tap switching.",
                style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            return@Column
        }
        Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            favourites.forEach { device ->
                val main = device.mainSwitch ?: return@forEach
                val on = state.optimistic[device.id + ":" + main.code] ?: device.point(main.code)?.raw.asBoolean()
                val busy = state.pending.any { it.startsWith(device.id + ":") }
                Surface(
                    onClick = { if (on != null) model.send(device, main.code, boolValue(!on)) },
                    enabled = device.controllable && !busy && !state.offline && on != null,
                    modifier = Modifier.width(116.dp).heightIn(min = 72.dp),
                    shape = RoundedCornerShape(16.dp),
                    color = if (on == true) Hues.Home.copy(alpha = 0.22f) else MaterialTheme.colorScheme.surfaceContainer,
                ) {
                    Column(Modifier.padding(12.dp), verticalArrangement = Arrangement.SpaceBetween) {
                        Text(device.title, style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.SemiBold, color = MaterialTheme.colorScheme.onSurface, maxLines = 2)
                        Text(
                            when { !device.online -> "Offline"; busy -> "Sending…"; on == true -> "On"; on == false -> "Off"; else -> "—" },
                            style = MaterialTheme.typography.labelMedium,
                            color = if (on == true) Hues.Home else MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun TodayRow(latest: SolarLatest, fresh: Boolean) {
    val today = latest.today
    Text("Today", style = MaterialTheme.typography.titleSmall, color = MaterialTheme.colorScheme.onBackground)
    Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        Metric("Solar", latest.value("solar_today")?.let { "%.1f".format(Locale.US, it) } ?: "—", "kWh", Hues.Solar, Modifier.weight(1f))
        Metric("Home used", today?.homeKwh?.let { "%.1f".format(Locale.US, it) } ?: "—", "kWh", Hues.Home, Modifier.weight(1f))
        Metric("Self-powered", selfSufficiency(today?.homeKwh, today?.gridKwh)?.let { "$it" } ?: "—", "%", Hues.Battery, Modifier.weight(1f))
    }
    if (!fresh) Text("Totals are from the last reading.", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
}

/** Share of today's home use not drawn from the grid, 0..100; null without a positive home total or a grid figure. */
internal fun selfSufficiency(homeKwh: Double?, gridKwh: Double?): Int? =
    if (homeKwh == null || homeKwh <= 0.0 || gridKwh == null) null else ((1 - gridKwh / homeKwh) * 100).roundToInt().coerceIn(0, 100)

/** "2 h 15 min", "40 min" or "over a day"; null when the span is not a positive number. */
internal fun duration(hours: Double): String? {
    if (!hours.isFinite() || hours <= 0) return null
    if (hours >= 24) return "over a day"
    val h = hours.toInt()
    val m = ((hours - h) * 60).roundToInt()
    return if (h > 0) "$h h${if (m > 0) " $m min" else ""}" else "${if (m > 0) m else 1} min"
}

private const val ACTIVE_W = 50.0

/** One line about what the battery is doing; [watts] is positive while charging. */
internal fun batteryStatus(soc: Double?, watts: Double?, fresh: Boolean, capacity: Double, reserve: Double): String {
    if (soc == null) return "No reading"
    if (!fresh) return "Last recorded level"
    val w = watts ?: 0.0
    val rate = abs(w) / 1000
    return when {
        w > ACTIVE_W -> "Charging ${"%.2f".format(Locale.US, rate)} kW" + (duration(capacity * (100 - soc) / 100 / rate)?.let { " · full in $it" } ?: "")
        w < -ACTIVE_W && soc > reserve -> "Discharging ${"%.2f".format(Locale.US, rate)} kW" + (duration(capacity * (soc - reserve) / 100 / rate)?.let { " · $it to reserve" } ?: "")
        w < -ACTIVE_W -> "Below reserve · discharging ${"%.2f".format(Locale.US, rate)} kW"
        else -> "Resting"
    }
}

private fun kwhText(value: Double?): String = if (value == null) "—" else "%.1f kWh".format(Locale.US, value)

@Composable
private fun Metric(label: String, value: String, unit: String, accent: Color, modifier: Modifier, big: Boolean = false, note: String? = null) {
    Surface(modifier, shape = RoundedCornerShape(18.dp), color = MaterialTheme.colorScheme.surfaceContainer) {
        Column(Modifier.padding(if (big) 16.dp else 12.dp)) {
            Text(label, style = MaterialTheme.typography.labelMedium, color = accent, maxLines = 1)
            Spacer(Modifier.height(4.dp))
            Row(verticalAlignment = Alignment.Bottom) {
                Text(
                    value,
                    style = if (big) MaterialTheme.typography.headlineSmall else MaterialTheme.typography.titleLarge,
                    fontWeight = FontWeight.SemiBold, color = MaterialTheme.colorScheme.onSurface, maxLines = 1,
                )
                Spacer(Modifier.width(3.dp))
                Text(unit, Modifier.padding(bottom = if (big) 3.dp else 2.dp), style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
            if (note != null) Text(note, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 2)
        }
    }
}

/** One glanceable status for both providers; tap to show the detail rows. */
@Composable
private fun ConnectionChip(providers: List<ProviderStatus>, onClick: () -> Unit) {
    if (providers.isEmpty()) return
    val allGood = providers.all { it.status == "connected" || it.status == "not_configured" }
    val (text, color) = if (allGood) "Connected" to Hues.Charging else "Needs attention" to Hues.Warning
    Surface(onClick = onClick, shape = RoundedCornerShape(50), color = color.copy(alpha = 0.14f)) {
        Row(Modifier.padding(horizontal = 10.dp, vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.size(8.dp).background(color, CircleShape))
            Spacer(Modifier.width(6.dp))
            Text(text, style = MaterialTheme.typography.labelMedium, color = color)
        }
    }
}

@Composable
private fun ProviderRow(provider: ProviderStatus) {
    val name = when (provider.provider) {
        "dessmonitor" -> "Solar inverter (DessMonitor)"
        "tuya" -> "Smart devices (Tuya)"
        else -> provider.provider
    }
    val (text, color) = when (provider.status) {
        "connected" -> "Connected" to Hues.Battery
        "degraded" -> "Needs attention" to Hues.Warning
        else -> "Not set up" to MaterialTheme.colorScheme.onSurfaceVariant
    }
    Surface(shape = RoundedCornerShape(14.dp), color = MaterialTheme.colorScheme.surfaceContainer) {
        Row(Modifier.fillMaxWidth().padding(14.dp), verticalAlignment = Alignment.CenterVertically) {
            Text(name, Modifier.weight(1f), color = MaterialTheme.colorScheme.onSurface)
            Text(text, color = color, style = MaterialTheme.typography.labelLarge)
        }
    }
}

@Composable
private fun Banner(text: String, color: Color) {
    Surface(shape = RoundedCornerShape(14.dp), color = color.copy(alpha = 0.14f)) {
        Text(text, Modifier.fillMaxWidth().padding(14.dp), color = color, style = MaterialTheme.typography.bodyMedium)
    }
}

private val ClockTime = java.time.format.DateTimeFormatter.ofPattern("h:mm a", java.util.Locale.US).withZone(java.time.ZoneId.systemDefault())
internal fun clockTime(millis: Long): String = ClockTime.format(java.time.Instant.ofEpochMilli(millis))
