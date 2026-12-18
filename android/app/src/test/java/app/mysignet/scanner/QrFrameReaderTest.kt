package app.mysignet.scanner

import dev.forgesworn.qr.EncodeOptions
import dev.forgesworn.qr.ErrorCorrection
import dev.forgesworn.qr.QrCode
import dev.forgesworn.qr.encode
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test
import kotlin.math.abs

class QrFrameReaderTest {
    private val hex = "0123456789abcdef".repeat(4)
    private val textA = "nostrconnect://$hex?relay=wss%3A%2F%2Frelay.example&secret=a1"
    private val textB = "https://mysignet.app/?auth=1&challenge=$hex&origin=https%3A%2F%2Fexample.com"
    private val textC = "npub1qqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqsxxxxx"
    private val textD = "signet-contact:$hex"

    private class Placed(val qr: QrCode, val x: Int, val y: Int, val module: Int, val inverted: Boolean = false)

    /** A luminance plane with padded rows, a mid-grey ground and the codes drawn with a 4-module quiet zone. */
    private fun frame(w: Int, h: Int, stride: Int, codes: List<Placed>): ByteArray {
        val px = ByteArray(stride * h) { 128.toByte() }
        for (c in codes) {
            val light = if (c.inverted) 25 else 225
            val dark = if (c.inverted) 225 else 25
            val total = c.qr.size + 8
            for (my in 0 until total) for (mx in 0 until total) {
                val isDark = c.qr.isDark(mx - 4, my - 4)
                val v = (if (isDark) dark else light).toByte()
                for (dy in 0 until c.module) for (dx in 0 until c.module) {
                    val x = c.x + mx * c.module + dx
                    val y = c.y + my * c.module + dy
                    if (x in 0 until w && y in 0 until h) px[y * stride + x] = v
                }
            }
        }
        return px
    }

    private fun centreOf(p: Placed): Spot {
        val half = (p.qr.size + 8) * p.module / 2.0
        return Spot(p.x + half, p.y + half)
    }

    @Test
    fun readsOneCodeInARegionOfAPaddedPlane() {
        val qr = encode(textA)
        val placed = Placed(qr, 700, 300, 6)
        val px = frame(1920, 1080, 1984, listOf(placed))
        val hits = FrameReader().read(px, 1984, Region(600, 200, 700, 700))
        assertEquals(1, hits.size)
        assertEquals(textA, hits[0].text)
        val c = centreOf(placed)
        assertTrue(abs(hits[0].centre.x - c.x) < 6 && abs(hits[0].centre.y - c.y) < 6)
    }

    @Test
    fun readsTwoCodesAndPicksTheOneNearestTheCentre() {
        val near = Placed(encode(textA), 820, 420, 5)
        val far = Placed(encode(textB), 1240, 160, 4)
        val px = frame(1920, 1080, 1920, listOf(near, far))
        val region = Region(500, 40, 1100, 1000)
        val hits = FrameReader().read(px, 1920, region)
        assertEquals(setOf(textA, textB), hits.map { it.text }.toSet())
        val best = FrameReader.nearest(hits, Spot(region.centreX, region.centreY))
        assertEquals(textA, best?.text)
    }

    @Test
    fun readsUpToFourCodesInOneFrame() {
        val codes = listOf(
            Placed(encode(textA), 40, 40, 4),
            Placed(encode(textB), 560, 40, 4),
            Placed(encode(textC), 40, 560, 4),
            Placed(encode(textD), 560, 560, 4),
        )
        val px = frame(1100, 1100, 1100, codes)
        val hits = FrameReader().read(px, 1100, Region(0, 0, 1100, 1100))
        assertEquals(setOf(textA, textB, textC, textD), hits.map { it.text }.toSet())
    }

    @Test
    fun stopsAtMaxCodes() {
        val codes = listOf(Placed(encode(textA), 40, 40, 4), Placed(encode(textB), 560, 40, 4))
        val px = frame(1100, 700, 1100, codes)
        assertEquals(1, FrameReader(maxCodes = 1).read(px, 1100, Region(0, 0, 1100, 700)).size)
    }

    @Test
    fun readsALightOnDarkCode() {
        val px = frame(1200, 900, 1200, listOf(Placed(encode(textD), 300, 200, 6, inverted = true)))
        val hits = FrameReader().read(px, 1200, Region(200, 100, 800, 760))
        assertEquals(listOf(textD), hits.map { it.text })
    }

