import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { bytesToHex } from '@noble/hashes/utils.js';
import { decrypt, getConversationKey } from 'nostr-tools/nip44';
import { finalizeEvent, generateSecretKey, getPublicKey, verifyEvent } from 'nostr-tools/pure';
import type { NostrEvent, UnsignedEvent } from 'signet-protocol';
import { LocalSigningBackend } from './signing-backend';
import { sendConnectResponse, type NostrConnectRequest } from './nip46';
import { createSocketRelayAuth, isAuthRequired, relayAuthSigner, signRelayAuth } from './relay-auth';

const RELAY_URL = 'wss://signer-relay.example/-/relay';

/**
 * A relay that sends a challenge on connect and refuses every EVENT until its
 * author has signed in, as a sign-in relay that gates signer traffic does.
 * The real signet-protocol RelayClient talks to it.
 */
class AuthRelaySocket {
  static CONNECTING = 0;
  static OPEN = 1;
  static CLOSING = 2;
  static CLOSED = 3;
  static instances: AuthRelaySocket[] = [];
  static challengeOnOpen = true;

  readyState = AuthRelaySocket.CONNECTING;
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;
  frames: unknown[][] = [];
  challenge = bytesToHex(crypto.getRandomValues(new Uint8Array(16)));
  challengeSent = false;
  authed = new Set<string>();
  accepted: NostrEvent[] = [];

  constructor(readonly url: string) {
    AuthRelaySocket.instances.push(this);
    setTimeout(() => {
      this.readyState = AuthRelaySocket.OPEN;
      this.onopen?.();
      if (AuthRelaySocket.challengeOnOpen) this.sendChallenge();
    }, 0);
  }

  sendChallenge() {
    this.challengeSent = true;
    this.reply(['AUTH', this.challenge]);
  }

  reply(msg: unknown[]) {
    this.onmessage?.({ data: JSON.stringify(msg) });
  }

  send(data: string) {
    const frame = JSON.parse(data) as unknown[];
    this.frames.push(frame);
    setTimeout(() => this.answer(frame), 0);
  }

  close() {
    this.readyState = AuthRelaySocket.CLOSED;
  }

  private answer(frame: unknown[]) {
    if (!this.challengeSent) this.sendChallenge();
    const ev = frame[1] as NostrEvent;
    if (frame[0] === 'AUTH') {
      const tag = (n: string) => ev.tags.find(t => t[0] === n)?.[1];
      const fits = ev.kind === 22242 && tag('challenge') === this.challenge && tag('relay') === this.url
        && verifyEvent(ev as Parameters<typeof verifyEvent>[0]);
      if (fits) this.authed.add(ev.pubkey);
      this.reply(['OK', ev.id, fits, fits ? '' : 'auth-required: that AUTH does not match']);
    } else if (frame[0] === 'EVENT') {
      if (!this.authed.has(ev.pubkey)) {
        this.reply(['OK', ev.id, false, 'auth-required: sign in to this relay first']);
        return;
      }
      this.accepted.push(ev);
      this.reply(['OK', ev.id, true, '']);
    }
  }

  of(type: string): unknown[][] {
    return this.frames.filter(f => f[0] === type);
  }
}

beforeAll(() => {
  vi.stubGlobal('WebSocket', AuthRelaySocket);
});

beforeEach(() => {
  AuthRelaySocket.challengeOnOpen = true;
});

afterEach(() => {
  AuthRelaySocket.instances = [];
  vi.restoreAllMocks();
});

afterAll(() => {
  vi.unstubAllGlobals();
});

function connectRequest(clientPubkey: string): NostrConnectRequest {
  return { clientPubkey, relayUrl: RELAY_URL, relayUrls: [RELAY_URL], secret: 'pairing-secret', appName: 'Test app' };
}

