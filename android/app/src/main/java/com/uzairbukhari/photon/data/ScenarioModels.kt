package com.uzairbukhari.photon.data

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

/** GET /api/scenarios: "When X, do Y, then Z" rules plus the current power source. */
@Serializable
data class ScenarioWhen(
    val kind: String = "heavy_load",
    val loadW: Int? = null,
    val solarBelowW: Int? = null,
    val soc: Int? = null,
    val resumeSoc: Int? = null,
    val start: String? = null,
    val end: String? = null,
    val days: List<Int>? = null,
    val socBelow: Int? = null,
    val from: String? = null,
    val to: String? = null,
    val surplusW: Int? = null,
    val socAbove: Int? = null,
)

@Serializable
data class ScenarioPlug(val deviceId: String, val code: String)

@Serializable
data class ScenarioDo(val kind: String = "grid", val plugs: List<ScenarioPlug>? = null)

@Serializable
data class ScenarioThen(val kind: String = "clear", val holdMinutes: Int? = null, val minutes: Int? = null)

@Serializable
data class ScenarioState(val active: Boolean = false, val away: Boolean = false, val reason: String? = null)

@Serializable
data class Scenario(
    val id: String,
    val name: String = "",
    val enabled: Boolean = true,
    @SerialName("when") val whenRule: ScenarioWhen = ScenarioWhen(),
    @SerialName("do") val doRule: ScenarioDo = ScenarioDo(),
    @SerialName("then") val thenRule: ScenarioThen = ScenarioThen(),
    val notify: Boolean = true,
    val preset: String? = null,
    val state: ScenarioState = ScenarioState(),
    val status: String = "watching",
)

@Serializable
data class ScenarioSnapshot(
    val writesEnabled: Boolean = false,
    val manual: String = "auto",
    val mode: String? = null,
    val modeAt: String? = null,
    val gridSince: String? = null,
    val gridBy: String? = null,
    val scenarios: List<Scenario> = emptyList(),
    val activeCount: Int = 0,
)

@Serializable
data class FeedItem(
    val id: String,
    val at: String = "",
    val severity: String = "info",
    val title: String = "",
    val detail: String = "",
)

@Serializable
data class FeedPage(val items: List<FeedItem> = emptyList(), val nextBefore: String? = null, val attention: Int = 0)

private fun putIfSet(b: kotlinx.serialization.json.JsonObjectBuilder, key: String, v: Int?) { if (v != null) b.put(key, v) }

/** The request body for saving a scenario. Written by hand so unset fields are left out instead of sent as null. */
fun Scenario.toJson(): JsonObject = buildJsonObject {
    put("id", id); put("name", name); put("enabled", enabled); put("notify", notify)
    if (preset != null) put("preset", preset)
    put("when", buildJsonObject {
        put("kind", whenRule.kind)
        putIfSet(this, "loadW", whenRule.loadW); putIfSet(this, "solarBelowW", whenRule.solarBelowW)
        putIfSet(this, "soc", whenRule.soc); putIfSet(this, "resumeSoc", whenRule.resumeSoc)
        whenRule.start?.let { put("start", it) }; whenRule.end?.let { put("end", it) }
        whenRule.days?.let { d -> put("days", buildJsonArray { d.forEach { add(JsonPrimitive(it)) } }) }
        putIfSet(this, "socBelow", whenRule.socBelow)
        whenRule.from?.let { put("from", it) }; whenRule.to?.let { put("to", it) }
    })
    put("do", buildJsonObject {
        put("kind", doRule.kind)
        doRule.plugs?.let { list -> put("plugs", buildJsonArray { list.forEach { add(buildJsonObject { put("deviceId", it.deviceId); put("code", it.code) }) } }) }
    })
    put("then", buildJsonObject {
        put("kind", thenRule.kind)
        putIfSet(this, "holdMinutes", thenRule.holdMinutes); putIfSet(this, "minutes", thenRule.minutes)
    })
}

// ---------- wording, mirrors lib/scenario-presentation.ts ----------
data class WhenTile(val kind: String, val label: String)
data class DoTile(val id: String, val kind: String, val label: String)
data class ThenTile(val kind: String, val label: String)

val WHEN_TILES = listOf(
    WhenTile("heavy_load", "Big load, no sun"), WhenTile("battery_low", "Battery low"), WhenTile("grid_fail", "Grid fails"),
    WhenTile("time", "Time of day"), WhenTile("cloudy", "Cloudy day"), WhenTile("surplus", "Spare solar"), WhenTile("away", "I leave home"),
)
val DO_TILES = listOf(
    DoTile("grid", "grid", "Run on grid"), DoTile("battery", "battery", "Battery first"), DoTile("plugs_off", "plugs_off", "Plugs off"),
    DoTile("charge", "grid", "Charge battery"), DoTile("plugs_on", "plugs_on", "Plugs on"), DoTile("notify", "notify", "Just tell me"),
)
val THEN_TILES = listOf(ThenTile("clear", "Undo when it clears"), ThenTile("after", "Undo after a time"), ThenTile("leave", "Leave it"))

