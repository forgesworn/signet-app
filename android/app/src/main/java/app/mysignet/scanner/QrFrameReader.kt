package app.mysignet.scanner

import dev.forgesworn.qr.Inversion
import dev.forgesworn.qr.QrLocation
import dev.forgesworn.qr.decode
import kotlin.math.abs
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/** A rectangle of the camera's luminance plane, in sensor pixels. */
internal data class Region(val left: Int, val top: Int, val width: Int, val height: Int) {
    val centreX: Double get() = left + width / 2.0
    val centreY: Double get() = top + height / 2.0

    fun contains(x: Double, y: Double): Boolean = x >= left && x <= left + width && y >= top && y <= top + height

    /** Grown by [fraction] of its own size on every side, then kept inside a [w] by [h] picture. */
    fun grown(fraction: Double, w: Int, h: Int): Region {
        val dx = (width * fraction).roundToInt()
        val dy = (height * fraction).roundToInt()
        return clamp(left - dx, top - dy, left + width + dx, top + height + dy, w, h)
    }

    companion object {
        fun clamp(l: Int, t: Int, r: Int, b: Int, w: Int, h: Int): Region {
            val left = l.coerceIn(0, w - 1)
            val top = t.coerceIn(0, h - 1)
            val right = r.coerceIn(left + 1, w)
            val bottom = b.coerceIn(top + 1, h)
            return Region(left, top, right - left, bottom - top)
        }
    }
}

/** A point in sensor pixels. */
internal data class Spot(val x: Double, val y: Double)

/** One code read from a frame: its text, its centre and its outline (with quiet zone), in sensor pixels. */
internal class Hit(val text: String, val centre: Spot, val outline: List<Spot>)

/**
 * Where the on-screen picture sits in the camera frame. The analysis frame is
 * sensor-oriented: `rotation` (ImageInfo.rotationDegrees) turns it upright,
 * and the preview shows the [visible] part of it, scaled to fill the view
 * (PreviewView FILL_CENTER). Every mapping here is between view pixels and
 * sensor pixels.
 */
internal class FrameGeometry private constructor(
    private val visible: Region,
    private val rotation: Int,
    private val viewW: Double,
    private val viewH: Double,
) {
    private val uprightW: Double = (if (rotation % 180 == 0) visible.width else visible.height).toDouble()
    private val uprightH: Double = (if (rotation % 180 == 0) visible.height else visible.width).toDouble()

    fun viewToSensor(vx: Double, vy: Double): Spot {
        val ux = vx / viewW * uprightW
        val uy = vy / viewH * uprightH
        val w = visible.width.toDouble()
        val h = visible.height.toDouble()
        val (bx, by) = when (rotation) {
            90 -> uy to h - ux
            180 -> w - ux to h - uy
            270 -> w - uy to ux
            else -> ux to uy
        }
        return Spot(visible.left + bx, visible.top + by)
    }

    fun sensorToView(sx: Double, sy: Double): Spot {
        val bx = sx - visible.left
        val by = sy - visible.top
        val w = visible.width.toDouble()
        val h = visible.height.toDouble()
        val (ux, uy) = when (rotation) {
            90 -> h - by to bx
            180 -> w - bx to h - by
            270 -> by to w - bx
            else -> bx to by
        }
        return Spot(ux / uprightW * viewW, uy / uprightH * viewH)
    }

    /** The sensor rectangle under a view rectangle. */
    fun viewRectToSensor(left: Double, top: Double, right: Double, bottom: Double, frameW: Int, frameH: Int): Region {
        val a = viewToSensor(left, top)
        val b = viewToSensor(right, bottom)
        return Region.clamp(
            min(a.x, b.x).roundToInt(), min(a.y, b.y).roundToInt(),
            max(a.x, b.x).roundToInt(), max(a.y, b.y).roundToInt(),
            frameW, frameH,
        )
    }

    companion object {
        /**
         * [crop] is the frame's crop rectangle (the shared viewport when one is
         * set, else the whole frame). The view shows the middle of it, cut to
         * the view's shape.
         */
        fun of(crop: Region, rotation: Int, viewW: Int, viewH: Int): FrameGeometry {
            val r = ((rotation % 360) + 360) % 360
            val upW = (if (r % 180 == 0) crop.width else crop.height).toDouble()
            val upH = (if (r % 180 == 0) crop.height else crop.width).toDouble()
            val vw = max(1, viewW).toDouble()
            val vh = max(1, viewH).toDouble()
            val scale = max(vw / upW, vh / upH)
            // The upright part on screen, then the same cut back in sensor terms.
            val shownW = min(upW, vw / scale)
            val shownH = min(upH, vh / scale)
            val sensorW = if (r % 180 == 0) shownW else shownH
            val sensorH = if (r % 180 == 0) shownH else shownW
            val left = crop.left + (crop.width - sensorW) / 2.0
            val top = crop.top + (crop.height - sensorH) / 2.0
            val visible = Region(left.roundToInt(), top.roundToInt(), sensorW.roundToInt().coerceAtLeast(1), sensorH.roundToInt().coerceAtLeast(1))
            return FrameGeometry(visible, r, vw, vh)
        }
    }
}

/** Brightness and focus of the region last read: mean luminance 0-255, and a Laplacian sharpness score. */
internal data class FrameStats(val mean: Double, val sharpness: Double)

/**
 * Reads up to [maxCodes] QR codes from one region of a luminance plane with the
 * single-code ForgeSworn decoder: read one, paint it out (finder patterns and
 * quiet zone included), read again. The region is copied at the sensor's own
 * resolution unless [step] asks for every second (or nth) pixel.
 *
 * Not thread-safe: one reader per analysis thread.
 */
