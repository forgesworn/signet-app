package app.mysignet

import android.view.Window
import android.view.WindowManager

/** Keeps a window out of screenshots, screen recordings and the recents preview. */
internal object SecureScreen {
    fun apply(window: Window, on: Boolean) {
        if (on) window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
        else window.clearFlags(WindowManager.LayoutParams.FLAG_SECURE)
    }
}
