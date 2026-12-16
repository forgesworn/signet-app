/**
 * Relay AUTH (kind 22242) on the relays this app serves its signer through.
 *
 * Some relays refuse to carry signer traffic until the client proves a key
 * (a challenge answered with a signed kind 22242 event). The key that must
 * answer is the one that signs the connection's kind 24133 events, so the
 * AUTH is always signed through that same backend: no private key leaves it,
 * and a key held on another device signs the AUTH under that device's own
 * policy, exactly as it signs everything else.
 *
 * Two shapes:
 *   - `relayAuthSigner` for signet-protocol's `RelayClient` (`authSigner`).
 *   - `createSocketRelayAuth` for the bunker's own WebSocket.
 */
import { verifyEvent, type NostrEvent, type RelayAuthSigner, type UnsignedEvent } from 'signet-protocol';
import type { SigningBackend } from './signing-backend';

export const RELAY_AUTH_KIND = 22242;

/**
 * One AUTH, signing plus the relay's answer. A key held on another device can
 * show a card for it under a narrowed policy, so this matches the app's bound
 * for requests that may raise a card.
 */
export const RELAY_AUTH_TIMEOUT_MS = 45_000;

/** Longest challenge this app signs (as signet-protocol's client). */
const MAX_CHALLENGE_LENGTH = 256;

/** Distinct challenges answered on one socket; a relay that keeps re-challenging gets no more. */
const MAX_CHALLENGES_PER_SOCKET = 4;

/** Relays prefix a refusal that needs AUTH with `auth-required:`. */
export function isAuthRequired(reason: unknown): reason is string {
  return typeof reason === 'string' && reason.startsWith('auth-required:');
}

type Signs = Pick<SigningBackend, 'signEvent'>;

/**
 * The `authSigner` for a `RelayClient` that publishes events signed by
 * `backend`: it authenticates as `pubkey` (by default the backend's active
 * key) and signs through the backend itself.
 */
export function relayAuthSigner(
  backend: Pick<SigningBackend, 'activePublicKeyHex' | 'signEvent'>,
  pubkey: string = backend.activePublicKeyHex,
): RelayAuthSigner {
  return { pubkey: pubkey.toLowerCase(), signEvent: (event) => backend.signEvent(event) };
}

/**
 * Sign one AUTH event as `pubkey` through `backend`, and check what came back
 * before anything is sent. Throws with a plain reason.
 */
export async function signRelayAuth(backend: Signs, pubkey: string, relayUrl: string, challenge: string): Promise<NostrEvent> {
  const want = pubkey.toLowerCase();
  const unsigned: UnsignedEvent = {
    kind: RELAY_AUTH_KIND,
    pubkey: want,
    created_at: Math.floor(Date.now() / 1000),
    tags: [['relay', relayUrl], ['challenge', challenge]],
    content: '',
  };
  const signed: unknown = await backend.signEvent(unsigned);
  if (typeof signed !== 'object' || signed === null) throw new Error('the signer returned no event');
  const ev = signed as NostrEvent;
  if (typeof ev.pubkey !== 'string' || ev.pubkey.toLowerCase() !== want) {
    throw new Error('the signer answered for a different key');
  }
  const hasTag = (name: string, value: string) =>
    Array.isArray(ev.tags) && ev.tags.some(t => Array.isArray(t) && t[0] === name && t[1] === value);
  if (ev.kind !== RELAY_AUTH_KIND || !hasTag('relay', relayUrl) || !hasTag('challenge', challenge)) {
    throw new Error('the signer changed the sign-in event');
  }
  // Recomputes the id and checks the signature (never a cached verdict on the object).
  if (typeof ev.id !== 'string' || typeof ev.sig !== 'string' || !(await verifyEvent(ev))) {
    throw new Error('the signer returned an invalid signature');
  }
  return ev;
}

export type RelayAuthResult = { ok: true } | { ok: false; reason: string };