internal class FrameReader(private val maxCodes: Int = 4) {
    private var work = ByteArray(0)
    var lastStats: FrameStats = FrameStats(0.0, 0.0)
        private set

    fun read(y: ByteArray, rowStride: Int, region: Region, step: Int = 1): List<Hit> {
        val s = max(1, step)
        val w = region.width / s
        val h = region.height / s
        if (w < 21 || h < 21) return emptyList()
        if (work.size < w * h) work = ByteArray(w * h)
        if (s == 1) {
            for (row in 0 until h) System.arraycopy(y, (region.top + row) * rowStride + region.left, work, row * w, w)
        } else {
            for (row in 0 until h) {
                val src = (region.top + row * s) * rowStride + region.left
                val dst = row * w
                for (col in 0 until w) work[dst + col] = y[src + col * s]
            }
        }
        lastStats = stats(work, w, h)
        val hits = ArrayList<Hit>(1)
        while (hits.size < maxCodes) {
            val r = decode(work, w, h, w, Inversion.BOTH) ?: break
            val loc = r.location ?: break
            val outline = symbolOutline(loc, r.version)
            val centre = Spot((loc.topRight.x + loc.bottomLeft.x) / 2, (loc.topRight.y + loc.bottomLeft.y) / 2)
            val toSensor = { p: Spot -> Spot(region.left + p.x * s, region.top + p.y * s) }
            val hit = Hit(r.text, toSensor(centre), outline.map(toSensor))
            // Painting out failed to remove it: stop rather than read it again.
            if (hits.any { it.text == hit.text && hypot(it.centre.x - hit.centre.x, it.centre.y - hit.centre.y) < 4.0 * s }) break
            hits += hit
            if (hits.size >= maxCodes) break
            fillConvex(work, w, h, outline, if (r.inverted) 0 else 255)
        }
        return hits
    }

    companion object {
        /** Margin past the finder centres, in modules: 3.5 to the symbol's edge, plus some quiet zone. */
        private const val OUTLINE_MODULES = 6.0

        /** The symbol's outline grown into its quiet zone, as a parallelogram from the three finder centres. */
        fun symbolOutline(loc: QrLocation, version: Int): List<Spot> {
            val span = (17 + 4 * version - 7).toDouble()
            val ux = (loc.topRight.x - loc.topLeft.x) / span
            val uy = (loc.topRight.y - loc.topLeft.y) / span
            val vx = (loc.bottomLeft.x - loc.topLeft.x) / span
            val vy = (loc.bottomLeft.y - loc.topLeft.y) / span
            val e = OUTLINE_MODULES
            val tl = Spot(loc.topLeft.x - e * ux - e * vx, loc.topLeft.y - e * uy - e * vy)
            val tr = Spot(loc.topRight.x + e * ux - e * vx, loc.topRight.y + e * uy - e * vy)
            val brX = loc.topRight.x + loc.bottomLeft.x - loc.topLeft.x
            val brY = loc.topRight.y + loc.bottomLeft.y - loc.topLeft.y
            val br = Spot(brX + e * ux + e * vx, brY + e * uy + e * vy)
            val bl = Spot(loc.bottomLeft.x - e * ux + e * vx, loc.bottomLeft.y - e * uy + e * vy)
            return listOf(tl, tr, br, bl)
        }

        /** Paints a convex polygon with [value]. */
        fun fillConvex(pixels: ByteArray, w: Int, h: Int, poly: List<Spot>, value: Int) {
            val minX = max(0, poly.minOf { it.x }.toInt())
            val maxX = min(w - 1, poly.maxOf { it.x }.toInt() + 1)
            val minY = max(0, poly.minOf { it.y }.toInt())
            val maxY = min(h - 1, poly.maxOf { it.y }.toInt() + 1)
            val v = value.toByte()
            for (py in minY..maxY) for (px in minX..maxX) {
                if (inside(poly, px + 0.5, py + 0.5)) pixels[py * w + px] = v
            }
        }

        private fun inside(poly: List<Spot>, x: Double, y: Double): Boolean {
            var pos = false
            var neg = false
            for (i in poly.indices) {
                val a = poly[i]
                val b = poly[(i + 1) % poly.size]
                val cross = (b.x - a.x) * (y - a.y) - (b.y - a.y) * (x - a.x)
                if (cross > 0) pos = true else if (cross < 0) neg = true
                if (pos && neg) return false
            }
            return true
        }

        /** Mean luminance and the variance of a 4-neighbour Laplacian, on every second pixel. */
        fun stats(px: ByteArray, w: Int, h: Int): FrameStats {
            var sum = 0.0
            var n = 0
            var lapSum = 0.0
            var lapSq = 0.0
            var y = 2
            while (y < h - 2) {
                var x = 2
                val row = y * w
                while (x < w - 2) {
                    val c = px[row + x].toInt() and 0xff
                    val lap = 4 * c - (px[row + x - 2].toInt() and 0xff) - (px[row + x + 2].toInt() and 0xff) -
                        (px[row - 2 * w + x].toInt() and 0xff) - (px[row + 2 * w + x].toInt() and 0xff)
                    sum += c
                    lapSum += lap
                    lapSq += lap.toDouble() * lap
                    n++
                    x += 2
                }
                y += 2
            }
            if (n == 0) return FrameStats(0.0, 0.0)
            val mean = lapSum / n
            return FrameStats(sum / n, abs(lapSq / n - mean * mean))
        }

        /** Of several codes, the one whose centre is nearest [target]. */
        fun nearest(hits: List<Hit>, target: Spot): Hit? =
            hits.minByOrNull { hypot(it.centre.x - target.x, it.centre.y - target.y) }
    }
}
