package com.uzairbukhari.photon.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.background
import androidx.compose.ui.draw.clip
import androidx.compose.ui.unit.Dp
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Tab
import androidx.compose.material3.TabRow
import androidx.compose.material3.TextButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.uzairbukhari.photon.data.BatteryStats
import com.uzairbukhari.photon.data.Bucket
import com.uzairbukhari.photon.data.EnergyGroup
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale

private val Solar = Hues.Solar
private val Home = Hues.Home
private val Grid = Hues.Grid

fun kwh(value: Double?): String = if (value == null) "—" else "%.1f kWh".format(Locale.US, value)
fun rupees(value: Double?): String = if (value == null) "—" else "Rs " + "%,.0f".format(Locale.US, value)

private fun clock(text: String, pattern: String): String = runCatching {
    DateTimeFormatter.ofPattern(pattern, Locale.US).withZone(ZoneId.systemDefault()).format(Instant.parse(text))
}.getOrDefault(text.take(10))

enum class EnergySection(val title: String) { Solar("Solar"), Battery("Battery"), Grid("Grid"), Costs("Billing") }

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun EnergyScreen(model: EnergyViewModel, section: EnergySection = EnergySection.Solar) {
    var tab by rememberSaveable { mutableStateOf(0) }
    val history by model.history.collectAsStateWithLifecycle()
    val reports by model.reports.collectAsStateWithLifecycle()
    val battery by model.battery.collectAsStateWithLifecycle()
    val grid by model.grid.collectAsStateWithLifecycle()
    val appliances by model.appliances.collectAsStateWithLifecycle()
    // A section that already has data and is loading again is a refresh; show the pull spinner for it.
    val refreshing = when (section) {
        EnergySection.Solar -> (history.loading && history.data != null) || (reports.loading && reports.data != null)
        EnergySection.Battery -> battery.loading && battery.data != null
        EnergySection.Grid -> grid.loading && grid.data != null
        EnergySection.Costs -> appliances.loading && appliances.data != null
    }
    Column(Modifier.fillMaxSize().statusBarsPadding()) {
        Text(
            section.title,
            style = MaterialTheme.typography.headlineSmall,
            fontWeight = FontWeight.SemiBold,
            color = MaterialTheme.colorScheme.onBackground,
            modifier = Modifier.padding(start = 16.dp, top = 12.dp, bottom = 8.dp),
        )
        androidx.compose.material3.pulltorefresh.PullToRefreshBox(isRefreshing = refreshing, onRefresh = { model.refresh(section) }, modifier = Modifier.fillMaxSize()) {
        when (section) {
            EnergySection.Solar -> {
                Column(Modifier.fillMaxSize()) {
                TabRow(selectedTabIndex = tab, containerColor = MaterialTheme.colorScheme.background) {
                    listOf("Power", "Totals").forEachIndexed { i, name -> Tab(selected = tab == i, onClick = { tab = i }, text = { Text(name) }) }
                }
                if (tab == 0) PowerTab(model) else TotalsTab(model)
                }
            }
            EnergySection.Battery -> BatteryTab(model)
            EnergySection.Grid -> GridTab(model)
            EnergySection.Costs -> AppliancesTab(model)
        }
        }
    }
}

@Composable
private fun ScrollColumn(content: @Composable () -> Unit) {
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) { content() }
}

@Composable
private fun <T> Loading(section: Section<T>, content: @Composable (T) -> Unit) {
    when {
        section.data != null -> {
            // Moving to another range or billing cycle keeps the old numbers visible, dimmed, with a progress bar.
            if (section.loading) LinearProgressIndicator(Modifier.fillMaxWidth())
            if (section.offline) Note("Offline · showing the last saved copy.")
            Column(Modifier.alpha(if (section.loading) 0.5f else 1f), verticalArrangement = Arrangement.spacedBy(14.dp)) { content(section.data) }
        }
        section.loading -> Box(Modifier.fillMaxWidth().padding(48.dp), contentAlignment = Alignment.Center) { CircularProgressIndicator() }
        section.error != null -> Text(section.error, color = MaterialTheme.colorScheme.error)
    }
}

/** One source of energy: a coloured dot, its name and amount, and a bar showing its share of the whole. */
@Composable
private fun ShareRow(label: String, amount: String, share: Double?, color: Color) {
    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Box(Modifier.size(10.dp).clip(RoundedCornerShape(5.dp)).background(color))
                Text(label, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurface)
            }
            Text(amount + (share?.let { "  ·  ${"%.0f".format(Locale.US, it * 100)}%" } ?: ""), style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.SemiBold, color = MaterialTheme.colorScheme.onSurface)
        }
        Surface(Modifier.fillMaxWidth().height(6.dp), shape = RoundedCornerShape(3.dp), color = MaterialTheme.colorScheme.surfaceVariant) {
            Box(Modifier.fillMaxWidth((share ?: 0.0).toFloat().coerceIn(0.01f, 1f)).height(6.dp).clip(RoundedCornerShape(3.dp)).background(color))
        }
    }
}

