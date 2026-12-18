import { afterEach, describe, expect, it, vi } from 'vitest';
import { deliverWithLinkWindow, linkPairingWindow, openPairingWindow, pairingWindowOpen, PAIRING_WINDOW_HANDOVER_MS, PAIRING_WINDOW_LONGEST_MS, PAIRING_WINDOW_MS, subscribePairingWindows } from './pairing-windows';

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
    vi.advanceTimersByTime(PAIRING_WINDOW_LONGEST_MS - 1);
    expect(pairingWindowOpen(KEY, RELAY)).toBe(true);
    vi.advanceTimersByTime(1);
    expect(pairingWindowOpen(KEY, RELAY)).toBe(false);
    expect(seen).toHaveBeenCalledTimes(2);
    stop();
  });

  it('lasts one code by default, and at most one code and a one-minute handover', () => {
    expect(PAIRING_WINDOW_MS).toBe(5 * 60 * 1000);
    expect(PAIRING_WINDOW_HANDOVER_MS).toBe(60 * 1000);
    expect(PAIRING_WINDOW_LONGEST_MS).toBe(PAIRING_WINDOW_MS + PAIRING_WINDOW_HANDOVER_MS);
    vi.useFakeTimers();
    openPairingWindow(KEY, [RELAY]);
    vi.advanceTimersByTime(PAIRING_WINDOW_MS - 1);
    expect(pairingWindowOpen(KEY, RELAY)).toBe(true);
    vi.advanceTimersByTime(1);
    expect(pairingWindowOpen(KEY, RELAY)).toBe(false);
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

describe("a bunker link's window", () => {
  it('starts closed, opens only for a delivery and stays open once delivered, for what is left of the link', async () => {
    vi.useFakeTimers();
    const link = linkPairingWindow(KEY, [RELAY], Date.now() + 1000);
    expect(pairingWindowOpen(KEY, RELAY)).toBe(false);
    let openDuringDelivery = false;
    const delivered = await deliverWithLinkWindow(link, async () => {
      openDuringDelivery = pairingWindowOpen(KEY, RELAY);
      return true;
    });
    expect(delivered).toBe(true);
    expect(openDuringDelivery).toBe(true);
    expect(pairingWindowOpen(KEY, RELAY)).toBe(true);
    vi.advanceTimersByTime(999);
    expect(pairingWindowOpen(KEY, RELAY)).toBe(true);
    vi.advanceTimersByTime(1);
    expect(pairingWindowOpen(KEY, RELAY)).toBe(false);
  });

  it('closes again when the delivery fails or throws, and a retry opens it again', async () => {
    const link = linkPairingWindow(KEY, [RELAY], Date.now() + 60_000);
    expect(await deliverWithLinkWindow(link, async () => false)).toBe(false);
    expect(pairingWindowOpen(KEY, RELAY)).toBe(false);
    await expect(deliverWithLinkWindow(link, async () => { throw new Error('no relay'); })).rejects.toThrow('no relay');
    expect(pairingWindowOpen(KEY, RELAY)).toBe(false);
    expect(await deliverWithLinkWindow(link, async () => true)).toBe(true);
    expect(pairingWindowOpen(KEY, RELAY)).toBe(true);
    link.close();
    expect(pairingWindowOpen(KEY, RELAY)).toBe(false);
  });

  it('opens nothing once the link has run out', async () => {
    const link = linkPairingWindow(KEY, [RELAY], Date.now() - 1);
    let openDuringDelivery = true;
    await deliverWithLinkWindow(link, async () => { openDuringDelivery = pairingWindowOpen(KEY, RELAY); return true; });
    expect(openDuringDelivery).toBe(false);
    expect(pairingWindowOpen(KEY, RELAY)).toBe(false);
  });
});
