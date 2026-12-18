package app.mysignet

import android.Manifest
import android.app.Activity
import android.bluetooth.BluetoothAdapter
import android.content.ActivityNotFoundException
import android.content.BroadcastReceiver
import android.content.Context
import android.content.IntentFilter
import android.nfc.NfcAdapter
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.os.VibrationEffect
import android.os.Vibrator
import android.view.WindowManager
import android.provider.Settings
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import android.graphics.Bitmap
import android.graphics.Canvas
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import androidx.biometric.BiometricManager
import androidx.biometric.BiometricManager.Authenticators.BIOMETRIC_STRONG
import androidx.biometric.BiometricPrompt
import androidx.core.content.ContextCompat
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import androidx.activity.result.ActivityResult
import com.getcapacitor.PermissionState
import com.getcapacitor.annotation.ActivityCallback
import com.getcapacitor.annotation.CapacitorPlugin
import com.getcapacitor.annotation.Permission
import com.getcapacitor.annotation.PermissionCallback
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

@CapacitorPlugin(
    name = "SignetNative",
    permissions = [
        Permission(strings = [Manifest.permission.CAMERA], alias = "camera"),
        // Android 12+ Nearby devices. Scan is declared neverForLocation.
        Permission(
            strings = [Manifest.permission.BLUETOOTH_SCAN, Manifest.permission.BLUETOOTH_ADVERTISE, Manifest.permission.BLUETOOTH_CONNECT],
            alias = "nearby",
        ),
    ]
)
class SignetNativePlugin : Plugin() {

    private val savingWrappedBackup = java.util.concurrent.atomic.AtomicBoolean(false)

    /** Save only a new, owner-selected encrypted file, with no storage permission or plaintext key. */
    @PluginMethod
    fun saveWrappedBackup(call: PluginCall) {
        val record = call.getString("record")
        if (record == null || !WrappedBackupDocument.validRecord(record)) {
            call.reject("Invalid encrypted backup file"); return
        }
        if (!savingWrappedBackup.compareAndSet(false, true)) {
            call.reject("A backup save is already open"); return
        }
        try {
            startActivityForResult(call, WrappedBackupDocument.createIntent(record), "saveWrappedBackupResult")
        } catch (_: Exception) {
            savingWrappedBackup.set(false)
            call.reject("Cannot open the backup file picker")
        }
    }

    @ActivityCallback
    fun saveWrappedBackupResult(call: PluginCall?, result: ActivityResult) {
        if (call == null) { savingWrappedBackup.set(false); return }
        if (result.resultCode != Activity.RESULT_OK) {
            savingWrappedBackup.set(false)
            call.resolve(JSObject().put("saved", false)); return
        }
        // A document provider may be slow: keep its I/O off the activity thread.
        bridge.execute {
            try {
                val uri = result.data?.data ?: throw java.io.IOException("No document destination")
                val record = call.getString("record") ?: throw java.io.IOException("No encrypted record")
                WrappedBackupDocument.write(context.contentResolver, uri, record)
                call.resolve(JSObject().put("saved", true))
            } catch (_: Exception) {
                call.reject("Could not save and check the encrypted backup file")
            } finally { savingWrappedBackup.set(false) }
        }
    }

    companion object {
        private const val KEY_ALIAS = "signet-biometric-unlock"
        private const val PREFS = "signet_native_auth"
        private const val PREF_WRAPPED = "wrapped_master_key" // base64(iv || gcm-ct)
        /** The stored key also opens with the device credential (see BiometricPolicy). */
        private const val PREF_DEVICE_CREDENTIAL = "wrapped_key_device_credential"
        private const val GCM_TAG_BITS = 128
    }

    // ── NIP-55: requests from other apps on this phone ─────────────────────
    //
    // The web layer listens for `nip55Request`, drains what arrived before it
    // was up with `nip55Pending`, and answers each one with `nip55Respond`.
    // See Nip55Requests for the hand-over and src/lib/nip55.ts for what the
    // web layer does with a request. `nip55Withdrawn` carries the id of a
    // request whose caller gave up; the page drops it unanswered.
    private val deliverToPage: (Nip55Incoming) -> Unit = { request ->
        notifyListeners("nip55Request", incomingJson(request), true)
    }

