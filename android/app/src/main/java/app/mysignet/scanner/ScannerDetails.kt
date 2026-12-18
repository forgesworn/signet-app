package app.mysignet.scanner

import android.content.Context
import android.hardware.camera2.CameraCharacteristics
import android.hardware.camera2.CameraManager
import android.os.Build

/**
 * The text behind "Show scanner details": the phone, the last scan and the
 * cameras the phone offers to apps. The user reads it before copying it, and
 * it holds no decoded text and nothing about keys. Every camera query is
 * guarded: an odd device must not turn a request for details into a crash.
 */
internal object ScannerDetails {
    fun describe(context: Context): String = buildString {
        append("My Signet scanner details\n")
        val version = runCatching {
            @Suppress("DEPRECATION")
            context.packageManager.getPackageInfo(context.packageName, 0).versionName
        }.getOrNull() ?: "?"
        append("App ").append(version).append(", Android ").append(Build.VERSION.RELEASE)
            .append(" (SDK ").append(Build.VERSION.SDK_INT).append("), ")
            .append(Build.MANUFACTURER).append(' ').append(Build.MODEL).append("\n\n")
        val report = QrScanner.lastReport
        append("Last native scan: ")
        if (report == null) append("none since the app started\n") else append(runCatching { report.format() }.getOrElse { "could not be read (${it.javaClass.simpleName})\n" })
        append('\n')
        append(runCatching { cameras(context) }.getOrElse { "Cameras: could not be listed (${it.javaClass.simpleName})\n" })
    }

    private fun cameras(context: Context): String = buildString {
        val manager = context.getSystemService(Context.CAMERA_SERVICE) as CameraManager
        val ids = manager.cameraIdList
        append("Cameras offered to apps: ").append(ids.size).append('\n')
        for (id in ids) {
            append(runCatching { camera(manager, id) }.getOrElse { "  $id: could not be read (${it.javaClass.simpleName})\n" })
        }
    }

    private fun camera(manager: CameraManager, id: String): String = buildString {
        val c = manager.getCameraCharacteristics(id)
        val facing = when (c.get(CameraCharacteristics.LENS_FACING)) {
            CameraCharacteristics.LENS_FACING_BACK -> "back"
            CameraCharacteristics.LENS_FACING_FRONT -> "front"
            CameraCharacteristics.LENS_FACING_EXTERNAL -> "external"
            else -> "?"
        }
        append("  ").append(id).append(' ').append(facing)
        append(", ").append(ScanReport.hardwareLevelName(c.get(CameraCharacteristics.INFO_SUPPORTED_HARDWARE_LEVEL)))
        append(", focus modes ").append(c.get(CameraCharacteristics.CONTROL_AF_AVAILABLE_MODES)?.joinToString("/") { ScanReport.afModeName(it) } ?: "?")
        append(", ").append(lens(c))
        if (Build.VERSION.SDK_INT >= 30) {
            c.get(CameraCharacteristics.CONTROL_ZOOM_RATIO_RANGE)?.let {
                append(", zoom ").append(ScanReport.fmt("%.2f", it.lower)).append("x to ").append(ScanReport.fmt("%.1f", it.upper)).append('x')
            }
        }
        append('\n')
        if (Build.VERSION.SDK_INT >= 28) {
            for (physical in c.physicalCameraIds) {
                val p = runCatching { manager.getCameraCharacteristics(physical) }.getOrNull()
                append("    lens ").append(physical).append(": ").append(if (p == null) "could not be read" else lens(p)).append('\n')
            }
        }
    }

    private fun lens(c: CameraCharacteristics): String {
        val closest = c.get(CameraCharacteristics.LENS_INFO_MINIMUM_FOCUS_DISTANCE)
        val focal = c.get(CameraCharacteristics.LENS_INFO_AVAILABLE_FOCAL_LENGTHS)
        val closestText = when {
            closest == null -> "closest focus unknown"
            closest == 0f -> "fixed focus"
            else -> "closest focus " + ScanReport.fmt("%.2f", closest) + " dioptres"
        }
        return closestText + ", focal " + (focal?.joinToString("/") { ScanReport.fmt("%.1f", it) } ?: "?") + " mm"
    }
}
