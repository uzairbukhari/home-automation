package com.uzairbukhari.photon.widget

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.os.Bundle
import android.os.PowerManager
import android.widget.RemoteViews
import com.uzairbukhari.photon.MainActivity
import com.uzairbukhari.photon.PhotonApp
import com.uzairbukhari.photon.R
import com.uzairbukhari.photon.data.SolarLatest
import com.uzairbukhari.photon.ui.clockTime
import com.uzairbukhari.photon.ui.flow.EnergySnapshot
import com.uzairbukhari.photon.ui.flow.WidgetScene
import com.uzairbukhari.photon.ui.flow.allocateFlows
import com.uzairbukhari.photon.ui.freshnessLabel
import com.uzairbukhari.photon.ui.kilowatts
import com.uzairbukhari.photon.ui.parseInstant
import com.uzairbukhari.photon.work.Scheduler
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlin.math.roundToInt

/**
 * The home energy scene on the home screen. The launcher cannot run the live animation, so the
 * widget shows a short loop of pre-drawn frames of the same scene. It never calls the server itself:
 * the 15-minute background job saves each reading here and this widget redraws from that copy.
 */
class EnergySceneWidget : AppWidgetProvider() {
    override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
        redraw(context, ids)
        Scheduler.runOnce(context)
    }

    override fun onAppWidgetOptionsChanged(context: Context, manager: AppWidgetManager, id: Int, newOptions: Bundle) {
        redraw(context, intArrayOf(id))
    }

    private fun redraw(context: Context, ids: IntArray) {
        val pending = goAsync()
        CoroutineScope(Dispatchers.Default).launch {
            try { SceneWidget.draw(context, AppWidgetManager.getInstance(context), ids) } finally { pending.finish() }
        }
    }
}

object SceneWidget {
    private const val PREFS = "scene_widget"
    /** The background job runs every 15 minutes and readings arrive every 5, so a bit past that is still current. */
    private const val FRESH_MS = 35 * 60_000L
    private const val BAR_DP = 38
    private const val MAX_PIXELS = 230_000

    private val Warning = Color.parseColor("#F59E0B")
    private val Muted = Color.parseColor("#9FB0C8")

    /** Keeps the last reading so the widget can redraw (resize, aging) without any network call. */
    fun save(context: Context, latest: SolarLatest, fromCache: Boolean) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().apply {
            putBoolean("has", true)
            putFloat("solar", (latest.value("solar_power") ?: 0.0).toFloat())
            putFloat("home", (latest.value("home_power") ?: 0.0).toFloat())
            putFloat("battery", (latest.batteryWatts() ?: 0.0).toFloat())
            latest.value("grid_power")?.let { putFloat("grid", it.toFloat()) } ?: remove("grid")
            latest.value("battery_soc")?.let { putFloat("soc", it.toFloat()) } ?: remove("soc")
            putLong("observed", parseInstant(latest.updatedAt) ?: 0L)
            putBoolean("serverStale", latest.stale)
            putBoolean("fromCache", fromCache)
        }.apply()
    }

    suspend fun draw(context: Context, manager: AppWidgetManager, ids: IntArray) {
        if (ids.isEmpty()) return
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val has = prefs.getBoolean("has", false)
        val observed = prefs.getLong("observed", 0L).takeIf { it > 0L }
        val now = System.currentTimeMillis()
        val fresh = has && !prefs.getBoolean("serverStale", false) && !prefs.getBoolean("fromCache", false) &&
            observed != null && now - observed in -5_000L..FRESH_MS
        val snapshot = EnergySnapshot(
            solarW = prefs.getFloat("solar", 0f),
            homeW = prefs.getFloat("home", 0f),
            gridW = if (prefs.contains("grid")) prefs.getFloat("grid", 0f) else null,
            batteryW = prefs.getFloat("battery", 0f),
            soc = if (prefs.contains("soc")) prefs.getFloat("soc", 0f) else null,
            fresh = fresh,
        )
        val offline = prefs.getBoolean("fromCache", false)
        val status = when {
            !has || observed == null -> "No readings yet"
            fresh -> freshnessLabel(observed, now)
            offline -> "Offline · last reading ${clockTime(observed)}"
            else -> "${freshnessLabel(observed, now)} · old"
        }
        val animate = !(context.getSystemService(Context.POWER_SERVICE) as PowerManager).isPowerSaveMode
        val flows = allocateFlows(snapshot.solarW, snapshot.homeW, snapshot.batteryW)
        val density = context.resources.displayMetrics.density
        val open = PendingIntent.getActivity(
            context, 6, Intent(context, MainActivity::class.java),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )

        ids.forEach { id ->
            val options = manager.getAppWidgetOptions(id)
            val widthDp = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 220).coerceAtLeast(110)
            val heightDp = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 220).coerceAtLeast(110)
            var w = widthDp * density
            var h = (heightDp - BAR_DP).coerceAtLeast(60) * density
            val shrink = minOf(1f, 480f / maxOf(w, h), kotlin.math.sqrt(MAX_PIXELS / (w * h)))
            w *= shrink
            h *= shrink
            val frames = withContext(Dispatchers.Default) {
                WidgetScene.render(context, snapshot, w.roundToInt(), h.roundToInt(), if (animate) WidgetScene.FRAMES else 1)
            }
            val views = RemoteViews(context.packageName, R.layout.widget_scene)
            views.removeAllViews(R.id.s_flipper)
            frames.forEach { bitmap ->
                val frame = RemoteViews(context.packageName, R.layout.widget_scene_frame)
                frame.setImageViewBitmap(R.id.s_frame, bitmap)
                views.addView(R.id.s_flipper, frame)
            }
            views.setTextViewText(R.id.s_status, status)
            views.setTextColor(R.id.s_status, if (fresh) Muted else Warning)
            views.setTextViewText(R.id.s_solar, if (has) kilowatts(snapshot.solarW.toDouble()) else "—")
            views.setTextViewText(R.id.s_home, if (has) kilowatts(snapshot.homeW.toDouble()) else "—")
            views.setTextViewText(R.id.s_grid, if (has) kilowatts((snapshot.gridW ?: flows.grid).toDouble()) else "—")
            views.setTextViewText(R.id.s_soc, snapshot.soc?.let { "%.0f%%".format(it) } ?: "—")
            views.setContentDescription(
                R.id.s_flipper,
                if (has) "Home energy: solar ${kilowatts(snapshot.solarW.toDouble())} kilowatts, home ${kilowatts(snapshot.homeW.toDouble())} kilowatts, battery ${snapshot.soc?.roundToInt() ?: "unknown"} percent. $status."
                else "Home energy: no readings yet",
            )
            views.setOnClickPendingIntent(R.id.widget_root, open)
            manager.updateAppWidget(id, views)
        }
    }

    fun ids(context: Context): IntArray =
        AppWidgetManager.getInstance(context).getAppWidgetIds(ComponentName(context, EnergySceneWidget::class.java))
}