    private val withdrawFromPage: (String) -> Unit = { id ->
        notifyListeners("nip55Withdrawn", JSObject().put("id", id), true)
    }

    private fun incomingJson(request: Nip55Incoming): JSObject = JSObject().apply {
        for ((key, value) in request.fields()) when (value) {
            null -> put(key, org.json.JSONObject.NULL)
            is Boolean -> put(key, value)
            else -> put(key, value.toString())
        }
    }

    override fun load() {
        super.load()
        Nip55Requests.attach(deliverToPage, withdrawFromPage)
        // A handshake that ended in a crash may have left the phone named "Phone".
        HandshakeName.restoreLater(context)
        // Nor should a crash leave the handshake AID offered to readers.
        HandshakeNfc.clearStale(context)
        // Tell the page when NFC or Bluetooth is switched, so the Handshake button follows it.
        // Exported: the NFC service sends its broadcast from its own process, which a
        // not-exported receiver drops (checked on device). Both actions are protected, so
        // only the platform can send them, and the receiver re-reads the state anyway.
        ContextCompat.registerReceiver(context, radioReceiver, IntentFilter().apply {
            addAction(NfcAdapter.ACTION_ADAPTER_STATE_CHANGED)
            addAction(BluetoothAdapter.ACTION_STATE_CHANGED)
        }, ContextCompat.RECEIVER_EXPORTED)
    }

