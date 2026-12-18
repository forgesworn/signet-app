// The APK's native QR scanner, behind one door. QRScanner is the only caller.
//
// The native scanner returns raw text: every payload still goes through the
// same handler a web-scanned code does. If the shell does not have the method
// (UNIMPLEMENTED), the app falls back to the web scanner for the rest of the
// session.
import { isNativeApp, SignetNative, type NativeScanResult } from './native';

export type { NativeScanResult };

let unavailable = false;

/** True in the APK while the native scanner has not proved missing. */
export function nativeScannerAvailable(): boolean {
  return isNativeApp() && !unavailable;
}

function isUnimplemented(err: unknown): boolean {
  return typeof err === 'object' && err !== null && (err as { code?: unknown }).code === 'UNIMPLEMENTED';
}

/**
 * Opens the full-screen scanner and waits for it to close. 'unavailable'
 * when this shell has no native scanner; a failed call reads as a camera
 * failure.
 */
export async function openNativeScanner(opts: { allowPaste: boolean; idleMs: number }): Promise<NativeScanResult | 'unavailable'> {
  try {
    const result = await SignetNative.scanQr(opts);
    if (!result || typeof result !== 'object') return { cancelled: true, reason: 'camera' };
    if (result.cancelled === false && typeof result.text === 'string') return result;
    if (result.cancelled === true) return result;
    return { cancelled: true, reason: 'camera' };
  } catch (err) {
    if (isUnimplemented(err)) {
      unavailable = true;
      return 'unavailable';
    }
    return { cancelled: true, reason: 'camera' };
  }
}

/** Close the native scanner if it is open. Never throws. */
export function closeNativeScanner(): void {
  void SignetNative.cancelScan().catch(() => { /* nothing open, or an old shell */ });
}

/** Tests only. */
export function resetNativeScannerForTests(): void {
  unavailable = false;
}
