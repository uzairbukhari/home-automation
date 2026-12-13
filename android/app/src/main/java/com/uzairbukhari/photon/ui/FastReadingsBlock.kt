package com.uzairbukhari.photon.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.uzairbukhari.photon.Graph
import com.uzairbukhari.photon.data.AppJson
import com.uzairbukhari.photon.data.LiveSettings
import com.uzairbukhari.photon.work.HomeLink
import kotlinx.coroutines.launch
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import java.io.IOException

/** Settings > Account: faster inverter readings while a phone is home. The switch is per phone; the interval is shared by all phones. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun FastReadingsBlock(graph: Graph, onMessage: (String) -> Unit) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val enabled by graph.prefs.fastAtHome.collectAsStateWithLifecycle()
    val homeNet by graph.prefs.homeNet.collectAsStateWithLifecycle()
    var interval by remember { mutableIntStateOf(0) }
    var loaded by remember { mutableStateOf(false) }
    LaunchedEffect(Unit) {
        try { interval = AppJson.decodeFromString<LiveSettings>(graph.api.get("/api/live/settings")).intervalSec; loaded = true } catch (_: IOException) { }
    }
    fun save(seconds: Int) {
        scope.launch {
            try {
                graph.api.send("PUT", "/api/live/settings", buildJsonObject { put("intervalSec", seconds) }.toString())
                interval = seconds
            } catch (error: IOException) { onMessage(error.message ?: "Could not save.") }
        }
    }
    SwitchRow(
        "Fast readings at home",
        "While this phone is on your home Wi-Fi, inverter readings refresh far more often than every 5 minutes. SmartESS may update a little slower in the meantime.",
        enabled,
    ) { on ->
        if (on && homeNet == null) onMessage("Connect to your home Wi-Fi and tap \"Use this Wi-Fi as home\" first.")
        else {
            graph.prefs.setFastAtHome(on)
            if (on && interval == 0) save(30)
        }
    }
    if (enabled || interval > 0) {
        Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Text("Update every", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                listOf(0 to "Off", 10 to "10 sec", 30 to "30 sec", 60 to "1 min").forEach { (seconds, label) ->
                    FilterChip(selected = loaded && interval == seconds, onClick = { save(seconds) }, label = { Text(label) })
                }
            }
        }
    }
    OutlinedButton(
        onClick = {
            val wifi = HomeLink.wifi(context)
            if (wifi == null) onMessage("Connect to your home Wi-Fi first.")
            else { graph.prefs.setHomeNet(wifi.subnet); onMessage("Home Wi-Fi saved.") }
        },
        modifier = Modifier.fillMaxWidth(),
    ) { Text(if (homeNet == null) "Use this Wi-Fi as home" else "Home Wi-Fi saved · use this Wi-Fi instead") }
}