@Composable
private fun Note(text: String) = Text(text, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)

@Composable
private fun Card(content: @Composable () -> Unit) {
    Surface(Modifier.fillMaxWidth(), shape = RoundedCornerShape(18.dp), color = MaterialTheme.colorScheme.surfaceContainer) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) { content() }
    }
}

@Composable
private fun Stat(label: String, value: String, color: Color, modifier: Modifier = Modifier) {
    Column(modifier) {
        Text(label, style = MaterialTheme.typography.labelMedium, color = color)
        Text(value, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold, color = MaterialTheme.colorScheme.onSurface)
    }
}

@Composable
private fun RangeChips(options: List<Pair<String, String>>, selected: String, onSelect: (String) -> Unit) {
    LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        items(options) { (key, label) -> FilterChip(selected = selected == key, onClick = { onSelect(key) }, label = { Text(label) }) }
    }
}

@Composable
private fun PowerTab(model: EnergyViewModel) {
    val state by model.history.collectAsStateWithLifecycle()
    val reports by model.reports.collectAsStateWithLifecycle()
    var range by rememberSaveable { mutableStateOf("24h") }
    LaunchedEffect(range) { model.loadHistory(range) }
    LaunchedEffect(Unit) { model.loadReports(null) }
    ScrollColumn {
        reports.data?.let { SolarStats(it, state.data?.series.orEmpty(), state.data?.granularity.orEmpty()) }
        RangeChips(HISTORY_RANGES, range) { range = it }
        Loading(state) { data ->
            val series = data.series
            if (series.size < 2) {
                Note("Not enough readings in this range yet.")
                return@Loading
            }
            val day = data.granularity == "day"
            val start = clock(series.first().sourceTimestamp, if (day) "d MMM" else "d MMM HH:mm")
            val end = clock(series.last().sourceTimestamp, if (day) "d MMM" else "d MMM HH:mm")
            Card {
                Text("Power", style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.onSurface)
                LineChart(
                    series = listOf(
                        ChartSeries("Solar", Solar, series.map { it.solar?.div(1000) }),
                        ChartSeries("Home", Home, series.map { it.home?.div(1000) }),
                        ChartSeries("Grid", Grid, series.map { it.grid?.div(1000) }),
                    ),
                    startLabel = start, endLabel = end, unit = "kW",
                    pointLabels = series.map { clock(it.sourceTimestamp, if (day) "EEE d MMM" else "EEE d MMM, h:mm a") },
                )
                Note("Touch or drag across the chart to read the values.")
            }
            data.note?.let { Note(it) }
            Note("${data.sampleCount} readings")
        }
    }
}

/** The numbers worth knowing about the sun today, each set against yesterday or the recent average. */
@Composable
private fun SolarStats(reports: com.uzairbukhari.photon.data.ReportsResponse, points: List<com.uzairbukhari.photon.data.SolarPoint>, granularity: String) {
    val zone = ZoneId.of("Asia/Karachi")
    val today = java.time.LocalDate.now(zone)
    val todayKwh = reports.production.today ?: reports.today.solarKwh
    val daily = reports.buckets.daily
    fun kwhOn(date: java.time.LocalDate) = daily.firstOrNull { it.date == date.toString() }?.solar
    val yesterday = kwhOn(today.minusDays(1))
    val recent = (1..7).mapNotNull { kwhOn(today.minusDays(it.toLong())) }.filter { it > 0.0 }
    val average = if (recent.size >= 3) recent.average() else null
    val share = reports.today.let { t -> if (t.homeKwh != null && t.gridKwh != null && t.homeKwh > 0.1) (100 * (1 - t.gridKwh / t.homeKwh)).coerceIn(0.0, 100.0) else null }
    val peakW = reports.today.peakSolarW
    // The time of the peak comes from the readings, so it is only shown when they cover today.
    val peakTime = if (granularity == "day") null else points
        .filter { p -> runCatching { Instant.parse(p.sourceTimestamp).atZone(zone).toLocalDate() == today }.getOrDefault(false) && p.solar != null }
        .maxByOrNull { it.solar ?: 0.0 }?.takeIf { (it.solar ?: 0.0) > 50.0 }?.let { clock(it.sourceTimestamp, "h:mm a") }
    val versus = when {
        todayKwh == null || yesterday == null || yesterday <= 0.0 -> null
        else -> {
            val pct = Math.round((todayKwh - yesterday) / yesterday * 100).toInt()
            if (pct == 0) "Same as yesterday" else "${kotlin.math.abs(pct)}% ${if (pct > 0) "above" else "below"} yesterday (${kwh(yesterday)})"
        }
    }
    Card {
        Text("Today", style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.onSurface)
        Text(kwh(todayKwh), style = MaterialTheme.typography.displaySmall, fontWeight = FontWeight.Bold, color = Solar)
        Note("made so far" + (versus?.let { " · $it" } ?: ""))
        average?.let { avg ->
            val diff = todayKwh?.let { it - avg }
            Note("Daily average this week is ${kwh(avg)}" + (diff?.let { if (it >= 0) ", so today is ahead." else ", so today is behind." } ?: "."))
        }
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            Stat("Peak power", peakW?.let { "%.2f kW".format(Locale.US, it / 1000) } ?: "—", Solar, Modifier.weight(1f))
            Stat("Peak at", peakTime ?: "—", Solar, Modifier.weight(1f))
            Stat("Solar share", share?.let { "%.0f%%".format(Locale.US, it) } ?: "—", Hues.Battery, Modifier.weight(1f))
        }
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            Stat("This month", kwh(reports.production.month), Solar, Modifier.weight(1f))
            Stat("Home used today", kwh(reports.today.homeKwh), Home, Modifier.weight(1f))
            Stat("From grid", kwh(reports.today.gridKwh), Grid, Modifier.weight(1f))
        }
        Note("Solar share is the part of today's home use that did not come from the grid.")
    }
    val week = (6 downTo 0).map { today.minusDays(it.toLong()) }
    if (daily.isNotEmpty()) Card {
        Text("Solar, last 7 days", style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.onSurface)
        BarChart(week.map { it.format(DateTimeFormatter.ofPattern("d MMM", Locale.US)) }, listOf(ChartSeries("Solar", Solar, week.map { kwhOn(it) })), "kWh")
    }
}

