package com.uzairbukhari.photon.data

import kotlinx.serialization.Serializable

@Serializable
data class SolarPoint(
    val time: String = "",
    val sourceTimestamp: String = "",
    val solar: Double? = null,
    val home: Double? = null,
    val grid: Double? = null,
    val battery: Double? = null,
)

/** GET /api/solar/history */
@Serializable
data class HistoryResponse(
    val series: List<SolarPoint> = emptyList(),
    val from: String = "",
    val to: String = "",
    val granularity: String = "",
    val sampleCount: Int = 0,
    val note: String? = null,
)

@Serializable
data class Bucket(
    val date: String,
    val solar: Double? = null,
    val grid: Double? = null,
    val home: Double? = null,
    val partial: Boolean = false,
)

@Serializable
data class Buckets(
    val daily: List<Bucket> = emptyList(),
    val monthly: List<Bucket> = emptyList(),
    val yearly: List<Bucket> = emptyList(),
)

@Serializable
data class Production(
    val today: Double? = null,
    val month: Double? = null,
    val year: Double? = null,
    val lifetime: Double? = null,
)

@Serializable
data class PeriodTotals(
    val solarKwh: Double? = null,
    val homeKwh: Double? = null,
    val gridKwh: Double? = null,
    val batteryChargeKwh: Double? = null,
    val batteryDischargeKwh: Double? = null,
    val peakSolarW: Double? = null,
    val peakHomeW: Double? = null,
    val partial: Boolean = false,
)

@Serializable
data class Savings(
    val total: Double? = null,
    val energy: Double? = null,
    val gst: Double? = null,
    val duty: Double? = null,
    val income: Double? = null,
    val surcharge: Double? = null,
    val adjustments: Double? = null,
    val provisional: Boolean = false,
    val from: String = "",
    val to: String = "",
    val assumptions: List<String> = emptyList(),
)

/** GET /api/solar/reports */
@Serializable
data class ReportsResponse(
    val production: Production = Production(),
    val today: PeriodTotals = PeriodTotals(),
    val month: PeriodTotals = PeriodTotals(),
    val year: PeriodTotals = PeriodTotals(),
    val buckets: Buckets = Buckets(),
    val selectedYear: String = "",
    val availableYears: List<String> = emptyList(),
    val savings: Savings? = null,
    val previousCycles: List<Savings> = emptyList(),
    val updatedAt: String? = null,
    val warnings: List<String> = emptyList(),
    val gridMeter: String? = null,
)

@Serializable
data class EnergyGroup(
    val id: String,
    val name: String = "",
    val energyKwh: Double? = null,
    val estimatedCost: Double? = null,
    val peakW: Double? = null,
    val partial: Boolean = false,
)

@Serializable
data class Household(
    val homeKwh: Double? = null,
    val gridKwh: Double? = null,
    val solarKwh: Double? = null,
    val monitoredKwh: Double? = null,
    val unmonitoredKwh: Double? = null,
    val partial: Boolean = false,
    val warning: String? = null,
)

/** Current bill and estimated solar savings for one billing cycle (inside GET /api/reports). */
@Serializable
data class CycleBill(
    val cycleFrom: String = "",
    val cycleTo: String = "",
    val label: String = "",
    val current: Boolean = true,
    val gridKwh: Double? = null,
    val solarKwh: Double? = null,
    val currentBill: Double? = null,
    val estimatedBill: Double? = null,
    val billWithoutSolar: Double? = null,
    val projectedBill: Double? = null,
    val rateWithoutSolar: Double? = null,
    val savings: Double? = null,
    val estimatedSavings: Double? = null,
    val savedToDate: Double? = null,
    val savedCycles: Int = 0,
    val rate: Double? = null,
    val daysCovered: Int = 0,
    val cycleDays: Int = 0,
)

/** GET /api/reports (appliance energy and cost) */
@Serializable
data class AppliancesReport(
    val from: String = "",
    val to: String = "",
    val days: Int = 0,
    val devices: List<EnergyGroup> = emptyList(),
    val rooms: List<EnergyGroup> = emptyList(),
    val household: Household = Household(),
    val assumptions: List<String> = emptyList(),
    val bill: CycleBill = CycleBill(),
)

@Serializable
data class BatteryHealthEstimate(
    val pct: Double = 0.0,
    val estimatedCapacityKwh: Double = 0.0,
    val samples: Int = 0,
)

@Serializable
data class BatteryMonth(val month: String = "", val kwh: Double = 0.0)

@Serializable
data class BatteryCapacity(
    val status: String = "learning",
    val headline: String = "Still learning",
    val estimatedKwh: Double? = null,
    val vsFirstPct: Double? = null,
    val samples: Int = 0,
    val needed: Int = 5,
    val months: List<BatteryMonth> = emptyList(),
)

@Serializable
data class BatteryTypicalDay(
    val chargesUpToPct: Double? = null,
    val dropsToPct: Double? = null,
    val fullDays: Int = 0,
    val reserveDays: Int = 0,
    val days: Int = 0,
    val avgUsedKwh: Double? = null,
)

@Serializable
data class BatteryDay(
    val date: String = "",
    val chargedKwh: Double? = null,
    val dischargedKwh: Double? = null,
    val cycles: Double? = null,
    val socMin: Double? = null,
    val socMax: Double? = null,
)

/** GET /api/solar/battery */
@Serializable
data class BatteryStats(
    val chargedEstimateKwh: Double? = null,
    val capacityKwh: Double? = null,
    val warrantyCycles: Int = 3000,
    val trackedDays: Int = 0,
    val since: String? = null,
    val chargedKwh: Double? = null,
    val dischargedKwh: Double? = null,
    val cycles: Double? = null,
    val cyclesLast30: Double? = null,
    val cyclesPerDay: Double? = null,
    val warrantyUsedPct: Double? = null,
    val cyclesRemaining: Double? = null,
    val yearsRemaining: Double? = null,
    val avgDepthPct: Double? = null,
    val deepestPct: Double? = null,
    val throughputKwh: Double? = null,
    val health: BatteryHealthEstimate? = null,
    val healthDays: Int = 0,
    val daily: List<BatteryDay> = emptyList(),
    val capacity: BatteryCapacity = BatteryCapacity(),
    val typicalDay: BatteryTypicalDay = BatteryTypicalDay(),
    val warrantyEnds: String? = null,
)

/** GET /api/solar/grid */
@Serializable
data class GridOutage(val start: String = "", val end: String = "", val minutes: Int = 0, val homeKwh: Double? = null, val confirmed: Boolean? = null)

@Serializable
data class GridVoltage(val min: Double = 0.0, val max: Double = 0.0, val avg: Double = 0.0)

@Serializable
data class GridDraw(val start: String = "", val end: String = "", val minutes: Int = 0)

@Serializable
data class GridDayStats(
    val date: String = "",
    val downMinutes: Int = 0,
    val outages: List<GridOutage> = emptyList(),
    val draws: List<GridDraw> = emptyList(),
    val isolated: List<GridDraw> = emptyList(),
    val gaps: List<GridDraw> = emptyList(),
    val carriedKwh: Double? = null,
    val isolatedMinutes: Int = 0,
    val voltage: GridVoltage? = null,
)

@Serializable
data class GridResponse(val days: List<GridDayStats> = emptyList())
