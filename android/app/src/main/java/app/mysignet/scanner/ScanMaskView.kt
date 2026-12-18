package app.mysignet.scanner

import android.animation.ValueAnimator
import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RectF
import android.util.TypedValue
import android.view.View
import android.view.animation.LinearInterpolator
import kotlin.math.min

/**
 * The viewfinder drawn over the camera picture: a dimmed surround with a
 * clear rounded box, corner brackets, the ring where a tap asked for focus,
 * and the outline of a code once it is read.
 */
internal class ScanMaskView(context: Context) : View(context) {
    /** The box, in this view's pixels; set on layout. */
    val box = RectF()

    private val dim = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.argb(115, 0, 0, 0) }
    private val corner = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE
        strokeWidth = dp(4f)
        strokeCap = Paint.Cap.ROUND
        color = Color.WHITE
    }
    private val ring = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE
        strokeWidth = dp(2.5f)
        color = Color.WHITE
    }
    // A dark halo under the white ring keeps it visible on paper and screens.
    private val ringHalo = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE
        strokeWidth = dp(5f)
        color = Color.BLACK
    }
    private val found = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE
        strokeWidth = dp(4f)
        strokeJoin = Paint.Join.ROUND
        color = SUCCESS
    }
    private val mask = Path().apply { fillType = Path.FillType.EVEN_ODD }
    private val radius = dp(18f)
    private var ringX = 0f
    private var ringY = 0f
    private var ringT = 1f
    private var ringAnim: ValueAnimator? = null
    private var outline: List<Spot>? = null

    var onBoxChanged: (() -> Unit)? = null

    override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
        super.onSizeChanged(w, h, oldw, oldh)
        val side = min(min(w * 0.72f, h * 0.42f), dp(380f))
        val cx = w / 2f
        val cy = h * 0.42f
        box.set(cx - side / 2, cy - side / 2, cx + side / 2, cy + side / 2)
        mask.reset()
        mask.addRect(0f, 0f, w.toFloat(), h.toFloat(), Path.Direction.CW)
        mask.addRoundRect(box, radius, radius, Path.Direction.CW)
        onBoxChanged?.invoke()
    }

    override fun onDraw(canvas: Canvas) {
        super.onDraw(canvas)
        canvas.drawPath(mask, dim)
        corner.color = if (outline != null) SUCCESS else Color.WHITE
        drawCorners(canvas)
        outline?.let { pts ->
            val p = Path()
            p.moveTo(pts[0].x.toFloat(), pts[0].y.toFloat())
            for (i in 1 until pts.size) p.lineTo(pts[i].x.toFloat(), pts[i].y.toFloat())
            p.close()
            canvas.drawPath(p, found)
        }
        if (ringT < 1f) {
            // Shrink over the first quarter, hold, then fade over the last third.
            val shrink = min(1f, ringT / RING_SHRINK).let { 1f - (1f - it) * (1f - it) }
            val fade = min(1f, (1f - ringT) / RING_FADE)
            val r = dp(44f) - dp(12f) * shrink
            ringHalo.alpha = (fade * 70).toInt()
            ring.alpha = (fade * 255).toInt()
            canvas.drawCircle(ringX, ringY, r, ringHalo)
            canvas.drawCircle(ringX, ringY, r, ring)
        }
    }

    private fun drawCorners(canvas: Canvas) {
        val len = dp(30f)
        val r = radius
        val b = box
        val path = Path()
        // Top left, top right, bottom right, bottom left: an arc into each corner and a short run along both sides.
        path.moveTo(b.left, b.top + len); path.lineTo(b.left, b.top + r)
        path.quadTo(b.left, b.top, b.left + r, b.top); path.lineTo(b.left + len, b.top)
        path.moveTo(b.right - len, b.top); path.lineTo(b.right - r, b.top)
        path.quadTo(b.right, b.top, b.right, b.top + r); path.lineTo(b.right, b.top + len)
        path.moveTo(b.right, b.bottom - len); path.lineTo(b.right, b.bottom - r)
        path.quadTo(b.right, b.bottom, b.right - r, b.bottom); path.lineTo(b.right - len, b.bottom)
        path.moveTo(b.left + len, b.bottom); path.lineTo(b.left + r, b.bottom)
        path.quadTo(b.left, b.bottom, b.left, b.bottom - r); path.lineTo(b.left, b.bottom - len)
        canvas.drawPath(path, corner)
    }

    /** The shrinking ring where focus was asked for. */
    fun showFocusRing(x: Float, y: Float) {
        ringX = x
        ringY = y
        ringAnim?.cancel()
        ringAnim = ValueAnimator.ofFloat(0f, 1f).apply {
            duration = RING_MS
            interpolator = LinearInterpolator()
            addUpdateListener { ringT = it.animatedValue as Float; invalidate() }
            start()
        }
    }

    /** Outline the code that was read, in this view's pixels. */
    fun showRead(points: List<Spot>) {
        outline = points.takeIf { it.size >= 3 }
        invalidate()
    }

    fun clearRead() {
        outline = null
        invalidate()
    }

    override fun onDetachedFromWindow() {
        ringAnim?.cancel()
        super.onDetachedFromWindow()
    }

    private fun dp(v: Float): Float = TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v, resources.displayMetrics)

    companion object {
        val SUCCESS: Int = Color.rgb(52, 211, 120)
        private const val RING_MS = 1000L
        private const val RING_SHRINK = 0.25f
        private const val RING_FADE = 0.35f
    }
}
