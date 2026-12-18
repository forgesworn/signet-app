package app.mysignet.scanner

import android.annotation.SuppressLint
import android.content.ClipboardManager
import android.content.Context
import android.content.res.ColorStateList
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.hardware.camera2.CameraCaptureSession
import android.hardware.camera2.CameraCharacteristics
import android.hardware.camera2.CaptureRequest
import android.hardware.camera2.CaptureResult
import android.hardware.camera2.TotalCaptureResult
import android.os.Build
import android.os.SystemClock
import android.util.Log
import android.util.Size
import android.util.TypedValue
import android.view.GestureDetector
import android.view.Gravity
import android.view.HapticFeedbackConstants
import android.view.MotionEvent
import android.view.ScaleGestureDetector
import android.view.View
import android.view.ViewGroup
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.widget.FrameLayout
import android.widget.ImageButton
import android.widget.LinearLayout
import android.widget.SeekBar
import android.widget.TextView
import androidx.activity.OnBackPressedCallback
import androidx.appcompat.app.AppCompatActivity
import androidx.camera.camera2.interop.Camera2CameraInfo
import androidx.camera.camera2.interop.Camera2Interop
import androidx.camera.camera2.interop.ExperimentalCamera2Interop
import androidx.camera.core.Camera
import androidx.camera.core.CameraSelector
import androidx.camera.core.FocusMeteringAction
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.ImageProxy
import androidx.camera.core.Preview
import androidx.camera.core.UseCaseGroup
import androidx.camera.core.ZoomState
import androidx.camera.core.resolutionselector.AspectRatioStrategy
import androidx.camera.core.resolutionselector.ResolutionSelector
import androidx.camera.core.resolutionselector.ResolutionStrategy
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
import androidx.core.content.ContextCompat
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.Observer
import app.mysignet.R
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import kotlin.math.max

/** What the page asked for. [idleMs]: with nothing read and no touch for this long, the camera pauses. */
internal data class QrScanOptions(val allowPaste: Boolean, val idleMs: Long)

/** How a scan ended. Exactly one of [text] and [reason] is set. */
internal data class QrScanOutcome(val text: String?, val source: String?, val reason: String?) {
    companion object {
        fun read(text: String, source: String) = QrScanOutcome(text, source, null)
        fun cancelled(reason: String) = QrScanOutcome(null, null, reason)
    }
}

/**
 * The full-screen QR scanner, laid over the WebView inside MainActivity.
 *
 * It is a view, not an Activity, on purpose: the page locks the identity the
 * moment it is hidden, and a second Activity would hide it. Over the WebView
 * the page stays visible and unlocked underneath; leaving the app (onStop)
 * closes the scanner, so the lock then works as before.
 *
 * CameraX preview and analysis at 1080p share one viewport, so the box drawn
 * on screen is the region decoded, at the sensor's own resolution. Pinch and
 * the controls zoom, a tap focuses there, a double tap toggles 1x and 2x.
 * Only the decoded text leaves the scanner; the page validates it.
 *
 * It opens at 1x, unlike the web scanner's 1.6x: a phone that switches to a
 * close-focus lens by itself (the Pixel Pros) only does so at 1x, and 1x
 * keeps a near code inside the box. The chips, slider and pinch go from there.
 */
