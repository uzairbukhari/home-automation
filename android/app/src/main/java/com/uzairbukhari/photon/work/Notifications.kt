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

    fun createChannel(context: Context) {
        val manager = context.getSystemService(NotificationManager::class.java)
        manager.createNotificationChannel(
            NotificationChannel(CHANNEL, "Home alerts", NotificationManager.IMPORTANCE_HIGH).apply {
                description = "Low battery, offline devices and other alerts you turned on"
            },
        )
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
        val notification = NotificationCompat.Builder(context, CHANNEL)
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
