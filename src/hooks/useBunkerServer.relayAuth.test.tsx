// @vitest-environment jsdom
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { IDBFactory } from 'fake-indexeddb';
import { bytesToHex } from '@noble/hashes/utils.js';
import { decrypt, encrypt, getConversationKey } from 'nostr-tools/nip44';
import { finalizeEvent, generateSecretKey, getPublicKey, verifyEvent } from 'nostr-tools/pure';
import type { NostrEvent, UnsignedEvent } from 'signet-protocol';
import { useBunkerServer, type BunkerRoute } from './useBunkerServer';
import { LocalSigningBackend } from '../lib/signing-backend';
import { buildConnectedClientFromNostrConnect } from '../lib/nip46';
import { saveConnectedClient } from '../lib/db';

const RELAY_URL = 'wss://signer-relay.example/-/relay';

interface RelayRules {
  /** Send the challenge when the socket opens */
  challengeOnOpen: boolean;
  /** Close every REQ with auth-required until some key has signed in */
  readsNeedAuth: boolean;
  /** Refuse an EVENT until its author has signed in */
  writesNeedAuth: boolean;
  /** After sign-in, a subscription must name exactly one key, and that key must have signed in */
  oneKeyPerSubscription: boolean;
  /** Keep closing every REQ with auth-required, signed in or not */
  alwaysRefuseReads: boolean;
}

/**
 * A relay that demands AUTH before it carries signer traffic, and then wants
 * one subscription per signed-in key, as a site's own sign-in relay can.
 */
class AuthRelaySocket {
  static CONNECTING = 0;
  static OPEN = 1;
  static CLOSING = 2;
  static CLOSED = 3;
  static instances: AuthRelaySocket[] = [];
  static rules: RelayRules;

  readyState = AuthRelaySocket.CONNECTING;
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  onclose: ((event: { code: number }) => void) | null = null;
  onerror: (() => void) | null = null;
  rules: RelayRules = { ...AuthRelaySocket.rules };
  frames: unknown[][] = [];
  challenge = bytesToHex(crypto.getRandomValues(new Uint8Array(16)));
  authed = new Set<string>();
  /** Open subscriptions for one key, by key */
  lanes = new Map<string, string>();
  published: NostrEvent[] = [];

  constructor(readonly url: string) {
    AuthRelaySocket.instances.push(this);
    setTimeout(() => {
      this.readyState = AuthRelaySocket.OPEN;
      this.onopen?.();
      if (this.rules.challengeOnOpen) this.reply(['AUTH', this.challenge]);
    }, 0);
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
    if (this.readyState === AuthRelaySocket.CLOSED) return;
    this.readyState = AuthRelaySocket.CLOSED;
    this.onclose?.({ code: 1000 });
  }

  private answer(frame: unknown[]) {
    if (this.readyState !== AuthRelaySocket.OPEN) return;
    const r = this.rules;
    const [type] = frame;
    if (type === 'AUTH') {
      const ev = frame[1] as NostrEvent;
      const tag = (n: string) => ev.tags.find(t => t[0] === n)?.[1];
      const fits = ev.kind === 22242 && tag('challenge') === this.challenge && tag('relay') === this.url
        && verifyEvent(ev as Parameters<typeof verifyEvent>[0]);
      if (fits) this.authed.add(ev.pubkey);
      this.reply(['OK', ev.id, fits, fits ? '' : "auth-required: that AUTH does not match this relay's challenge"]);
    } else if (type === 'EVENT') {
      const ev = frame[1] as NostrEvent;
      if (r.writesNeedAuth && !this.authed.has(ev.pubkey)) {
        this.reply(['OK', ev.id, false, 'auth-required: sign in to this relay first']);
        return;
      }
      this.published.push(ev);
      this.reply(['OK', ev.id, true, '']);
    } else if (type === 'REQ') {
      const sub = frame[1] as string;
      const filter = frame[2] as { '#p'?: string[] };
      if (r.alwaysRefuseReads || (r.readsNeedAuth && this.authed.size === 0)) {
        this.reply(['CLOSED', sub, 'auth-required: sign in to this relay first']);
        return;
      }
      if (r.oneKeyPerSubscription) {
        const keys = filter['#p'] ?? [];
        if (keys.length !== 1 || !this.authed.has(keys[0])) {
          this.reply(['CLOSED', sub, 'restricted: members only']);
          return;
        }
        this.lanes.set(keys[0], sub);
      } else {
        for (const k of filter['#p'] ?? []) this.lanes.set(k, sub);
      }
      this.reply(['EOSE', sub]);
    } else if (type === 'CLOSE') {
      for (const [k, sub] of this.lanes) if (sub === frame[1]) this.lanes.delete(k);
    }
  }

  /** Deliver an event on the subscription open for `key` */
  deliver(key: string, event: NostrEvent) {
    const sub = this.lanes.get(key);
    if (!sub) throw new Error('no subscription for that key');
    this.reply(['EVENT', sub, event]);
  }

  of(type: string): unknown[][] {
    return this.frames.filter(f => f[0] === type);
  }
}

