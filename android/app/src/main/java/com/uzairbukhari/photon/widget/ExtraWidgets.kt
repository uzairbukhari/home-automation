package com.uzairbukhari.photon.widget

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.BroadcastReceiver
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.widget.RemoteViews
import com.uzairbukhari.photon.Graph
import com.uzairbukhari.photon.MainActivity
import com.uzairbukhari.photon.PhotonApp
import com.uzairbukhari.photon.R
import com.uzairbukhari.photon.data.AppJson
import com.uzairbukhari.photon.data.Device
import com.uzairbukhari.photon.data.DevicesResponse
import com.uzairbukhari.photon.data.SolarLatest
import com.uzairbukhari.photon.data.asBoolean
import com.uzairbukhari.photon.work.Scheduler
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

class BatteryWidget : AppWidgetProvider() {
    override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
        Scheduler.runOnce(context)
    }
}

class DeviceWidget : AppWidgetProvider() {
    override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
        Scheduler.runOnce(context)
    }
}

/** Taps on the device widget switch the device without opening the app. */
class DeviceToggleReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val graph = (context.applicationContext as PhotonApp).graph
        val pending = goAsync()
        CoroutineScope(Dispatchers.IO).launch {
            try {
                val device = ExtraWidgets.device(graph)
                val main = device?.mainSwitch
                val on = main?.let { device.point(it.code)?.raw.asBoolean() }
                if (device != null && main != null && on != null && device.controllable) {
                    graph.api.post("/api/devices/tuya/${device.id}/command", buildJsonObject { put("code", main.code); put("value", !on) }.toString())
                }
            } catch (_: Exception) {
                // The refresh below shows the real state.
            }
            try { ExtraWidgets.update(context, graph) } catch (_: Exception) { }
            pending.finish()
        }
    }
}

object ExtraWidgets {
    suspend fun device(graph: Graph): Device? {
        val id = graph.prefs.tileDevices.value.firstOrNull() ?: return null
        if (!graph.session.signedIn.value) return null
        return AppJson.decodeFromString<DevicesResponse>(graph.repository.read("/api/devices").body).devices.firstOrNull { it.id == id }
    }

    suspend fun update(context: Context, graph: Graph) {
        val manager = AppWidgetManager.getInstance(context)
        val open = PendingIntent.getActivity(context, 4, Intent(context, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)

        val batteryIds = manager.getAppWidgetIds(ComponentName(context, BatteryWidget::class.java))
        if (batteryIds.isNotEmpty()) {
            val latest = runCatching { AppJson.decodeFromString<SolarLatest>(graph.repository.read("/api/solar/latest?summary=1").body) }.getOrNull()
            val soc = latest?.value("battery_soc")
            val power = latest?.value("battery_power")
            val views = RemoteViews(context.packageName, R.layout.widget_battery)
            views.setTextViewText(R.id.b_soc, soc?.let { "%.0f%%".format(it) } ?: "—")
            views.setProgressBar(R.id.b_bar, 100, soc?.toInt() ?: 0, false)
            views.setTextViewText(R.id.b_state, when {
                power == null -> "No reading"
                power > 20 -> "Charging"
                power < -20 -> "Discharging"
                else -> "Resting"
            })
            views.setTextViewText(R.id.b_status, if (latest == null) "Can't reach the server" else com.uzairbukhari.photon.ui.freshnessLabel(com.uzairbukhari.photon.ui.parseInstant(latest.updatedAt)))
            views.setOnClickPendingIntent(R.id.widget_root, open)
            batteryIds.forEach { manager.updateAppWidget(it, views) }
        }

        val deviceIds = manager.getAppWidgetIds(ComponentName(context, DeviceWidget::class.java))
        if (deviceIds.isNotEmpty()) {
            val device = runCatching { device(graph) }.getOrNull()
            val on = device?.mainSwitch?.let { device.point(it.code)?.raw.asBoolean() }
            val views = RemoteViews(context.packageName, R.layout.widget_device)
            views.setTextViewText(R.id.d_name, device?.title ?: "Photon device")
            views.setTextViewText(R.id.d_state, when {
                device == null -> "—"
                !device.controllable -> "Offline"
                on == null -> "No switch"
                on -> "On"
                else -> "Off"
            })
            views.setTextViewText(R.id.d_hint, if (device == null) "Add a tile in Devices" else "Tap to switch")
            val toggle = PendingIntent.getBroadcast(context, 5, Intent(context, DeviceToggleReceiver::class.java), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
            views.setOnClickPendingIntent(R.id.widget_root, if (device == null) open else toggle)
            deviceIds.forEach { manager.updateAppWidget(it, views) }
        }
    }
}
