package com.uzairbukhari.photon

import com.uzairbukhari.photon.data.ApiException
import com.uzairbukhari.photon.data.SolarLatest
import com.uzairbukhari.photon.data.decodeOrIo
import com.uzairbukhari.photon.ui.friendlyLoginError
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test
import java.io.IOException
import java.net.UnknownHostException

class TrustTest {
    @Test
    fun unreadableServerAnswerBecomesAnIoError() {
        try {
            decodeOrIo<SolarLatest>("[1,2,3]")
            fail("expected IOException")
        } catch (error: IOException) {
            assertTrue(error.message!!.contains("couldn't read"))
        }
    }

    @Test
    fun loginErrorsAreInPlainWords() {
        assertEquals("Wrong password.", friendlyLoginError(ApiException(401, "Wrong password.")))
        assertTrue(friendlyLoginError(UnknownHostException("x")).startsWith("Can't find that server"))
        assertTrue(friendlyLoginError(IOException("boom")).startsWith("Couldn't reach"))
    }
}