    @Test
    fun readsASmallCodeAtNativeResolution() {
        // Three pixels a module: the case the half-size pass missed on both test phones.
        val qr = encode(textB + "&name=" + "x".repeat(60), EncodeOptions(ecc = ErrorCorrection.M))
        val placed = Placed(qr, 820, 400, 3)
        val px = frame(1920, 1080, 1920, listOf(placed))
        val hits = FrameReader().read(px, 1920, Region(660, 240, 600, 600))
        assertEquals(1, hits.size)
        assertTrue(hits[0].text.startsWith(textB))
    }

    @Test
    fun readsALargeCodeFromEverySecondPixel() {
        val placed = Placed(encode(textA), 200, 100, 14)
        val px = frame(1920, 1080, 1920, listOf(placed))
        val hits = FrameReader().read(px, 1920, Region(0, 0, 1920, 1080), step = 2)
        assertEquals(listOf(textA), hits.map { it.text })
        val c = centreOf(placed)
        assertTrue(abs(hits[0].centre.x - c.x) < 12 && abs(hits[0].centre.y - c.y) < 12)
    }

    @Test
    fun findsNothingInAnEmptyRegion() {
        val px = ByteArray(640 * 480) { 128.toByte() }
        assertTrue(FrameReader().read(px, 640, Region(0, 0, 640, 480)).isEmpty())
        assertTrue(FrameReader().read(px, 640, Region(0, 0, 10, 10)).isEmpty())
    }

    @Test
    fun theOutlineCoversTheWholeSymbolAndItsQuietZone() {
        val placed = Placed(encode(textA), 100, 100, 5)
        val px = frame(800, 800, 800, listOf(placed))
        val hit = FrameReader().read(px, 800, Region(0, 0, 800, 800)).single()
        val size = (placed.qr.size + 8) * 5.0
        val xs = hit.outline.map { it.x }
        val ys = hit.outline.map { it.y }
        assertTrue(xs.min() <= 100 + 4 * 5 && xs.max() >= 100 + size - 4 * 5)
        assertTrue(ys.min() <= 100 + 4 * 5 && ys.max() >= 100 + size - 4 * 5)
    }

    // ---- geometry ----

    @Test
    fun aPortraitViewMapsToTheMiddleOfALandscapeFrame() {
        // 1920x1080 sensor frame, turned 90 degrees to stand upright, shown in a 1080x2400 view.
        val g = FrameGeometry.of(Region(0, 0, 1920, 1080), 90, 1080, 2400)
        val centre = g.viewToSensor(540.0, 1200.0)
        assertEquals(960.0, centre.x, 1.0)
        assertEquals(540.0, centre.y, 1.0)
        // Upright the frame is 1080x1920; the 1080x2400 view scales it by 1.25 and cuts the sides.
        val box = g.viewRectToSensor(240.0, 900.0, 840.0, 1500.0, 1920, 1080)
        assertEquals(480.0, box.width.toDouble(), 2.0)
        assertEquals(480.0, box.height.toDouble(), 2.0)
        assertEquals(960.0, box.centreX, 2.0)
        assertEquals(540.0, box.centreY, 2.0)
    }

    @Test
    fun viewAndSensorMappingsAreInverseAtEveryRotation() {
        for (rotation in listOf(0, 90, 180, 270)) {
            val g = FrameGeometry.of(Region(40, 20, 1840, 1040), rotation, 1080, 2340)
            for ((vx, vy) in listOf(0.0 to 0.0, 100.0 to 1700.0, 1080.0 to 2340.0, 333.0 to 777.0)) {
                val s = g.viewToSensor(vx, vy)
                val back = g.sensorToView(s.x, s.y)
                assertEquals("rotation $rotation x", vx, back.x, 0.01)
                assertEquals("rotation $rotation y", vy, back.y, 0.01)
            }
        }
    }

    @Test
    fun rotationNinetyPutsTheViewTopOnTheSensorLeft() {
        // Rotating the sensor frame 90 degrees clockwise brings its left edge to the top.
        val g = FrameGeometry.of(Region(0, 0, 1920, 1080), 90, 1080, 1920)
        val topMiddle = g.viewToSensor(540.0, 0.0)
        assertEquals(0.0, topMiddle.x, 1.0)
        assertEquals(540.0, topMiddle.y, 1.0)
        val rightMiddle = g.viewToSensor(1080.0, 960.0)
        assertEquals(960.0, rightMiddle.x, 1.0)
        assertEquals(0.0, rightMiddle.y, 1.0)
    }

    @Test
    fun regionsGrowAndStayInsideTheFrame() {
        val r = Region(100, 100, 200, 200).grown(0.25, 320, 1000)
        assertEquals(50, r.left)
        assertEquals(50, r.top)
        assertEquals(270, r.width)
        assertEquals(300, r.height)
        assertNotNull(Region.clamp(-50, -50, 5000, 5000, 640, 480).also { assertEquals(640, it.width); assertEquals(480, it.height) })
    }
}