fun defaultWhen(kind: String): ScenarioWhen = when (kind) {
    "heavy_load" -> ScenarioWhen(kind, loadW = 1500, solarBelowW = 300)
    "battery_low" -> ScenarioWhen(kind, soc = 40, resumeSoc = 60)
    "time" -> ScenarioWhen(kind, start = "01:00", end = "05:00", days = listOf(0, 1, 2, 3, 4, 5, 6))
    "cloudy" -> ScenarioWhen(kind, solarBelowW = 500, socBelow = 50, from = "11:00", to = "15:00")
    "surplus" -> ScenarioWhen(kind, surplusW = 1500, socAbove = 90, from = "10:00", to = "16:00")
    else -> ScenarioWhen(kind)
}
fun defaultThen(kind: String): ScenarioThen = when (kind) {
    "clear" -> ScenarioThen(kind, holdMinutes = 10)
    "after" -> ScenarioThen(kind, minutes = 60)
    else -> ScenarioThen(kind)
}
fun blankScenario(id: String) = Scenario(id = id)

private fun kw(w: Int?): String { val v = ((w ?: 0) / 100) / 10.0; return (if (v % 1.0 == 0.0) v.toInt().toString() else v.toString()) + " kW" }
private fun clock(t: String?): String {
    val value = t ?: return ""
    val h = value.take(2).toIntOrNull() ?: 0
    val m = value.drop(3)
    return "${if (h % 12 == 0) 12 else h % 12}${if (m == "00") "" else ":$m"} ${if (h < 12) "AM" else "PM"}"
}
private val DAY_NAMES = listOf("Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat")

fun whenText(w: ScenarioWhen): String = when (w.kind) {
    "heavy_load" -> "the home uses more than ${kw(w.loadW)} and solar is under ${kw(w.solarBelowW)}"
    "battery_low" -> "the battery falls to ${w.soc}%"
    "grid_fail" -> "the grid goes down"
    "time" -> "it is ${clock(w.start)} to ${clock(w.end)}" + (if ((w.days?.size ?: 7) == 7) " every day" else " on " + (w.days ?: emptyList()).sorted().joinToString(", ") { DAY_NAMES[it] })
    "cloudy" -> "solar is under ${kw(w.solarBelowW)} between ${clock(w.from)} and ${clock(w.to)} and the battery is under ${w.socBelow}%"
    "surplus" -> "solar is ${kw(w.surplusW)} above the home's use and the battery is over ${w.socAbove}% between ${clock(w.from)} and ${clock(w.to)}"
    else -> "Away mode is on"
}

fun doText(d: ScenarioDo, plugNames: List<String>, preset: String?): String {
    val plugs = if (plugNames.isEmpty()) "your chosen plugs" else plugNames.joinToString(", ")
    return when (d.kind) {
        "grid" -> if (preset == "charge") "run on grid and charge the battery" else "run the home on grid"
        "battery" -> "use battery first"
        "plugs_off" -> "turn off $plugs"
        "plugs_on" -> "turn on $plugs"
        else -> "send me a notification"
    }
}

fun thenText(t: ScenarioThen, w: ScenarioWhen): String = when (t.kind) {
    "clear" -> if (w.kind == "time" || w.kind == "away") "then undo it when that ends"
    else "then undo it when things are back to normal" + (if ((t.holdMinutes ?: 0) > 0) " for ${t.holdMinutes} minutes" else "")
    "after" -> { val m = t.minutes ?: 60; "then undo it after " + (if (m >= 60 && m % 60 == 0) "${m / 60} hour${if (m == 60) "" else "s"}" else "$m minutes") }
    else -> "and leave it that way"
}

fun scenarioSentence(s: Scenario, plugNames: List<String>): String =
    "When ${whenText(s.whenRule)}, ${doText(s.doRule, plugNames, s.preset)}, " + (if (s.doRule.kind == "notify") "and leave it at that" else thenText(s.thenRule, s.whenRule)) + "."

fun suggestScenarioName(s: Scenario): String = when (s.whenRule.kind) {
    "heavy_load" -> "Heavy-load guard"; "battery_low" -> "Backup reserve"; "grid_fail" -> "Outage plan"
    "time" -> "Scheduled"; "cloudy" -> "Cloudy-day charging"; "surplus" -> "Run-it-now"; else -> "Away mode"
}

fun scenarioStatusLabel(status: String): String = when (status) {
    "off" -> "Off"; "paused" -> "Paused"; "acting" -> "Acting"; "sleeping" -> "Waiting for its time"; else -> "Watching"
}
