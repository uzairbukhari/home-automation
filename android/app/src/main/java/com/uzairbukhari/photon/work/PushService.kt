package com.uzairbukhari.photon.work

import com.google.firebase.FirebaseApp
import com.google.firebase.messaging.FirebaseMessaging
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage
import com.uzairbukhari.photon.Graph
import com.uzairbukhari.photon.PhotonApp
import com.uzairbukhari.photon.data.AlertItem
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

/** Receives pushed alerts. Does nothing until google-services.json is added to the build. */
class PushService : FirebaseMessagingService() {
    override fun onMessageReceived(message: RemoteMessage) {
        val data = message.data
        val id = data["id"]?.toLongOrNull() ?: System.currentTimeMillis()
        Notifications.show(applicationContext, AlertItem(id, data["title"] ?: "Photon", data["body"] ?: "", data["url"] ?: ""))
    }

    override fun onNewToken(token: String) {
        val graph = (applicationContext as PhotonApp).graph
        PushRegistration.send(graph, token)
    }
}

object PushRegistration {
    /** Fetches this phone's token and tells the server. Quietly does nothing when Firebase is not set up. */
    fun register(context: android.content.Context, graph: Graph) {
        if (FirebaseApp.getApps(context).isEmpty()) return
        FirebaseMessaging.getInstance().token.addOnSuccessListener { send(graph, it) }
    }

    fun send(graph: Graph, token: String) {
        if (!graph.session.signedIn.value) return
        CoroutineScope(Dispatchers.IO).launch {
            runCatching { graph.api.post("/api/mobile/push-token", buildJsonObject { put("token", token) }.toString()) }
        }
    }
}
