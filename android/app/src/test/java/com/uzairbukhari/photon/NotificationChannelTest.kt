package com.uzairbukhari.photon

import com.uzairbukhari.photon.data.AlertItem
import com.uzairbukhari.photon.work.Notifications
import org.junit.Assert.assertEquals
import org.junit.Test

class NotificationChannelTest {
    @Test fun alertsGoToTheirOwnChannel() {
        assertEquals(Notifications.POWER, Notifications.channelFor(AlertItem(1, "Power cut", "Grid is off")))
        assertEquals(Notifications.BATTERY, Notifications.channelFor(AlertItem(2, "Low battery", "18% left")))
        assertEquals(Notifications.DEVICES, Notifications.channelFor(AlertItem(3, "Geyser", "went offline")))
        assertEquals(Notifications.CHANNEL, Notifications.channelFor(AlertItem(4, "Hello", "something else")))
    }
}
