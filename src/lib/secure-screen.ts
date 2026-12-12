import { isNativeApp, SignetNative } from './native';

/**
 * Android only: no screenshot, screen recording or recents preview while a
 * screen shows recovery words, shares or a PIN pad. Per screen, not app-wide,
 * so saving a QR still works. The web has no equivalent.
 *
 * Holds are counted, because two such screens can overlap (a PIN prompt over
 * the words): the first to go must not lift it for the other.
 */
const holds = new Set<symbol>();

function tellShell(on: boolean): void {
  if (!isNativeApp()) return;
  void SignetNative.setSecureScreen({ on }).catch(() => { /* an older shell cannot */ });
}

/** Block capture until the returned release is called. Releasing twice is harmless. */
export function holdSecureScreen(): () => void {
  const hold = Symbol();
  holds.add(hold);
  if (holds.size === 1) tellShell(true);
  return () => {
    if (holds.delete(hold) && holds.size === 0) tellShell(false);
  };
}

/**
 * Drop every hold. On a lock nothing secret is left on screen, and on a fresh
 * page the shell may still be blocking for the one before it.
 */
export function clearSecureScreen(): void {
  holds.clear();
  tellShell(false);
}