beforeAll(() => {
  vi.stubGlobal('indexedDB', new IDBFactory());
  vi.stubGlobal('WebSocket', AuthRelaySocket);
});

beforeEach(() => {
  AuthRelaySocket.rules = {
    challengeOnOpen: true,
    readsNeedAuth: true,
    writesNeedAuth: true,
    oneKeyPerSubscription: true,
    alwaysRefuseReads: false,
  };
});

afterEach(() => {
  cleanup();
  AuthRelaySocket.instances = [];
});

afterAll(() => {
  vi.unstubAllGlobals();
});

function localRoute(): BunkerRoute & { backend: LocalSigningBackend } {
  const backend = new LocalSigningBackend(bytesToHex(generateSecretKey()));
  return { pubkey: backend.activePublicKeyHex, backend };
}

function relaySocket(): AuthRelaySocket {
  const ws = AuthRelaySocket.instances.at(-1);
  if (!ws) throw new Error('no socket');
  return ws;
}

function renderServer(routes: BunkerRoute[]) {
  return renderHook(() => useBunkerServer({
    enabled: true,
    relayUrl: RELAY_URL,
    routes,
    isOwnerServingActive: () => true,
  }));
}

async function pairedClient(routePubkey: string) {
  const clientSk = generateSecretKey();
  const clientPubkey = getPublicKey(clientSk);
  await saveConnectedClient({
    ...buildConnectedClientFromNostrConnect({
      clientPubkey, relayUrl: RELAY_URL, relayUrls: [RELAY_URL], secret: 's', appName: 'Test app',
    }, Math.floor(Date.now() / 1000)),
    boundPubkey: routePubkey,
  });
  return { clientSk, clientPubkey };
}

function ping(clientSk: Uint8Array, target: string, id: string): NostrEvent {
  const content = encrypt(JSON.stringify({ id, method: 'ping', params: [] }), getConversationKey(clientSk, target));
  return finalizeEvent({ kind: 24133, created_at: Math.floor(Date.now() / 1000), tags: [['p', target]], content }, clientSk) as unknown as NostrEvent;
}

function answer(clientSk: Uint8Array, event: NostrEvent): { id: string; result?: string; error?: string } {
  return JSON.parse(decrypt(event.content, getConversationKey(clientSk, event.pubkey)));
}

const authPubkeys = (ws: AuthRelaySocket) => ws.of('AUTH').map(f => (f[1] as NostrEvent).pubkey);
const reqKeys = (ws: AuthRelaySocket) => ws.of('REQ').map(f => (f[2] as { '#p': string[] })['#p']);

