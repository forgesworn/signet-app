package app.mysignet.scanner

import java.util.Locale
import java.util.concurrent.atomic.AtomicIntegerArray
import kotlin.math.max
import kotlin.math.min

/**
 * What one scan did, for the "scanner details" a user can copy and send when
 * the camera will not read. Plain JVM, so it is unit-tested; the overlay feeds
 * it. It never holds decoded text.
 *
 * Written from the main thread, the analysis thread and the camera's capture
 * thread: each field has one writer thread, and the report is read once, as
 * text, after or during the scan.
 */
internal class ScanReport(private val openedAt: Long) {
    // Main thread.
    @Volatile var bindError: String? = null
    @Volatile var cameraId: String? = null
    @Volatile var facing: String? = null
    @Volatile var boundAfterMs: Long? = null
    @Volatile var minFocusDioptres: Float? = null
    @Volatile var zoomMin: Float? = null
    @Volatile var zoomMax: Float? = null
    @Volatile private var zoomUsedMin = Float.NaN
    @Volatile private var zoomUsedMax = Float.NaN
    @Volatile var taps = 0
    @Volatile var torchUsed = false
    @Volatile var pauses = 0
    @Volatile var outcome: String? = null
    @Volatile var durationMs: Long? = null
    private val focusResults = AtomicIntegerArray(6) // tap and refocus: focused, missed, replaced

    // Analysis thread.
    @Volatile var firstFrameAfterMs: Long? = null
    @Volatile var frameSize: String? = null
    @Volatile var rotation: Int? = null
    @Volatile private var frames = 0
    @Volatile private var firstFrameAt = 0L
    @Volatile private var lastFrameAt = 0L
    @Volatile private var decodeTotalMs = 0.0
    @Volatile private var decodeMaxMs = 0.0
    @Volatile private var lightSamples = 0
    @Volatile private var meanTotal = 0.0
    @Volatile private var peakSharpness = 0.0
    @Volatile private var lastSharpness = 0.0
    @Volatile var refocusAsked = 0
    private val hints = java.util.concurrent.ConcurrentHashMap.newKeySet<String>()

    // Capture thread.
    @Volatile var afMode: Int? = null
    @Volatile private var captures = 0
    private val afStates = AtomicIntegerArray(7)
    @Volatile private var focusSeenMin = Float.NaN
    @Volatile private var focusSeenMax = Float.NaN
    @Volatile var activeLens: String? = null

    fun frame(now: Long, decodeMs: Double) {
        if (frames == 0) firstFrameAt = now
        lastFrameAt = now
        frames++
        decodeTotalMs += decodeMs
        decodeMaxMs = max(decodeMaxMs, decodeMs)
    }

    /** Brightness and sharpness of the box, from the frames that read the box itself. */
    fun light(mean: Double, sharpness: Double) {
        lightSamples++
        meanTotal += mean
        peakSharpness = max(peakSharpness, sharpness)
        lastSharpness = sharpness
    }

    fun hint(name: String) { hints += name }

    fun capture(mode: Int?, state: Int?, focusDioptres: Float?, lens: String?) {
        captures++
        if (mode != null) afMode = mode
        if (state != null && state in 0..6) afStates.incrementAndGet(state)
        if (focusDioptres != null) {
            focusSeenMin = if (focusSeenMin.isNaN()) focusDioptres else min(focusSeenMin, focusDioptres)
            focusSeenMax = if (focusSeenMax.isNaN()) focusDioptres else max(focusSeenMax, focusDioptres)
        }
        if (lens != null) activeLens = lens
    }

    fun zoomUsed(ratio: Float) {
        zoomUsedMin = if (zoomUsedMin.isNaN()) ratio else min(zoomUsedMin, ratio)
        zoomUsedMax = if (zoomUsedMax.isNaN()) ratio else max(zoomUsedMax, ratio)
    }

    /** [focused] is null when the request was replaced by a newer one or failed to run. */
    fun focusResult(tap: Boolean, focused: Boolean?) {
        val base = if (tap) 0 else 3
        focusResults.incrementAndGet(base + when (focused) { true -> 0; false -> 1; null -> 2 })
    }

    fun end(outcome: String, now: Long) {
        if (this.outcome != null) return
        this.outcome = outcome
        durationMs = now - openedAt
    }

