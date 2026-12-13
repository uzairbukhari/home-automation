package com.uzairbukhari.photon.ui

import com.uzairbukhari.photon.Graph
import com.uzairbukhari.photon.data.AppJson
import com.uzairbukhari.photon.data.LiveTicket
import com.uzairbukhari.photon.data.decodeOrIo
import com.uzairbukhari.photon.work.HomeLink
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.jsonObject
import okhttp3.OkHttpClient
import okhttp3.Request
import java.io.IOException
import java.util.concurrent.TimeUnit

data class LiveUi(
    val on: Boolean = false,
    val values: Map<String, Double>? = null,
    val atMillis: Long = 0L,
    /** Plain-language status while no reading has arrived yet, or a reason it stopped. */
    val message: String? = null,
)

/**
 * Live view: points the logger at the bridge (home Wi-Fi only), then watches the bridge's stream of readings.
 * Readings only live in memory here. Stopping (button, leaving the screen, app to background) closes the stream, and the bridge
 * lets go of the logger shortly after, which returns to DessMonitor by itself.
 */
class LiveStream(private val graph: Graph, private val scope: CoroutineScope) {
    private val _state = MutableStateFlow(LiveUi())
    val state: StateFlow<LiveUi> = _state.asStateFlow()
    private var job: Job? = null
    @Volatile private var call: okhttp3.Call? = null
    private val client = OkHttpClient.Builder().readTimeout(0, TimeUnit.MILLISECONDS).connectTimeout(10, TimeUnit.SECONDS).build()

    fun start(wifi: () -> HomeLink.Wifi?) {
        if (job?.isActive == true) return
        _state.value = LiveUi(on = true, message = "Connecting…")
        job = scope.launch(Dispatchers.IO) {
            try {
                val ticket = decodeOrIo<LiveTicket>(graph.api.post("/api/live/ticket"))
                val redirector = launch {
                    // Until readings flow (and again if they stop), point the logger at the bridge every few seconds.
                    while (isActive) {
                        if (System.currentTimeMillis() - _state.value.atMillis > 12_000) {
                            val net = wifi()
                            if (net == null) _state.value = _state.value.copy(message = "Join your home Wi-Fi to see live values.")
                            else {
                                runCatching { HomeLink.sendRedirect(net.broadcast, ticket.bridge) }
                                if (_state.value.values == null) _state.value = _state.value.copy(message = "Linking to the inverter… this can take up to a minute.")
                            }
                        }
                        delay(8_000)
                    }
                }
                val newCall = client.newCall(Request.Builder().url(ticket.url).build())
                call = newCall
                try {
                    newCall.execute().use { response ->
                        if (!response.isSuccessful) throw IOException(if (response.code == 401) "Live pass expired, try again." else "Live view is unavailable (${response.code}).")
                        val source = response.body!!.source()
                        var event = ""
                        while (!source.exhausted()) {
                            val line = source.readUtf8Line() ?: break
                            when {
                                line.startsWith("event:") -> event = line.removePrefix("event:").trim()
                                line.startsWith("data:") -> handle(event, line.removePrefix("data:").trim())
                            }
                        }
                    }
                } finally {
                    redirector.cancel()
                }
            } catch (error: IOException) {
                if (job?.isActive == true && call?.isCanceled() != true) _state.value = _state.value.copy(message = error.message ?: "Live view stopped.")
            } finally {
                call = null
                _state.value = _state.value.copy(on = false)
            }
        }
    }

    private fun handle(event: String, data: String) {
        val json = runCatching { AppJson.parseToJsonElement(data).jsonObject }.getOrNull() ?: return
        when (event) {
            "reading" -> {
                val values = (json["data"] as? JsonObject)?.mapNotNull { (key, value) -> (value as? JsonPrimitive)?.doubleOrNull?.let { key to it } }?.toMap() ?: return
                _state.value = LiveUi(on = true, values = values, atMillis = System.currentTimeMillis())
            }
            "status" -> if ((json["logger"] as? JsonPrimitive)?.content != "true" && _state.value.values == null) {
                _state.value = _state.value.copy(message = "Linking to the inverter… this can take up to a minute.")
            }
        }
    }

    fun stop() {
        call?.cancel()
        job?.cancel()
        job = null
        _state.value = LiveUi()
    }
}
