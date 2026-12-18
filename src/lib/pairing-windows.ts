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
 * The five minutes a pairing secret is offered for (the redirect sign-in's
 * bunker link, the dependant app pairing code), and a window's default life.
 */
export const PAIRING_WINDOW_MS = 5 * 60 * 1000;

/**
 * How long a code's window may outlive the code while the next one is being
 * saved. The dependant app pairing page saves its next code only once the
 * current one has run out, and the save may wait on a PIN prompt; a window
 * that closed with the code would drop the endpoint's relay sign-in and sign
 * in again at every rotation. A save that never completes leaves the window
 * open for this long past the code, and no longer.
 */
export const PAIRING_WINDOW_HANDOVER_MS = 60 * 1000;

/**
 * A window's longest life: one code and its handover. No window is open for
 * longer, whatever its caller asks.
 */
export const PAIRING_WINDOW_LONGEST_MS = PAIRING_WINDOW_MS + PAIRING_WINDOW_HANDOVER_MS;

export interface PairingWindow {
  /** Close the window now. Closing it again does nothing. */
  close(): void;
}

/** A window as `openPairingWindow` hands it out. */
export interface OpenedPairingWindow extends PairingWindow {
  /**
   * Give the window, while it is still open, `lifetimeMs` from now (capped as
   * when opening) without closing it in between. False, changing nothing,
   * once it has closed.
   */
  renew(lifetimeMs: number): boolean;
}

interface OpenWindow {
  readonly pubkey: string;
  readonly relays: ReadonlySet<string>;
  expiresAt: number;
}

const openWindows = new Set<OpenWindow>();
const listeners = new Set<() => void>();

function notify(): void {
  for (const listener of [...listeners]) {
    try { listener(); } catch { /* one listener cannot stop the others */ }
  }
}

const closed: OpenedPairingWindow = { close() {}, renew: () => false };

function lifeOf(lifetimeMs: number): number {
  return Math.min(Number.isFinite(lifetimeMs) ? lifetimeMs : 0, PAIRING_WINDOW_LONGEST_MS);
}

/**
 * Open a window for `pubkey` on `relays` for `lifetimeMs` (at most
 * PAIRING_WINDOW_LONGEST_MS). Entries that are not relay URLs are ignored; with no
 * relay, no valid key or no time left, nothing opens.
 */
export function openPairingWindow(pubkey: string, relays: readonly string[], lifetimeMs: number = PAIRING_WINDOW_MS): OpenedPairingWindow {
  const key = typeof pubkey === 'string' ? pubkey.toLowerCase() : '';
  const named = new Set<string>();
  for (const relay of relays) {
    const normal = normaliseRelay(relay);
    if (normal) named.add(normal);
  }
  const life = lifeOf(lifetimeMs);
  if (!/^[0-9a-f]{64}$/.test(key) || named.size === 0 || life <= 0) return closed;
  const entry: OpenWindow = { pubkey: key, relays: named, expiresAt: Date.now() + life };
  const close = () => {
    clearTimeout(timer);
    if (openWindows.delete(entry)) notify();
  };
  let timer = setTimeout(close, life);
  openWindows.add(entry);
  notify();
  const renew = (nextLifetimeMs: number): boolean => {
    if (!openWindows.has(entry)) return false;
    const next = lifeOf(nextLifetimeMs);
    if (next <= 0) { close(); return false; }
    clearTimeout(timer);
    entry.expiresAt = Date.now() + next;
    timer = setTimeout(close, next);
    return true;
  };
  return { close, renew };
}

/**
 * The window of one bunker link the redirect sign-in hands out. It starts
 * closed: the link is of no use to anyone before it is delivered, so its
 * window opens only for a delivery (`deliverWithLinkWindow`), and only for
 * what is left of the link's life.
 */
export interface LinkPairingWindow extends PairingWindow {
  /** Open the window for what is left of the link's life; nothing once it has run out. */
  open(): void;
}

export function linkPairingWindow(pubkey: string, relays: readonly string[], expiresAt: number): LinkPairingWindow {
  let current: OpenedPairingWindow = closed;
  return {
    open() {
      const left = expiresAt - Date.now();
      if (current.renew(left)) return;
      current = openPairingWindow(pubkey, relays, left);
    },
    close() {
      current.close();
      current = closed;
    },
  };
}

/**
 * Deliver a response that carries a bunker link with the link's window open,
 * so the listener is signed in before the consumer can act on the link. A
 * delivery that fails, or throws, closes the window again; a retry reopens it.
 */
export async function deliverWithLinkWindow(
  link: LinkPairingWindow | null | undefined,
  deliver: () => Promise<boolean>,
): Promise<boolean> {
  link?.open();
  let delivered = false;
  try {
    delivered = await deliver();
    return delivered;
  } finally {
    if (!delivered) link?.close();
  }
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
