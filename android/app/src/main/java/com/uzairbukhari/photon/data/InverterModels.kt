package com.uzairbukhari.photon.data

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

/** GET /api/inverter/settings: what the inverter offers, in plain English, plus the recent change log. */
@Serializable
data class InverterOption(val key: String, val label: String, val note: String? = null, val allowed: Boolean = true)

@Serializable
data class InverterSetting(
    val id: String,
    val label: String,
    val group: String = "power",
    val level: String = "view",
    val help: String = "",
    val warning: String = "",
    val tech: String = "",
    val display: String = "",
    val key: String? = null,
    val options: List<InverterOption> = emptyList(),
    val editable: Boolean = false,
    val reason: String? = null,
)

@Serializable
data class InverterChange(
    val id: Long = 0,
    val at: String = "",
    val label: String = "",
    @SerialName("from_text") val fromText: String? = null,
    @SerialName("to_text") val toText: String = "",
    val source: String = "",
    val status: String = "",
)

@Serializable
data class GridMode(val active: Boolean = false, val until: String? = null)

@Serializable
data class InverterData(
    val readAt: String = "",
    val writesEnabled: Boolean = false,
    val chargeLimitSet: Boolean = false,
    val settings: List<InverterSetting> = emptyList(),
    val changes: List<InverterChange> = emptyList(),
    val gridMode: GridMode = GridMode(),
)

/** The answer to a change: confirmed, unconfirmed (sent, not yet seen) or failed. */
@Serializable
data class InverterChangeResult(val status: String = "", val detail: String? = null)