describe('sendConnectResponse through a relay that requires AUTH', () => {
  it.each([
    ['the challenge arrives first', true],
    ['the response beats the challenge', false],
  ])('signs in as the responding key and the relay accepts the response (%s)', async (_label, challengeOnOpen) => {
    AuthRelaySocket.challengeOnOpen = challengeOnOpen;
    const backend = new LocalSigningBackend(bytesToHex(generateSecretKey()));
    const signs = vi.spyOn(backend, 'signEvent');
    const clientSk = generateSecretKey();

    const ok = await sendConnectResponse(connectRequest(getPublicKey(clientSk)), backend);

    expect(ok).toBe(true);
    const relay = AuthRelaySocket.instances[0];
    expect(relay.url).toBe(RELAY_URL);
    expect(relay.accepted).toHaveLength(1);
    const response = relay.accepted[0];
    expect(response.pubkey).toBe(backend.activePublicKeyHex);
    expect(JSON.parse(decrypt(response.content, getConversationKey(clientSk, response.pubkey))).result).toBe('pairing-secret');
    // One sign-in, as the responding key, signed by the same backend
    const auth = relay.of('AUTH').map(f => f[1] as NostrEvent);
    expect(auth).toHaveLength(1);
    expect(auth[0].pubkey).toBe(backend.activePublicKeyHex);
    expect(auth[0].tags).toEqual([['relay', RELAY_URL], ['challenge', relay.challenge]]);
    expect(signs.mock.calls.map(c => (c[0] as UnsignedEvent).kind)).toEqual([24133, 22242]);
  });

  it('reports failure, and sends no AUTH, when the backend will not sign the sign-in', async () => {
    const backend = new LocalSigningBackend(bytesToHex(generateSecretKey()));
    const sign = backend.signEvent.bind(backend);
    vi.spyOn(backend, 'signEvent').mockImplementation(async (event) => {
      if (event.kind === 22242) throw new Error('not allowed');
      return sign(event);
    });

    const ok = await sendConnectResponse(connectRequest(getPublicKey(generateSecretKey())), backend);

    expect(ok).toBe(false);
    const relay = AuthRelaySocket.instances[0];
    expect(relay.of('AUTH')).toHaveLength(0);
    expect(relay.accepted).toHaveLength(0);
  });
});

describe('relayAuthSigner', () => {
  it('authenticates as the given key and signs through the backend', async () => {
    const backend = new LocalSigningBackend(bytesToHex(generateSecretKey()));
    const signs = vi.spyOn(backend, 'signEvent');
    const signer = relayAuthSigner(backend, backend.activePublicKeyHex.toUpperCase());
    expect(signer.pubkey).toBe(backend.activePublicKeyHex);
    const unsigned: UnsignedEvent = { kind: 22242, pubkey: signer.pubkey, created_at: 1, tags: [], content: '' };
    await signer.signEvent(unsigned);
    expect(signs).toHaveBeenCalledWith(unsigned);
  });
});

describe('signRelayAuth', () => {
  const sk = generateSecretKey();
  const pubkey = getPublicKey(sk);
  const good = { signEvent: async (e: UnsignedEvent) => finalizeEvent({ ...e }, sk) as unknown as NostrEvent };

  it('signs the AUTH event for this relay and challenge', async () => {
    const ev = await signRelayAuth(good, pubkey, RELAY_URL, 'abc');
    expect(ev.kind).toBe(22242);
    expect(ev.pubkey).toBe(pubkey);
    expect(ev.tags).toEqual([['relay', RELAY_URL], ['challenge', 'abc']]);
  });

  it.each([
    ['a different key', async (e: UnsignedEvent) => finalizeEvent({ ...e }, generateSecretKey()) as unknown as NostrEvent, 'the signer answered for a different key'],
    ['another challenge', async (e: UnsignedEvent) => finalizeEvent({ ...e, tags: [['relay', RELAY_URL], ['challenge', 'other']] }, sk) as unknown as NostrEvent, 'the signer changed the sign-in event'],
    ['another kind', async (e: UnsignedEvent) => finalizeEvent({ ...e, kind: 1 }, sk) as unknown as NostrEvent, 'the signer changed the sign-in event'],
    ['a bad signature', async (e: UnsignedEvent) => ({ ...(finalizeEvent({ ...e }, sk) as unknown as NostrEvent), sig: '0'.repeat(128) }), 'the signer returned an invalid signature'],
    ['nothing', async () => null as unknown as NostrEvent, 'the signer returned no event'],
  ])('refuses an event for %s', async (_label, signEvent, reason) => {
    await expect(signRelayAuth({ signEvent }, pubkey, RELAY_URL, 'abc')).rejects.toThrow(reason);
  });
});

