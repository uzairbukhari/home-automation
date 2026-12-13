package com.uzairbukhari.photon.ui

import com.uzairbukhari.photon.data.GridDayStats
import com.uzairbukhari.photon.data.GridDraw
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId

private val Karachi: ZoneId = ZoneId.of("Asia/Karachi")

/** Where each cut falls inside its day as (start, end) fractions of 24 hours, for the day-by-day strip. */
fun outageSegments(day: GridDayStats, zone: ZoneId = Karachi): List<Pair<Float, Float>> {
    val date = runCatching { LocalDate.parse(day.date) }.getOrNull() ?: return emptyList()
    val dayStart = date.atStartOfDay(zone).toInstant().toEpochMilli()
    val dayMs = 24 * 3_600_000f
    return day.outages.mapNotNull { cut ->
        val start = runCatching { Instant.parse(cut.start).toEpochMilli() }.getOrNull() ?: return@mapNotNull null
        val end = runCatching { Instant.parse(cut.end).toEpochMilli() }.getOrNull() ?: (start + cut.minutes * 60_000L)
        val from = ((start - dayStart) / dayMs).coerceIn(0f, 1f)
        val to = ((end - dayStart) / dayMs).coerceIn(0f, 1f)
        if (to > from) from to to else null
    }
}

/** "Mon 7 Dec" style label for a yyyy-MM-dd date. */
fun dayLabel(date: String): String = runCatching {
    val d = LocalDate.parse(date)
    val dow = d.dayOfWeek.getDisplayName(java.time.format.TextStyle.SHORT, java.util.Locale.US)
    "$dow ${d.dayOfMonth} ${d.month.getDisplayName(java.time.format.TextStyle.SHORT, java.util.Locale.US)}"
}.getOrDefault(date)

/** Fractions of the day (0..1) for a list of stretches. */
fun stretchSegments(day: GridDayStats, stretches: List<GridDraw>, zone: ZoneId = Karachi): List<Pair<Float, Float>> {
    val date = runCatching { LocalDate.parse(day.date) }.getOrNull() ?: return emptyList()
    val dayStart = date.atStartOfDay(zone).toInstant().toEpochMilli()
    val dayMs = 24 * 3_600_000f
    return stretches.mapNotNull { s ->
        val start = runCatching { Instant.parse(s.start).toEpochMilli() }.getOrNull() ?: return@mapNotNull null
        val end = runCatching { Instant.parse(s.end).toEpochMilli() }.getOrNull() ?: (start + s.minutes * 60_000L)
        val from = ((start - dayStart) / dayMs).coerceIn(0f, 1f)
        val to = ((end - dayStart) / dayMs).coerceIn(0f, 1f)
        if (to > from) from to to else null
    }
}

fun drawSegments(day: GridDayStats, zone: ZoneId = Karachi) = stretchSegments(day, day.draws, zone)
fun isolatedSegments(day: GridDayStats, zone: ZoneId = Karachi) = stretchSegments(day, day.isolated, zone)
fun gapSegments(day: GridDayStats, zone: ZoneId = Karachi) = stretchSegments(day, day.gaps, zone)
