package com.uzairbukhari.photon.work

import android.app.Notification
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import androidx.core.app.NotificationCompat
import com.uzairbukhari.photon.PhotonApp
import com.uzairbukhari.photon.R
import com.uzairbukhari.photon.data.AppJson
import com.uzairbukhari.photon.data.LiveAge
import com.uzairbukhari.photon.data.LiveSettings
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch

/**
 * While this phone is on the home Wi-Fi and "Fast readings at home" is on, points the logger at our bridge whenever it is not already there.
 * It only reads the bridge's latest-reading age: if a reading arrived in the last 100 s the logger is attached and nothing is sent.
 * Away from home nothing is sent, so the logger stays with DessMonitor.
 */
class HomeLinkService : Service() {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private var job: Job? = null

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        Notifications.createChannel(this)
        val notification = notification()
        if (Build.VERSION.SDK_INT >= 34) startForeground(ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE) else startForeground(ID, notification)
        if (job?.isActive != true) job = scope.launch { loop() }
        return START_STICKY
    }

    override fun onDestroy() { scope.cancel(); super.onDestroy() }

    private fun notification(): Notification = NotificationCompat.Builder(this, Notifications.LINK)
        .setSmallIcon(R.drawable.ic_stat_photon)
        .setContentTitle("Fast readings at home")
        .setContentText("Keeping the inverter readings fresh while you are on home Wi-Fi.")
        .setOngoing(true)
        .build()

    private suspend fun loop() {
        val graph = (application as PhotonApp).graph
        while (scope.isActive) {
            try {
                if (!graph.prefs.fastAtHome.value || !graph.session.signedIn.value) { stopSelf(); return }
                val wifi = HomeLink.wifi(this)
                if (wifi != null && wifi.subnet == graph.prefs.homeNet.value) {
                    val settings = AppJson.decodeFromString<LiveSettings>(graph.api.get("/api/live/settings"))
                    if (settings.intervalSec > 0 && settings.bridge.isNotBlank()) {
                        val age = runCatching { AppJson.decodeFromString<LiveAge>(graph.api.get("/api/live")).ageSeconds }.getOrNull()
                        if (age == null || age > ATTACHED_SECONDS) HomeLink.sendRedirect(wifi.broadcast, settings.bridge)
                    }
                }
            } catch (_: Exception) {
                // Offline or server unreachable: try again next round.
            }
            delay(30_000)
        }
    }

    companion object {
        private const val ID = 9003
        private const val ATTACHED_SECONDS = 100

        fun sync(context: Context, enabled: Boolean) {
            val intent = Intent(context, HomeLinkService::class.java)
            if (enabled) {
                try { context.startForegroundService(intent) } catch (_: Exception) { /* not allowed from the background; starts at next app open */ }
            } else context.stopService(intent)
        }
    }
}
