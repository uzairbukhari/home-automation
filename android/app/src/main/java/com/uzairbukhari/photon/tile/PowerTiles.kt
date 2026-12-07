package com.uzairbukhari.photon.tile

import android.service.quicksettings.Tile
import android.service.quicksettings.TileService
import com.uzairbukhari.photon.PhotonApp
import com.uzairbukhari.photon.data.AppJson
import com.uzairbukhari.photon.data.ScenarioSnapshot
import com.uzairbukhari.photon.data.SolarLatest
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

/** Quick Settings tile that flips the home between the battery and the grid. */
class PowerSourceTile : TileService() {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main)
    private val graph get() = (application as PhotonApp).graph

    override fun onStartListening() { scope.launch { refresh() } }
    override fun onDestroy() { scope.cancel(); super.onDestroy() }

    override fun onClick() {
        scope.launch {
            val onGrid = current()?.mode == "grid"
            qsTile?.apply { state = Tile.STATE_UNAVAILABLE; updateTile() }
            runCatching {
                graph.api.send("POST", "/api/scenarios", buildJsonObject { put("op", "mode"); put("mode", if (onGrid) "battery" else "grid") }.toString())
            }
            refresh()
        }
    }

    private suspend fun current(): ScenarioSnapshot? {
        if (!graph.session.signedIn.value) return null
        return runCatching { AppJson.decodeFromString<ScenarioSnapshot>(graph.api.get("/api/scenarios")) }.getOrNull()
    }

    private suspend fun refresh() {
        val tile = qsTile ?: return
        val snap = current()
        tile.label = "Power source"
        tile.subtitle = when {
            !graph.session.signedIn.value -> "Sign in to the app"
            snap == null -> "Unavailable"
            snap.mode == "grid" -> "Grid"
            else -> "Battery"
        }
        tile.state = when {
            snap == null -> Tile.STATE_UNAVAILABLE
            snap.mode == "grid" -> Tile.STATE_ACTIVE
            else -> Tile.STATE_INACTIVE
        }
        tile.updateTile()
    }
}

/** Quick Settings tile that shows the battery level. Tapping it opens the app. */
class BatteryTile : TileService() {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main)
    private val graph get() = (application as PhotonApp).graph

    override fun onStartListening() {
        scope.launch {
            val tile = qsTile ?: return@launch
            val soc = if (graph.session.signedIn.value) {
                runCatching { AppJson.decodeFromString<SolarLatest>(graph.repository.read("/api/solar/latest?summary=1").body).value("battery_soc") }.getOrNull()
            } else null
            tile.label = "Battery"
            tile.subtitle = soc?.let { "%.0f%%".format(it) } ?: "No reading"
            tile.state = if (soc == null) Tile.STATE_UNAVAILABLE else Tile.STATE_ACTIVE
            tile.updateTile()
        }
    }

    override fun onDestroy() { scope.cancel(); super.onDestroy() }
}
