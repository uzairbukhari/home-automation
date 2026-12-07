package com.uzairbukhari.photon.ui

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import com.uzairbukhari.photon.Graph
import com.uzairbukhari.photon.data.decodeOrIo
import com.uzairbukhari.photon.data.AppJson
import com.uzairbukhari.photon.data.FeedPage
import com.uzairbukhari.photon.data.Scenario
import com.uzairbukhari.photon.data.ScenarioSnapshot
import com.uzairbukhari.photon.data.toJson
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import java.io.IOException

data class ScenariosState(
    val snapshot: ScenarioSnapshot? = null,
    val feed: FeedPage? = null,
    val routine: Boolean = false,
    val onlyAttention: Boolean = false,
    val busy: Boolean = false,
    val error: String? = null,
    val message: String? = null,
    /** A power-source change waiting out its five-second undo window. */
    val pendingMode: String? = null,
)

/** Shared by the Overview mode card, Smart rules and the Activity tab. */
class ScenariosViewModel(private val graph: Graph) : ViewModel() {
    private val _state = MutableStateFlow(ScenariosState())
    val state: StateFlow<ScenariosState> = _state.asStateFlow()

    private fun update(change: (ScenariosState) -> ScenariosState) {
        _state.value = change(_state.value)
    }

    fun dismissMessage() = update { it.copy(message = null) }

    fun load() {
        viewModelScope.launch {
            try {
                val snap = decodeOrIo<ScenarioSnapshot>(graph.api.get("/api/scenarios"))
                update { it.copy(snapshot = snap, error = null) }
            } catch (error: IOException) {
                update { it.copy(error = error.message ?: "Could not reach the server.") }
            }
        }
    }

    fun loadFeed(append: Boolean = false) {
        viewModelScope.launch {
            try {
                val current = _state.value
                val before = if (append) current.feed?.nextBefore else null
                val query = buildList {
                    if (current.routine) add("routine=1")
                    if (before != null) add("before=" + java.net.URLEncoder.encode(before, "UTF-8"))
                }.joinToString("&")
                val page = decodeOrIo<FeedPage>(graph.api.get("/api/activity" + if (query.isEmpty()) "" else "?$query"))
                update {
                    val old = it.feed
                    it.copy(feed = if (append && old != null) page.copy(items = old.items + page.items.filter { n -> old.items.none { o -> o.id == n.id } }) else page, error = null)
                }
            } catch (error: IOException) {
                update { it.copy(error = error.message ?: "Could not reach the server.") }
            }
        }
    }

    fun setRoutine(value: Boolean) { update { it.copy(routine = value) }; loadFeed() }
    fun setOnlyAttention(value: Boolean) = update { it.copy(onlyAttention = value) }

    private fun post(body: JsonObject, after: (String) -> String? = { null }) {
        viewModelScope.launch {
            update { it.copy(busy = true, message = null) }
            try {
                val raw = graph.api.send("POST", "/api/scenarios", body.toString())
                val snap = decodeOrIo<ScenarioSnapshot>(raw)
                update { it.copy(snapshot = snap, busy = false, message = after(raw)) }
            } catch (error: IOException) {
                update { it.copy(busy = false, message = error.message ?: "Could not reach the server.") }
            }
        }
    }

    private var modeJob: kotlinx.coroutines.Job? = null

    /** Writing to the inverter waits five seconds so a wrong tap can be undone. */
    fun setMode(mode: String) {
        modeJob?.cancel()
        update { it.copy(pendingMode = mode) }
        modeJob = viewModelScope.launch {
            kotlinx.coroutines.delay(UNDO_MS)
            update { it.copy(pendingMode = null) }
            sendMode(mode)
        }
    }

    fun undoMode() {
        modeJob?.cancel()
        update { it.copy(pendingMode = null) }
    }

    private fun sendMode(mode: String) = post(buildJsonObject { put("op", "mode"); put("mode", mode) }) { raw ->
        val result = runCatching { AppJson.parseToJsonElement(raw).jsonObject["result"]?.jsonObject }.getOrNull()
        when (result?.get("status")?.jsonPrimitive?.content) {
            "failed" -> result["detail"]?.jsonPrimitive?.content ?: "The inverter did not accept the change."
            "unconfirmed" -> "Sent. The inverter has not confirmed it yet."
            else -> null
        }
    }

    fun save(scenario: Scenario) = post(buildJsonObject { put("op", "save"); put("scenario", scenario.toJson()) })
    fun setEnabled(scenario: Scenario, enabled: Boolean) = save(scenario.copy(enabled = enabled))
    fun delete(id: String) = post(buildJsonObject { put("op", "delete"); put("id", id) })
    fun setAway(id: String, on: Boolean) = post(buildJsonObject { put("op", "away"); put("id", id); put("on", on) })

    companion object {
        const val UNDO_MS = 5_000L

        fun factory(graph: Graph) = object : ViewModelProvider.Factory {
            @Suppress("UNCHECKED_CAST")
            override fun <T : ViewModel> create(modelClass: Class<T>): T = ScenariosViewModel(graph) as T
        }
    }
}