@SuppressLint("ViewConstructor")
@androidx.annotation.OptIn(markerClass = [ExperimentalCamera2Interop::class])
internal class QrScannerOverlay(
    private val activity: AppCompatActivity,
    private val options: QrScanOptions,
    private val onDone: (QrScanOutcome) -> Unit,
) : FrameLayout(activity) {
    private val previewView = PreviewView(activity)
    private val mask = ScanMaskView(activity)
    private val topBar = LinearLayout(activity)
    private val bottomPanel = LinearLayout(activity)
    private val hintView = TextView(activity)
    private val chips = LinearLayout(activity)
    private val zoomRow = LinearLayout(activity)
    private val seek = SeekBar(activity)
    private val torchButton = ImageButton(activity)
    private val pausedView = TextView(activity)

    private val executor: ExecutorService = Executors.newSingleThreadExecutor()
    private val reader = FrameReader(maxCodes = 4)
    private var lum = ByteArray(0)

    private var provider: ProcessCameraProvider? = null
    private var camera: Camera? = null
    private var preview: Preview? = null
    private var analysis: ImageAnalysis? = null
    private var zoomObserver: Observer<ZoomState>? = null
    private var torchObserver: Observer<Int>? = null

    @Volatile private var finished = false
    @Volatile private var delivering = false
    @Volatile private var paused = false

    // Main thread writes, analysis thread reads.
    @Volatile private var viewW = 0
    @Volatile private var viewH = 0
    @Volatile private var boxL = 0.0
    @Volatile private var boxT = 0.0
    @Volatile private var boxR = 0.0
    @Volatile private var boxB = 0.0
    @Volatile private var zoomMin = 1f
    @Volatile private var zoomMax = 1f
    @Volatile private var zoomNow = 1f
    @Volatile private var hasFlash = false
    @Volatile private var torchOn = false
    @Volatile private var minFocusDioptres: Float? = null
    @Volatile private var lastProgressAt = SystemClock.elapsedRealtime()
    @Volatile private var lastFocusEventAt = SystemClock.elapsedRealtime()
    @Volatile private var backoffMs = QrScanPolicy.REFOCUS_FIRST_MS

    // Camera capture results.
    @Volatile private var afState: Int? = null
    @Volatile private var focusDioptres: Float? = null

    // Analysis thread only.
    private var frameIndex = 0
    private var darkSince = 0L
    private var closeSince = 0L
    private var peakSharpness = 0.0
    private var shownHint: ScanHint? = null
    private var statStart = 0L
    private var statFrames = 0
    private var statDecode = 0.0
    private var statMax = 0.0

    private val openedAt = SystemClock.elapsedRealtime()
    /** What this scan did, for "Show scanner details". Never decoded text. */
    internal val report = ScanReport(openedAt)
    @Volatile private var firstFrameLogged = false
    private var presets: List<Float> = emptyList()
    private var draggingSlider = false
    private var scaling = false
    private var scaleEndedAt = 0L

    private val back = object : OnBackPressedCallback(true) {
        override fun handleOnBackPressed() = finish(QrScanOutcome.cancelled("back"))
    }
    private val lifecycleObserver = LifecycleEventObserver { _, event ->
        if (event == Lifecycle.Event.ON_STOP) finish(QrScanOutcome.cancelled("background"))
    }
    private val idleRunnable = Runnable { pause() }

    private val captureCallback = object : CameraCaptureSession.CaptureCallback() {
        override fun onCaptureCompleted(session: CameraCaptureSession, request: CaptureRequest, result: TotalCaptureResult) {
            afState = result.get(CaptureResult.CONTROL_AF_STATE)
            focusDioptres = result.get(CaptureResult.LENS_FOCUS_DISTANCE)
            runCatching {
                report.capture(
                    result.get(CaptureResult.CONTROL_AF_MODE),
                    afState,
                    focusDioptres,
                    if (Build.VERSION.SDK_INT >= 29) result.get(CaptureResult.LOGICAL_MULTI_CAMERA_ACTIVE_PHYSICAL_ID) else null,
                )
            }
        }
    }

    init {
        ViewCompat.setAccessibilityPaneTitle(this, "QR scanner")
        setBackgroundColor(Color.BLACK)
        keepScreenOn = true
        isClickable = true
        buildViews()
    }

    // ---- lifecycle ----

    fun open() {
        val content = activity.findViewById<ViewGroup>(android.R.id.content)
        content.addView(this, LayoutParams(MATCH_PARENT, MATCH_PARENT))
        activity.onBackPressedDispatcher.addCallback(back)
        activity.lifecycle.addObserver(lifecycleObserver)
        ViewCompat.requestApplyInsets(this)
        val future = ProcessCameraProvider.getInstance(activity)
        future.addListener({
            if (finished) return@addListener
            provider = runCatching { future.get() }.getOrNull()
            if (provider == null) {
                report.bindError = "camera provider unavailable"
                finish(QrScanOutcome.cancelled("camera")); return@addListener
            }
            whenLaidOut { bind() }
        }, ContextCompat.getMainExecutor(activity))
        resetIdle()
    }

    /** Ends the scan once: releases the camera, removes the view and reports [outcome]. */
    fun finish(outcome: QrScanOutcome) {
        if (finished) return
        finished = true
        report.end(outcome.reason ?: "read (${outcome.source})", SystemClock.elapsedRealtime())
        removeCallbacks(idleRunnable)
        back.remove()
        activity.lifecycle.removeObserver(lifecycleObserver)
        unbind()
        executor.shutdown()
        (parent as? ViewGroup)?.removeView(this)
        onDone(outcome)
    }

    private fun bind() {
        if (finished || paused) return
        val p = provider ?: return
        val selector = when {
            runCatching { p.hasCamera(CameraSelector.DEFAULT_BACK_CAMERA) }.getOrDefault(false) -> CameraSelector.DEFAULT_BACK_CAMERA
            runCatching { p.hasCamera(CameraSelector.DEFAULT_FRONT_CAMERA) }.getOrDefault(false) -> CameraSelector.DEFAULT_FRONT_CAMERA
            else -> { report.bindError = "no camera found"; finish(QrScanOutcome.cancelled("camera")); return }
        }
        val pv = preview ?: buildPreview().also { preview = it }
        val an = analysis ?: buildAnalysis().also { analysis = it }
        val group = UseCaseGroup.Builder().addUseCase(pv).addUseCase(an)
        previewView.viewPort?.let { group.setViewPort(it) }
        val cam = try {
            p.bindToLifecycle(activity, selector, group.build())
        } catch (e: Exception) {
            log("bind failed: ${e.javaClass.simpleName}")
            report.bindError = e.javaClass.simpleName
            finish(QrScanOutcome.cancelled("camera"))
            return
        }
        camera = cam
        log("bound ${SystemClock.elapsedRealtime() - openedAt} ms after open")
        report.cameraId = runCatching { Camera2CameraInfo.from(cam.cameraInfo).cameraId }.getOrNull() ?: "?"
        report.facing = if (selector == CameraSelector.DEFAULT_BACK_CAMERA) "back" else "front"
        report.boundAfterMs = SystemClock.elapsedRealtime() - openedAt
        lastFocusEventAt = SystemClock.elapsedRealtime()
        backoffMs = QrScanPolicy.REFOCUS_FIRST_MS
        minFocusDioptres = runCatching {
            Camera2CameraInfo.from(cam.cameraInfo).getCameraCharacteristic(CameraCharacteristics.LENS_INFO_MINIMUM_FOCUS_DISTANCE)
        }.getOrNull()
        report.minFocusDioptres = minFocusDioptres
        hasFlash = cam.cameraInfo.hasFlashUnit()
        torchButton.visibility = if (hasFlash) View.VISIBLE else View.INVISIBLE
        val zo = Observer<ZoomState> { onZoom(it) }
        zoomObserver = zo
        cam.cameraInfo.zoomState.observe(activity, zo)
        val to = Observer<Int> { state -> setTorchUi(state == androidx.camera.core.TorchState.ON) }
        torchObserver = to
        cam.cameraInfo.torchState.observe(activity, to)
    }

    /** The viewport (and so the decoded box) needs the preview laid out. */
    private fun whenLaidOut(action: () -> Unit) {
        if (previewView.width > 0 && previewView.height > 0 && previewView.isAttachedToWindow) { action(); return }
        previewView.addOnLayoutChangeListener(object : View.OnLayoutChangeListener {
            override fun onLayoutChange(v: View, l: Int, t: Int, r: Int, b: Int, ol: Int, ot: Int, or: Int, ob: Int) {
                if (v.width == 0 || v.height == 0) return
                v.removeOnLayoutChangeListener(this)
                v.post(action)
            }
        })
    }

    /**
     * Expose for the box rather than the whole scene, once frames flow (the
     * camera refuses metering before it is open): a lit phone screen otherwise
     * burns out against a dim room. Focus stays continuous.
     */
    private fun meterBox() = meter(mask.box.centerX(), mask.box.centerY(), FocusMeteringAction.FLAG_AE, 0)

    private fun unbind() {
        val cam = camera
        if (cam != null) {
            zoomObserver?.let { cam.cameraInfo.zoomState.removeObserver(it) }
            torchObserver?.let { cam.cameraInfo.torchState.removeObserver(it) }
        }
        zoomObserver = null
        torchObserver = null
        val p = provider
        val pv = preview
        val an = analysis
        if (p != null) {
            if (pv != null) runCatching { p.unbind(pv) }
            if (an != null) runCatching { p.unbind(an) }
        }
        camera = null
    }

    private fun buildPreview(): Preview {
        val builder = Preview.Builder().setResolutionSelector(
            ResolutionSelector.Builder()
                .setAspectRatioStrategy(AspectRatioStrategy.RATIO_16_9_FALLBACK_AUTO_STRATEGY)
                .build(),
        )
        Camera2Interop.Extender(builder).setSessionCaptureCallback(captureCallback)
        return builder.build().also { it.setSurfaceProvider(previewView.surfaceProvider) }
    }

    private fun buildAnalysis(): ImageAnalysis {
        val an = ImageAnalysis.Builder()
            .setResolutionSelector(
                ResolutionSelector.Builder()
                    .setAspectRatioStrategy(AspectRatioStrategy.RATIO_16_9_FALLBACK_AUTO_STRATEGY)
                    .setResolutionStrategy(ResolutionStrategy(Size(1920, 1080), ResolutionStrategy.FALLBACK_RULE_CLOSEST_LOWER_THEN_HIGHER))
                    .build(),
            )
            .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST)
            .build()
        an.setAnalyzer(executor) { analyse(it) }
        return an
    }

    // ---- analysis (executor thread) ----

    private fun analyse(image: ImageProxy) {
        try {
            if (finished || delivering || paused) return
            val vw = viewW
            val vh = viewH
            if (vw <= 0 || vh <= 0) return
            val plane = image.planes[0]
            val buf = plane.buffer
            buf.rewind()
            val n = buf.remaining()
            if (lum.size < n) lum = ByteArray(n)
            buf.get(lum, 0, n)
            val now = SystemClock.elapsedRealtime()
            if (!firstFrameLogged) {
                firstFrameLogged = true
                log("first frame ${now - openedAt} ms after open, ${image.width}x${image.height} rotation ${image.imageInfo.rotationDegrees}")
                report.firstFrameAfterMs = now - openedAt
                report.frameSize = "${image.width}x${image.height}"
                report.rotation = image.imageInfo.rotationDegrees
                post { meterBox() }
            }
            val c = image.cropRect
            val g = FrameGeometry.of(Region(c.left, c.top, c.width(), c.height()), image.imageInfo.rotationDegrees, vw, vh)
            val box = g.viewRectToSensor(boxL, boxT, boxR, boxB, image.width, image.height)
            val boxRead = box.grown(BOX_MARGIN, image.width, image.height)
            // Every third frame looks wider, every second pixel when large, for a code bigger than the box.
            val wide = frameIndex++ % 3 == 2
            val region = if (wide) box.grown(WIDE_MARGIN, image.width, image.height) else boxRead
            val step = if (wide && max(region.width, region.height) > 1300) 2 else 1
            val t0 = System.nanoTime()
            val hits = reader.read(lum, plane.rowStride, region, step)
            val ms = (System.nanoTime() - t0) / 1e6
            stat(now, ms, region, step)
            report.frame(now, ms)
            if (!wide) report.light(reader.lastStats.mean, reader.lastStats.sharpness)
            val best = FrameReader.nearest(hits.filter { boxRead.contains(it.centre.x, it.centre.y) }, Spot(box.centreX, box.centreY))
            if (best != null) {
                delivering = true
                val outline = best.outline.map { g.sensorToView(it.x, it.y) }
                log("read in %.0f ms decode, %d ms after open, %d code(s) in view".format(ms, now - openedAt, hits.size))
                post { deliver(best.text, outline) }
                return
            }
            if (!wide) guide(now, reader.lastStats)
        } catch (t: Throwable) {
            log("analyse failed: ${t.javaClass.simpleName}")
        } finally {
            image.close()
        }
    }

    /** Hint and refocus decisions for a frame with nothing read. */
    private fun guide(now: Long, stats: FrameStats) {
        peakSharpness = max(peakSharpness * 0.995, stats.sharpness)
        darkSince = if (stats.mean < QrScanPolicy.DARK_MEAN) (if (darkSince == 0L) now else darkSince) else 0L
        val af = afState
        val close = QrScanPolicy.tooClose(focusDioptres, minFocusDioptres, af, stats.sharpness, peakSharpness)
        closeSince = if (close) (if (closeSince == 0L) now else closeSince) else 0L
        val hint = QrScanPolicy.hint(
            sinceProgressMs = now - lastProgressAt,
            closeForMs = if (closeSince == 0L) 0 else now - closeSince,
            darkForMs = if (darkSince == 0L) 0 else now - darkSince,
            hasTorch = hasFlash,
            torchOn = torchOn,
            canGoWide = zoomMin < 0.95f,
            atWidest = zoomNow <= zoomMin + 0.05f,
        )
        if (hint != shownHint) {
            shownHint = hint
            report.hint(hint.name)
            post { showHint(hint) }
        }
        if (QrScanPolicy.shouldRefocus(now - lastFocusEventAt, backoffMs, af, stats.sharpness, peakSharpness)) {
            lastFocusEventAt = now
            backoffMs = QrScanPolicy.nextBackoff(backoffMs)
            report.refocusAsked++
            post { meter(mask.box.centerX(), mask.box.centerY(), FocusMeteringAction.FLAG_AF or FocusMeteringAction.FLAG_AE, 3, tap = false) }
        }
    }

    private fun stat(now: Long, ms: Double, region: Region, step: Int) {
        if (!Log.isLoggable(TAG, Log.DEBUG)) return
        if (statStart == 0L) statStart = now
        statFrames++
        statDecode += ms
        if (ms > statMax) statMax = ms
        if (now - statStart >= 1000) {
            val fps = statFrames * 1000.0 / (now - statStart)
            Log.d(TAG, "stat %.0f fps, decode %.0f ms avg %.0f max, region %dx%d/%d, zoom %.2f, af %s, focus %s".format(
                fps, statDecode / statFrames, statMax, region.width, region.height, step, zoomNow, afState, focusDioptres))
            statStart = now; statFrames = 0; statDecode = 0.0; statMax = 0.0
        }
    }

    // ---- results (main thread) ----

    private fun deliver(text: String, outline: List<Spot>) {
        if (finished) return
        mask.showRead(outline)
        hintView.text = "QR code read"
        performHapticFeedback(if (Build.VERSION.SDK_INT >= 30) HapticFeedbackConstants.CONFIRM else HapticFeedbackConstants.VIRTUAL_KEY)
        postDelayed({ finish(QrScanOutcome.read(text, "camera")) }, SUCCESS_SHOW_MS)
    }

    private fun paste() {
        touched()
        val clip = (activity.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager)?.primaryClip
        val text = clip?.takeIf { it.itemCount > 0 }?.getItemAt(0)?.coerceToText(activity)?.toString()?.trim()
        if (text.isNullOrEmpty()) {
            hintView.text = "Nothing to paste. Copy the link first."
            return
        }
        finish(QrScanOutcome.read(text.take(MAX_PASTE_CHARS), "paste"))
    }

    // ---- camera controls (main thread) ----

    /** [tap]: true for a tap, false for an automatic refocus, null for neither (not reported). */
    private fun meter(x: Float, y: Float, flags: Int, cancelAfterSeconds: Long, tap: Boolean? = null) {
        val cam = camera ?: return
        if (previewView.width == 0) return
        val point = previewView.meteringPointFactory.createPoint(x, y)
        val builder = FocusMeteringAction.Builder(point, flags)
        if (cancelAfterSeconds > 0) builder.setAutoCancelDuration(cancelAfterSeconds, TimeUnit.SECONDS) else builder.disableAutoCancel()
        runCatching {
            val future = cam.cameraControl.startFocusAndMetering(builder.build())
            if (tap != null) {
                future.addListener({
                    report.focusResult(tap, runCatching { future.get().isFocusSuccessful }.getOrNull())
                }, ContextCompat.getMainExecutor(activity))
            }
        }
    }

    private fun focusAtTap(x: Float, y: Float) {
        touched()
        lastFocusEventAt = SystemClock.elapsedRealtime()
        backoffMs = QrScanPolicy.REFOCUS_FIRST_MS
        mask.showFocusRing(x, y)
        report.taps++
        meter(x, y, FocusMeteringAction.FLAG_AF or FocusMeteringAction.FLAG_AE, 4, tap = true)
    }

    private fun setZoom(ratio: Float, by: String) {
        val cam = camera ?: return
        val target = ratio.coerceIn(zoomMin, zoomMax)
        log("zoom %.2f asked by %s".format(target, by))
        runCatching { cam.cameraControl.setZoomRatio(target) }
    }

    private fun onZoom(z: ZoomState) {
        val rangeChanged = z.minZoomRatio != zoomMin || z.maxZoomRatio != zoomMax || presets.isEmpty()
        zoomMin = z.minZoomRatio
        zoomMax = z.maxZoomRatio
        if (kotlin.math.abs(z.zoomRatio - zoomNow) > 0.01f) log("zoom now %.2f".format(z.zoomRatio))
        zoomNow = z.zoomRatio
        report.zoomMin = zoomMin
        report.zoomMax = zoomMax
        report.zoomUsed(zoomNow)
        if (rangeChanged) buildChips()
        updateChips()
        zoomRow.visibility = if (zoomMax > zoomMin + 0.05f) View.VISIBLE else View.GONE
        if (!draggingSlider) seek.progress = QrScanPolicy.zoomToSlider(zoomNow, zoomMin, zoomMax)
    }

    private fun toggleTorch() {
        touched()
        val cam = camera ?: return
        report.torchUsed = true
        runCatching { cam.cameraControl.enableTorch(!torchOn) }
    }

    private fun setTorchUi(on: Boolean) {
        torchOn = on
        torchButton.isSelected = on
        torchButton.contentDescription = if (on) "Turn off the light" else "Turn on the light"
        torchButton.background = circle(if (on) Color.WHITE else Color.argb(150, 0, 0, 0))
        torchButton.imageTintList = ColorStateList.valueOf(if (on) Color.BLACK else Color.WHITE)
    }

    // ---- idle ----

    private fun touched() {
        lastProgressAt = SystemClock.elapsedRealtime()
        resetIdle()
    }

    private fun resetIdle() {
        removeCallbacks(idleRunnable)
        if (!paused && !finished) postDelayed(idleRunnable, options.idleMs)
    }

    private fun pause() {
        if (finished || paused || delivering) return
        paused = true
        report.pauses++
        unbind()
        pausedView.text = PAUSED_TEXT
        pausedView.visibility = View.VISIBLE
    }

    private fun resume() {
        if (!paused || finished) return
        paused = false
        firstFrameLogged = false
        pausedView.visibility = View.GONE
        lastProgressAt = SystemClock.elapsedRealtime()
        bind()
        resetIdle()
    }

    // ---- views ----

    private fun showHint(h: ScanHint) {
        hintView.text = when (h) {
            ScanHint.POINT -> "Point at a QR code"
            ScanHint.TAP_TO_FOCUS -> "Tap the code to focus"
            ScanHint.MOVE_BACK -> "Too close to focus. Move back a little"
            ScanHint.MOVE_BACK_OR_WIDE -> "Too close to focus. Move back, or tap ${QrScanPolicy.presetLabel(zoomMin)}"
            ScanHint.TOO_DARK -> "Too dark. Find more light"
            ScanHint.TOO_DARK_TORCH -> "Too dark. Tap the light"
        }
    }

    private fun buildChips() {
        presets = QrScanPolicy.zoomPresets(zoomMin, zoomMax)
        chips.removeAllViews()
        chips.visibility = if (presets.size > 1) View.VISIBLE else View.GONE
        for (z in presets) {
            val chip = TextView(activity).apply {
                text = QrScanPolicy.presetLabel(z)
                tag = z
                gravity = Gravity.CENTER
                textSize = 14f
                typeface = Typeface.DEFAULT_BOLD
                minWidth = dp(48)
                minHeight = dp(48)
                setPadding(dp(10), 0, dp(10), 0)
                contentDescription = "Zoom ${QrScanPolicy.presetLabel(z)}"
                setOnClickListener { touched(); setZoom(z, "chip") }
            }
            chips.addView(chip, LinearLayout.LayoutParams(WRAP_CONTENT, dp(48)).apply { marginStart = dp(4); marginEnd = dp(4) })
        }
    }

    private fun updateChips() {
        val active = QrScanPolicy.activePreset(presets, zoomNow)
        // The chip just below the current zoom shows the free level, as camera apps do.
        val nearest = presets.lastOrNull { it <= zoomNow + 0.05f } ?: presets.firstOrNull()
        for (i in 0 until chips.childCount) {
            val chip = chips.getChildAt(i) as TextView
            val z = chip.tag as Float
            val on = z == active || (active == null && z == nearest)
            chip.text = if (on && active == null) QrScanPolicy.zoomLabel(zoomNow) else QrScanPolicy.presetLabel(z)
            chip.setTextColor(if (on) Color.rgb(255, 214, 10) else Color.WHITE)
            chip.background = pill(if (on) Color.argb(200, 0, 0, 0) else Color.argb(120, 0, 0, 0))
            chip.isSelected = on
        }
    }

    @SuppressLint("ClickableViewAccessibility")
    private fun buildViews() {
        previewView.implementationMode = PreviewView.ImplementationMode.COMPATIBLE
        previewView.scaleType = PreviewView.ScaleType.FILL_CENTER
        previewView.importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
        addView(previewView, LayoutParams(MATCH_PARENT, MATCH_PARENT))

        mask.contentDescription = "Camera. Point it at a QR code. Tap to focus, pinch to zoom."
        mask.onBoxChanged = {
            viewW = mask.width
            viewH = mask.height
            boxL = mask.box.left.toDouble(); boxT = mask.box.top.toDouble()
            boxR = mask.box.right.toDouble(); boxB = mask.box.bottom.toDouble()
        }
        val scale = ScaleGestureDetector(activity, object : ScaleGestureDetector.SimpleOnScaleGestureListener() {
            override fun onScaleBegin(d: ScaleGestureDetector): Boolean { scaling = true; touched(); return true }
            override fun onScale(d: ScaleGestureDetector): Boolean { setZoom(zoomNow * d.scaleFactor, "pinch"); return true }
            override fun onScaleEnd(d: ScaleGestureDetector) { scaling = false; scaleEndedAt = SystemClock.elapsedRealtime() }
        })
        val gestures = GestureDetector(activity, object : GestureDetector.SimpleOnGestureListener() {
            override fun onDown(e: MotionEvent): Boolean = true
            override fun onSingleTapUp(e: MotionEvent): Boolean {
                // A pinch ends with a finger lifting: that is not a tap.
                if (scaling || SystemClock.elapsedRealtime() - scaleEndedAt < 300) return false
                focusAtTap(e.x, e.y)
                return true
            }
            override fun onDoubleTap(e: MotionEvent): Boolean {
                touched()
                setZoom(QrScanPolicy.doubleTapZoom(zoomNow, zoomMin, zoomMax), "double tap")
                return true
            }
        })
        mask.setOnTouchListener { v, ev ->
            scale.onTouchEvent(ev)
            if (ev.pointerCount == 1 && !scaling) gestures.onTouchEvent(ev)
            if (ev.actionMasked == MotionEvent.ACTION_UP) v.performClick()
            true
        }
        addView(mask, LayoutParams(MATCH_PARENT, MATCH_PARENT))

        // Top: close on the left, the light on the right.
        topBar.orientation = LinearLayout.HORIZONTAL
        topBar.gravity = Gravity.CENTER_VERTICAL
        topBar.setPadding(dp(12), dp(8), dp(12), dp(8))
        val close = ImageButton(activity).apply {
            setImageResource(R.drawable.ic_scan_close)
            imageTintList = ColorStateList.valueOf(Color.WHITE)
            background = circle(Color.argb(150, 0, 0, 0))
            contentDescription = "Close the scanner"
            setOnClickListener { finish(QrScanOutcome.cancelled("closed")) }
        }
        topBar.addView(close, LinearLayout.LayoutParams(dp(48), dp(48)))
        topBar.addView(View(activity), LinearLayout.LayoutParams(0, 1, 1f))
        torchButton.setImageResource(R.drawable.ic_scan_torch)
        torchButton.setOnClickListener { toggleTorch() }
        torchButton.visibility = View.INVISIBLE
        setTorchUi(false)
        topBar.addView(torchButton, LinearLayout.LayoutParams(dp(48), dp(48)))
        addView(topBar, LayoutParams(MATCH_PARENT, WRAP_CONTENT, Gravity.TOP))

        // Bottom: the hint, zoom chips, the zoom slider, and Paste where the page allows it.
        bottomPanel.orientation = LinearLayout.VERTICAL
        bottomPanel.gravity = Gravity.CENTER_HORIZONTAL
        bottomPanel.setPadding(dp(16), dp(8), dp(16), dp(16))
        hintView.apply {
            text = "Point at a QR code"
            setTextColor(Color.WHITE)
            textSize = 15f
            gravity = Gravity.CENTER
            setPadding(dp(14), dp(8), dp(14), dp(8))
            background = pill(Color.argb(150, 0, 0, 0))
            accessibilityLiveRegion = View.ACCESSIBILITY_LIVE_REGION_POLITE
        }
        bottomPanel.addView(hintView, LinearLayout.LayoutParams(WRAP_CONTENT, WRAP_CONTENT).apply { bottomMargin = dp(14) })

        chips.orientation = LinearLayout.HORIZONTAL
        chips.gravity = Gravity.CENTER
        chips.visibility = View.GONE
        bottomPanel.addView(chips, LinearLayout.LayoutParams(WRAP_CONTENT, WRAP_CONTENT).apply { bottomMargin = dp(8) })

        zoomRow.orientation = LinearLayout.HORIZONTAL
        zoomRow.gravity = Gravity.CENTER_VERTICAL
        zoomRow.visibility = View.GONE
        zoomRow.background = pill(Color.argb(120, 0, 0, 0))
        zoomRow.setPadding(dp(4), 0, dp(4), 0)
        val minus = stepButton("−", "Zoom out") { touched(); setZoom(QrScanPolicy.stepZoom(zoomNow, zoomMin, zoomMax, -1), "minus") }
        val plus = stepButton("+", "Zoom in") { touched(); setZoom(QrScanPolicy.stepZoom(zoomNow, zoomMin, zoomMax, 1), "plus") }
        seek.max = 1000
        seek.contentDescription = "Camera zoom"
        seek.progressTintList = ColorStateList.valueOf(Color.WHITE)
        seek.thumbTintList = ColorStateList.valueOf(Color.WHITE)
        seek.setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
            override fun onProgressChanged(s: SeekBar, p: Int, fromUser: Boolean) {
                if (fromUser) { touched(); setZoom(QrScanPolicy.sliderToZoom(p, zoomMin, zoomMax), "slider") }
            }
            override fun onStartTrackingTouch(s: SeekBar) { draggingSlider = true }
            override fun onStopTrackingTouch(s: SeekBar) { draggingSlider = false }
        })
        zoomRow.addView(minus, LinearLayout.LayoutParams(dp(48), dp(48)))
        zoomRow.addView(seek, LinearLayout.LayoutParams(0, dp(48), 1f))
        zoomRow.addView(plus, LinearLayout.LayoutParams(dp(48), dp(48)))
        bottomPanel.addView(zoomRow, LinearLayout.LayoutParams(MATCH_PARENT, dp(48)))

        if (options.allowPaste) {
            val pasteButton = TextView(activity).apply {
                text = "Paste a link"
                setTextColor(Color.WHITE)
                textSize = 15f
                typeface = Typeface.DEFAULT_BOLD
                gravity = Gravity.CENTER
                minHeight = dp(48)
                setPadding(dp(20), 0, dp(20), 0)
                background = pill(Color.argb(150, 0, 0, 0))
                setOnClickListener { paste() }
            }
            bottomPanel.addView(pasteButton, LinearLayout.LayoutParams(WRAP_CONTENT, dp(48)).apply { topMargin = dp(12) })
        }
        addView(bottomPanel, LayoutParams(MATCH_PARENT, WRAP_CONTENT, Gravity.BOTTOM))

        pausedView.apply {
            text = PAUSED_TEXT
            accessibilityLiveRegion = View.ACCESSIBILITY_LIVE_REGION_POLITE
            setTextColor(Color.WHITE)
            textSize = 17f
            gravity = Gravity.CENTER
            setBackgroundColor(Color.argb(225, 5, 7, 11))
            visibility = View.GONE
            setOnClickListener { resume() }
        }
        addView(pausedView, LayoutParams(MATCH_PARENT, MATCH_PARENT))
        // The close button stays usable over the paused screen.
        topBar.bringToFront()

        ViewCompat.setOnApplyWindowInsetsListener(this) { _, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
            topBar.setPadding(dp(12) + bars.left, dp(8) + bars.top, dp(12) + bars.right, dp(8))
            bottomPanel.setPadding(dp(16) + bars.left, dp(8), dp(16) + bars.right, dp(16) + bars.bottom)
            insets
        }
    }

    private fun stepButton(label: String, description: String, onClick: () -> Unit) = TextView(activity).apply {
        text = label
        setTextColor(Color.WHITE)
        textSize = 22f
        gravity = Gravity.CENTER
        contentDescription = description
        setOnClickListener { onClick() }
    }

    private fun pill(color: Int) = GradientDrawable().apply { setColor(color); cornerRadius = dp(24).toFloat() }

    private fun circle(color: Int) = GradientDrawable().apply { shape = GradientDrawable.OVAL; setColor(color) }

    override fun dispatchTouchEvent(ev: MotionEvent): Boolean {
        if (ev.actionMasked == MotionEvent.ACTION_DOWN || ev.actionMasked == MotionEvent.ACTION_POINTER_DOWN) {
            log("touch down at %.0f,%.0f, %d pointer(s)".format(ev.x, ev.y, ev.pointerCount))
        }
        return super.dispatchTouchEvent(ev)
    }

    private fun dp(v: Int): Int = TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v.toFloat(), resources.displayMetrics).toInt()

    private fun log(message: String) {
        if (Log.isLoggable(TAG, Log.DEBUG)) Log.d(TAG, message)
    }

    companion object {
        private const val TAG = "SignetScan"
        private const val PAUSED_TEXT = "Camera paused to save battery.\nTap to scan."
        /** The decoded region reaches this far past the drawn box, as a fraction of its side. */
        private const val BOX_MARGIN = 0.12
        private const val WIDE_MARGIN = 0.6
        private const val SUCCESS_SHOW_MS = 120L
        /** The page caps QR input at 8192 bytes; a paste longer than this is not a code. */
        private const val MAX_PASTE_CHARS = 8192
    }
}
