package com.uzairbukhari.photon

import com.uzairbukhari.photon.ui.dayLabel
import org.junit.Assert.assertEquals
import org.junit.Test

class GridStripTest {
    @Test fun dayLabelNamesTheWeekday() {
        assertEquals("Mon 7 Dec", dayLabel("2026-12-07"))
    }

    @Test fun dayLabelKeepsUnparsableInput() {
        assertEquals("soon", dayLabel("soon"))
    }
}
