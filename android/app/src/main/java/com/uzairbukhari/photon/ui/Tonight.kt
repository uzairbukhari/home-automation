package com.uzairbukhari.photon.ui

import kotlinx.serialization.Serializable
import java.util.Locale
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.roundToInt

/** One stored day from GET /api/solar/heatmap: average watts for each of 24 hours (null where unknown). */
@Serializable
data class HeatDay(val date: String = "", val home: List<Double?> = emptyList(), val solar: List<Double?> = emptyList())

@Serializable
data class HeatmapResponse(val days: List<HeatDay> = emptyList())

data class TypicalHour(val hour: Int, val homeW: Double?, val solarW: Double?)

data class TonightForecast(val needKwh: Double, val usableKwh: Double, val runsOutAt: Double?, val solarBackAt: Double)

/** A typical day: each hour's home and solar power averaged over the days that have a value for it. Null without days. */
fun typicalFromHeatmap(days: List<HeatDay>): List<TypicalHour>? {
    if (days.isEmpty()) return null
    fun mean(values: List<Double?>): Double? = values.filterNotNull().takeIf { it.isNotEmpty() }?.let { it.sum() / it.size }
    return List(24) { hour -> TypicalHour(hour, mean(days.map { it.home.getOrNull(hour) }), mean(days.map { it.solar.getOrNull(hour) })) }
}

/**
 * Will the battery last until solar returns? Same method as the website: skip hours where solar already covers
 * the home, then add the shortfall until it does again.
 */
fun batteryTonight(soc: Double, capacityKwh: Double, reservePct: Double, nowHour: Double, typical: List<TypicalHour>): TonightForecast? {
    val byHour = typical.associateBy { it.hour }
    if (byHour.size < 20) return null
    val usable = max(0.0, capacityKwh * (soc - reservePct) / 100)
    fun deficit(hour: Int): Double? {
        val t = byHour[((hour % 24) + 24) % 24] ?: return null
        val home = t.homeW ?: return null
        return max(0.0, home - (t.solarW ?: 0.0)) / 1000
    }
    var need = 0.0
    var runsOut: Double? = null
    var started = false
    for (step in 0..48) {
        val hour = floor(nowHour).toInt() + step
        val span = if (step == 0) floor(nowHour) + 1 - nowHour else 1.0
        val d = deficit(hour) ?: return null
        if (d == 0.0) {
            if (started) return TonightForecast(need, usable, runsOut, (hour + (if (step == 0) 1 - span else 0.0)) % 24)
            continue
        }
        started = true
        val used = d * span
        if (runsOut == null && need + used > usable) {
            runsOut = (hour + (if (step == 0) nowHour - floor(nowHour) else 0.0) + (usable - need) / d) % 24
        }
        need += used
    }
    return null
}

/** "6:10 AM" for a fractional clock hour. */
fun hourText(hour: Double): String {
    var h = floor(hour).toInt()
    var m = ((hour - floor(hour)) * 60).roundToInt()
    if (m == 60) { m = 0; h += 1 }
    h %= 24
    val h12 = if (h % 12 == 0) 12 else h % 12
    return String.format(Locale.US, "%d:%02d %s", h12, m, if (h < 12) "AM" else "PM")
}

/** Headline and detail for the Home "Tonight" card. */
fun tonightText(f: TonightForecast?): Pair<String, String> {
    if (f == null) return "Tonight" to "Needs a few days of stored readings to estimate tonight."
    val back = hourText(f.solarBackAt)
    return if (f.runsOutAt == null) {
        "Tonight: the battery lasts until solar returns" to
            "About ${"%.1f".format(Locale.US, f.needKwh)} kWh needed at your typical use; ${"%.1f".format(Locale.US, f.usableKwh - f.needKwh)} kWh to spare. Solar back near $back."
    } else {
        "Tonight: battery reaches reserve about ${hourText(f.runsOutAt)}" to
            "Solar returns near $back. About ${"%.1f".format(Locale.US, f.needKwh)} kWh needed; ${"%.1f".format(Locale.US, f.usableKwh)} kWh is above reserve."
    }
}
