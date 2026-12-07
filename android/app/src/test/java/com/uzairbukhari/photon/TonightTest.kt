package com.uzairbukhari.photon

import com.uzairbukhari.photon.ui.HeatDay
import com.uzairbukhari.photon.ui.batteryTonight
import com.uzairbukhari.photon.ui.hourText
import com.uzairbukhari.photon.ui.typicalFromHeatmap
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Test

class TonightTest {
    private fun day(home: Double, solarByHour: (Int) -> Double) =
        HeatDay("d", List(24) { home }, List(24) { solarByHour(it) })

    @Test
    fun batteryRunsOutWhenTheNightIsLongerThanTheCharge() {
        val typical = typicalFromHeatmap(listOf(day(500.0) { if (it in 8..16) 2000.0 else 0.0 }))!!
        // 80% of 5 kWh with a 20% reserve is 3 kWh; the night needs 0.5 kW for about 14 hours.
        val tight = batteryTonight(80.0, 5.0, 20.0, 18.0, typical)
        assertNotNull(tight!!.runsOutAt)
        val roomy = batteryTonight(100.0, 20.0, 20.0, 18.0, typical)
        assertEquals(null, roomy!!.runsOutAt)
    }

    @Test
    fun needsEnoughHoursOfData() {
        assertEquals(null, batteryTonight(80.0, 5.0, 20.0, 18.0, emptyList()))
    }

    @Test
    fun clockText() {
        assertEquals("6:10 AM", hourText(6 + 10 / 60.0))
        assertEquals("12:00 AM", hourText(0.0))
        assertEquals("1:30 PM", hourText(13.5))
    }
}
