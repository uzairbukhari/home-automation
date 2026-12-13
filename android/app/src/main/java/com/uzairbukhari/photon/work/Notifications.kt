package com.uzairbukhari.photon.work

import android.Manifest
import android.annotation.SuppressLint
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import com.uzairbukhari.photon.MainActivity
import com.uzairbukhari.photon.R
import com.uzairbukhari.photon.data.AlertItem

object Notifications {
    const val CHANNEL = "alerts"

    const val POWER = "power"
    const val BATTERY = "battery"
    const val DEVICES = "devices"
    const val SOURCE = "source"
    const val UPDATES = "updates"
    const val LINK = "homelink"
    const val ACTION_MODE = "com.uzairbukhari.photon.SET_MODE"
    const val EXTRA_MODE = "mode"
    private const val SOURCE_ID = 9002

    fun createChannel(context: Context) {
        val manager = context.getSystemService(NotificationManager::class.java)
        fun channel(id: String, name: String, importance: Int, text: String) =
            manager.createNotificationChannel(NotificationChannel(id, name, importance).apply { description = text })
        channel(CHANNEL, "Home alerts", NotificationManager.IMPORTANCE_HIGH, "Other alerts you turned on")
        channel(POWER, "Power cuts", NotificationManager.IMPORTANCE_HIGH, "When the grid goes off or comes back")
        channel(BATTERY, "Battery", NotificationManager.IMPORTANCE_HIGH, "Low battery and reserve warnings")
        channel(DEVICES, "Devices", NotificationManager.IMPORTANCE_DEFAULT, "Devices that go offline or come back")
        channel(SOURCE, "Power source", NotificationManager.IMPORTANCE_LOW, "Stays visible while the home runs on the grid")
        channel(LINK, "Fast readings at home", NotificationManager.IMPORTANCE_LOW, "Shown while this phone keeps inverter readings fresh at home")
        channel(UPDATES, "App updates", NotificationManager.IMPORTANCE_LOW, "A new version of Photon is ready")
    }

    /** Picks the channel for an alert from its wording, so each kind can be muted on its own. */
    fun channelFor(alert: AlertItem): String {
        val text = (alert.title + " " + alert.body).lowercase()
        return when {
            "power cut" in text || "grid" in text -> POWER
            "battery" in text || "reserve" in text -> BATTERY
            "offline" in text || "device" in text -> DEVICES
            else -> CHANNEL
        }
    }

    /** Ongoing notice while the home runs on the grid; cleared when it is back on the battery. */
    @SuppressLint("MissingPermission")
    fun showSource(context: Context, onGrid: Boolean, since: String?, by: String?) {
        val manager = NotificationManagerCompat.from(context)
        if (!onGrid) { manager.cancel(SOURCE_ID); return }
        if (!canPost(context)) return
        val open = PendingIntent.getActivity(
            context, 2, Intent(context, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
        val back = PendingIntent.getBroadcast(
            context, 3, Intent(context, ModeReceiver::class.java).setAction(ACTION_MODE).putExtra(EXTRA_MODE, "battery"),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
        val sinceText = com.uzairbukhari.photon.ui.parseInstant(since)?.let { "since " + com.uzairbukhari.photon.ui.clockTime(it) }
        val detail = listOfNotNull(by, sinceText).joinToString(" · ")
        val notification = NotificationCompat.Builder(context, SOURCE)
            .setSmallIcon(R.drawable.ic_stat_photon)
            .setContentTitle("Running on the grid")
            .setContentText(detail.ifBlank { "The battery is resting." })
            .setContentIntent(open)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .addAction(0, "Back to battery", back)
            .build()
        manager.notify(SOURCE_ID, notification)
    }

    fun canPost(context: Context): Boolean =
        ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED

    @SuppressLint("MissingPermission") // canPost() checks POST_NOTIFICATIONS first
    fun show(context: Context, alert: AlertItem) {
        if (!canPost(context)) return
        val open = PendingIntent.getActivity(
            context, 0, Intent(context, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
        val notification = NotificationCompat.Builder(context, channelFor(alert))
            .setSmallIcon(R.drawable.ic_stat_photon)
            .setContentTitle(alert.title.ifBlank { "Photon" })
            .setContentText(alert.body)
            .setStyle(NotificationCompat.BigTextStyle().bigText(alert.body))
            .setContentIntent(open)
            .setAutoCancel(true)
            .build()
        NotificationManagerCompat.from(context).notify(alert.id.toInt(), notification)
    }

    /** Shown when the server no longer accepts the saved sign-in, so widgets and alerts do not just stop silently. */
    @SuppressLint("MissingPermission")
    fun showSignedOut(context: Context) {
        if (!canPost(context)) return
        val open = PendingIntent.getActivity(
            context, 1, Intent(context, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
        val notification = NotificationCompat.Builder(context, CHANNEL)
            .setSmallIcon(R.drawable.ic_stat_photon)
            .setContentTitle("Photon signed you out")
            .setContentText("Open the app and sign in again to bring back alerts and the widget.")
            .setContentIntent(open)
            .setAutoCancel(true)
            .build()
        NotificationManagerCompat.from(context).notify(SIGNED_OUT_ID, notification)
    }

    private const val SIGNED_OUT_ID = 9001
}
