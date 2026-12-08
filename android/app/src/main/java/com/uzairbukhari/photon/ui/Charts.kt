package com.uzairbukhari.photon.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.input.pointer.positionChange
import androidx.compose.ui.text.font.FontWeight
import kotlin.math.abs
import kotlin.math.roundToInt
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.background
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import kotlin.math.ceil
import kotlin.math.log10
import kotlin.math.pow

data class ChartSeries(val name: String, val color: Color, val values: List<Double?>)

/** Rounds a maximum up to a tidy axis end: 1, 2, 2.5 or 5 times a power of ten. */
fun niceMax(value: Double): Double {
    if (value <= 0.0) return 1.0
    val power = 10.0.pow(ceil(log10(value)) - 1)
    return listOf(1.0, 2.0, 2.5, 5.0, 10.0).map { it * power }.first { it >= value }
}

@Composable
private fun Legend(series: List<ChartSeries>) {
    Row(horizontalArrangement = Arrangement.spacedBy(14.dp), verticalAlignment = Alignment.CenterVertically) {
        series.forEach {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                Column(Modifier.size(10.dp).background(it.color, CircleShape)) {}
                Text(it.name, style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }
    }
}

/** Line chart with gaps for missing values; [yMax] null picks a tidy maximum from the data. */
@Composable
fun LineChart(
    series: List<ChartSeries>,
    startLabel: String,
    endLabel: String,
    unit: String,
    modifier: Modifier = Modifier,
    height: Dp = 200.dp,
    yMax: Double? = null,
    /** One label per point (for example the time); with it the chart can be touched to read values. */
    pointLabels: List<String> = emptyList(),
    valueDigits: Int = 2,
) {
    var selected by remember(series) { mutableStateOf<Int?>(null) }
    val count = series.maxOfOrNull { it.values.size } ?: 0
    val grid = MaterialTheme.colorScheme.outline.copy(alpha = 0.35f)
    val textColor = MaterialTheme.colorScheme.onSurfaceVariant
    val top = yMax ?: niceMax(series.flatMap { it.values }.filterNotNull().maxOrNull() ?: 0.0)
    val marker = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.6f)
    Column(modifier, verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Readout(series, selected, pointLabels, unit, valueDigits)
        Row {
            Column(Modifier.height(height), verticalArrangement = Arrangement.SpaceBetween) {
                listOf(top, top / 2, 0.0).forEach { Text(axisLabel(it), style = MaterialTheme.typography.labelSmall, color = textColor) }
            }
            Canvas(
                Modifier.fillMaxWidth().height(height).padding(start = 8.dp).touchSelect(count) { selected = it },
            ) {
                for (i in 0..2) {
                    val y = size.height * i / 2f
                    drawLine(grid, Offset(0f, y), Offset(size.width, y), strokeWidth = 1.dp.toPx())
                }
                selected?.let { index ->
                    if (count > 1) {
                        val x = size.width * index / (count - 1)
                        drawLine(marker, Offset(x, 0f), Offset(x, size.height), strokeWidth = 1.dp.toPx())
                        series.forEach { s ->
                            val value = s.values.getOrNull(index) ?: return@forEach
                            val y = size.height * (1 - (value / top).toFloat().coerceIn(0f, 1f))
                            drawCircle(s.color, 4.dp.toPx(), Offset(x, y))
                        }
                    }
                }
                series.forEach { s ->
                    if (s.values.size < 2) return@forEach
                    val path = Path()
                    var open = false
                    s.values.forEachIndexed { index, value ->
                        if (value == null) { open = false; return@forEachIndexed }
                        val x = size.width * index / (s.values.size - 1)
                        val y = size.height * (1 - (value / top).toFloat().coerceIn(0f, 1f))
                        if (open) path.lineTo(x, y) else { path.moveTo(x, y); open = true }
                    }
                    drawPath(path, s.color, style = Stroke(width = 2.dp.toPx()))
                }
            }
        }
        Row(Modifier.fillMaxWidth().padding(start = 36.dp), horizontalArrangement = Arrangement.SpaceBetween) {
            Text(startLabel, style = MaterialTheme.typography.labelSmall, color = textColor)
            Text(unit, style = MaterialTheme.typography.labelSmall, color = textColor)
            Text(endLabel, style = MaterialTheme.typography.labelSmall, color = textColor)
        }
    }
}

