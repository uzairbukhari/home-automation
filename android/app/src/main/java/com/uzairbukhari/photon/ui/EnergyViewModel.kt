package com.uzairbukhari.photon.ui

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import com.uzairbukhari.photon.Graph
import com.uzairbukhari.photon.data.decodeOrIo
import com.uzairbukhari.photon.data.AppJson
import com.uzairbukhari.photon.data.AppliancesReport
import com.uzairbukhari.photon.data.BatteryStats
import com.uzairbukhari.photon.data.GridResponse
import com.uzairbukhari.photon.data.HistoryResponse
import com.uzairbukhari.photon.data.ReportsResponse
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import java.io.IOException

/** What the Grid page needs to say whether the grid is on right now. */
data class GridNow(val latest: com.uzairbukhari.photon.data.SolarLatest? = null, val settings: com.uzairbukhari.photon.data.AppSettings = com.uzairbukhari.photon.data.AppSettings(), val loading: Boolean = false)

/** One loadable screen section: the data, whether it came from the saved copy, and any error. */
data class Section<T>(val data: T? = null, val loading: Boolean = false, val offline: Boolean = false, val error: String? = null)

val HISTORY_RANGES = listOf("24h" to "24 hours", "48h" to "48 hours", "7d" to "7 days", "30d" to "30 days", "week" to "Week", "month" to "This month")

class EnergyViewModel(private val graph: Graph) : ViewModel() {
    private val _history = MutableStateFlow(Section<HistoryResponse>())
    private val _reports = MutableStateFlow(Section<ReportsResponse>())
    private val _appliances = MutableStateFlow(Section<AppliancesReport>())
    private val _battery = MutableStateFlow(Section<BatteryStats>())
    private val _grid = MutableStateFlow(Section<GridResponse>())
    val history: StateFlow<Section<HistoryResponse>> = _history.asStateFlow()
    val reports: StateFlow<Section<ReportsResponse>> = _reports.asStateFlow()
    val appliances: StateFlow<Section<AppliancesReport>> = _appliances.asStateFlow()
    val battery: StateFlow<Section<BatteryStats>> = _battery.asStateFlow()
    val grid: StateFlow<Section<GridResponse>> = _grid.asStateFlow()
    private val _gridNow = MutableStateFlow(GridNow())
    val gridNow: StateFlow<GridNow> = _gridNow.asStateFlow()
    private val jobs = mutableMapOf<String, Job>()
    private val reloaders = mutableMapOf<String, () -> Unit>()

    /** Pull-to-refresh: reloads whatever this section has already shown, with the same range or cycle. */
    fun refresh(section: EnergySection) {
        val slots = when (section) {
            EnergySection.Solar -> listOf("history", "reports")
            EnergySection.Battery -> listOf("battery", "history")
            EnergySection.Grid -> { loadGridNow(); listOf("grid") }
            EnergySection.Costs -> listOf("appliances")
        }
        slots.forEach { reloaders[it]?.invoke() }
    }

    private fun <T> load(slot: String, flow: MutableStateFlow<Section<T>>, path: String, decode: (String) -> T) {
        reloaders[slot] = { load(slot, flow, path, decode) }
        jobs[slot]?.cancel()
        jobs[slot] = viewModelScope.launch {
            flow.value = flow.value.copy(loading = true, error = null)
            flow.value = try {
                val fetched = graph.repository.read(path)
                Section(decode(fetched.body), loading = false, offline = fetched.fromCache)
            } catch (error: IOException) {
                flow.value.copy(loading = false, error = error.message ?: "Could not load this section.")
            }
        }
    }

    fun loadGridNow() {
        jobs["gridNow"]?.cancel()
        jobs["gridNow"] = viewModelScope.launch {
            _gridNow.value = _gridNow.value.copy(loading = true)
            try {
                val latest = decodeOrIo<com.uzairbukhari.photon.data.SolarLatest>(graph.repository.read("/api/solar/latest?summary=1").body)
                val settings = runCatching { decodeOrIo<com.uzairbukhari.photon.data.AppSettings>(graph.repository.read("/api/settings").body) }.getOrNull()
                _gridNow.value = GridNow(latest, settings ?: _gridNow.value.settings, loading = false)
            } catch (error: IOException) {
                _gridNow.value = _gridNow.value.copy(loading = false)
            }
        }
    }

    fun loadHistory(range: String) = load("history", _history, "/api/solar/history?range=$range") { decodeOrIo<HistoryResponse>(it) }
    fun loadReports(year: String? = null) =
        load("reports", _reports, "/api/solar/reports" + (year?.let { "?year=$it" } ?: "")) { decodeOrIo<ReportsResponse>(it) }
    fun loadBattery() = load("battery", _battery, "/api/solar/battery") { decodeOrIo<BatteryStats>(it) }
    fun loadGrid(days: Int = 7) = load("grid", _grid, "/api/solar/grid?days=$days") { decodeOrIo<GridResponse>(it) }
    fun loadAppliances(back: Int) = load("appliances", _appliances, "/api/reports?range=cycle&back=$back") { decodeOrIo<AppliancesReport>(it) }

    companion object {
        fun factory(graph: Graph) = object : ViewModelProvider.Factory {
            @Suppress("UNCHECKED_CAST")
            override fun <T : ViewModel> create(modelClass: Class<T>): T = EnergyViewModel(graph) as T
        }
    }
}