/** AUTH on one raw WebSocket. Everything is scoped to that socket and ends with `close()`. */
export interface SocketRelayAuth {
  /** The relay's latest valid challenge on this socket, if any. */
  readonly challenge: string | null;
  /** Record a challenge from the relay; false when it is not one this socket will sign. */
  setChallenge(value: unknown): boolean;
  /**
   * Authenticate as `pubkey`, signing through `backend`: one AUTH per key per
   * challenge, shared by every caller, resolved by the relay's OK.
   */
  authenticate(pubkey: string, backend: Signs): Promise<RelayAuthResult>;
  /** Hand over an OK frame; true when it answered one of this socket's AUTH events. */
  handleOk(id: unknown, accepted: unknown, message: unknown): boolean;
  /** The socket is gone: every wait settles and nothing more is sent. */
  close(): void;
}

/**
 * AUTH for a socket this app manages itself. `send` writes one frame to that
 * socket; it is never given anything for another relay, since the AUTH names
 * `relayUrl`, the URL the socket was opened to.
 */
export function createSocketRelayAuth(
  relayUrl: string,
  send: (frame: string) => void,
  timeoutMs: number = RELAY_AUTH_TIMEOUT_MS,
): SocketRelayAuth {
  let challenge: string | null = null;
  let closed = false;
  const seenChallenges = new Set<string>();
  const runs = new Map<string, Promise<RelayAuthResult>>();
  const waiters = new Map<string, (result: RelayAuthResult) => void>();

  const run = async (pubkey: string, backend: Signs, current: string): Promise<RelayAuthResult> => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let sentId: string | null = null;
    const timedOut = new Promise<RelayAuthResult>(resolve => {
      timer = setTimeout(() => resolve({ ok: false, reason: 'relay sign-in timed out' }), timeoutMs);
    });
    const attempt = (async (): Promise<RelayAuthResult> => {
      let signed: NostrEvent;
      try {
        signed = await signRelayAuth(backend, pubkey, relayUrl, current);
      } catch (e) {
        return { ok: false, reason: e instanceof Error && e.message ? e.message : 'the signer refused' };
      }
      if (closed) return { ok: false, reason: 'the connection closed' };
      const answered = new Promise<RelayAuthResult>(resolve => waiters.set(signed.id, resolve));
      sentId = signed.id;
      try { send(JSON.stringify(['AUTH', signed])); }
      catch { return { ok: false, reason: 'the connection closed' }; }
      return answered;
    })();
    try {
      return await Promise.race([attempt, timedOut]);
    } finally {
      clearTimeout(timer);
      if (sentId) waiters.delete(sentId);
    }
  };

  return {
    get challenge() { return challenge; },
    setChallenge(value) {
      if (closed || typeof value !== 'string' || value.length === 0 || value.length > MAX_CHALLENGE_LENGTH) return false;
      if (!seenChallenges.has(value)) {
        if (seenChallenges.size >= MAX_CHALLENGES_PER_SOCKET) return false;
        seenChallenges.add(value);
      }
      challenge = value;
      return true;
    },
    authenticate(pubkey, backend) {
      if (closed) return Promise.resolve({ ok: false, reason: 'the connection closed' });
      const current = challenge;
      if (!current) return Promise.resolve({ ok: false, reason: 'the relay sent no challenge' });
      const key = `${current}:${pubkey.toLowerCase()}`;
      const known = runs.get(key);
      if (known) return known;
      const started = run(pubkey, backend, current);
      runs.set(key, started);
      return started;
    },
    handleOk(id, accepted, message) {
      if (typeof id !== 'string') return false;
      const settle = waiters.get(id);
      if (!settle) return false;
      waiters.delete(id);
      settle(accepted === true
        ? { ok: true }
        : { ok: false, reason: `the relay refused the sign-in${typeof message === 'string' && message ? `: ${message}` : ''}` });
      return true;
    },
    close() {
      if (closed) return;
      closed = true;
      const pending = [...waiters.values()];
      waiters.clear();
      for (const settle of pending) settle({ ok: false, reason: 'the connection closed' });
    },
  };
}
