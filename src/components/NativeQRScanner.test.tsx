// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { NativeScanResult } from '../lib/native';

const scanQr = vi.fn<(opts: { allowPaste: boolean; idleMs: number }) => Promise<NativeScanResult>>();
const cancelScan = vi.fn<() => Promise<void>>();
let native = true;

vi.mock('../lib/native', () => ({
  isNativeApp: () => native,
  SignetNative: {
    scanQr: (opts: { allowPaste: boolean; idleMs: number }) => scanQr(opts),
    cancelScan: () => cancelScan(),
    requestCameraPermission: vi.fn().mockResolvedValue({ granted: true }),
  },
}));
// The web fallback must not touch a real camera here.
vi.mock('@forgesworn/qr/camera', () => ({ start: vi.fn(() => ({ stop: vi.fn() })) }));

import { QRScanner } from './QRScanner';
import { NativeQRScanner, NATIVE_SCANNER_CAMERA_ERROR } from './NativeQRScanner';
import { resetNativeScannerForTests } from '../lib/native-scanner';

/** A scanQr that stays open until the test settles it. */
function pending() {
  let settle!: (r: NativeScanResult) => void;
  scanQr.mockImplementationOnce(() => new Promise(resolve => { settle = resolve; }));
  return (r: NativeScanResult) => act(async () => { settle(r); });
}

beforeEach(() => {
  native = true;
  scanQr.mockReset();
  cancelScan.mockReset().mockResolvedValue(undefined);
  resetNativeScannerForTests();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('QRScanner in the APK', () => {
  it('opens the native scanner when activated and hands back the text', async () => {
    const onScan = vi.fn();
    const settle = pending();
    render(<QRScanner active onScan={onScan} />);
    expect(screen.getByTestId('qr-scanner-native')).toBeInTheDocument();
    expect(scanQr).toHaveBeenCalledTimes(1);
    expect(scanQr).toHaveBeenCalledWith({ allowPaste: false, idleMs: 20_000 });
    await settle({ cancelled: false, text: 'nostrconnect://abc', source: 'camera' });
    expect(onScan).toHaveBeenCalledWith('nostrconnect://abc');
  });

  it('passes Paste and the idle delay through', async () => {
    pending();
    render(<QRScanner active allowPaste idleMs={45_000} onScan={vi.fn()} />);
    expect(scanQr).toHaveBeenCalledWith({ allowPaste: true, idleMs: 45_000 });
  });

  it('does nothing until active', () => {
    render(<QRScanner active={false} onScan={vi.fn()} />);
    expect(scanQr).not.toHaveBeenCalled();
    expect(screen.queryByTestId('qr-scanner-native-open')).toBeNull();
  });

  it('keeps the browser scanner outside the APK', () => {
    native = false;
    render(<QRScanner active={false} onScan={vi.fn()} />);
    expect(screen.queryByTestId('qr-scanner-native')).toBeNull();
    expect(document.querySelector('video')).not.toBeNull();
  });

  it('falls back to the web scanner when the shell has no native scanner', async () => {
    scanQr.mockRejectedValueOnce(Object.assign(new Error('not implemented'), { code: 'UNIMPLEMENTED' }));
    render(<QRScanner active onScan={vi.fn()} />);
    await waitFor(() => expect(screen.queryByTestId('qr-scanner-native')).toBeNull());
    expect(document.querySelector('video')).not.toBeNull();
  });

  it('falls back to the web scanner when the native camera will not start', async () => {
    scanQr.mockResolvedValueOnce({ cancelled: true, reason: 'camera' });
    render(<QRScanner active onScan={vi.fn()} />);
    await waitFor(() => expect(screen.queryByTestId('qr-scanner-native')).toBeNull());
    expect(document.querySelector('video')).not.toBeNull();
  });

  it('keeps the native scanner, with a retry, when permission is refused', async () => {
    scanQr.mockResolvedValueOnce({ cancelled: true, reason: 'permission' });
    render(<QRScanner active onScan={vi.fn()} />);
    expect(await screen.findByRole('alert')).toHaveTextContent(NATIVE_SCANNER_CAMERA_ERROR);
    expect(screen.getByTestId('qr-scanner-native')).toBeInTheDocument();
  });
});

describe('NativeQRScanner', () => {
  it('after the user closes it, reports the cancel and waits for a tap', async () => {
    const onCancel = vi.fn();
    const settle = pending();
    render(<NativeQRScanner active onScan={vi.fn()} onCancel={onCancel} onUnavailable={vi.fn()} />);
    await settle({ cancelled: true, reason: 'back' });
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(scanQr).toHaveBeenCalledTimes(1);
    pending();
    fireEvent.click(screen.getByTestId('qr-scanner-native-open'));
    expect(scanQr).toHaveBeenCalledTimes(2);
  });

  it('does not report a cancel the page caused itself', async () => {
    const onCancel = vi.fn();
    const settle = pending();
    render(<NativeQRScanner active onScan={vi.fn()} onCancel={onCancel} onUnavailable={vi.fn()} />);
    await settle({ cancelled: true, reason: 'web' });
    expect(onCancel).not.toHaveBeenCalled();
  });

  it('shows the camera error with a retry when permission is refused', async () => {
    const settle = pending();
    render(<NativeQRScanner active onScan={vi.fn()} onUnavailable={vi.fn()} />);
    await settle({ cancelled: true, reason: 'permission' });
    expect(screen.getByRole('alert')).toHaveTextContent(NATIVE_SCANNER_CAMERA_ERROR);
    expect(screen.getByTestId('qr-scanner-native-open')).toHaveTextContent('Try again');
  });

  it('closes the native scanner when switched off while open', async () => {
    pending();
    const { rerender } = render(<NativeQRScanner active onScan={vi.fn()} onUnavailable={vi.fn()} />);
    rerender(<NativeQRScanner active={false} onScan={vi.fn()} onUnavailable={vi.fn()} />);
    expect(cancelScan).toHaveBeenCalledTimes(1);
  });

  it('closes the native scanner when unmounted while open', async () => {
    vi.useFakeTimers();
    pending();
    const { unmount } = render(<NativeQRScanner active onScan={vi.fn()} onUnavailable={vi.fn()} />);
    unmount();
    expect(cancelScan).not.toHaveBeenCalled();
    await act(async () => { vi.runAllTimers(); });
    // At least once: under StrictMode's test remount a second (harmless) close can follow.
    expect(cancelScan).toHaveBeenCalled();
  });

  it('opens by itself only on the first activation, so a page error is not covered', async () => {
    const onScan = vi.fn();
    const settle = pending();
    const { rerender } = render(<NativeQRScanner active onScan={onScan} onUnavailable={vi.fn()} />);
    await settle({ cancelled: false, text: 'junk', source: 'camera' });
    rerender(<NativeQRScanner active={false} onScan={onScan} onUnavailable={vi.fn()} />);
    rerender(<NativeQRScanner active onScan={onScan} onUnavailable={vi.fn()} />);
    expect(scanQr).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('qr-scanner-native-open')).toHaveTextContent('Scan QR code');
  });

  it('hands a failed bridge call to the web scanner', async () => {
    scanQr.mockRejectedValueOnce(new Error('boom'));
    const onUnavailable = vi.fn();
    render(<NativeQRScanner active onScan={vi.fn()} onUnavailable={onUnavailable} />);
    await waitFor(() => expect(onUnavailable).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
