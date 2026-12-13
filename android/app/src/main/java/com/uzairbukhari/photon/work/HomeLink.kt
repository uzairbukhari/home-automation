package com.uzairbukhari.photon.work

import android.content.Context
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import java.net.DatagramPacket
import java.net.DatagramSocket
import java.net.Inet4Address
import java.net.InetAddress

/** The phone's home Wi-Fi, and the one-line message that points the Eybond logger at our bridge (same as the PowerShell test). */
object HomeLink {
    data class Wifi(val subnet: String, val broadcast: String)

    /** The phone's current Wi-Fi IPv4 network, or null when it is not on Wi-Fi. */
    fun wifi(context: Context): Wifi? {
        val manager = context.getSystemService(ConnectivityManager::class.java) ?: return null
        val network = manager.activeNetwork ?: return null
        val caps = manager.getNetworkCapabilities(network) ?: return null
        if (!caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)) return null
        val link = manager.getLinkProperties(network)?.linkAddresses?.firstOrNull { it.address is Inet4Address } ?: return null
        val prefix = link.prefixLength.coerceIn(8, 30)
        val ip = link.address.address.fold(0) { acc, b -> (acc shl 8) or (b.toInt() and 0xff) }
        val mask = (-1) shl (32 - prefix)
        fun dotted(v: Int) = listOf(24, 16, 8, 0).joinToString(".") { ((v ushr it) and 0xff).toString() }
        return Wifi("${dotted(ip and mask)}/$prefix", dotted(ip or mask.inv()))
    }

    /** Sends "set>server=host:port;" to the logger's configuration port. Blocking: call from a background thread. */
    fun sendRedirect(broadcast: String, bridge: String) {
        val bytes = "set>server=$bridge;\r\n".toByteArray(Charsets.US_ASCII)
        DatagramSocket().use { socket ->
            socket.broadcast = true
            socket.send(DatagramPacket(bytes, bytes.size, InetAddress.getByName(broadcast), 58899))
        }
    }
}
