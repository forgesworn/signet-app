package app.mysignet.scanner

import kotlin.math.exp
import kotlin.math.ln
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/** What the hint line under the box says. */
internal enum class ScanHint { POINT, TAP_TO_FOCUS, MOVE_BACK, MOVE_BACK_OR_WIDE, TOO_DARK, TOO_DARK_TORCH }

/**
 * The scanner's decisions that do not need a camera: zoom presets and the
 * slider scale, which hint to show, and when to ask the lens to focus again.
 * Times are milliseconds on one monotonic clock.
 */
internal object QrScanPolicy {
    // CaptureResult.CONTROL_AF_STATE values (android.hardware.camera2), copied so this stays plain JVM.
    const val AF_INACTIVE = 0
    const val AF_PASSIVE_SCAN = 1
    const val AF_PASSIVE_FOCUSED = 2
    const val AF_ACTIVE_SCAN = 3
    const val AF_FOCUSED_LOCKED = 4
    const val AF_NOT_FOCUSED_LOCKED = 5
    const val AF_PASSIVE_UNFOCUSED = 6

    /** The slider never goes past this: digital zoom beyond it only magnifies noise. */
    const val SLIDER_MAX_ZOOM = 8f

    /** How long a condition must hold before its hint shows, so the line does not flicker. */
    const val HINT_AFTER_MS = 1200L
    const val TAP_HINT_AFTER_MS = 6000L
    const val DARK_MEAN = 38.0

    /** First and longest wait before focusing again on our own. */
    const val REFOCUS_FIRST_MS = 3000L
    const val REFOCUS_MAX_MS = 12000L

    /** Zoom presets for the chips: the widest the camera allows (when it is below 1x), 1x, 2x and 5x. */
    fun zoomPresets(minZoom: Float, maxZoom: Float): List<Float> = buildList {
        if (minZoom < 0.95f) add(minZoom)
        add(1f.coerceIn(minZoom, maxZoom))
        if (maxZoom >= 2f) add(2f)
        if (maxZoom >= 10f) add(5f)
    }.distinct()

    /** Chip text: "0.6x", "1x", "2x". A fraction is cut down, never rounded up past what the lens allows. */
    fun presetLabel(zoom: Float): String =
        if (zoom < 1f) String.format(java.util.Locale.ROOT, "%.1fx", kotlin.math.floor(zoom * 10.0) / 10.0)
        else "${zoom.roundToInt()}x"

    /** Free zoom text for the chip that stands for the current level: "1.4x". */
    fun zoomLabel(zoom: Float): String = String.format(java.util.Locale.ROOT, "%.1fx", zoom)

    /** The preset the current zoom sits on, if any. */
    fun activePreset(presets: List<Float>, zoom: Float): Float? = presets.firstOrNull { kotlin.math.abs(it - zoom) < 0.05f }

    /** Double tap: from near 1x go to 2x, from anywhere else back to 1x. */
    fun doubleTapZoom(zoom: Float, minZoom: Float, maxZoom: Float): Float =
        (if (zoom in 0.95f..1.5f) 2f else 1f).coerceIn(minZoom, maxZoom)

    fun sliderTop(maxZoom: Float): Float = min(maxZoom, SLIDER_MAX_ZOOM)

    /** Zoom ratio to slider position 0..1000, on a log scale so 1x to 2x gets as much travel as 4x to 8x. */
    fun zoomToSlider(zoom: Float, minZoom: Float, maxZoom: Float): Int {
        val top = sliderTop(maxZoom)
        if (top <= minZoom) return 0
        return (ln(zoom / minZoom) / ln(top / minZoom) * 1000).roundToInt().coerceIn(0, 1000)
    }

    fun sliderToZoom(position: Int, minZoom: Float, maxZoom: Float): Float {
        val top = sliderTop(maxZoom)
        if (top <= minZoom) return minZoom
        return (minZoom * exp(ln(top / minZoom) * position.coerceIn(0, 1000) / 1000.0)).toFloat()
    }

    /** One step of the - and + buttons: a quarter of the way along the log scale between presets. */
    fun stepZoom(zoom: Float, minZoom: Float, maxZoom: Float, direction: Int): Float {
        val pos = zoomToSlider(zoom, minZoom, maxZoom) + direction * 100
        return sliderToZoom(pos, minZoom, maxZoom)
    }

    /**
     * True when the lens is at (or within 8% of) the closest it can focus.
     * Distances are in dioptres (1 / metres), as Camera2 reports them; a lens
     * with no minimum (fixed focus) is never "too close".
     */
    fun atClosestFocus(focusDioptres: Float?, minFocusDioptres: Float?): Boolean {
        if (focusDioptres == null || minFocusDioptres == null || minFocusDioptres <= 0f) return false
        return focusDioptres >= minFocusDioptres * 0.92f
    }

    /**
     * Too close to focus: the lens is at its closest and still not sharp, by
     * the camera's own account (unfocused) or because the picture has gone
     * soft. A lens merely resting there while focused is not enough: the
     * emulator's camera does exactly that.
     */
    fun tooClose(focusDioptres: Float?, minFocusDioptres: Float?, afState: Int?, sharpness: Double, peakSharpness: Double): Boolean {
        if (!atClosestFocus(focusDioptres, minFocusDioptres)) return false
        if (afState == AF_ACTIVE_SCAN || afState == AF_PASSIVE_SCAN) return false
        if (afState == AF_PASSIVE_UNFOCUSED || afState == AF_NOT_FOCUSED_LOCKED) return true
        return peakSharpness > 0 && sharpness < peakSharpness * 0.5
    }

    /**
     * The hint to show, given how long nothing has been read and how long the
     * "too close" and "too dark" conditions have held (0 when they do not).
     */
    fun hint(
        sinceProgressMs: Long,
        closeForMs: Long,
        darkForMs: Long,
        hasTorch: Boolean,
        torchOn: Boolean,
        canGoWide: Boolean,
        atWidest: Boolean,
    ): ScanHint = when {
        darkForMs >= HINT_AFTER_MS && !torchOn -> if (hasTorch) ScanHint.TOO_DARK_TORCH else ScanHint.TOO_DARK
        closeForMs >= HINT_AFTER_MS -> if (canGoWide && !atWidest) ScanHint.MOVE_BACK_OR_WIDE else ScanHint.MOVE_BACK
        sinceProgressMs >= TAP_HINT_AFTER_MS -> ScanHint.TAP_TO_FOCUS
        else -> ScanHint.POINT
    }

    /**
     * Whether to ask for a focus sweep on the box now. Never while the lens is
     * already searching, never sooner than [backoffMs] after the last read,
     * tap or sweep; then only when the camera says it is not in focus, or the
     * picture has gone soft against the sharpest it has been. With no AF
     * state from the camera, the back-off alone decides.
     */
    fun shouldRefocus(
        sinceLastFocusEventMs: Long,
        backoffMs: Long,
        afState: Int?,
        sharpness: Double,
        peakSharpness: Double,
    ): Boolean {
        if (sinceLastFocusEventMs < backoffMs) return false
        if (afState == null) return true
        if (afState == AF_ACTIVE_SCAN || afState == AF_PASSIVE_SCAN) return false
        if (afState == AF_INACTIVE || afState == AF_PASSIVE_UNFOCUSED || afState == AF_NOT_FOCUSED_LOCKED) return true
        return peakSharpness > 0 && sharpness < peakSharpness * 0.5
    }

    fun nextBackoff(backoffMs: Long): Long = min(REFOCUS_MAX_MS, max(REFOCUS_FIRST_MS, backoffMs * 2))
}