@Composable
private fun TotalsTab(model: EnergyViewModel) {
    val state by model.reports.collectAsStateWithLifecycle()
    var year by rememberSaveable { mutableStateOf<String?>(null) }
    LaunchedEffect(year) { model.loadReports(year) }
    ScrollColumn {
        Loading(state) { data ->
            Card {
                Text("Solar production", style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.onSurface)
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                    Stat("Today", kwh(data.production.today), Solar)
                    Stat("This month", kwh(data.production.month), Solar)
                    Stat("This year", kwh(data.production.year), Solar)
                }
                Stat("Lifetime", kwh(data.production.lifetime), Solar)
            }
            Card {
                Text("This month", style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.onSurface)
                Row(verticalAlignment = Alignment.Bottom) {
                    Text(kwh(data.month.homeKwh), style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.SemiBold, color = Home)
                    Text("  used by the home", Modifier.padding(bottom = 4.dp), style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
                val source = (data.month.solarKwh ?: 0.0) + (data.month.gridKwh ?: 0.0)
                ShareRow("From solar", kwh(data.month.solarKwh), if (source > 0) (data.month.solarKwh ?: 0.0) / source else null, Solar)
                ShareRow("From grid", kwh(data.month.gridKwh), if (source > 0) (data.month.gridKwh ?: 0.0) / source else null, Grid)
                HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                    Stat("Battery charged", kwh(data.month.batteryChargeKwh), Hues.Battery)
                    Stat("Battery used", kwh(data.month.batteryDischargeKwh), Hues.Battery)
                }
                Note("The battery's charging figure reads low on this inverter; see Battery for the estimate.")
                Note(data.gridMeter?.let { "Grid import is measured by your $it." } ?: "Grid import is integrated from the inverter.")
            }
            data.savings?.let { savings ->
                Card {
                    Text("Savings this billing cycle", style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.onSurface)
                    Text(rupees(savings.total), style = MaterialTheme.typography.headlineMedium, color = Hues.Battery, fontWeight = FontWeight.SemiBold)
                    Note("${savings.from} to ${savings.to}" + if (savings.provisional) " · provisional" else "")
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                        Stat("Energy", rupees(savings.energy), MaterialTheme.colorScheme.onSurfaceVariant)
                        Stat("Taxes", rupees(listOfNotNull(savings.gst, savings.duty, savings.income, savings.surcharge).takeIf { it.isNotEmpty() }?.sum()), MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                    data.previousCycles.forEach { Note("Previous cycle ${it.from} to ${it.to}: ${rupees(it.total)}") }
                }
            }
            val days = data.buckets.daily
            if (days.isNotEmpty()) Card {
                Text("Last 7 days", style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.onSurface)
                BarChart(days.map { it.date.takeLast(5) }, bucketSeries(days), "kWh per day")
            }
            val months = data.buckets.monthly
            if (months.any { it.solar != null || it.home != null }) Card {
                Text("Months of ${data.selectedYear}", style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.onSurface)
                BarChart(months.map { it.date.takeLast(2) }, bucketSeries(months), "kWh per month")
                if (data.availableYears.size > 1) {
                    Spacer(Modifier.height(4.dp))
                    RangeChips(data.availableYears.map { it to it }, data.selectedYear) { year = it }
                }
            }
            data.warnings.forEach { Note(it) }
        }
    }
}

private fun num(value: Double?, digits: Int = 1): String = if (value == null) "—" else "%,.${digits}f".format(Locale.US, value)

private fun monthLabel(ym: String): String {
    val m = ym.takeLast(2).toIntOrNull() ?: return ym
    return listOf("Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec").getOrElse(m - 1) { ym }
}

private fun endsLabel(ym: String?): String? {
    if (ym == null || ym.length < 7) return null
    val m = ym.takeLast(2).toIntOrNull() ?: return null
    val names = listOf("January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December")
    return "${names.getOrElse(m - 1) { return null }} ${ym.take(4)}"
}

@Composable
private fun BatteryTab(model: EnergyViewModel) {
    val state by model.battery.collectAsStateWithLifecycle()
    val history by model.history.collectAsStateWithLifecycle()
    var range by rememberSaveable { mutableStateOf("24h") }
    LaunchedEffect(Unit) { model.loadBattery() }
    LaunchedEffect(range) { model.loadHistory(range) }
    ScrollColumn {
        Card {
            Text("Charge", style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.onSurface)
            RangeChips(HISTORY_RANGES.take(4), range) { range = it }
            val series = history.data?.series.orEmpty()
            val charge = series.mapNotNull { it.battery }
            if (series.size < 2 || charge.isEmpty()) {
                Note(if (history.loading) "Loading the charge history…" else "Not enough readings in this range yet.")
            } else {
                val day = history.data?.granularity == "day"
                val pattern = if (day) "d MMM" else "d MMM HH:mm"
                LineChart(
                    series = listOf(ChartSeries("Charge", Hues.Battery, series.map { it.battery })),
                    startLabel = clock(series.first().sourceTimestamp, pattern), endLabel = clock(series.last().sourceTimestamp, pattern),
                    unit = "%", yMax = 100.0, valueDigits = 0,
                    pointLabels = series.map { clock(it.sourceTimestamp, if (day) "EEE d MMM" else "EEE d MMM, h:mm a") },
                )
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                    Stat("Lowest", "%.0f%%".format(Locale.US, charge.min()), Hues.Discharging)
                    Stat("Highest", "%.0f%%".format(Locale.US, charge.max()), Hues.Charging)
                    Stat("Now", "%.0f%%".format(Locale.US, charge.last()), Hues.Battery)
                }
                Note("Touch or drag across the chart to read the charge at that moment.")
            }
        }
        Loading(state) { stats ->
            val warranty = stats.warrantyCycles
            val used = stats.warrantyUsedPct
            val cap = stats.capacity
            val day = stats.typicalDay
            val good = cap.status == "steady" || cap.status == "learning"
            Card {
                Text(if (good) "Your battery is in good shape" else "Your battery is wearing a little", style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.onSurface)
                if (stats.cycles != null) Note(
                    "${num(used, 0)}% of its warranty used" + when (cap.status) {
                        "learning" -> ". Still learning how much it holds."
                        "steady" -> ", and it still holds about as much as when new."
                        else -> "."
                    },
                )
            }
            Card {
                Text("Warranty used", style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.onSurface)
                Row(verticalAlignment = Alignment.Bottom) {
                    Text(num(stats.cycles, 0), style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.SemiBold, color = Hues.Battery)
                    Text("  of ${"%,d".format(Locale.US, warranty)} cycles", Modifier.padding(bottom = 4.dp), style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
                Surface(Modifier.fillMaxWidth().height(6.dp), shape = RoundedCornerShape(3.dp), color = MaterialTheme.colorScheme.surfaceVariant) {
                    Box(Modifier.fillMaxWidth(((used ?: 0.0) / 100).toFloat().coerceIn(0.015f, 1f)).height(6.dp)) {
                        Surface(Modifier.fillMaxSize(), shape = RoundedCornerShape(3.dp), color = Hues.Battery) {}
                    }
                }
                val ends = endsLabel(stats.warrantyEnds)
                Note(
                    if (stats.cycles == null) "Waiting for recorded battery readings."
                    else (if (ends != null) "At about ${num(stats.cyclesPerDay, 1)} cycles a day, they last until around $ends. " else "") +
                        "One cycle means ${num(stats.capacityKwh, 1)} kWh taken out, a full battery's worth.",
                )
            }
            Card {
                Text("How much it holds", style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.onSurface)
                Text(cap.headline, style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.SemiBold, color = Hues.Battery)
                val vs = cap.vsFirstPct?.let { Math.round(it).toInt() }
                Note(
                    if (cap.estimatedKwh == null) "It measures on evenings with no sun and no charging, when only the battery runs the house: ${cap.samples} of ${cap.needed} found so far. Past days are being re-read, so this fills in over the next day or two, then grows by about one a night."
                    else "About ${num(cap.estimatedKwh, 1)} kWh" + when {
                        vs == null -> ""
                        vs == 0 -> ", the same as in the first month"
                        else -> ", ${kotlin.math.abs(vs)}% ${if (vs < 0) "less" else "more"} than in ${monthLabel(cap.months.first().month)}"
                    } + ". Measured on ${cap.samples} evenings with no charging.",
                )
                if (cap.months.size > 1) BarChart(cap.months.map { monthLabel(it.month) }, listOf(ChartSeries("kWh", Hues.Battery, cap.months.map { it.kwh })), "kWh it holds")
            }
            Card {
                Text("A typical day", style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.onSurface)
                BatteryRow("Charges up to", day.chargesUpToPct?.let { num(it, 0) + "%" } ?: "—")
                BatteryRow("Drops to about", day.dropsToPct?.let { num(it, 0) + "%" } ?: "—")
                BatteryRow("Reached full", if (day.days == 0) "—" else "${day.fullDays} of ${day.days} days")
                BatteryRow("Hit your reserve", if (day.days == 0) "—" else "${day.reserveDays} days")
            }
            if (stats.daily.isNotEmpty()) Card {
                Text("Used from the battery each day", style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.onSurface)
                Note("Last ${stats.daily.size} days" + (day.avgUsedKwh?.let { " · about ${num(it, 1)} kWh a day" } ?: ""))
                BarChart(stats.daily.map { it.date.takeLast(5) }, listOf(ChartSeries("Used", Hues.Battery, stats.daily.map { it.dischargedKwh })), "kWh per day")
            }
            Card {
                Text(if (stats.since != null) "Since ${stats.since}" else "Lifetime", style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.onSurface)
                BatteryRow("Put in, as counted", num(stats.chargedKwh, 0) + " kWh")
                if (batteryLow(stats) && stats.chargedEstimateKwh != null) BatteryRow("Probably really put in (estimate)", "~" + num(stats.chargedEstimateKwh, 0) + " kWh")
                BatteryRow("Taken out of the battery", num(stats.dischargedKwh, 0) + " kWh")
                BatteryRow("Days tracked", "${stats.trackedDays}")
            }
            Note(batteryFootnote(stats))
        }
    }
}

private fun batteryLow(stats: BatteryStats) = stats.chargedKwh != null && stats.dischargedKwh != null && stats.dischargedKwh > stats.chargedKwh * 1.05

private fun batteryFootnote(stats: BatteryStats): String =
    (if (batteryLow(stats)) "More cannot come out than went in, so the charging figure is too low: the inverter misses part of the charging current (small currents and the solar-to-battery path). The estimate works backwards from what came out, allowing 3% loss each way; the counted figure is left as measured. " else "") +
        "Your battery does not report its own health, so the app works it out from the inverter's readings. Treat it as a guide."

@Composable
private fun BatteryRow(label: String, value: String) {
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
        Text(label, Modifier.weight(1f), color = MaterialTheme.colorScheme.onSurfaceVariant)
        Text(value, fontWeight = FontWeight.SemiBold, color = MaterialTheme.colorScheme.onSurface)
    }
}

private fun minutesText(minutes: Int): String =
    if (minutes < 60) "$minutes min" else "${minutes / 60} h ${"%02d".format(minutes % 60)} min"

@Composable
private fun GridTab(model: EnergyViewModel) {
    val state by model.grid.collectAsStateWithLifecycle()
    val now by model.gridNow.collectAsStateWithLifecycle()
    var span by rememberSaveable { mutableStateOf(7) }
    var info by rememberSaveable { mutableStateOf(false) }
    LaunchedEffect(span) { model.loadGrid(span) }
    LaunchedEffect(Unit) { model.loadGridNow() }
    ScrollColumn {
        GridHero(now, state.data?.days)
        RangeChips(listOf("7" to "7 days", "30" to "30 days"), span.toString()) { span = it.toInt() }
        Loading(state) { response ->
            val days = response.days
            val outages = days.flatMap { it.outages }.sortedByDescending { it.start }
            val down = days.sumOf { it.downMinutes }
            Text(
                if (outages.isEmpty()) "No power cuts in the last $span days" else "${outages.size} ${if (outages.size == 1) "cut" else "cuts"}, ${minutesText(down)} without grid in $span days",
                style = MaterialTheme.typography.titleMedium,
                color = if (outages.isEmpty()) Hues.Battery else Hues.Warning,
                fontWeight = FontWeight.SemiBold,
            )
            if (days.isNotEmpty()) Card {
                Text("When the grid was off", style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.onSurface)
                Row(Modifier.fillMaxWidth().padding(start = 44.dp)) {
                    listOf("12 AM", "6 AM", "12 PM", "6 PM").forEach { Text(it, Modifier.weight(1f), style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant) }
                }
                days.takeLast(14).reversed().forEach { day ->
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text(dayLabel(day.date).take(3), Modifier.width(44.dp), style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        val segments = outageSegments(day)
                        androidx.compose.foundation.layout.BoxWithConstraints(Modifier.weight(1f).height(12.dp).clip(RoundedCornerShape(6.dp)).background(MaterialTheme.colorScheme.onSurface.copy(alpha = 0.08f))) {
                            drawSegments(day).forEach { (from, to) ->
                                Box(Modifier.offset(x = maxWidth * from).width((maxWidth * (to - from)).coerceAtLeast(2.dp)).fillMaxHeight().background(Grid))
                            }
                            segments.forEach { (from, to) ->
                                Box(Modifier.offset(x = maxWidth * from).width((maxWidth * (to - from)).coerceAtLeast(3.dp)).fillMaxHeight().background(Hues.Discharging))
                            }
                        }
                    }
                }
                Row(Modifier.fillMaxWidth().padding(top = 4.dp), horizontalArrangement = Arrangement.spacedBy(20.dp)) {
                    Text("■ Power cut", style = MaterialTheme.typography.labelMedium, color = Hues.Discharging)
                    Text("■ Drawing from grid", style = MaterialTheme.typography.labelMedium, color = Grid)
                }
                Note("Everything else (grid on but not drawing, inverter-only drops, missing readings) stays as plain background.")
            }
            val measured = days.filter { it.voltage != null }
            if (measured.isNotEmpty()) Card {
                Text("Voltage each day", style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.onSurface)
                Note("The highlighted band is the safe range, 198 to 242 V.")
                measured.takeLast(14).reversed().forEach { day ->
                    val v = day.voltage ?: return@forEach
                    val low = 170f
                    val high = 260f
                    fun frac(x: Double) = ((x.toFloat() - low) / (high - low)).coerceIn(0f, 1f)
                    val outside = v.min < 198.0 || v.max > 242.0
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text(dayLabel(day.date).take(3), Modifier.width(44.dp), style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        androidx.compose.foundation.layout.BoxWithConstraints(Modifier.weight(1f).height(12.dp).clip(RoundedCornerShape(6.dp)).background(MaterialTheme.colorScheme.outline.copy(alpha = 0.2f))) {
                            Box(Modifier.offset(x = maxWidth * frac(198.0)).width(maxWidth * (frac(242.0) - frac(198.0))).fillMaxHeight().background(Hues.Charging.copy(alpha = 0.22f)))
                            Box(Modifier.offset(x = maxWidth * frac(v.min)).width((maxWidth * (frac(v.max) - frac(v.min))).coerceAtLeast(4.dp)).fillMaxHeight().background(if (outside) Hues.Warning else Grid))
                        }
                        Text("${num(v.min, 0)}–${num(v.max, 0)}", Modifier.width(72.dp).padding(start = 8.dp), style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                }
            }
            if (outages.isNotEmpty()) Card {
                Text("Power cut log", style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.onSurface)
                days.filter { it.outages.isNotEmpty() }.reversed().forEach { day ->
                    Text(dayLabel(day.date).uppercase(), style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    day.outages.sortedByDescending { it.start }.forEach { cut ->
                        Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                                Text(
                                    clock(cut.start, "h:mm a") + (if (cut.end.isNotBlank()) " – " + clock(cut.end, "h:mm a") else ""),
                                    Modifier.weight(1f), fontWeight = FontWeight.SemiBold, color = MaterialTheme.colorScheme.onSurface, softWrap = false,
                                )
                                Text(minutesText(cut.minutes), fontWeight = FontWeight.SemiBold, color = Hues.Discharging, softWrap = false)
                            }
                            cut.homeKwh?.let { Note("${num(it, 1)} kWh came from the battery") }
                        }
                    }
                }
            }
            TextButton(onClick = { info = !info }) { Text(if (info) "Hide how cuts are detected" else "How are cuts detected?") }
            if (info) {
                Note("A cut is the inverter losing mains while the grid-side Tuya meter also goes silent.")
                val isolated = days.sumOf { it.isolatedMinutes }
                if (isolated >= 6) Note("Not counted: ${minutesText(isolated)} when the inverter had no mains but the Tuya meter showed the grid was live.")
                val unconfirmed = outages.count { it.confirmed == false }
                if (unconfirmed > 0) Note("$unconfirmed of these cuts had no Tuya meter data around them, so only the inverter vouches for them.")
            }
        }
    }
}

/** The question you open this page with: is the grid on right now, and if not, how long will the battery last. */
@Composable
private fun GridHero(now: GridNow, days: List<com.uzairbukhari.photon.data.GridDayStats>?) {
    val latest = now.latest
    if (latest == null) {
        if (now.loading) Box(Modifier.fillMaxWidth().padding(24.dp), contentAlignment = Alignment.Center) { CircularProgressIndicator() }
        return
    }
    val observed = parseInstant(latest.updatedAt)
    val fresh = !latest.stale && !isStale(observed)
    val volts = latest.value("grid_voltage")
    val on = volts != null && volts >= 100.0
    val color = when { !fresh -> Hues.Warning; on -> Grid; else -> Hues.Discharging }
    val title = when {
        volts == null -> "Grid status unknown"
        on -> "Grid is on · ${num(volts, 0)} V"
        else -> "Power cut"
    }
    val detail = when {
        volts == null -> "No grid voltage in the last reading."
        on -> {
            val grid = latest.value("grid_power") ?: 0.0
            if (grid >= 50.0) "Importing ${"%.2f".format(Locale.US, grid / 1000)} kW from the grid." else "Not importing; solar and battery cover the home."
        }
        else -> {
            val soc = latest.value("battery_soc")
            val home = latest.value("home_power")
            val cap = now.settings.capacity
            val reserve = now.settings.threshold
            val left = if (soc != null && home != null && home > 50.0) duration(cap * (soc - reserve) / 100 / (home / 1000)) else null
            val so = days?.lastOrNull()?.outages?.lastOrNull()?.minutes?.let { "Cut for about ${minutesText(it)} so far. " } ?: ""
            so + (if (left != null) "Battery ${soc?.let { num(it, 0) }}% lasts about $left at ${"%.1f".format(Locale.US, home!! / 1000)} kW." else "Running on the battery.")
        }
    }
    Surface(Modifier.fillMaxWidth(), shape = RoundedCornerShape(20.dp), color = color.copy(alpha = 0.14f), border = androidx.compose.foundation.BorderStroke(1.dp, color.copy(alpha = 0.5f))) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Text(title, style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.SemiBold, color = MaterialTheme.colorScheme.onSurface)
            Text(detail, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
            Text(if (fresh) freshnessLabel(observed) else "Last reading ${observed?.let { clockTime(it) } ?: "unknown"}", style = MaterialTheme.typography.labelSmall, color = if (fresh) MaterialTheme.colorScheme.onSurfaceVariant else Hues.Warning)
        }
    }
}

private fun bucketSeries(buckets: List<Bucket>) = listOf(
    ChartSeries("Solar", Solar, buckets.map { it.solar }),
    ChartSeries("Home", Home, buckets.map { it.home }),
    ChartSeries("Grid", Grid, buckets.map { it.grid }),
)

@Composable
private fun AppliancesTab(model: EnergyViewModel) {
    val state by model.appliances.collectAsStateWithLifecycle()
    var back by rememberSaveable { mutableStateOf(0) }
    LaunchedEffect(back) { model.loadAppliances(back) }
    val bill = state.data?.bill
    ScrollColumn {
        // Cycle navigator: named by the month the bill arrives in, with the dates underneath.
        Card {
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                TextButton(onClick = { back += 1 }, enabled = back < 36) { Text("‹", style = MaterialTheme.typography.headlineSmall) }
                Column(Modifier.weight(1f), horizontalAlignment = Alignment.CenterHorizontally) {
                    Text(
                        bill?.label?.ifBlank { null } ?: "Billing cycle",
                        style = MaterialTheme.typography.headlineSmall,
                        fontWeight = FontWeight.SemiBold,
                        color = MaterialTheme.colorScheme.onSurface,
                        maxLines = 1,
                    )
                    if (bill != null && bill.cycleFrom.isNotBlank()) {
                        Text(
                            "${shortDate(bill.cycleFrom)} – ${shortDate(bill.cycleTo)}" + if (back == 0) " · current" else "",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            maxLines = 1,
                        )
                    }
                }
                TextButton(onClick = { back -= 1 }, enabled = back > 0) { Text("›", style = MaterialTheme.typography.headlineSmall) }
            }
            if (bill != null && back == 0 && bill.cycleDays > 0) {
                LinearProgressIndicator(
                    progress = { (bill.daysCovered.toFloat() / bill.cycleDays).coerceIn(0f, 1f) },
                    modifier = Modifier.fillMaxWidth().height(6.dp),
                    color = Solar,
                    trackColor = MaterialTheme.colorScheme.surfaceVariant,
                )
                Text("Day ${bill.daysCovered} of ${bill.cycleDays}", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }
        Loading(state) { data ->
            val b = data.bill
            Card {
                Text(if (b.current) "Current bill" else "Bill", style = MaterialTheme.typography.labelLarge, color = Grid)
                Text(
                    rupees(b.currentBill),
                    style = MaterialTheme.typography.displaySmall,
                    fontWeight = FontWeight.Bold,
                    color = MaterialTheme.colorScheme.onSurface,
                    maxLines = 1,
                )
                Text(
                    (b.gridKwh?.let { "${"%.0f".format(Locale.US, it)} grid units" } ?: "") +
                        (b.rate?.let { " · Rs ${"%.0f".format(Locale.US, it)} per unit" } ?: "") +
                        (if (b.current) b.projectedBill?.let { " · on pace for ${rupees(it)}" } ?: "" else ""),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
            SavingCard(b.current, b.currentBill, b.billWithoutSolar, b.savings, b.rateWithoutSolar)
            Card {
                Text("Saved to date", style = MaterialTheme.typography.labelLarge, color = Hues.Battery)
                Text(rupees(b.savedToDate), style = MaterialTheme.typography.displaySmall, fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.onSurface, maxLines = 1)
                val perCycle = if (b.savedCycles > 0 && b.savedToDate != null) b.savedToDate / b.savedCycles else null
                Note("Over ${b.savedCycles} ${if (b.savedCycles == 1) "billing cycle" else "billing cycles"}" + (perCycle?.let { " · about ${rupees(it)} a cycle" } ?: ""))
            }
            Card {
                val total = (b.gridKwh ?: 0.0) + (b.solarKwh ?: 0.0)
                Text("Units this cycle", style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.onSurface)
                Row(verticalAlignment = Alignment.Bottom) {
                    Text(if (b.gridKwh == null && b.solarKwh == null) "—" else kwh(total), style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.SemiBold, color = MaterialTheme.colorScheme.onSurface)
                    Text("  grid plus solar", Modifier.padding(bottom = 4.dp), style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
                ShareRow("From solar", kwh(b.solarKwh), if (total > 0) (b.solarKwh ?: 0.0) / total else null, Solar)
                ShareRow("From grid", kwh(b.gridKwh), if (total > 0) (b.gridKwh ?: 0.0) / total else null, Grid)
            }
            GroupCard("By device", data.devices)
        }
    }
}

/** With and without solar, side by side: the bill you got against the bill you would have had. */
@Composable
private fun SavingCard(current: Boolean, withSolar: Double?, without: Double?, saved: Double?, rate: Double?) {
    Card {
        Text(if (current) "Saved so far this cycle" else "Saved this cycle", style = MaterialTheme.typography.labelLarge, color = Hues.Battery)
        Text(rupees(saved), style = MaterialTheme.typography.displaySmall, fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.onSurface, maxLines = 1)
        val top = maxOf(without ?: 0.0, withSolar ?: 0.0, 1.0)
        listOf(
            Triple("Without solar", without, Grid),
            Triple(if (current) "Your bill so far" else "Your bill", withSolar, Solar),
        ).forEach { (label, value, color) ->
            Column {
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                    Text(label, color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.bodyMedium)
                    Text(rupees(value), color = MaterialTheme.colorScheme.onSurface, fontWeight = FontWeight.SemiBold)
                }
                Spacer(Modifier.height(4.dp))
                Surface(Modifier.fillMaxWidth().height(10.dp), shape = RoundedCornerShape(5.dp), color = MaterialTheme.colorScheme.surfaceVariant) {
                    Box(Modifier.fillMaxWidth(((value ?: 0.0) / top).toFloat().coerceIn(0.02f, 1f)).height(10.dp).background(color, RoundedCornerShape(5.dp)))
                }
            }
        }
        Text(
            "Without solar is every unit (grid and solar) billed at the highest rate" + (rate?.let { ", about Rs ${"%.0f".format(Locale.US, it)} a unit" } ?: "") + ".",
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
    }
}

/** "2026-11-28" as "28 Nov". */
private fun shortDate(iso: String): String {
    val parts = iso.split("-")
    if (parts.size != 3) return iso
    val month = listOf("Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec").getOrNull((parts[1].toIntOrNull() ?: 1) - 1) ?: parts[1]
    return "${parts[2].trimStart('0')} $month"
}

@Composable
private fun GroupCard(title: String, groups: List<EnergyGroup>) {
    val ranked = groups.filter { it.energyKwh != null }.sortedByDescending { it.energyKwh }
    if (ranked.isEmpty()) return
    Card {
        Text(title, style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.onSurface)
        val top = ranked.first().energyKwh ?: 1.0
        ranked.forEach { group ->
            Column {
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                    Text(group.name.ifBlank { group.id }, Modifier.weight(1f), color = MaterialTheme.colorScheme.onSurface, maxLines = 1)
                    Text(kwh(group.energyKwh) + (group.estimatedCost?.let { " · ${rupees(it)}" } ?: ""), color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.bodyMedium)
                }
                Spacer(Modifier.height(4.dp))
                Surface(Modifier.fillMaxWidth().height(6.dp), shape = RoundedCornerShape(3.dp), color = MaterialTheme.colorScheme.surfaceVariant) {
                    Box(Modifier.fillMaxWidth(((group.energyKwh ?: 0.0) / top).toFloat().coerceIn(0.02f, 1f)).height(6.dp).padding(0.dp)) {
                        Surface(Modifier.fillMaxSize(), shape = RoundedCornerShape(3.dp), color = Home) {}
                    }
                }
            }
        }
    }
}
