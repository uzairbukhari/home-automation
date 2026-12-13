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

    private companion object {
        const val THEME = "theme"
        const val DYNAMIC = "dynamic_colour"
        const val BIOMETRIC = "biometric"
        const val TILE = "tile_device"
        const val TILES = "tile_devices"
        const val MAX_TILES = 3
        const val LAST_ALERT = "last_alert_id"
    }
}
