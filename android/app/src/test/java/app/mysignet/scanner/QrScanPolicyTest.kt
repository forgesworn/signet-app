package app.mysignet.scanner

import app.mysignet.scanner.QrScanPolicy.AF_ACTIVE_SCAN
import app.mysignet.scanner.QrScanPolicy.AF_FOCUSED_LOCKED
import app.mysignet.scanner.QrScanPolicy.AF_NOT_FOCUSED_LOCKED
import app.mysignet.scanner.QrScanPolicy.AF_PASSIVE_FOCUSED
import app.mysignet.scanner.QrScanPolicy.AF_PASSIVE_SCAN
import app.mysignet.scanner.QrScanPolicy.AF_PASSIVE_UNFOCUSED
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class QrScanPolicyTest {
    @Test
    fun presetsFollowTheCamerasZoomRange() {
        assertEquals(listOf(0.51f, 1f, 2f, 5f), QrScanPolicy.zoomPresets(0.51f, 30f))
        assertEquals(listOf(1f, 2f), QrScanPolicy.zoomPresets(1f, 4f))
        assertEquals(listOf(0.6f, 1f, 2f), QrScanPolicy.zoomPresets(0.6f, 8f))
        assertEquals(listOf(1f), QrScanPolicy.zoomPresets(1f, 1f))
    }

    @Test
    fun labelsNeverClaimMoreWidthThanTheLensHas() {
        assertEquals("0.5x", QrScanPolicy.presetLabel(0.51f))
        assertEquals("0.6x", QrScanPolicy.presetLabel(0.69f))
        assertEquals("1x", QrScanPolicy.presetLabel(1f))
        assertEquals("2x", QrScanPolicy.presetLabel(2f))
        assertEquals("1.4x", QrScanPolicy.zoomLabel(1.43f))
    }

    @Test
    fun activePresetIsTheOneTheZoomSitsOn() {
        val presets = listOf(0.5f, 1f, 2f)
        assertEquals(1f, QrScanPolicy.activePreset(presets, 1.02f))
        assertNull(QrScanPolicy.activePreset(presets, 1.4f))
    }

    @Test
    fun doubleTapGoesToTwoAndBack() {
        assertEquals(2f, QrScanPolicy.doubleTapZoom(1f, 0.5f, 10f))
        assertEquals(1f, QrScanPolicy.doubleTapZoom(2f, 0.5f, 10f))
        assertEquals(1f, QrScanPolicy.doubleTapZoom(0.5f, 0.5f, 10f))
        assertEquals(1.5f, QrScanPolicy.doubleTapZoom(1f, 1f, 1.5f))
    }

    @Test
    fun theSliderIsLogarithmicAndRoundTrips() {
        assertEquals(0, QrScanPolicy.zoomToSlider(1f, 1f, 8f))
        assertEquals(1000, QrScanPolicy.zoomToSlider(8f, 1f, 8f))
        assertEquals(333, QrScanPolicy.zoomToSlider(2f, 1f, 8f))
        // Capped at 8x however far the camera goes.
        assertEquals(1000, QrScanPolicy.zoomToSlider(8f, 1f, 30f))
        for (z in listOf(0.6f, 1f, 1.7f, 3.3f, 8f)) {
            val back = QrScanPolicy.sliderToZoom(QrScanPolicy.zoomToSlider(z, 0.6f, 30f), 0.6f, 30f)
            assertEquals(z, back, z * 0.01f)
        }
        assertEquals(1f, QrScanPolicy.sliderToZoom(500, 1f, 1f))
    }

    @Test
    fun stepsMoveAlongTheSliderAndStopAtTheEnds() {
        assertTrue(QrScanPolicy.stepZoom(1f, 1f, 8f, 1) > 1f)
        assertEquals(1f, QrScanPolicy.stepZoom(1f, 1f, 8f, -1))
        assertEquals(8f, QrScanPolicy.stepZoom(8f, 1f, 8f, 1), 0.001f)
    }

    @Test
    fun closestFocusIsInDioptres() {
        // A lens that focuses down to 10 cm reports 10 dioptres as its minimum.
        assertTrue(QrScanPolicy.atClosestFocus(9.5f, 10f))
        assertFalse(QrScanPolicy.atClosestFocus(5f, 10f))
        assertFalse(QrScanPolicy.atClosestFocus(null, 10f))
        // Fixed focus: never too close.
        assertFalse(QrScanPolicy.atClosestFocus(0f, 0f))
    }

    @Test
    fun tooCloseNeedsTheLensAtItsLimitAndThePictureNotSharp() {
        // Resting at the limit but focused (the emulator does this): no hint.
        assertFalse(QrScanPolicy.tooClose(2f, 2f, AF_FOCUSED_LOCKED, 100.0, 100.0))
        assertFalse(QrScanPolicy.tooClose(2f, 2f, AF_PASSIVE_FOCUSED, 90.0, 100.0))
        assertTrue(QrScanPolicy.tooClose(2f, 2f, AF_PASSIVE_UNFOCUSED, 90.0, 100.0))
        assertTrue(QrScanPolicy.tooClose(10f, 10f, AF_NOT_FOCUSED_LOCKED, 90.0, 100.0))
        assertTrue(QrScanPolicy.tooClose(10f, 10f, AF_PASSIVE_FOCUSED, 30.0, 100.0))
        assertFalse(QrScanPolicy.tooClose(10f, 10f, AF_PASSIVE_SCAN, 1.0, 100.0))
        assertFalse(QrScanPolicy.tooClose(3f, 10f, AF_PASSIVE_UNFOCUSED, 1.0, 100.0))
    }

    @Test
    fun hintsTakeTurnsByWhatMattersMost() {
        fun hint(since: Long = 0, close: Long = 0, dark: Long = 0, torch: Boolean = true, on: Boolean = false, wide: Boolean = false, widest: Boolean = false) =
            QrScanPolicy.hint(since, close, dark, torch, on, wide, widest)
        assertEquals(ScanHint.POINT, hint())
        assertEquals(ScanHint.POINT, hint(close = 500))
        assertEquals(ScanHint.MOVE_BACK, hint(close = 1500))
        assertEquals(ScanHint.MOVE_BACK_OR_WIDE, hint(close = 1500, wide = true))
        assertEquals(ScanHint.MOVE_BACK, hint(close = 1500, wide = true, widest = true))
        assertEquals(ScanHint.TOO_DARK_TORCH, hint(close = 1500, dark = 1500))
        assertEquals(ScanHint.TOO_DARK, hint(dark = 1500, torch = false))
        assertEquals(ScanHint.MOVE_BACK, hint(close = 1500, dark = 1500, on = true))
        assertEquals(ScanHint.TAP_TO_FOCUS, hint(since = 7000))
    }

    @Test
    fun refocusWaitsForTheBackOffAndNeverInterruptsASearch() {
        assertFalse(QrScanPolicy.shouldRefocus(1000, 3000, AF_PASSIVE_UNFOCUSED, 10.0, 100.0))
        assertTrue(QrScanPolicy.shouldRefocus(3000, 3000, AF_PASSIVE_UNFOCUSED, 10.0, 100.0))
        assertTrue(QrScanPolicy.shouldRefocus(3000, 3000, AF_NOT_FOCUSED_LOCKED, 90.0, 100.0))
        assertFalse(QrScanPolicy.shouldRefocus(9000, 3000, AF_PASSIVE_SCAN, 1.0, 100.0))
        assertFalse(QrScanPolicy.shouldRefocus(9000, 3000, AF_ACTIVE_SCAN, 1.0, 100.0))
        // In focus by the camera's account: only a picture gone soft brings a sweep.
        assertFalse(QrScanPolicy.shouldRefocus(9000, 3000, AF_PASSIVE_FOCUSED, 80.0, 100.0))
        assertTrue(QrScanPolicy.shouldRefocus(9000, 3000, AF_FOCUSED_LOCKED, 30.0, 100.0))
        assertTrue(QrScanPolicy.shouldRefocus(9000, 3000, null, 0.0, 0.0))
    }

    @Test
    fun backOffDoublesUpToItsCap() {
        assertEquals(3000L, QrScanPolicy.nextBackoff(0))
        assertEquals(6000L, QrScanPolicy.nextBackoff(3000))
        assertEquals(12000L, QrScanPolicy.nextBackoff(12000))
    }
}
