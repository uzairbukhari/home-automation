package com.uzairbukhari.photon.work

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import com.uzairbukhari.photon.PhotonApp
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import java.io.IOException

/** Handles the "Back to battery" button on the ongoing grid notification without opening the app. */
class ModeReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != Notifications.ACTION_MODE) return
        val mode = intent.getStringExtra(Notifications.EXTRA_MODE) ?: return
        val graph = (context.applicationContext as PhotonApp).graph
        val pending = goAsync()
        CoroutineScope(Dispatchers.IO).launch {
            try {
                graph.api.send("POST", "/api/scenarios", buildJsonObject { put("op", "mode"); put("mode", mode) }.toString())
                if (mode != "grid") Notifications.showSource(context, false, null, null)
            } catch (_: IOException) {
                // The notification stays; the next background run shows the real state.
            } finally {
                pending.finish()
            }
        }
    }
}
