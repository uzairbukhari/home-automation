package com.uzairbukhari.photon.data

import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

/** Phone-only preferences (nothing here is sent to the server). */
class AppPrefs(private val store: SecureStore) {
    private val _theme = MutableStateFlow(store.getPlain(THEME) ?: "system")
    val theme: StateFlow<String> = _theme.asStateFlow()

    fun setTheme(mode: String) {
        store.putPlain(THEME, mode)
        _theme.value = mode
    }

    private val _dynamic = MutableStateFlow(store.getPlain(DYNAMIC) == "1")
    val dynamicColour: StateFlow<Boolean> = _dynamic.asStateFlow()

    /** Use the wallpaper colours (Android 12 and later) for the app chrome. Energy colours stay fixed. */
    fun setDynamicColour(on: Boolean) {
        store.putPlain(DYNAMIC, if (on) "1" else "0")
        _dynamic.value = on
    }

    private val _biometric = MutableStateFlow(store.getPlain(BIOMETRIC) == "1")
    val biometric: StateFlow<Boolean> = _biometric.asStateFlow()

    fun setBiometric(on: Boolean) {
        store.putPlain(BIOMETRIC, if (on) "1" else "0")
        _biometric.value = on
    }

    private val _tileDevices = MutableStateFlow(
        (store.getPlain(TILES) ?: store.getPlain(TILE) ?: "").split(",").filter { it.isNotBlank() }.take(MAX_TILES),
    )
    val tileDevices: StateFlow<List<String>> = _tileDevices.asStateFlow()

    /** Devices behind the Quick Settings tiles, in tile order (up to three). Adding a fourth replaces the oldest. */
    fun addTileDevice(id: String) {
        val next = (_tileDevices.value.filter { it != id } + id).takeLast(MAX_TILES)
        store.putPlain(TILES, next.joinToString(","))
        _tileDevices.value = next
    }

    var lastAlertId: Long?
        get() = store.getPlain(LAST_ALERT)?.toLongOrNull()
        set(value) { if (value == null) store.remove(LAST_ALERT) else store.putPlain(LAST_ALERT, value.toString()) }

    private val _fastAtHome = MutableStateFlow(store.getPlain(FAST_AT_HOME) == "1")
    val fastAtHome: StateFlow<Boolean> = _fastAtHome.asStateFlow()

    /** This phone sends the logger redirect while it is on the home Wi-Fi. */
    fun setFastAtHome(on: Boolean) {
        store.putPlain(FAST_AT_HOME, if (on) "1" else "0")
        _fastAtHome.value = on
    }

    private val _homeNet = MutableStateFlow(store.getPlain(HOME_NET))
    val homeNet: StateFlow<String?> = _homeNet.asStateFlow()

    /** The home Wi-Fi subnet, like 192.168.1.0/24, saved while the phone is on it. */
    fun setHomeNet(net: String?) {
        if (net == null) store.remove(HOME_NET) else store.putPlain(HOME_NET, net)
        _homeNet.value = net
    }

    private companion object {
        const val FAST_AT_HOME = "fast_at_home"
        const val HOME_NET = "home_net"
        const val THEME = "theme"
        const val DYNAMIC = "dynamic_colour"
        const val BIOMETRIC = "biometric"
        const val TILE = "tile_device"
        const val TILES = "tile_devices"
        const val MAX_TILES = 3
        const val LAST_ALERT = "last_alert_id"
    }
}
