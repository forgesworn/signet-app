package app.mysignet.scanner

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class ScanReportTest {
    @Test
    fun `a scan that never started says why`() {
        val r = ScanReport(openedAt = 1_000)
        r.bindError = "IllegalArgumentException"
        r.end("camera", now = 1_250)
        val text = r.format()
        assertTrue(text, text.startsWith("Ended: camera after 0.3 s"))
        assertTrue(text, text.contains("Camera did not start: IllegalArgumentException"))
        assertFalse(text, text.contains("Frames"))
    }

    @Test
    fun `a running scan reports frames, focus, zoom and requests`() {
        val r = ScanReport(openedAt = 0)
        r.cameraId = "0"
        r.facing = "back"
        r.boundAfterMs = 120
        r.firstFrameAfterMs = 310
        r.frameSize = "1920x1080"
        r.rotation = 90
        r.minFocusDioptres = 10f
        for (i in 0 until 31) r.frame(now = 1_000L + i * 33, decodeMs = 20.0)
        r.light(mean = 100.0, sharpness = 500.0)
        r.light(mean = 120.0, sharpness = 300.0)
        repeat(3) { r.capture(mode = 4, state = 2, focusDioptres = 2f, lens = "2") }
        r.capture(mode = 4, state = 6, focusDioptres = 9.5f, lens = "2")
        r.zoomMin = 0.6f
        r.zoomMax = 120f
        r.zoomUsed(1f)
        r.zoomUsed(2f)
        r.taps = 2
        r.focusResult(tap = true, focused = true)
        r.focusResult(tap = true, focused = null)
        r.refocusAsked = 1
        r.focusResult(tap = false, focused = false)
        r.hint("TAP_TO_FOCUS")
        r.end("closed", now = 23_400)

        val text = r.format()
        assertTrue(text, text.startsWith("Ended: closed after 23.4 s"))
        assertTrue(text, text.contains("Camera 0 (back), started 120 ms after open, first frame 310 ms"))
        assertTrue(text, text.contains("Frames 31 at 1920x1080, rotation 90, 30 fps, decode 20 ms avg, 20 ms max"))
        assertTrue(text, text.contains("Light 110/255, sharpness peak 500, last 300"))
        assertTrue(text, text.contains("Focus mode CONTINUOUS_PICTURE; passive focused 75%, passive unfocused 25%"))
        assertTrue(text, text.contains("Lens focus seen 2.00 to 9.50 dioptres, closest it can focus 10.00"))
        assertTrue(text, text.contains("Active physical lens 2"))
        assertTrue(text, text.contains("Zoom range 0.60x to 120.0x, used 1.00x to 2.00x"))
        assertTrue(text, text.contains("Taps to focus 2 (focused 1, missed 0, replaced 1), auto refocus 1 (focused 0, missed 1, replaced 0)"))
        assertTrue(text, text.contains("Hints shown: TAP_TO_FOCUS"))
    }

    @Test
    fun `the first outcome stands`() {
        val r = ScanReport(openedAt = 0)
        r.end("read (camera)", now = 900)
        r.end("background", now = 5_000)
        assertTrue(r.format().startsWith("Ended: read (camera) after 0.9 s"))
    }

    @Test
    fun `an open scan and a fixed-focus lens read plainly`() {
        val r = ScanReport(openedAt = 0)
        r.cameraId = "1"
        r.facing = "front"
        r.minFocusDioptres = 0f
        r.capture(mode = 0, state = null, focusDioptres = null, lens = null)
        val text = r.format()
        assertTrue(text, text.startsWith("Scan still open"))
        assertTrue(text, text.contains("No frames reached the decoder"))
        assertTrue(text, text.contains("Focus mode OFF; no focus state reported"))
        assertTrue(text, text.contains("closest it can focus fixed focus"))
    }

    @Test
    fun `names for camera constants`() {
        assertEquals("CONTINUOUS_PICTURE", ScanReport.afModeName(4))
        assertEquals("not reported", ScanReport.afModeName(null))
        assertEquals("passive unfocused", ScanReport.afStateName(6))
        assertEquals("LEVEL_3", ScanReport.hardwareLevelName(3))
    }
}
