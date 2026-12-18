package app.mysignet.scanner

import androidx.appcompat.app.AppCompatActivity
import androidx.camera.camera2.interop.ExperimentalCamera2Interop

/**
 * At most one scanner on screen. A second open ends the first as
 * "replaced". Main thread only.
 */
@androidx.annotation.OptIn(markerClass = [ExperimentalCamera2Interop::class])
internal object QrScanner {
    private var current: QrScannerOverlay? = null

    /** The most recent scan's report, kept after it ends for "Show scanner details". Never decoded text. */
    @Volatile var lastReport: ScanReport? = null
        private set

    fun open(activity: AppCompatActivity, options: QrScanOptions, onDone: (QrScanOutcome) -> Unit) {
        current?.finish(QrScanOutcome.cancelled("replaced"))
        lateinit var overlay: QrScannerOverlay
        overlay = QrScannerOverlay(activity, options) { outcome ->
            if (current === overlay) current = null
            onDone(outcome)
        }
        current = overlay
        lastReport = overlay.report
        overlay.open()
    }

    /** Close the open scanner, if any, as cancelled for [reason]. */
    fun cancel(reason: String) {
        current?.finish(QrScanOutcome.cancelled(reason))
    }
}