/** Grouped bars: one group per label, one bar per series. */
@Composable
fun BarChart(
    labels: List<String>,
    series: List<ChartSeries>,
    unit: String,
    modifier: Modifier = Modifier,
    height: Dp = 180.dp,
    valueDigits: Int = 1,
) {
    var selected by remember(labels, series) { mutableStateOf<Int?>(null) }
    val grid = MaterialTheme.colorScheme.outline.copy(alpha = 0.35f)
    val textColor = MaterialTheme.colorScheme.onSurfaceVariant
    val top = niceMax(series.flatMap { it.values }.filterNotNull().maxOrNull() ?: 0.0)
    val highlight = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.10f)
    Column(modifier, verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Readout(series, selected, labels, unit, valueDigits)
        Row {
            Column(Modifier.height(height), verticalArrangement = Arrangement.SpaceBetween) {
                listOf(top, top / 2, 0.0).forEach { Text(axisLabel(it), style = MaterialTheme.typography.labelSmall, color = textColor) }
            }
            Canvas(
                Modifier.fillMaxWidth().height(height).padding(start = 8.dp).touchSelect(labels.size, bars = true) { selected = it },
            ) {
                for (i in 0..2) {
                    val y = size.height * i / 2f
                    drawLine(grid, Offset(0f, y), Offset(size.width, y), strokeWidth = 1.dp.toPx())
                }
                if (labels.isEmpty()) return@Canvas
                val groupWidth = size.width / labels.size
                selected?.let { drawRect(highlight, Offset(it * groupWidth, 0f), Size(groupWidth, size.height)) }
                val barWidth = (groupWidth * 0.8f / series.size.coerceAtLeast(1))
                labels.indices.forEach { g ->
                    series.forEachIndexed { s, item ->
                        val value = item.values.getOrNull(g) ?: return@forEachIndexed
                        val h = size.height * (value / top).toFloat().coerceIn(0f, 1f)
                        drawRoundRect(
                            item.color,
                            Offset(g * groupWidth + groupWidth * 0.1f + s * barWidth, size.height - h),
                            Size((barWidth - 2.dp.toPx()).coerceAtLeast(1f), h),
                            CornerRadius(3.dp.toPx()),
                        )
                    }
                }
            }
        }
        Row(Modifier.fillMaxWidth().padding(start = 36.dp), horizontalArrangement = Arrangement.SpaceBetween) {
            val every = ((labels.size + 5) / 6).coerceAtLeast(1)
            labels.forEachIndexed { index, label ->
                Text(if (index % every == 0) label else "", style = MaterialTheme.typography.labelSmall, color = textColor, maxLines = 1)
            }
        }
        Text(unit, style = MaterialTheme.typography.labelSmall, color = textColor)
    }
}

private fun axisLabel(value: Double): String = if (value >= 10 || value == 0.0) "%.0f".format(value) else "%.1f".format(value)


/**
 * Touch or drag across a chart to pick the point under the finger. The pick stays after the finger lifts,
 * so the numbers can be read; touching again moves it. Mostly-vertical drags are left to the page scroll.
 */
private fun Modifier.touchSelect(count: Int, bars: Boolean = false, onSelect: (Int?) -> Unit): Modifier =
    pointerInput(count, bars) {
        if (count == 0) return@pointerInput
        fun indexAt(x: Float): Int {
            val width = size.width.toFloat().coerceAtLeast(1f)
            val fraction = (x / width).coerceIn(0f, 1f)
            return if (bars) (fraction * count).toInt().coerceIn(0, count - 1) else (fraction * (count - 1)).roundToInt()
        }
        awaitEachGesture {
            val down = awaitFirstDown()
            onSelect(indexAt(down.position.x))
            do {
                val event = awaitPointerEvent()
                val change = event.changes.firstOrNull() ?: break
                val delta = change.positionChange()
                if (abs(delta.x) > abs(delta.y)) { onSelect(indexAt(change.position.x)); change.consume() }
            } while (event.changes.any { it.pressed })
        }
    }

/** Legend while nothing is picked; the picked point's label and one value per series once something is. */
@Composable
private fun Readout(series: List<ChartSeries>, selected: Int?, labels: List<String>, unit: String, digits: Int) {
    if (selected == null) {
        Legend(series)
        return
    }
    Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
        labels.getOrNull(selected)?.let { Text(it, style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.SemiBold, color = MaterialTheme.colorScheme.onSurface) }
        Row(horizontalArrangement = Arrangement.spacedBy(14.dp), verticalAlignment = Alignment.CenterVertically) {
            series.forEach {
                val value = it.values.getOrNull(selected)
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    Column(Modifier.size(10.dp).background(it.color, CircleShape)) {}
                    Text(
                        it.name + " " + (value?.let { v -> "%.${digits}f".format(java.util.Locale.US, v) + " " + unit } ?: "no reading"),
                        style = MaterialTheme.typography.labelMedium,
                        color = MaterialTheme.colorScheme.onSurface,
                    )
                }
            }
        }
    }
}
