import { afterEach, describe, expect, it, vi } from 'vitest';
import { openPairingWindow, pairingWindowOpen, PAIRING_WINDOW_MS, subscribePairingWindows } from './pairing-windows';

const KEY = 'ab'.repeat(32);
const RELAY = 'wss://relay.example/-/relay';

afterEach(() => { vi.useRealTimers(); });

describe('pairing windows', () => {
  it('is open for its key on the relays it names, compared in normal form, until closed', () => {
    const seen = vi.fn();
    const stop = subscribePairingWindows(seen);
    const window = openPairingWindow(KEY.toUpperCase(), [`${RELAY}/`, 'not a relay']);
    expect(seen).toHaveBeenCalledTimes(1);
    expect(pairingWindowOpen(KEY, RELAY)).toBe(true);
    expect(pairingWindowOpen(KEY, 'WSS://RELAY.EXAMPLE/-/relay')).toBe(true);
    expect(pairingWindowOpen(KEY, 'wss://other.example')).toBe(false);
    expect(pairingWindowOpen('cd'.repeat(32), RELAY)).toBe(false);
    window.close();
    window.close();
    expect(seen).toHaveBeenCalledTimes(2);
    expect(pairingWindowOpen(KEY, RELAY)).toBe(false);
    stop();
  });

  it('runs out at its lifetime, never later than the longest allowed', () => {
    vi.useFakeTimers();
    const seen = vi.fn();
    const stop = subscribePairingWindows(seen);
    openPairingWindow(KEY, [RELAY], 60 * 60 * 1000);
    vi.advanceTimersByTime(PAIRING_WINDOW_MS - 1);
    expect(pairingWindowOpen(KEY, RELAY)).toBe(true);
    vi.advanceTimersByTime(1);
    expect(pairingWindowOpen(KEY, RELAY)).toBe(false);
    expect(seen).toHaveBeenCalledTimes(2);
    stop();
  });

  it('opens nothing without a relay, a key or time left', () => {
    const seen = vi.fn();
    const stop = subscribePairingWindows(seen);
    openPairingWindow(KEY, []);
    openPairingWindow(KEY, ['https://relay.example']);
    openPairingWindow('not-a-key', [RELAY]);
    openPairingWindow(KEY, [RELAY], 0);
    openPairingWindow(KEY, [RELAY], Number.NaN);
    expect(seen).not.toHaveBeenCalled();
    expect(pairingWindowOpen(KEY, RELAY)).toBe(false);
    stop();
  });
});