    private val radioReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            notifyListeners("radioState", JSObject()
                .put("nfc", nfcState())
                .put("bluetooth", nearbyState()))
        }
    }

    // The handshake radio runs only while the app is on screen. The always-on
    // bunker keeps the WebView believing it is visible in the background (see
    // MainActivity), so the page cannot see this itself: stop here, then tell it.
    /** Whether the activity is started (on screen). The page asks once at start-up,
     * since a lifecycle event sent before it listened is not replayed. */
    @Volatile private var activityStarted = false

    @PluginMethod
    fun lifecycleState(call: PluginCall) {
        call.resolve(JSObject().put("state", if (activityStarted) "foreground" else "background"))
    }

    override fun handleOnStop() {
        super.handleOnStop()
        activityStarted = false
        nearby.pause()
        HandshakeNfc.pause()
        notifyListeners("nearbyLifecycle", JSObject().put("state", "background"))
    }

    override fun handleOnStart() {
        super.handleOnStart()
        activityStarted = true
        nearby.resume()
        HandshakeNfc.resume()
        notifyListeners("nearbyLifecycle", JSObject().put("state", "foreground"))
    }

    override fun handleOnDestroy() {
        try { context.unregisterReceiver(radioReceiver) } catch (_: IllegalArgumentException) {}
        nearby.stop()
        HandshakeNfc.stop()
        Nip55Requests.detach(deliverToPage, withdrawFromPage)
        super.handleOnDestroy()
    }

    /** Foreground screen only; does not keep keys alive when the app is hidden. */
    @PluginMethod
    fun handshakeAwake(call: PluginCall) {
        val active = call.getBoolean("active") ?: false
        activity.runOnUiThread {
            if (active) activity.window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
            else activity.window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
            call.resolve()
        }
    }

    /** The web layer counts the screens that need this; here it is on or off. */
    @PluginMethod
    fun setSecureScreen(call: PluginCall) {
        val on = call.getBoolean("on") ?: false
        activity.runOnUiThread {
            SecureScreen.apply(activity.window, on)
            call.resolve()
        }
    }

    @PluginMethod
    fun handshakeHaptic(call: PluginCall) {
        val vibrator = context.getSystemService(Context.VIBRATOR_SERVICE) as Vibrator
        val beat = call.getString("beat")
        if (beat !in listOf("tick", "double", "thud")) { call.reject("Unknown handshake beat"); return }
        // Predefined ticks were too faint during the two-phone scan test.
        // Keep the three beats distinct, with a full-strength scan pulse.
        val duration = if (beat == "tick") 65L else 180L
        val doublePattern = longArrayOf(0, 90, 120, 90)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val effect = if (beat == "double") VibrationEffect.createWaveform(doublePattern, intArrayOf(0, 255, 0, 255), -1)
            else VibrationEffect.createOneShot(duration, 255)
            vibrator.vibrate(effect)
        } else {
            @Suppress("DEPRECATION")
            vibrator.vibrate(if (beat == "double") doublePattern else longArrayOf(0, duration), -1)
        }
        call.resolve()
    }

    @PluginMethod
    fun nip55Pending(call: PluginCall) {
        val requests = com.getcapacitor.JSArray()
        for (request in Nip55Requests.drain()) requests.put(incomingJson(request))
        call.resolve(JSObject().put("requests", requests))
    }

    /** The page's Page Lifecycle `freeze` / `resume`; see Nip55Requests.pageAnswering. */
    @PluginMethod
    fun nip55PageFrozen(call: PluginCall) {
        Nip55Requests.pageFrozen(call.getBoolean("frozen") ?: false)
        call.resolve()
    }

    @PluginMethod
    fun nip55Respond(call: PluginCall) {
        Nip55Requests.answer(
            call.getString("id") ?: "",
            Nip55Answer(
                status = call.getString("status") ?: "rejected",
                result = call.getString("result")?.takeIf { it.isNotEmpty() },
                event = call.getString("event")?.takeIf { it.isNotEmpty() },
            ),
        )
        call.resolve()
    }

    // ── Biometric availability ────────────────────────────────────────────
    @PluginMethod
    fun isBiometricAvailable(call: PluginCall) {
        // Below Android 11 no usable key can be made (see BiometricPolicy): PIN only.
        val ok = BiometricPolicy.biometricSupported(Build.VERSION.SDK_INT) &&
            BiometricManager.from(context)
                .canAuthenticate(BIOMETRIC_STRONG) == BiometricManager.BIOMETRIC_SUCCESS
        call.resolve(JSObject().put("available", ok))
    }

    // ── Keystore helpers ──────────────────────────────────────────────────
    private fun keystore(): KeyStore =
        KeyStore.getInstance("AndroidKeyStore").apply { load(null) }

    private fun generateKey(deviceCredential: Boolean): SecretKey {
        val kg = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
        kg.init(
            KeyGenParameterSpec.Builder(KEY_ALIAS, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                // Auth-per-use, Class-3 (strong) biometrics, and the device
                // credential as well where BiometricPolicy allows it.
                .setUserAuthenticationRequired(true)
                .setUserAuthenticationParameters(0, BiometricPolicy.keyAuthenticators(deviceCredential))
                .setInvalidatedByBiometricEnrollment(!deviceCredential)
                .build()
        )
        return kg.generateKey()
    }

    private fun getKey(): SecretKey? = keystore().getKey(KEY_ALIAS, null) as? SecretKey

    private fun prefs() = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    private fun promptInfo(title: String, deviceCredential: Boolean): BiometricPrompt.PromptInfo =
        BiometricPrompt.PromptInfo.Builder()
            .setTitle(title)
            .setAllowedAuthenticators(BiometricPolicy.promptAuthenticators(deviceCredential))
            .apply {
                // The system prompt offers the phone's PIN itself; a negative
                // button is not allowed alongside the device credential.
                if (!deviceCredential) setNegativeButtonText("Cancel")
            }
            .build()

    private fun runBiometric(call: PluginCall, cipher: Cipher, title: String, deviceCredential: Boolean, onSuccess: (Cipher) -> Unit) {
        val executor = ContextCompat.getMainExecutor(context)
        activity.runOnUiThread {
            // Everything here runs on the UI thread AFTER the plugin method's
            // try/catch has already returned. A throw from BiometricPrompt
            // construction or authenticate() would otherwise be swallowed,
            // leaving the retained PluginCall unresolved and the JS promise
            // hung forever ("Setting up…"). Wrap so any failure rejects the
            // call instead of hanging.
            try {
                val host = activity as androidx.fragment.app.FragmentActivity
                // A NIP-55 request can reach a locked app whose page is still
                // running in the background, and the page asks for the unlock
                // before the activity is back in front. BiometricPrompt started
                // on a stopped activity does nothing at all, no prompt and no
                // callback ("Called after onSaveInstanceState()"), which left
                // the unlock screen on "Waiting for biometric..." for good.
                // Start it once the activity is resumed; if the activity goes
                // first, say so.
                whenResumed(host.lifecycle, { promptBiometric(call, host, executor, cipher, title, deviceCredential, onSuccess) }) {
                    call.reject("biometric: the app closed before it could ask")
                }
            } catch (t: Throwable) {
                call.reject("biometric-prompt: ${t.message}")
            }
        }
    }

    private fun promptBiometric(
        call: PluginCall,
        host: androidx.fragment.app.FragmentActivity,
        executor: java.util.concurrent.Executor,
        cipher: Cipher,
        title: String,
        deviceCredential: Boolean,
        onSuccess: (Cipher) -> Unit,
    ) {
        val once = SettleOnce()
        val watchdog = Handler(Looper.getMainLooper())
        var prompt: BiometricPrompt? = null
        // Whatever else goes wrong, the call settles: a prompt that neither
        // answers nor fails is cancelled after BiometricPolicy.PROMPT_WATCHDOG_MS
        // and the page offers to try again.
        val giveUp = Runnable {
            if (once.claim()) {
                try { prompt?.cancelAuthentication() } catch (_: Throwable) {}
                call.reject("biometric: timed out")
            }
        }
        try {
            prompt = BiometricPrompt(
                host,
                executor,
                object : BiometricPrompt.AuthenticationCallback() {
                    override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) {
                        if (!once.claim()) return
                        watchdog.removeCallbacks(giveUp)
                        val c = result.cryptoObject?.cipher
                        if (c == null) { call.reject("no cipher") } else {
                            try { onSuccess(c) } catch (t: Throwable) { call.reject("crypto: ${t.message}") }
                        }
                    }
                    override fun onAuthenticationError(code: Int, msg: CharSequence) {
                        if (!once.claim()) return
                        watchdog.removeCallbacks(giveUp)
                        call.reject("biometric: $msg")
                    }
                }
            )
            watchdog.postDelayed(giveUp, BiometricPolicy.PROMPT_WATCHDOG_MS)
            prompt.authenticate(promptInfo(title, deviceCredential), BiometricPrompt.CryptoObject(cipher))
        } catch (t: Throwable) {
            watchdog.removeCallbacks(giveUp)
            if (once.claim()) call.reject("biometric-prompt: ${t.message}")
        }
    }

    // ── Enroll: wrap the master key ───────────────────────────────────────
    @PluginMethod
    fun biometricEnroll(call: PluginCall) {
        val secret = call.getString("secret")
        if (secret.isNullOrEmpty() || secret.length != 64) { call.reject("bad secret"); return }
        if (!BiometricPolicy.biometricSupported(Build.VERSION.SDK_INT)) { call.reject("biometric-unsupported"); return }
        try {
            keystore().deleteEntry(KEY_ALIAS) // fresh key per enrollment
            val deviceCredential = BiometricPolicy.deviceCredentialForNewKey(Build.VERSION.SDK_INT)
            val key = generateKey(deviceCredential)
            val cipher = Cipher.getInstance("AES/GCM/NoPadding")
            cipher.init(Cipher.ENCRYPT_MODE, key)
            runBiometric(call, cipher, "Confirm to secure your Signet", deviceCredential) { c ->
                val ct = c.doFinal(secret.toByteArray(Charsets.UTF_8))
                val blob = Base64.encodeToString(c.iv + ct, Base64.NO_WRAP)
                prefs().edit()
                    .putString(PREF_WRAPPED, blob)
                    .putBoolean(PREF_DEVICE_CREDENTIAL, deviceCredential)
                    .apply()
                call.resolve(JSObject().put("ok", true))
            }
        } catch (t: Throwable) {
            call.reject("enroll: ${t.message}")
        }
    }

    // ── Unlock: unwrap and return the master key ──────────────────────────
    @PluginMethod
    fun biometricUnlock(call: PluginCall) {
        try {
            val blob = prefs().getString(PREF_WRAPPED, null) ?: run { call.reject("not enrolled"); return }
            val raw = Base64.decode(blob, Base64.NO_WRAP)
            val iv = raw.copyOfRange(0, 12)
            val ct = raw.copyOfRange(12, raw.size)
            val key = getKey() ?: run { call.reject("keystore key missing"); return }
            val cipher = Cipher.getInstance("AES/GCM/NoPadding")
            cipher.init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(GCM_TAG_BITS, iv))
            val deviceCredential = BiometricPolicy.deviceCredentialForStoredKey(
                Build.VERSION.SDK_INT, prefs().getBoolean(PREF_DEVICE_CREDENTIAL, false),
            )
            runBiometric(call, cipher, "Unlock your Signet", deviceCredential) { c ->
                val secret = String(c.doFinal(ct), Charsets.UTF_8)
                call.resolve(JSObject().put("secret", secret))
            }
        } catch (t: Throwable) {
            call.reject("unlock: ${t.message}")
        }
    }

    @PluginMethod
    fun biometricDeviceCredential(call: PluginCall) {
        val allowed = prefs().getString(PREF_WRAPPED, null) != null &&
            BiometricPolicy.deviceCredentialForStoredKey(Build.VERSION.SDK_INT, prefs().getBoolean(PREF_DEVICE_CREDENTIAL, false))
        call.resolve(JSObject().put("allowed", allowed))
    }

    @PluginMethod
    fun biometricClear(call: PluginCall) {
        try { keystore().deleteEntry(KEY_ALIAS) } catch (_: Throwable) {}
        prefs().edit().remove(PREF_WRAPPED).remove(PREF_DEVICE_CREDENTIAL).apply()
        call.resolve()
    }

    // ── Foreground bunker service control ─────────────────────────────────
    @PluginMethod
    fun startBunkerService(call: PluginCall) {
        val pubkeys = call.getString("pubkeysCsv") ?: ""
        val relay = call.getString("relayUrl") ?: ""
        if (relay.isEmpty()) { call.reject("no relay"); return }
        BunkerForegroundService.start(context, pubkeys, relay)
        call.resolve()
    }

    @PluginMethod
    fun startTemporaryBunkerService(call: PluginCall) {
        val relay = call.getString("relayUrl") ?: ""
        val duration = call.getDouble("durationMs") ?: 0.0
        if (relay.isEmpty() || !duration.isFinite() || duration <= 0) {
            call.reject("invalid temporary serving window")
            return
        }
        BunkerForegroundService.startTemporary(context, duration.toLong())
        call.resolve()
    }

    @PluginMethod
    fun stopTemporaryBunkerService(call: PluginCall) {
        BunkerForegroundService.stopTemporary(context)
        call.resolve()
    }

    @PluginMethod
    fun returnToPreviousApp(call: PluginCall) {
        activity.runOnUiThread {
            activity.moveTaskToBack(true)
            call.resolve()
        }
    }

    @PluginMethod
    fun stopBunkerService(call: PluginCall) {
        BunkerForegroundService.stop(context)
        call.resolve()
    }

    @PluginMethod
    fun setPhoneDependence(call: PluginCall) {
        BunkerForegroundService.setDependence(
            context,
            call.getBoolean("needed") ?: true,
            call.getString("title") ?: "",
            call.getString("text") ?: ""
        )
        call.resolve()
    }

    @PluginMethod
    fun serviceHeartbeat(call: PluginCall) {
        BunkerForegroundService.heartbeat(
            context,
            call.getString("pubkeysCsv") ?: "",
            call.getString("relayUrl") ?: ""
        )
        call.resolve()
    }

    // ── Battery exemption ─────────────────────────────────────────────────
    @PluginMethod
    fun isBatteryExempt(call: PluginCall) {
        val pm = context.getSystemService(Context.POWER_SERVICE) as PowerManager
        call.resolve(JSObject().put("exempt", pm.isIgnoringBatteryOptimizations(context.packageName)))
    }

    @PluginMethod
    fun requestBatteryExemption(call: PluginCall) {
        val intent = Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS)
            .setData(Uri.parse("package:${context.packageName}"))
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        try {
            context.startActivity(intent)
            call.resolve()
        } catch (_: ActivityNotFoundException) {
            call.reject("battery settings unavailable")
        }
    }

    // ── Known places: who opened us, and other apps' icons ────────────────
    //
    // getLaunchReferrer: the package that opened the last link (a hint, never
    // a trust input). getAppIcon / openApp need the narrow <queries> launcher
    // declaration in the manifest on API 30+. Never rejects for an unknown
    // package: nulls / false.
    @PluginMethod
    fun getLaunchReferrer(call: PluginCall) {
        val js = JSObject()
        js.put("package", LaunchReferrer.pkg ?: JSONObject.NULL)
        js.put("url", LaunchReferrer.url ?: JSONObject.NULL)
        call.resolve(js)
    }

    @PluginMethod
    fun getAppIcon(call: PluginCall) {
        val js = JSObject()
        js.put("label", JSONObject.NULL)
        js.put("iconPngBase64", JSONObject.NULL)
        val pkg = call.getString("package")
        if (pkg.isNullOrEmpty()) { call.resolve(js); return }
        try {
            val pm = context.packageManager
            val info = pm.getApplicationInfo(pkg, 0)
            js.put("label", info.loadLabel(pm).toString())
            val drawable = info.loadIcon(pm)
            val size = 96
            val bmp = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
            val canvas = Canvas(bmp)
            drawable.setBounds(0, 0, size, size)
            drawable.draw(canvas)
            val out = ByteArrayOutputStream()
            bmp.compress(Bitmap.CompressFormat.PNG, 100, out)
            bmp.recycle()
            js.put("iconPngBase64", Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP))
        } catch (_: Exception) {
            // Unknown package or a drawable that won't render: whatever we
            // have so far (possibly nothing) is the answer.
        }
        call.resolve(js)
    }

    @PluginMethod
    fun openApp(call: PluginCall) {
        val pkg = call.getString("package")
        var opened = false
        if (!pkg.isNullOrEmpty()) {
            try {
                val intent = context.packageManager.getLaunchIntentForPackage(pkg)
                if (intent != null) {
                    intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                    context.startActivity(intent)
                    opened = true
                }
            } catch (_: Exception) {}
        }
        call.resolve(JSObject().put("opened", opened))
    }

    // ── Contact pictures: capped image download ───────────────────────────
    //
    // The APK leg of src/lib/picture-download.ts. Answers { ok, status, base64 }
    // or { ok: false, status, reason }; never rejects for a failed download.
    // See CappedImageFetch for the cap, the deadline and the threads.
    @PluginMethod
    fun fetchImageCapped(call: PluginCall) {
        val url = call.getString("url")
        val maxBytes = call.getInt("maxBytes")
        val timeoutMs = call.getInt("timeoutMs")
        if (url == null || maxBytes == null || timeoutMs == null) {
            call.reject("url, maxBytes and timeoutMs are required")
            return
        }
        CappedImageFetch.start(url, maxBytes, timeoutMs) { result -> call.resolve(result.toJs()) }
    }

    // ── Camera permission ─────────────────────────────────────────────────
    @PluginMethod
    fun requestCameraPermission(call: PluginCall) {
        if (getPermissionState("camera") == com.getcapacitor.PermissionState.GRANTED) {
            call.resolve(JSObject().put("granted", true))
        } else {
            requestPermissionForAlias("camera", call, "cameraPermCallback")
        }
    }

    @PermissionCallback
    fun cameraPermCallback(call: PluginCall) {
        val granted = getPermissionState("camera") == com.getcapacitor.PermissionState.GRANTED
        call.resolve(JSObject().put("granted", granted))
    }

    // ── Native QR scanner ─────────────────────────────────────────────────
    //
    // A full-screen CameraX scanner laid over the WebView (scanner/QrScannerOverlay).
    // It returns the decoded text only: the page validates every payload.
    // `cancelled` with a reason: closed, back, background, replaced, web,
    // permission or camera.
    @PluginMethod
    fun scanQr(call: PluginCall) {
        if (getPermissionState("camera") == com.getcapacitor.PermissionState.GRANTED) {
            openScanner(call)
        } else {
            requestPermissionForAlias("camera", call, "scanQrPermCallback")
        }
    }

    @PermissionCallback
    fun scanQrPermCallback(call: PluginCall) {
        if (getPermissionState("camera") == com.getcapacitor.PermissionState.GRANTED) openScanner(call)
        else call.resolve(JSObject().put("cancelled", true).put("reason", "permission"))
    }

    private fun openScanner(call: PluginCall) {
        val host = activity
        if (host == null) { call.reject("No activity to show the scanner in"); return }
        val options = app.mysignet.scanner.QrScanOptions(
            allowPaste = call.getBoolean("allowPaste", false) == true,
            idleMs = (call.getInt("idleMs") ?: 20_000).toLong().coerceIn(5_000L, 600_000L),
        )
        host.runOnUiThread {
            if (host.isFinishing || host.isDestroyed) {
                call.resolve(JSObject().put("cancelled", true).put("reason", "background")); return@runOnUiThread
            }
            app.mysignet.scanner.QrScanner.open(host, options) { outcome ->
                val result = JSObject()
                if (outcome.text != null) {
                    result.put("cancelled", false).put("text", outcome.text).put("source", outcome.source)
                } else {
                    result.put("cancelled", true).put("reason", outcome.reason)
                }
                call.resolve(result)
            }
        }
    }

    /** The page no longer wants a code (the screen moved on, or locked): close the scanner if open. */
    @PluginMethod
    fun cancelScan(call: PluginCall) {
        val host = activity
        if (host == null) { call.resolve(); return }
        host.runOnUiThread {
            app.mysignet.scanner.QrScanner.cancel("web")
            call.resolve()
        }
    }

    /**
     * "Show scanner details": the phone, the last native scan and the cameras
     * on offer, as plain text the user reads before copying. No decoded text.
     */
    @PluginMethod
    fun scannerReport(call: PluginCall) {
        val text = runCatching { app.mysignet.scanner.ScannerDetails.describe(context) }
            .getOrElse { "Scanner details could not be gathered (${it.javaClass.simpleName})" }
        call.resolve(JSObject().put("report", text))
    }

    // ── Handshake Bluetooth carrier ───────────────────────────────────────
    //
    // A byte pipe for the handshake screen (see HandshakeNearby). The page
    // authenticates each link and the contact SDK verifies every message;
    // nothing here decides who anyone is.
    private val nearby by lazy {
        HandshakeNearby(context) { event, fields ->
            val data = JSObject()
            for ((key, value) in fields) data.put(key, value)
            notifyListeners(event, data)
        }
    }

    private fun nearbyPermitted(): Boolean =
        HandshakeNearby.platformSupported() && getPermissionState("nearby") == PermissionState.GRANTED

    private fun nearbyState(): JSObject = JSObject()
        .put("supported", nearby.supported())
        .put("enabled", nearby.enabled())
        .put("permitted", nearbyPermitted())

    @PluginMethod
    fun nearbyStatus(call: PluginCall) {
        call.resolve(nearbyState())
    }

    @PluginMethod
    fun nearbyPermission(call: PluginCall) {
        when {
            !HandshakeNearby.platformSupported() -> call.resolve(JSObject().put("granted", false))
            nearbyPermitted() -> call.resolve(JSObject().put("granted", true))
            else -> requestPermissionForAlias("nearby", call, "nearbyPermCallback")
        }
    }

    @PermissionCallback
    fun nearbyPermCallback(call: PluginCall) {
        call.resolve(JSObject().put("granted", nearbyPermitted()))
    }

    @PluginMethod
    fun nearbyEnable(call: PluginCall) {
        if (nearby.enabled()) { call.resolve(JSObject().put("enabled", true)); return }
        if (!nearbyPermitted()) { call.resolve(JSObject().put("enabled", false)); return }
        startActivityForResult(call, Intent(BluetoothAdapter.ACTION_REQUEST_ENABLE), "nearbyEnableResult")
    }

    @ActivityCallback
    fun nearbyEnableResult(call: PluginCall?, result: ActivityResult) {
        call?.resolve(JSObject().put("enabled", nearby.enabled()))
    }

    private fun nearbyBytes(call: PluginCall, key: String): ByteArray? = try {
        call.getString(key)?.let { Base64.decode(it, Base64.NO_WRAP) }
    } catch (_: IllegalArgumentException) { null }

    @PluginMethod
    fun nearbyAdvertise(call: PluginCall) {
        val token = nearbyBytes(call, "token")
        if (token == null || token.size != HandshakeNearby.TOKEN_BYTES) { call.reject("token must be 8 bytes"); return }
        if (!nearbyPermitted()) { call.reject("permission"); return }
        nearby.advertise(token) { psm, error ->
            if (psm != null) call.resolve(JSObject().put("psm", psm)) else call.reject(error ?: "advertise")
        }
    }

    @PluginMethod
    fun nearbyConnect(call: PluginCall) {
        val token = nearbyBytes(call, "token")
        val timeoutMs = call.getInt("timeoutMs") ?: 30000
        if (token == null || token.size != HandshakeNearby.TOKEN_BYTES) { call.reject("token must be 8 bytes"); return }
        if (!nearbyPermitted()) { call.reject("permission"); return }
        nearby.connect(token, timeoutMs.toLong()) { link, error ->
            if (link != null) call.resolve(JSObject().put("link", link)) else call.reject(error ?: "connect")
        }
    }

    @PluginMethod
    fun nearbySend(call: PluginCall) {
        val link = call.getString("link")
        val data = nearbyBytes(call, "data")
        if (link == null || data == null || !nearby.send(link, data)) { call.reject("closed"); return }
        call.resolve()
    }

    @PluginMethod
    fun nearbyTrust(call: PluginCall) {
        val link = call.getString("link")
        if (link == null || !nearby.trust(link)) { call.reject("closed"); return }
        call.resolve()
    }

    @PluginMethod
    fun nearbyClose(call: PluginCall) {
        call.getString("link")?.let { nearby.close(it, call.getBoolean("avoid") ?: false) }
        call.resolve()
    }

    // ── Handshake NFC tap ─────────────────────────────────────────────────
    private fun nfcState(): JSObject =
        JSObject().put("supported", HandshakeNfc.supported(context)).put("enabled", HandshakeNfc.enabled(context))

    @PluginMethod
    fun nfcStatus(call: PluginCall) {
        call.resolve(nfcState())
    }

    /** Open the system screen to turn NFC on (`nfc`) or to change this app's permissions (`app`). */
    @PluginMethod
    fun radioSettings(call: PluginCall) {
        val intent = when (call.getString("which")) {
            "nfc" -> Intent(if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) Settings.Panel.ACTION_NFC else Settings.ACTION_NFC_SETTINGS)
            "app" -> Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:${context.packageName}"))
            else -> { call.reject("unknown settings screen"); return }
        }
        try {
            activity.startActivity(intent)
            call.resolve()
        } catch (_: ActivityNotFoundException) {
            call.reject("settings unavailable")
        }
    }

    @PluginMethod
    fun nfcStart(call: PluginCall) {
        val code = call.getString("code")
        if (code == null || !HandshakeApdu.validCode(code.toByteArray(Charsets.US_ASCII))) { call.reject("invalid code"); return }
        if (!HandshakeNfc.supported(context)) { call.reject("unsupported"); return }
        val session = HandshakeNfc.start(activity, code) { peer -> notifyListeners("nfcPeer", JSObject().put("code", peer)) }
        call.resolve(JSObject().put("session", session))
    }

    @PluginMethod
    fun nfcQuiet(call: PluginCall) {
        HandshakeNfc.quiet(call.getInt("session"))
        call.resolve()
    }

    @PluginMethod
    fun nfcStop(call: PluginCall) {
        HandshakeNfc.stop(call.getInt("session"))
        call.resolve()
    }

    @PluginMethod
    fun nearbyQuiet(call: PluginCall) {
        nearby.quiet()
        call.resolve()
    }

    @PluginMethod
    fun nearbyStop(call: PluginCall) {
        nearby.stop()
        call.resolve()
    }
}
