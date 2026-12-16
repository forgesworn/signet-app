/**
 * Pairing windows: a bunker link this app has handed out, open for one key and
 * the relays the link names, for a limited time.
 *
 * A pairing begun by a bunker link cannot complete on a relay that asks for
 * AUTH before any read: the key the link names has no pairing on that relay
 * yet, so the listener does not sign in as it, its subscription is refused,
 * and the client's `connect` never arrives. While a window is open the
 * listener may sign in as that key, on the relays the link names and nowhere
 * else (see useBunkerServer). A window closes when its pairing binds, when the
 * user cancels or leaves the link, and at its time limit, whichever is first.
 * Windows live in memory only: none outlives the page, a restart or a reload.
 */
import { normaliseRelay } from './signer-relay-recovery';

/**
 * A window's longest life: the five minutes a pairing secret is offered for
 * (the redirect sign-in's bunker link, the dependant app pairing code). No
 * window is open for longer, whatever its caller asks.
 */
export const PAIRING_WINDOW_MS = 5 * 60 * 1000;

export interface PairingWindow {
  /** Close the window now. Closing it again does nothing. */
  close(): void;
}

interface OpenWindow {
  pubkey: string;
  relays: ReadonlySet<string>;
  expiresAt: number;
}

const openWindows = new Set<OpenWindow>();
const listeners = new Set<() => void>();

function notify(): void {
  for (const listener of [...listeners]) {
    try { listener(); } catch { /* one listener cannot stop the others */ }
  }
}

const closed: PairingWindow = { close() {} };

/**
 * Open a window for `pubkey` on `relays` for `lifetimeMs` (at most
 * PAIRING_WINDOW_MS). Entries that are not relay URLs are ignored; with no
 * relay, no valid key or no time left, nothing opens.
 */
export function openPairingWindow(pubkey: string, relays: readonly string[], lifetimeMs: number = PAIRING_WINDOW_MS): PairingWindow {
  const key = typeof pubkey === 'string' ? pubkey.toLowerCase() : '';
  const named = new Set<string>();
  for (const relay of relays) {
    const normal = normaliseRelay(relay);
    if (normal) named.add(normal);
  }
  const life = Math.min(Number.isFinite(lifetimeMs) ? lifetimeMs : 0, PAIRING_WINDOW_MS);
  if (!/^[0-9a-f]{64}$/.test(key) || named.size === 0 || life <= 0) return closed;
  const entry: OpenWindow = { pubkey: key, relays: named, expiresAt: Date.now() + life };
  const close = () => {
    clearTimeout(timer);
    if (openWindows.delete(entry)) notify();
  };
  const timer = setTimeout(close, life);
  openWindows.add(entry);
  notify();
  return { close };
}

/** True while a window is open for `pubkey` on `relayUrl`. */
export function pairingWindowOpen(pubkey: string, relayUrl: string): boolean {
  const relay = normaliseRelay(relayUrl);
  if (!relay || typeof pubkey !== 'string') return false;
  const key = pubkey.toLowerCase();
  const now = Date.now();
  for (const entry of openWindows) {
    if (entry.pubkey === key && entry.expiresAt > now && entry.relays.has(relay)) return true;
  }
  return false;
}

/** Hear of each window that opens or closes (closed by hand or run out). */
export function subscribePairingWindows(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
