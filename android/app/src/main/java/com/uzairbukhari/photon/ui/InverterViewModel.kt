package com.uzairbukhari.photon.ui

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import com.uzairbukhari.photon.Graph
import com.uzairbukhari.photon.data.AppJson
import com.uzairbukhari.photon.data.InverterChangeResult
import com.uzairbukhari.photon.data.InverterData
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import java.io.IOException

data class InverterUiState(
    val data: InverterData? = null,
    val loading: Boolean = false,
    val busy: Boolean = false,
    val error: String? = null,
    val note: String? = null,
)

class InverterViewModel(private val graph: Graph) : ViewModel() {
    private val _state = MutableStateFlow(InverterUiState())
    val state: StateFlow<InverterUiState> = _state.asStateFlow()

    private fun update(change: (InverterUiState) -> InverterUiState) {
        _state.value = change(_state.value)
    }

    fun dismissNote() = update { it.copy(note = null) }

    /** Reads the settings from the inverter. fresh = skip the server's one-minute cache. */
    fun load(fresh: Boolean = false) {
        viewModelScope.launch {
            update { it.copy(loading = true, error = null) }
            try {
                val body = graph.api.get(if (fresh) "/api/inverter/settings?fresh=1" else "/api/inverter/settings")
                update { it.copy(data = AppJson.decodeFromString<InverterData>(body), loading = false) }
            } catch (error: IOException) {
                update { it.copy(loading = false, error = error.message ?: "Could not reach the server.") }
            }
        }
    }

    private fun describe(result: InverterChangeResult): String = when (result.status) {
        "confirmed" -> "Done. The inverter confirmed it."
        "failed" -> result.detail ?: "Didn't go through. Nothing was changed."
        else -> "Sent, waiting for the inverter. Check again in a minute and don't send it twice."
    }

    /** Changes one setting. expected is the option key the page was showing, so a stale page cannot overwrite a newer value. */
    fun change(id: String, key: String, expected: String?) {
        viewModelScope.launch {
            update { it.copy(busy = true, note = "Sending. This can take up to 30 seconds…") }
            val note = try {
                val body = graph.api.send("POST", "/api/inverter/settings", buildJsonObject {
                    put("id", id); put("key", key)
                    if (expected != null) put("expected", expected)
                }.toString())
                describe(AppJson.decodeFromString<InverterChangeResult>(body))
            } catch (error: IOException) {
                error.message ?: "Could not reach the server."
            }
            update { it.copy(busy = false, note = note) }
            load(fresh = true)
        }
    }

    /** Run home on grid: minutes = 30, 60 or 120; null means until the owner switches back. */
    fun startGrid(minutes: Int?) {
        viewModelScope.launch {
            update { it.copy(busy = true, note = "Sending. This can take up to 30 seconds…") }
            val note = try {
                val body = graph.api.send("POST", "/api/inverter/grid-mode", buildJsonObject {
                    put("action", "start")
                    if (minutes == null) put("minutes", JsonNull) else put("minutes", minutes)
                }.toString())
                val result = AppJson.decodeFromString<InverterChangeResult>(body)
                if (result.status == "extended") "Updated the switch-back time." else describe(result)
            } catch (error: IOException) {
                error.message ?: "Could not reach the server."
            }
            update { it.copy(busy = false, note = note) }
            load(fresh = true)
        }
    }

    fun stopGrid() {
        viewModelScope.launch {
            update { it.copy(busy = true, note = "Sending. This can take up to 30 seconds…") }
            val note = try {
                val body = graph.api.send("POST", "/api/inverter/grid-mode", buildJsonObject { put("action", "stop") }.toString())
                val result = AppJson.decodeFromString<InverterChangeResult>(body)
                if (result.status == "idle") "Already back on battery." else describe(result)
            } catch (error: IOException) {
                error.message ?: "Could not reach the server."
            }
            update { it.copy(busy = false, note = note) }
            load(fresh = true)
        }
    }

    companion object {
        fun factory(graph: Graph) = object : ViewModelProvider.Factory {
            @Suppress("UNCHECKED_CAST")
            override fun <T : ViewModel> create(modelClass: Class<T>): T = InverterViewModel(graph) as T
        }
    }
}