    fun format(): String = buildString {
        val out = outcome
        if (out == null) append("Scan still open") else append("Ended: ").append(out).append(" after ").append(seconds(durationMs ?: 0))
        append('\n')
        bindError?.let { append("  Camera did not start: ").append(it).append('\n') }
        cameraId?.let {
            append("  Camera ").append(it).append(" (").append(facing ?: "?").append(")")
            boundAfterMs?.let { ms -> append(", started ").append(ms).append(" ms after open") }
            firstFrameAfterMs?.let { ms -> append(", first frame ").append(ms).append(" ms") }
            append('\n')
        }
        if (frames > 0) {
            val span = lastFrameAt - firstFrameAt
            append("  Frames ").append(frames)
            frameSize?.let { append(" at ").append(it) }
            rotation?.let { append(", rotation ").append(it) }
            if (span > 0) append(", ").append(fmt("%.0f", (frames - 1) * 1000.0 / span)).append(" fps")
            append(", decode ").append(fmt("%.0f", decodeTotalMs / frames)).append(" ms avg, ")
                .append(fmt("%.0f", decodeMaxMs)).append(" ms max\n")
            if (lightSamples > 0) {
                append("  Light ").append(fmt("%.0f", meanTotal / lightSamples)).append("/255, sharpness peak ")
                    .append(fmt("%.0f", peakSharpness)).append(", last ").append(fmt("%.0f", lastSharpness)).append('\n')
            }
        } else if (cameraId != null) {
            append("  No frames reached the decoder\n")
        }
        if (captures > 0) {
            append("  Focus mode ").append(afModeName(afMode)).append("; ")
            append((0..6).filter { afStates.get(it) > 0 }.joinToString(", ") {
                "${afStateName(it)} ${afStates.get(it) * 100 / captures}%"
            }.ifEmpty { "no focus state reported" })
            append('\n')
            append("  Lens focus seen ")
            if (focusSeenMin.isNaN()) append("not reported") else append(fmt("%.2f", focusSeenMin)).append(" to ").append(fmt("%.2f", focusSeenMax)).append(" dioptres")
            append(", closest it can focus ").append(minFocusDioptres?.let { if (it == 0f) "fixed focus" else fmt("%.2f", it) } ?: "unknown")
            append('\n')
            activeLens?.let { append("  Active physical lens ").append(it).append('\n') }
        }
        val zMin = zoomMin
        val zMax = zoomMax
        if (zMin != null && zMax != null) {
            append("  Zoom range ").append(fmt("%.2f", zMin)).append("x to ").append(fmt("%.1f", zMax)).append("x")
            if (!zoomUsedMin.isNaN()) append(", used ").append(fmt("%.2f", zoomUsedMin)).append("x to ").append(fmt("%.2f", zoomUsedMax)).append("x")
            append('\n')
        }
        append("  Taps to focus ").append(taps).append(" (").append(results(0)).append("), auto refocus ")
            .append(refocusAsked).append(" (").append(results(3)).append(")\n")
        if (hints.isNotEmpty()) append("  Hints shown: ").append(hints.sorted().joinToString(", ")).append('\n')
        append("  Light used ").append(if (torchUsed) "yes" else "no").append(", paused ").append(pauses).append(" times\n")
    }

    private fun results(base: Int) =
        "focused ${focusResults.get(base)}, missed ${focusResults.get(base + 1)}, replaced ${focusResults.get(base + 2)}"

    private fun seconds(ms: Long) = fmt("%.1f", ms / 1000.0) + " s"

    companion object {
        fun fmt(pattern: String, value: Number): String = String.format(Locale.ROOT, pattern, value)

        // CameraMetadata constants, copied so this stays plain JVM.
        fun afModeName(mode: Int?): String = when (mode) {
            0 -> "OFF"; 1 -> "AUTO"; 2 -> "MACRO"; 3 -> "CONTINUOUS_VIDEO"; 4 -> "CONTINUOUS_PICTURE"; 5 -> "EDOF"
            null -> "not reported"; else -> "mode $mode"
        }

        fun afStateName(state: Int): String = when (state) {
            0 -> "inactive"; 1 -> "passive scan"; 2 -> "passive focused"; 3 -> "active scan"
            4 -> "focused locked"; 5 -> "not focused locked"; 6 -> "passive unfocused"; else -> "state $state"
        }

        fun hardwareLevelName(level: Int?): String = when (level) {
            0 -> "LIMITED"; 1 -> "FULL"; 2 -> "LEGACY"; 3 -> "LEVEL_3"; 4 -> "EXTERNAL"
            null -> "unknown"; else -> "level $level"
        }
    }
}