describe('bunker on a relay that requires AUTH', () => {
  it('signs in as each route key through its own backend, subscribes per key, and answers through the relay', async () => {
    const owner = localRoute();
    const persona = localRoute();
    const ownerSigns = vi.spyOn(owner.backend, 'signEvent');
    const personaSigns = vi.spyOn(persona.backend, 'signEvent');
    const { result } = renderServer([owner, persona]);

    await waitFor(() => {
      const ws = relaySocket();
      expect(ws.lanes.get(owner.pubkey)).toBeTruthy();
      expect(ws.lanes.get(persona.pubkey)).toBeTruthy();
    });
    const ws = relaySocket();
    expect(ws.url).toBe(RELAY_URL);
    expect(authPubkeys(ws).sort()).toEqual([owner.pubkey, persona.pubkey].sort());
    for (const f of ws.of('AUTH')) {
      const ev = f[1] as NostrEvent;
      expect(ev.kind).toBe(22242);
      expect(ev.tags).toEqual([['relay', RELAY_URL], ['challenge', ws.challenge]]);
    }
    // Each sign-in went through the backend that signs that key's replies
    const authKinds = (spy: typeof ownerSigns) => spy.mock.calls.map(c => (c[0] as UnsignedEvent).kind);
    expect(authKinds(ownerSigns)).toEqual([22242]);
    expect(authKinds(personaSigns)).toEqual([22242]);
    // The all-keys REQ first, then one REQ per key
    expect(reqKeys(ws)[0].sort()).toEqual([owner.pubkey, persona.pubkey].sort());
    expect(reqKeys(ws).slice(1).sort()).toEqual([[owner.pubkey], [persona.pubkey]].sort());

    const { clientSk } = await pairedClient(persona.pubkey);
    await act(async () => { ws.deliver(persona.pubkey, ping(clientSk, persona.pubkey, 'p1')); });
    await waitFor(() => expect(ws.published).toHaveLength(1));
    expect(ws.published[0].pubkey).toBe(persona.pubkey);
    expect(answer(clientSk, ws.published[0])).toEqual({ id: 'p1', result: 'pong' });
    expect(result.current.serveStatus.phase).toBe('open');
  });

  it('signs in and sends a refused reply once more when only writes need AUTH', async () => {
    AuthRelaySocket.rules = { ...AuthRelaySocket.rules, readsNeedAuth: false, oneKeyPerSubscription: false };
    const owner = localRoute();
    renderServer([owner]);
    await waitFor(() => expect(relaySocket().lanes.get(owner.pubkey)).toBeTruthy());
    const ws = relaySocket();
    expect(ws.of('AUTH')).toHaveLength(0);

    const { clientSk } = await pairedClient(owner.pubkey);
    await act(async () => { ws.deliver(owner.pubkey, ping(clientSk, owner.pubkey, 'p2')); });
    await waitFor(() => expect(ws.published).toHaveLength(1));

    expect(authPubkeys(ws)).toEqual([owner.pubkey]);
    const sent = ws.of('EVENT').map(f => (f[1] as NostrEvent).id);
    expect(sent).toHaveLength(2);
    expect(sent[0]).toBe(sent[1]);
    expect(answer(clientSk, ws.published[0])).toEqual({ id: 'p2', result: 'pong' });
  });

  it('sends no AUTH to a relay that only offers a challenge (unchanged)', async () => {
    AuthRelaySocket.rules = { ...AuthRelaySocket.rules, readsNeedAuth: false, writesNeedAuth: false, oneKeyPerSubscription: false };
    const owner = localRoute();
    const persona = localRoute();
    renderServer([owner, persona]);
    await waitFor(() => expect(relaySocket().lanes.get(owner.pubkey)).toBeTruthy());
    const ws = relaySocket();

    const { clientSk } = await pairedClient(owner.pubkey);
    await act(async () => { ws.deliver(owner.pubkey, ping(clientSk, owner.pubkey, 'p3')); });
    await waitFor(() => expect(ws.published).toHaveLength(1));

    expect(ws.of('AUTH')).toHaveLength(0);
    expect(ws.of('REQ')).toHaveLength(1);
    expect(ws.of('EVENT')).toHaveLength(1);
  });

  it('waits for a backend that holds the sign-in for approval, and goes through it', async () => {
    const owner = localRoute();
    let approve!: () => void;
    const approved = new Promise<void>(r => { approve = r; });
    const sign = owner.backend.signEvent.bind(owner.backend);
    vi.spyOn(owner.backend, 'signEvent').mockImplementation(async (event) => {
      if (event.kind === 22242) await approved;
      return sign(event);
    });
    renderServer([owner]);
    await waitFor(() => expect(relaySocket().of('REQ')).toHaveLength(1));
    await new Promise(r => setTimeout(r, 30));
    const ws = relaySocket();
    expect(ws.of('AUTH')).toHaveLength(0);
    expect(ws.lanes.size).toBe(0);

    await act(async () => { approve(); });
    await waitFor(() => expect(ws.lanes.get(owner.pubkey)).toBeTruthy());
    expect(authPubkeys(ws)).toEqual([owner.pubkey]);
  });

  it.each([
    ['refuses to sign', async () => { throw new Error('locked'); }, 'Relay sign-in failed: locked'],
    ['answers for a different key', async (event: UnsignedEvent) => {
      const other = generateSecretKey();
      return finalizeEvent({ ...event }, other) as unknown as NostrEvent;
    }, 'Relay sign-in failed: the signer answered for a different key'],
  ])('keeps serving the other keys when one backend %s, and sends nothing for it', async (_label, bad, notice) => {
    const owner = localRoute();
    const persona = localRoute();
    const sign = persona.backend.signEvent.bind(persona.backend);
    vi.spyOn(persona.backend, 'signEvent').mockImplementation(async (event) => (event.kind === 22242 ? bad(event) : sign(event)));
    const { result } = renderServer([owner, persona]);

    await waitFor(() => expect(relaySocket().lanes.get(owner.pubkey)).toBeTruthy());
    await waitFor(() => expect(result.current.serveStatus.lastNotice).toBe(notice));
    const ws = relaySocket();
    expect(authPubkeys(ws)).toEqual([owner.pubkey]);
    expect(ws.lanes.has(persona.pubkey)).toBe(false);
    expect(reqKeys(ws).slice(1)).toEqual([[owner.pubkey]]);
  });

  it('signs in once per socket, however often the relay refuses', async () => {
    AuthRelaySocket.rules = { ...AuthRelaySocket.rules, alwaysRefuseReads: true };
    const owner = localRoute();
    const persona = localRoute();
    renderServer([owner, persona]);
    await waitFor(() => expect(relaySocket().of('REQ')).toHaveLength(3));
    await new Promise(r => setTimeout(r, 50));
    const ws = relaySocket();
    expect(ws.of('AUTH')).toHaveLength(2);
    expect(ws.of('REQ')).toHaveLength(3);
    expect(AuthRelaySocket.instances).toHaveLength(1);
  });

  it('closes every subscription it opened when serving stops', async () => {
    const owner = localRoute();
    const persona = localRoute();
    const { unmount } = renderServer([owner, persona]);
    await waitFor(() => expect(relaySocket().lanes.size).toBe(2));
    const ws = relaySocket();
    const subs = ws.of('REQ').map(f => f[1]);
    unmount();
    expect(ws.of('CLOSE').map(f => f[1]).sort()).toEqual([...subs].sort());
  });
});
