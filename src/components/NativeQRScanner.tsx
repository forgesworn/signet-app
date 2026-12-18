import { useCallback, useEffect, useRef, useState } from 'react';
import { closeNativeScanner, noteWebFallback, openNativeScanner } from '../lib/native-scanner';
import { ScannerDetails } from './ScannerDetails';
import { useScannerSettings } from './ScannerSettingsContext';

export interface NativeQRScannerProps {
  onScan: (data: string) => void;
  active: boolean;
  compact?: boolean;
  fill?: boolean;
  idleMs?: number;
  /** Offer Paste in the native scanner (only where the screen already accepts a pasted link). */
  allowPaste?: boolean;
  /** The user closed the scanner without a code. */
  onCancel?: () => void;
  /** No native scanner here, or its camera would not start: show the web one instead. */
  onUnavailable: () => void;
}

type Phase = 'idle' | 'open' | 'error';

export const NATIVE_SCANNER_CAMERA_ERROR = 'Could not access camera. Check permissions.';

/**
 * The APK stand-in for the web viewfinder: the camera itself is the native
 * full-screen scanner, so this box only opens it and shows what happened.
 *
 * It opens by itself once, on the first activation after mounting (the screen
 * was opened to scan). After that a tap opens it, so an error the page shows
 * under the box is not covered at once by a camera.
 */
export function NativeQRScanner({ onScan, active, compact = false, fill = false, idleMs, allowPaste = false, onCancel, onUnavailable }: NativeQRScannerProps) {
  const settings = useScannerSettings();
  const idleDelayMs = idleMs ?? settings.idleMs;
  const [phase, setPhase] = useState<Phase>('idle');
  // The user closed a scan without a code: offer the scanner details.
  const [closedEmpty, setClosedEmpty] = useState(false);
  const openRef = useRef(false);
  const launchedRef = useRef(false);
  const mountedRef = useRef(true);
  const onScanRef = useRef(onScan);
  const onCancelRef = useRef(onCancel);
  const onUnavailableRef = useRef(onUnavailable);
  onScanRef.current = onScan;
  onCancelRef.current = onCancel;
  onUnavailableRef.current = onUnavailable;

  const launch = useCallback(async () => {
    if (openRef.current) return;
    openRef.current = true;
    setClosedEmpty(false);
    setPhase('open');
    const result = await openNativeScanner({ allowPaste, idleMs: idleDelayMs });
    openRef.current = false;
    if (!mountedRef.current) return;
    // No native scanner, or CameraX could not start the camera: the web
    // scanner may still reach it, as it did before the native one existed.
    if (result === 'unavailable' || (result.cancelled && result.reason === 'camera')) {
      if (result !== 'unavailable') noteWebFallback();
      onUnavailableRef.current();
      return;
    }
    if (!result.cancelled) {
      setPhase('idle');
      onScanRef.current(result.text);
      return;
    }
    if (result.reason === 'permission') {
      setPhase('error');
      return;
    }
    setPhase('idle');
    // Closed by the page itself (or by a newer scanner): not the user's choice.
    if (result.reason !== 'web' && result.reason !== 'replaced') {
      setClosedEmpty(true);
      onCancelRef.current?.();
    }
  }, [allowPaste, idleDelayMs]);

  useEffect(() => {
    if (!active || launchedRef.current) return;
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    launchedRef.current = true;
    void launch();
  }, [active, launch]);

  // Switched off while open: the page has moved on, so close the camera.
  useEffect(() => {
    if (!active && openRef.current) closeNativeScanner();
  }, [active]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      // Checked a tick later: a StrictMode remount must not close the scanner it opened.
      setTimeout(() => { if (!mountedRef.current && openRef.current) closeNativeScanner(); }, 0);
    };
  }, []);

  const height = fill ? '100%' : compact ? 'min(52vh, 390px)' : 'min(70vh, 540px)';
  const minHeight = fill ? 0 : compact ? 300 : 380;

  return (
    <div
      className="qr-scanner qr-scanner--native"
      data-testid="qr-scanner-native"
      data-phase={phase}
      style={{
        position: 'relative',
        width: '100%',
        height,
        minHeight,
        maxHeight: fill ? undefined : compact ? 420 : 560,
        borderRadius: fill ? 0 : 'var(--radius-sm)',
        overflow: 'hidden',
        background: '#05070b',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 12,
        padding: 24,
        textAlign: 'center',
        color: '#fff',
      }}
    >
      {phase === 'open' && (
        <span role="status" style={{ fontSize: 14, opacity: 0.85 }}>Camera open</span>
      )}
      {phase === 'error' && (
        <span role="alert" style={{ fontSize: 14, color: 'var(--danger)' }}>{NATIVE_SCANNER_CAMERA_ERROR}</span>
      )}
      {active && phase !== 'open' && (
        <button
          type="button"
          className="btn btn-primary"
          data-testid="qr-scanner-native-open"
          onClick={() => { void launch(); }}
        >
          {phase === 'error' ? 'Try again' : 'Scan QR code'}
        </button>
      )}
      {closedEmpty && phase !== 'open' && <ScannerDetails tone="dark" />}
    </div>
  );
}