describe('createSocketRelayAuth', () => {
  const sk = generateSecretKey();
  const pubkey = getPublicKey(sk);
  const backend = { signEvent: vi.fn(async (e: UnsignedEvent) => finalizeEvent({ ...e }, sk) as unknown as NostrEvent) };

  beforeEach(() => { backend.signEvent.mockClear(); });

  it('signs in once per key per challenge and resolves on the relay OK', async () => {
    const sent: unknown[][] = [];
    const auth = createSocketRelayAuth(RELAY_URL, f => sent.push(JSON.parse(f)));
    expect(auth.setChallenge('c1')).toBe(true);
    const a = auth.authenticate(pubkey, backend);
    const b = auth.authenticate(pubkey.toUpperCase(), backend);
    await vi.waitFor(() => expect(sent).toHaveLength(1));
    const ev = sent[0][1] as NostrEvent;
    expect(auth.handleOk(ev.id, true, '')).toBe(true);
    expect(await a).toEqual({ ok: true });
    expect(await b).toEqual({ ok: true });
    expect(backend.signEvent).toHaveBeenCalledTimes(1);
    expect(auth.handleOk('not-ours', true, '')).toBe(false);
  });

  it('reports a refusal from the relay', async () => {
    const sent: unknown[][] = [];
    const auth = createSocketRelayAuth(RELAY_URL, f => sent.push(JSON.parse(f)));
    auth.setChallenge('c1');
    const a = auth.authenticate(pubkey, backend);
    await vi.waitFor(() => expect(sent).toHaveLength(1));
    auth.handleOk((sent[0][1] as NostrEvent).id, false, 'restricted: too many keys');
    expect(await a).toEqual({ ok: false, reason: 'the relay refused the sign-in: restricted: too many keys' });
  });

  it('times out, and settles every wait when the socket closes', async () => {
    const auth = createSocketRelayAuth(RELAY_URL, () => {}, 20);
    auth.setChallenge('c1');
    expect(await auth.authenticate(pubkey, backend)).toEqual({ ok: false, reason: 'relay sign-in timed out' });

    const other = createSocketRelayAuth(RELAY_URL, () => {});
    other.setChallenge('c1');
    const waiting = other.authenticate(pubkey, backend);
    await vi.waitFor(() => expect(backend.signEvent).toHaveBeenCalledTimes(2));
    other.close();
    expect(await waiting).toEqual({ ok: false, reason: 'the connection closed' });
    expect(await other.authenticate(pubkey, backend)).toEqual({ ok: false, reason: 'the connection closed' });
  });

  it('refuses to sign in without a challenge, and bounds the challenges it accepts', async () => {
    const auth = createSocketRelayAuth(RELAY_URL, () => {});
    expect(await auth.authenticate(pubkey, backend)).toEqual({ ok: false, reason: 'the relay sent no challenge' });
    expect(auth.setChallenge('')).toBe(false);
    expect(auth.setChallenge('x'.repeat(257))).toBe(false);
    expect(auth.setChallenge(42)).toBe(false);
    for (const c of ['a', 'b', 'c', 'd']) expect(auth.setChallenge(c)).toBe(true);
    expect(auth.setChallenge('e')).toBe(false);
    expect(auth.setChallenge('a')).toBe(true);
    expect(backend.signEvent).not.toHaveBeenCalled();
  });

  it('recognises auth-required refusals only', () => {
    expect(isAuthRequired('auth-required: sign in to this relay first')).toBe(true);
    expect(isAuthRequired('restricted: members only')).toBe(false);
    expect(isAuthRequired(undefined)).toBe(false);
  });
});
