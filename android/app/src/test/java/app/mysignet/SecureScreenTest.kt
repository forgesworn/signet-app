package app.mysignet

import android.app.Activity
import android.view.WindowManager.LayoutParams
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [28])
class SecureScreenTest {
    private val window = Robolectric.buildActivity(Activity::class.java).create().get().window
    private fun secure() = window.attributes.flags and LayoutParams.FLAG_SECURE != 0

    @Test fun `sets and clears the flag, however often it is asked`() {
        assertFalse(secure())
        SecureScreen.apply(window, true)
        SecureScreen.apply(window, true)
        assertTrue(secure())
        SecureScreen.apply(window, false)
        assertFalse(secure())
        SecureScreen.apply(window, false)
        assertFalse(secure())
    }

    @Test fun `leaves the other window flags alone`() {
        window.addFlags(LayoutParams.FLAG_KEEP_SCREEN_ON)
        SecureScreen.apply(window, true)
        SecureScreen.apply(window, false)
        assertTrue(window.attributes.flags and LayoutParams.FLAG_KEEP_SCREEN_ON != 0)
    }
}
