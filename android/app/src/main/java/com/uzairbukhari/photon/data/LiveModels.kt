package com.uzairbukhari.photon.data

import kotlinx.serialization.Serializable
import java.time.Instant

/** POST /api/live/ticket: where to open the Live stream and where the logger redirect points. */
@Serializable
data class LiveTicket(val url: String, val bridge: String)

private val LIVE_METRICS = mapOf(
    "solar_power" to "pvPower", "home_power" to "outputActivePower", "battery_soc" to "batteryCapacity",
    "battery_voltage" to "batteryVoltage", "battery_charge_current" to "batteryChargeCurrent",
    "battery_discharge_current" to "batteryDischargeCurrent", "pv_voltage" to "pvVoltage", "pv_current" to "pvCurrent",
    "grid_voltage" to "gridVoltage", "grid_frequency" to "gridFrequency", "output_voltage" to "outputVoltage",
    "output_frequency" to "outputFrequency", "output_apparent_power" to "outputApparentPower", "output_load" to "loadPercent",
)

/** Puts the bridge's live values on top of the saved readings, so the existing Home screen shows them unchanged. Nothing is saved. */
fun SolarLatest.withLive(values: Map<String, Double>, atMillis: Long): SolarLatest {
    val stamp = Instant.ofEpochMilli(atMillis).toString()
    return copy(
        updatedAt = stamp,
        stale = false,
        readings = readings.map { r ->
            val live = LIVE_METRICS[r.metric]?.let { values[it] }
            if (live == null) r else r.copy(value = live, sourceTimestamp = stamp, quality = "good")
        },
    )
}
