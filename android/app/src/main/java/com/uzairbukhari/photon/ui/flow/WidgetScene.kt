package com.uzairbukhari.photon.ui.flow

import android.content.Context
import android.graphics.Bitmap
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.RoundRect
import androidx.compose.ui.graphics.Canvas
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.asAndroidBitmap
import androidx.compose.ui.graphics.drawscope.CanvasDrawScope
import androidx.compose.ui.graphics.drawscope.clipPath
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.LayoutDirection
import kotlin.math.abs

/**
 * Renders the isometric home scene to ordinary bitmaps for the home-screen widget. A widget cannot
 * run Compose, so the animation is a few pre-drawn frames that the launcher loops.
 */
internal object WidgetScene {
    /** Frames in one loop. Few frames keep memory and launcher work small. */
    const val FRAMES = 4

    /** True when something is flowing, so looping the frames shows real movement. */
    fun isMoving(snapshot: EnergySnapshot): Boolean =
        snapshot.fresh && (snapshot.solarW > 40f || snapshot.homeW > 40f || abs(snapshot.batteryW) > 40f)

    /** [frames] bitmaps of [widthPx] by [heightPx]; one frame when nothing moves. Always the dark palette. */
    fun render(context: Context, snapshot: EnergySnapshot, widthPx: Int, heightPx: Int, frames: Int): List<Bitmap> {
        val d = context.resources.displayMetrics.density
        val density = Density(d, context.resources.configuration.fontScale)
        val palette = scenePalette(light = false)
        val w = widthPx.coerceAtLeast(1)
        val h = heightPx.coerceAtLeast(1)
        val iso = Iso.fit(w.toFloat(), h.toFloat())
        val conduits = FlowNode.entries.map { node -> buildConduit(Routes.getValue(node).map { iso.p(it) }, 10f * d) }
        val art = renderSceneArt(IntSize(w, h), density, iso, palette)
        val sprites = Sprites(density)
        val flows = allocateFlows(snapshot.solarW, snapshot.homeW, snapshot.batteryW)
        val live = snapshot.fresh
        // Same order as FlowNode: solar, grid, battery, home. Old readings must not look live.
        val watts = floatArrayOf(
            if (live) flows.solarUsed else 0f,
            if (live) flows.grid else 0f,
            if (live) snapshot.batteryW else 0f,
            if (live) snapshot.homeW else 0f,
        )
        val batteryMix = if (snapshot.batteryW < 0f) 1f else 0f
        val count = if (frames > 1 && isMoving(snapshot)) frames else 1
        return List(count) { frame ->
            val image = ImageBitmap(w, h)
            CanvasDrawScope().draw(density, LayoutDirection.Ltr, Canvas(image), androidx.compose.ui.geometry.Size(w.toFloat(), h.toFloat())) {
                val round = Path().apply { addRoundRect(RoundRect(0f, 0f, w.toFloat(), h.toFloat(), CornerRadius(22f * d))) }
                clipPath(round) {
                    drawScene(
                        iso, palette, art, conduits, sprites, watts = watts, phases = FloatArray(4), batteryMix = batteryMix,
                        clock = 0f, soc = snapshot.soc ?: 0f, calm = false, selected = null,
                        frames = if (count > 1) count else 1, frame = frame,
                    )
                    if (!live) drawRect(Color(0xFF0F1A2D).copy(alpha = 0.55f))
                }
            }
            image.asAndroidBitmap()
        }
    }
}
