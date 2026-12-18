// @vitest-environment jsdom
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, renderHook, screen, waitFor } from '@testing-library/react';
import { IDBFactory } from 'fake-indexeddb';
import { bytesToHex } from '@noble/hashes/utils.js';
import { decrypt, encrypt, getConversationKey } from 'nostr-tools/nip44';
import { finalizeEvent, generateSecretKey, getPublicKey, verifyEvent } from 'nostr-tools/pure';
import type { NostrEvent, UnsignedEvent } from 'signet-protocol';
import { useBunkerServer, type BunkerRoute } from './useBunkerServer';
import { LocalSigningBackend } from '../lib/signing-backend';
import { buildConnectedClientFromNostrConnect } from '../lib/nip46';
import { ConnectWithdrawnError, deliverConnectApproval } from '../lib/connect-delivery';
import { openPairingWindow, pairingWindowOpen } from '../lib/pairing-windows';
import * as db from '../lib/db';
import { deleteConnectedClient, getConnectedClient, saveConnectedClient } from '../lib/db';
import { PairDependantApp } from '../pages/PairDependantApp';
import type { DependantIdentity } from '../types';

vi.mock('../components/QRCode', () => ({ QRCode: ({ data }: { data: string }) => <div data-testid="qr" data-uri={data} /> }));

const RELAY_URL = 'wss://signer-relay.example/-/relay';
const OTHER_RELAY = 'wss://other-relay.example';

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
  vi.restoreAllMocks();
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

function renderServer(routes: BunkerRoute[], options: Partial<Parameters<typeof useBunkerServer>[0]> = {}) {
  return renderHook(() => useBunkerServer({
    enabled: true,
    relayUrl: RELAY_URL,
    routes,
    isOwnerServingActive: () => true,
    ...options,
  }));
}

/** A client paired with `routePubkey` through a nostrconnect approval delivered via `relayUrl`. */
async function pairedClient(routePubkey: string, relayUrl: string = RELAY_URL) {
  const clientSk = generateSecretKey();
  const clientPubkey = getPublicKey(clientSk);
  await saveConnectedClient({
    ...buildConnectedClientFromNostrConnect({
      clientPubkey, relayUrl, relayUrls: [relayUrl, OTHER_RELAY], secret: 's', appName: 'Test app',
    }, Math.floor(Date.now() / 1000), { deliveredVia: relayUrl }),
    boundPubkey: routePubkey,
  });
  return { clientSk, clientPubkey };
}

/** A client paired with `routePubkey` before pairings recorded their relay. */
async function oldPairedClient(routePubkey: string) {
  const clientSk = generateSecretKey();
  const now = Math.floor(Date.now() / 1000);
  await saveConnectedClient({
    clientPubkey: getPublicKey(clientSk), appName: 'Old app', connectedAt: now, lastSeenAt: now,
    allowAlways: true, boundPubkey: routePubkey,
  });
  return { clientSk, clientPubkey: getPublicKey(clientSk) };
}

const UNLOCK_KEY = 'correct-horse-battery-staple';

/** A dependant with an app endpoint, paired with one app through `relayUrl`. */
async function appPairedOn(relayUrl: string) {
  const dependantId = bytesToHex(generateSecretKey());
  await db.saveDependant({
    id: dependantId,
    guardianPubkey: 'c'.repeat(64),
    displayName: 'Alice',
    naturalPerson: { publicKey: dependantId, privateKey: '1'.repeat(64), displayName: 'Alice' },
    persona: { publicKey: 'e'.repeat(64), privateKey: '2'.repeat(64), displayName: 'Alice (anon)' },
    derivationPath: 'dependant-0',
    createdAt: Math.floor(Date.now() / 1000),
    autonomyStage: 'request-approve',
    primaryKeypair: 'natural-person',
  } as unknown as Parameters<typeof db.saveDependant>[0], UNLOCK_KEY);
  await db.ensureAppBunkerEndpoint(dependantId, UNLOCK_KEY);
  const clientSk = generateSecretKey();
  const clientPubkey = getPublicKey(clientSk);
  await db.addAppBunkerPairing(dependantId, { clientPubkey, label: 'App', pairedAt: 1, relayUrls: [relayUrl] }, UNLOCK_KEY);
  return { dependantId, clientSk, clientPubkey };
}

function request(clientSk: Uint8Array, target: string, id: string, method: string, params: string[] = []): NostrEvent {
  const content = encrypt(JSON.stringify({ id, method, params }), getConversationKey(clientSk, target));
  return finalizeEvent({ kind: 24133, created_at: Math.floor(Date.now() / 1000), tags: [['p', target]], content }, clientSk) as unknown as NostrEvent;
}

function ping(clientSk: Uint8Array, target: string, id: string): NostrEvent {
  return request(clientSk, target, id, 'ping');
}

function answer(clientSk: Uint8Array, event: NostrEvent): { id: string; result?: string; error?: string } {
  return JSON.parse(decrypt(event.content, getConversationKey(clientSk, event.pubkey)));
}

const authPubkeys = (ws: AuthRelaySocket) => ws.of('AUTH').map(f => (f[1] as NostrEvent).pubkey);
const reqKeys = (ws: AuthRelaySocket) => ws.of('REQ').map(f => (f[2] as { '#p': string[] })['#p']);
const settle = () => new Promise(r => setTimeout(r, 50));

describe('bunker on a relay that requires AUTH', () => {
  it('signs in only as the key paired on this relay, through its own backend, and answers through the relay', async () => {
    const owner = localRoute();
    const persona = localRoute();
    // The owner's pairing names this relay (with a trailing slash); the
    // persona's names another relay
    await pairedClient(owner.pubkey, `${RELAY_URL}/`);
    await pairedClient(persona.pubkey, OTHER_RELAY);
    const ownerSigns = vi.spyOn(owner.backend, 'signEvent');
    const personaSigns = vi.spyOn(persona.backend, 'signEvent');
    const { result } = renderServer([owner, persona]);

    await waitFor(() => expect(relaySocket().lanes.get(owner.pubkey)).toBeTruthy());
    await settle();
    const ws = relaySocket();
    expect(ws.url).toBe(RELAY_URL);
    expect(authPubkeys(ws)).toEqual([owner.pubkey]);
    const ev = ws.of('AUTH')[0][1] as NostrEvent;
    expect(ev.kind).toBe(22242);
    expect(ev.tags).toEqual([['relay', RELAY_URL], ['challenge', ws.challenge]]);
    // The sign-in went through the backend that signs that key's replies; the
    // persona's backend signed nothing
    expect(ownerSigns.mock.calls.map(c => (c[0] as UnsignedEvent).kind)).toEqual([22242]);
    expect(personaSigns).not.toHaveBeenCalled();
    // The all-keys REQ first, then one REQ for the signed-in key only
    expect(reqKeys(ws)[0].sort()).toEqual([owner.pubkey, persona.pubkey].sort());
    expect(reqKeys(ws).slice(1)).toEqual([[owner.pubkey]]);
    expect(ws.lanes.has(persona.pubkey)).toBe(false);

    const { clientSk } = await pairedClient(owner.pubkey);
    await act(async () => { ws.deliver(owner.pubkey, ping(clientSk, owner.pubkey, 'p1')); });
    await waitFor(() => expect(ws.published).toHaveLength(1));
    expect(ws.published[0].pubkey).toBe(owner.pubkey);
    expect(answer(clientSk, ws.published[0])).toEqual({ id: 'p1', result: 'pong' });
    expect(authPubkeys(ws)).toEqual([owner.pubkey]);
    expect(result.current.serveStatus.phase).toBe('open');
  });

  it('signs nothing for a key whose only pairing was saved before relays were recorded', async () => {
    const owner = localRoute();
    await oldPairedClient(owner.pubkey);
    const signs = vi.spyOn(owner.backend, 'signEvent');
    renderServer([owner]);
    await waitFor(() => expect(relaySocket().of('REQ')).toHaveLength(1));
    await settle();
    const ws = relaySocket();
    expect(ws.of('AUTH')).toHaveLength(0);
    expect(signs).not.toHaveBeenCalled();
    expect(ws.of('REQ')).toHaveLength(1);
    expect(ws.lanes.size).toBe(0);
  });

  it('signs in as a key once a pairing on this relay is saved while the listener is open, and only once', async () => {
    const owner = localRoute();
    renderServer([owner]);
    await waitFor(() => expect(relaySocket().of('REQ')).toHaveLength(1));
    await settle();
    const ws = relaySocket();
    expect(ws.of('AUTH')).toHaveLength(0);

    // A nostrconnect approval opens the listener first, then saves the pairing
    const { clientSk, clientPubkey } = await pairedClient(owner.pubkey);
    await waitFor(() => expect(ws.lanes.get(owner.pubkey)).toBeTruthy());
    expect(authPubkeys(ws)).toEqual([owner.pubkey]);

    // Later saves of connected clients sign nothing more
    const saved = await getConnectedClient(clientPubkey);
    await saveConnectedClient({ ...saved!, lastSeenAt: saved!.lastSeenAt + 1 });
    await pairedClient(owner.pubkey);
    await settle();
    expect(authPubkeys(ws)).toEqual([owner.pubkey]);
    expect(reqKeys(ws).slice(1)).toEqual([[owner.pubkey]]);

    await act(async () => { ws.deliver(owner.pubkey, ping(clientSk, owner.pubkey, 'p4')); });
    await waitFor(() => expect(ws.published).toHaveLength(1));
    expect(answer(clientSk, ws.published[0])).toEqual({ id: 'p4', result: 'pong' });
  });

  it('signs in as a dependant app endpoint only when one of its pairings names this relay', async () => {
    const here = localRoute();
    const elsewhere = localRoute();
    const routes: BunkerRoute[] = [
      { ...here, dependantId: 'dep-here', routeKind: 'app' },
      { ...elsewhere, dependantId: 'dep-elsewhere', routeKind: 'app' },
    ];
    vi.spyOn(db, 'listAppBunkerPairings').mockImplementation(async (dependantId) => [{
      clientPubkey: 'ab'.repeat(32), label: 'App', pairedAt: 1,
      relayUrls: [dependantId === 'dep-here' ? RELAY_URL : OTHER_RELAY],
    }]);
    renderServer(routes, { appPairingsEncryptionKey: 'unlocked' });
    await waitFor(() => expect(relaySocket().lanes.get(here.pubkey)).toBeTruthy());
    await settle();
    const ws = relaySocket();
    expect(authPubkeys(ws)).toEqual([here.pubkey]);
    expect(ws.lanes.has(elsewhere.pubkey)).toBe(false);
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

  it('does not sign in for a refused reply from a key with no pairing on this relay, and drops it', async () => {
    AuthRelaySocket.rules = { ...AuthRelaySocket.rules, readsNeedAuth: false, oneKeyPerSubscription: false };
    const owner = localRoute();
    const signs = vi.spyOn(owner.backend, 'signEvent');
    const { result } = renderServer([owner]);
    await waitFor(() => expect(relaySocket().lanes.get(owner.pubkey)).toBeTruthy());
    const ws = relaySocket();

    // Paired with this persona, but through another relay
    const { clientSk } = await pairedClient(owner.pubkey, OTHER_RELAY);
    await act(async () => { ws.deliver(owner.pubkey, ping(clientSk, owner.pubkey, 'p5')); });
    await waitFor(() => expect(result.current.serveStatus.lastNotice)
      .toBe('Reply not sent: the relay asks for sign-in and this key has no pairing on it'));
    await settle();

    expect(ws.of('AUTH')).toHaveLength(0);
    expect(signs.mock.calls.map(c => (c[0] as UnsignedEvent).kind)).toEqual([24133]);
    expect(ws.of('EVENT')).toHaveLength(1);
    expect(ws.published).toHaveLength(0);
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
    await pairedClient(owner.pubkey);
    let approve!: () => void;
    const approved = new Promise<void>(r => { approve = r; });
    const sign = owner.backend.signEvent.bind(owner.backend);
    vi.spyOn(owner.backend, 'signEvent').mockImplementation(async (event) => {
      if (event.kind === 22242) await approved;
      return sign(event);
    });
    renderServer([owner]);
    await waitFor(() => expect(relaySocket().of('REQ')).toHaveLength(1));
    await settle();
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
    await pairedClient(owner.pubkey);
    await pairedClient(persona.pubkey);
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

  it('signs in once per socket, however often the relay refuses or pairings change', async () => {
    AuthRelaySocket.rules = { ...AuthRelaySocket.rules, alwaysRefuseReads: true };
    const owner = localRoute();
    const persona = localRoute();
    await pairedClient(owner.pubkey);
    await pairedClient(persona.pubkey);
    renderServer([owner, persona]);
    await waitFor(() => expect(relaySocket().of('REQ')).toHaveLength(3));
    await pairedClient(owner.pubkey);
    await settle();
    const ws = relaySocket();
    expect(ws.of('AUTH')).toHaveLength(2);
    expect(ws.of('REQ')).toHaveLength(3);
    expect(AuthRelaySocket.instances).toHaveLength(1);
  });

  it('closes every subscription it opened when serving stops', async () => {
    const owner = localRoute();
    const persona = localRoute();
    await pairedClient(owner.pubkey);
    await pairedClient(persona.pubkey);
    const { unmount } = renderServer([owner, persona]);
    await waitFor(() => expect(relaySocket().lanes.size).toBe(2));
    const ws = relaySocket();
    const subs = ws.of('REQ').map(f => f[1]);
    unmount();
    expect(ws.of('CLOSE').map(f => f[1]).sort()).toEqual([...subs].sort());
  });
});

describe('a key signed in to send a refused reply', () => {
  it('still gets its own subscription when the relay then asks for a sign-in before any read', async () => {
    // Only writes need AUTH at first: the reply path signs the key in
    AuthRelaySocket.rules = {
      challengeOnOpen: true, readsNeedAuth: false, writesNeedAuth: true, oneKeyPerSubscription: false, alwaysRefuseReads: false,
    };
    const owner = localRoute();
    const { clientSk } = await pairedClient(owner.pubkey);
    renderServer([owner]);
    await waitFor(() => expect(relaySocket().lanes.get(owner.pubkey)).toBeTruthy());
    const ws = relaySocket();
    await act(async () => { ws.deliver(owner.pubkey, ping(clientSk, owner.pubkey, 'p1')); });
    await waitFor(() => expect(ws.published).toHaveLength(1));
    expect(authPubkeys(ws)).toEqual([owner.pubkey]);

    // Then the relay wants a sign-in and one subscription per key before any read
    ws.rules = { ...ws.rules, readsNeedAuth: true, oneKeyPerSubscription: true };
    ws.lanes.clear();
    const allKeys = ws.of('REQ')[0][1] as string;
    await act(async () => { ws.reply(['CLOSED', allKeys, 'auth-required: sign in to this relay first']); });
    await waitFor(() => expect(ws.lanes.get(owner.pubkey)).toBeTruthy());
    expect(reqKeys(ws).slice(1)).toEqual([[owner.pubkey]]);
    // No second sign-in for it
    expect(authPubkeys(ws)).toEqual([owner.pubkey]);
    await act(async () => { ws.deliver(owner.pubkey, ping(clientSk, owner.pubkey, 'p2')); });
    await waitFor(() => expect(ws.published).toHaveLength(2));
    expect(answer(clientSk, ws.published[1])).toEqual({ id: 'p2', result: 'pong' });
    expect(AuthRelaySocket.instances).toHaveLength(1);
  });
});

describe('a sign-in goes when its pairing goes', () => {
  it('reconnects without a key whose last pairing on this relay is removed, and keeps the others', async () => {
    const owner = localRoute();
    const persona = localRoute();
    const stranger = localRoute();
    const { clientPubkey } = await pairedClient(owner.pubkey);
    await pairedClient(persona.pubkey);
    const ownerSigns = vi.spyOn(owner.backend, 'signEvent');
    const strangerSigns = vi.spyOn(stranger.backend, 'signEvent');
    renderServer([owner, persona, stranger]);
    await waitFor(() => expect(relaySocket().lanes.size).toBe(2));
    await settle();
    const first = relaySocket();
    expect(authPubkeys(first).sort()).toEqual([owner.pubkey, persona.pubkey].sort());

    await act(async () => { await deleteConnectedClient(clientPubkey); });
    await waitFor(() => expect(AuthRelaySocket.instances).toHaveLength(2));
    const next = relaySocket();
    await waitFor(() => expect(next.lanes.get(persona.pubkey)).toBeTruthy());
    await settle();
    // The socket the owner signed in on is gone, its subscriptions closed first
    expect(first.readyState).toBe(AuthRelaySocket.CLOSED);
    expect(first.of('CLOSE')).toHaveLength(first.of('REQ').length);
    // The new socket signs in only as the key still paired here
    expect(authPubkeys(next)).toEqual([persona.pubkey]);
    expect(next.lanes.has(owner.pubkey)).toBe(false);
    expect(ownerSigns.mock.calls.filter(c => (c[0] as UnsignedEvent).kind === 22242)).toHaveLength(1);
    expect(strangerSigns).not.toHaveBeenCalled();
    expect(AuthRelaySocket.instances).toHaveLength(2);
  });

  it('keeps the socket when the key gets a new window while its old one was being read as closed', async () => {
    const endpoint = localRoute();
    const owner = localRoute();
    await pairedClient(owner.pubkey);
    const signs = vi.spyOn(endpoint.backend, 'signEvent');
    const ownerSigns = vi.spyOn(owner.backend, 'signEvent');
    const first = openPairingWindow(endpoint.pubkey, [RELAY_URL]);
    renderServer([{ ...endpoint, dependantId: 'd'.repeat(64), routeKind: 'app' }, owner], { appPairingsEncryptionKey: UNLOCK_KEY });
    await waitFor(() => expect(relaySocket().lanes.size).toBe(2));
    await settle();
    // The old window closes and the next opens in the same tick: the close is
    // read across an await, during which the new window lands
    act(() => {
      first.close();
      openPairingWindow(endpoint.pubkey, [RELAY_URL]);
    });
    await settle();
    expect(AuthRelaySocket.instances).toHaveLength(1);
    expect(signs.mock.calls.filter(c => (c[0] as UnsignedEvent).kind === 22242)).toHaveLength(1);
    expect(ownerSigns.mock.calls.filter(c => (c[0] as UnsignedEvent).kind === 22242)).toHaveLength(1);
  });

  it('keeps the socket when the key still has another pairing on this relay', async () => {
    const owner = localRoute();
    const { clientPubkey } = await pairedClient(owner.pubkey);
    await pairedClient(owner.pubkey);
    renderServer([owner]);
    await waitFor(() => expect(relaySocket().lanes.get(owner.pubkey)).toBeTruthy());
    await act(async () => { await deleteConnectedClient(clientPubkey); });
    await settle();
    expect(AuthRelaySocket.instances).toHaveLength(1);
    expect(relaySocket().readyState).toBe(AuthRelaySocket.OPEN);
    expect(authPubkeys(relaySocket())).toEqual([owner.pubkey]);
  });

  it('reconnects without an app endpoint whose last pairing on this relay is removed', async () => {
    const endpoint = localRoute();
    const { dependantId, clientPubkey } = await appPairedOn(RELAY_URL);
    renderServer([{ ...endpoint, dependantId, routeKind: 'app' }], { appPairingsEncryptionKey: UNLOCK_KEY });
    await waitFor(() => expect(relaySocket().lanes.get(endpoint.pubkey)).toBeTruthy());
    const first = relaySocket();

    await act(async () => { await db.removeAppBunkerPairing(dependantId, clientPubkey, UNLOCK_KEY); });
    await waitFor(() => expect(AuthRelaySocket.instances).toHaveLength(2));
    await waitFor(() => expect(relaySocket().of('REQ')).toHaveLength(1));
    await settle();
    expect(first.readyState).toBe(AuthRelaySocket.CLOSED);
    expect(relaySocket().of('AUTH')).toHaveLength(0);
    expect(relaySocket().lanes.size).toBe(0);
  });

  it('leaves no sign-in for a key after its cancelled first pairing is rolled back', async () => {
    const owner = localRoute();
    const stranger = localRoute();
    const strangerSigns = vi.spyOn(stranger.backend, 'signEvent');
    renderServer([owner, stranger]);
    await waitFor(() => expect(relaySocket().of('REQ')).toHaveLength(1));
    await settle();
    const first = relaySocket();
    expect(first.of('AUTH')).toHaveLength(0);

    const clientPubkey = getPublicKey(generateSecretKey());
    const connect = { clientPubkey, relayUrl: RELAY_URL, relayUrls: [RELAY_URL], secret: 's', appName: 'Test app' };
    const pairingNonce = 'this-approval';
    const outcome = await deliverConnectApproval({
      relayCandidates: [RELAY_URL],
      stillOpen: () => true,
      // The user cancels at the moment the response would be published
      claim: () => false,
      unclaim: () => {},
      finishDelivery: () => false,
      installRoute: () => {},
      clearRoute: () => {},
      arm: async () => {},
      loadExisting: () => getConnectedClient(clientPubkey),
      restoreClient: (previous) => saveConnectedClient(previous),
      saveClient: (relayUrl) => saveConnectedClient({
        ...buildConnectedClientFromNostrConnect(connect, undefined, { deliveredVia: relayUrl }),
        pairingNonce,
        boundPubkey: owner.pubkey,
      }),
      stillOurs: async () => (await getConnectedClient(clientPubkey))?.pairingNonce === pairingNonce,
      deleteClient: () => deleteConnectedClient(clientPubkey),
      send: async (_relayUrl, beforePublish) => {
        // Saving the pairing signed the listener in before the response went out
        await waitFor(() => expect(first.lanes.get(owner.pubkey)).toBeTruthy());
        if (!beforePublish()) throw new ConnectWithdrawnError();
        return true;
      },
    });
    expect(outcome).toEqual({ status: 'withdrawn' });
    expect(await getConnectedClient(clientPubkey)).toBeUndefined();

    await waitFor(() => expect(first.readyState).toBe(AuthRelaySocket.CLOSED));
    await waitFor(() => expect(relaySocket().of('REQ')).toHaveLength(1));
    await settle();
    expect(AuthRelaySocket.instances).toHaveLength(2);
    expect(relaySocket().of('AUTH')).toHaveLength(0);
    expect(relaySocket().lanes.size).toBe(0);
    expect(strangerSigns).not.toHaveBeenCalled();
  });
});

describe('a bunker link on a relay that requires AUTH', () => {
  const SECRET = 'link-secret-0123456789';

  /** The redirect sign-in's bunker link for `persona`: its one-time secret, and its window on `relays`. */
  function authFlowLink(persona: string, relays: string[] = [RELAY_URL]) {
    const pairingWindow = openPairingWindow(persona, relays);
    const pendingAuthPairingsRef = { current: new Map([[SECRET, {
      origin: 'https://app.example', appName: 'Linked app', signingPubkey: persona,
      expiresAt: Date.now() + 300_000, pairingWindow,
    }]]) };
    const onAuthFlowPairingComplete = async (p: { clientPubkey: string; appName: string; origin: string; signingPubkey: string; relayUrl?: string }) => {
      const now = Math.floor(Date.now() / 1000);
      await saveConnectedClient({
        clientPubkey: p.clientPubkey, appName: p.appName, appUrl: p.origin, connectedAt: now, lastSeenAt: now,
        allowAlways: true, boundPubkey: p.signingPubkey, ...(p.relayUrl ? { relayUrls: [p.relayUrl] } : {}),
      });
    };
    return { pairingWindow, pendingAuthPairingsRef, onAuthFlowPairingComplete };
  }

  it("completes a bunker link's connect: the key it names signs in while its window is open, and nothing else does", async () => {
    const persona = localRoute();
    const other = localRoute();
    const otherSigns = vi.spyOn(other.backend, 'signEvent');
    const link = authFlowLink(persona.pubkey);
    renderServer([persona, other], {
      pendingAuthPairingsRef: link.pendingAuthPairingsRef,
      onAuthFlowPairingComplete: link.onAuthFlowPairingComplete,
    });
    // Without the sign-in the relay refuses the subscription, and the connect never arrives
    await waitFor(() => expect(relaySocket().lanes.get(persona.pubkey)).toBeTruthy());
    const ws = relaySocket();
    expect(authPubkeys(ws)).toEqual([persona.pubkey]);

    const clientSk = generateSecretKey();
    await act(async () => { ws.deliver(persona.pubkey, request(clientSk, persona.pubkey, 'c1', 'connect', [persona.pubkey, SECRET])); });
    await waitFor(() => expect(ws.published).toHaveLength(1));
    expect(answer(clientSk, ws.published[0])).toEqual({ id: 'c1', result: 'ack' });
    // Paired through this relay; the secret is spent and the window closed
    expect((await getConnectedClient(getPublicKey(clientSk)))?.relayUrls).toEqual([RELAY_URL]);
    expect(link.pendingAuthPairingsRef.current.size).toBe(0);
    expect(pairingWindowOpen(persona.pubkey, RELAY_URL)).toBe(false);
    // The saved pairing keeps the sign-in: the socket stays
    await settle();
    expect(AuthRelaySocket.instances).toHaveLength(1);
    expect(authPubkeys(ws)).toEqual([persona.pubkey]);
    expect(ws.lanes.has(other.pubkey)).toBe(false);
    expect(otherSigns).not.toHaveBeenCalled();
  });

  it("completes a dependant app pairing code's connect while its window is open", async () => {
    const endpoint = localRoute();
    const dependantId = bytesToHex(generateSecretKey());
    await db.saveDependant({
      id: dependantId, guardianPubkey: 'c'.repeat(64), displayName: 'Alice',
      naturalPerson: { publicKey: dependantId, privateKey: '1'.repeat(64), displayName: 'Alice' },
      persona: { publicKey: 'e'.repeat(64), privateKey: '2'.repeat(64), displayName: 'Alice (anon)' },
      derivationPath: 'dependant-0', createdAt: Math.floor(Date.now() / 1000),
      autonomyStage: 'request-approve', primaryKeypair: 'natural-person',
    } as unknown as Parameters<typeof db.saveDependant>[0], UNLOCK_KEY);
    await db.ensureAppBunkerEndpoint(dependantId, UNLOCK_KEY);
    const pairingWindow = openPairingWindow(endpoint.pubkey, [RELAY_URL]);
    renderServer([{ ...endpoint, dependantId, routeKind: 'app', pairingSecret: SECRET }], {
      appPairingsEncryptionKey: UNLOCK_KEY,
      onAppPairingComplete: async (depId, clientPubkey, label, origin, relayUrl) => {
        await db.addAppBunkerPairingAndClearSecret(depId, {
          clientPubkey, label, ...(origin ? { origin } : {}), pairedAt: 1, ...(relayUrl ? { relayUrls: [relayUrl] } : {}),
        }, UNLOCK_KEY);
      },
    });
    await waitFor(() => expect(relaySocket().lanes.get(endpoint.pubkey)).toBeTruthy());
    const ws = relaySocket();
    const clientSk = generateSecretKey();
    await act(async () => { ws.deliver(endpoint.pubkey, request(clientSk, endpoint.pubkey, 'c3', 'connect', [endpoint.pubkey, SECRET, '{"name":"App"}'])); });
    await waitFor(() => expect(ws.published).toHaveLength(1));
    expect(answer(clientSk, ws.published[0])).toEqual({ id: 'c3', result: 'ack' });
    expect((await db.listAppBunkerPairings(dependantId, UNLOCK_KEY))[0].relayUrls).toEqual([RELAY_URL]);
    // The page closes the window once it sees the pairing; the pairing keeps the sign-in
    act(() => pairingWindow.close());
    await settle();
    expect(AuthRelaySocket.instances).toHaveLength(1);
  });

  it('signs nothing for a window that opens and closes while the listener is reading it', async () => {
    const persona = localRoute();
    const other = localRoute();
    const signs = vi.spyOn(persona.backend, 'signEvent');
    const otherSigns = vi.spyOn(other.backend, 'signEvent');
    renderServer([persona, other]);
    await waitFor(() => expect(relaySocket().of('REQ')).toHaveLength(1));
    await settle();
    // The relay has refused the subscription and sent its challenge
    expect(relaySocket().of('AUTH')).toHaveLength(0);

    // A sign-in denied while its relay was being armed: the window opens and
    // closes in the same tick
    act(() => { openPairingWindow(persona.pubkey, [RELAY_URL]).close(); });
    await settle();
    expect(signs).not.toHaveBeenCalled();
    expect(otherSigns).not.toHaveBeenCalled();
    expect(relaySocket().of('AUTH')).toHaveLength(0);
    expect(AuthRelaySocket.instances).toHaveLength(1);
  });

  it('signs nothing for a link whose window was cancelled, has run out, or names another relay', async () => {
    const persona = localRoute();
    const second = localRoute();
    const signs = vi.spyOn(persona.backend, 'signEvent');
    const secondSigns = vi.spyOn(second.backend, 'signEvent');
    openPairingWindow(persona.pubkey, [RELAY_URL]).close();
    openPairingWindow(persona.pubkey, [RELAY_URL], 1);
    openPairingWindow(persona.pubkey, [OTHER_RELAY]);
    await settle();
    renderServer([persona, second]);
    await waitFor(() => expect(relaySocket().of('REQ')).toHaveLength(1));
    await settle();
    expect(relaySocket().of('AUTH')).toHaveLength(0);
    expect(relaySocket().lanes.size).toBe(0);
    expect(signs).not.toHaveBeenCalled();
    expect(secondSigns).not.toHaveBeenCalled();
  });

  it.each([
    ['is cancelled', (w: { close(): void }) => { act(() => w.close()); }, undefined],
    ['runs out', () => {}, 400],
  ])('takes the sign-in back when an unused window %s', async (_label, end, lifetime) => {
    const persona = localRoute();
    const pairingWindow = openPairingWindow(persona.pubkey, [RELAY_URL], lifetime);
    renderServer([persona]);
    await waitFor(() => expect(relaySocket().lanes.get(persona.pubkey)).toBeTruthy());
    const first = relaySocket();
    end(pairingWindow);
    await waitFor(() => expect(AuthRelaySocket.instances).toHaveLength(2), { timeout: 2000 });
    await waitFor(() => expect(relaySocket().of('REQ')).toHaveLength(1));
    await settle();
    expect(first.readyState).toBe(AuthRelaySocket.CLOSED);
    expect(relaySocket().of('AUTH')).toHaveLength(0);
    expect(relaySocket().lanes.size).toBe(0);
  });
});

describe('a dependant app pairing code rotating on an open page', () => {
  const CODE_LIFE_MS = 5 * 60 * 1000;

  afterEach(() => { vi.useRealTimers(); });

  it('keeps the endpoint signed in across rotations whose save waits: no new socket, no second sign-in', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
    const endpoint = localRoute();
    const other = localRoute();
    const signs = vi.spyOn(endpoint.backend, 'signEvent');
    const otherSigns = vi.spyOn(other.backend, 'signEvent');
    // An endpoint with no pairing yet: only the page's window lets it sign in
    const dependantId = 'd'.repeat(64);
    renderServer([{ ...endpoint, dependantId, routeKind: 'app' }, other]);

    // The first code saves at once; each later save waits (behind a prompt, say)
    const pendingSaves: Array<() => void> = [];
    let saves = 0;
    const page = render(
      <PairDependantApp
        dependant={{ id: dependantId, displayName: 'Alice' } as DependantIdentity}
        relayUrl={RELAY_URL}
        bunkerServerEnabled
        ensureAppBunkerEndpoint={async () => ({ publicKey: endpoint.pubkey, privateKey: '1'.repeat(64), createdAt: 1, pairings: [] })}
        setAppBunkerPairingSecret={() => {
          saves += 1;
          return saves === 1 ? Promise.resolve() : new Promise<void>(resolve => { pendingSaves.push(resolve); });
        }}
        listAppBunkerPairings={async () => []}
        removeAppBunkerPairing={async () => {}}
        requestAuth={async () => 'unlocked'}
        onBack={() => {}}
      />,
    );
    await screen.findByTestId('qr');
    await waitFor(() => expect(relaySocket().lanes.get(endpoint.pubkey)).toBeTruthy());
    const ws = relaySocket();
    expect(authPubkeys(ws)).toEqual([endpoint.pubkey]);

    for (let rotation = 0; rotation < 2; rotation++) {
      const code = screen.getByTestId('qr').getAttribute('data-uri');
      // The code runs out; the next one is still being saved
      await act(async () => { await vi.advanceTimersByTimeAsync(CODE_LIFE_MS + 2000); });
      expect(pendingSaves).toHaveLength(rotation + 1);
      await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
      expect(AuthRelaySocket.instances).toHaveLength(1);
      await act(async () => { pendingSaves[rotation](); });
      await waitFor(() => expect(screen.getByTestId('qr').getAttribute('data-uri')).not.toBe(code));
    }
    await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
    expect(AuthRelaySocket.instances).toHaveLength(1);
    expect(ws.readyState).toBe(AuthRelaySocket.OPEN);
    expect(signs.mock.calls.filter(c => (c[0] as UnsignedEvent).kind === 22242)).toHaveLength(1);
    expect(otherSigns).not.toHaveBeenCalled();

    // Leaving the page takes the sign-in back
    page.unmount();
    await waitFor(() => expect(AuthRelaySocket.instances).toHaveLength(2));
    await waitFor(() => expect(relaySocket().of('REQ')).toHaveLength(1));
    await act(async () => { await vi.advanceTimersByTimeAsync(100); });
    expect(relaySocket().of('AUTH')).toHaveLength(0);
  });
});

describe('a request allowed once on a relay that asks for AUTH', () => {
  beforeEach(() => {
    AuthRelaySocket.rules = {
      challengeOnOpen: true, readsNeedAuth: false, writesNeedAuth: true, oneKeyPerSubscription: false, alwaysRefuseReads: false,
    };
  });

  it('signs in for the rest of the session to send the answer, saves no pairing, and drops the sign-in on lock', async () => {
    const owner = localRoute();
    const other = localRoute();
    const otherSigns = vi.spyOn(other.backend, 'signEvent');
    const { result, rerender } = renderHook(({ unlocked }) => useBunkerServer({
      enabled: true, relayUrl: RELAY_URL, routes: [owner, other], isOwnerServingActive: () => true,
      appPairingsEncryptionKey: unlocked ? UNLOCK_KEY : null,
    }), { initialProps: { unlocked: true } });
    await waitFor(() => expect(relaySocket().lanes.get(owner.pubkey)).toBeTruthy());
    const ws = relaySocket();

    // A bunker-link client with no saved pairing asks for a signature, allowed once
    const clientSk = generateSecretKey();
    const template = { kind: 1, content: 'hello', tags: [], created_at: Math.floor(Date.now() / 1000) };
    await act(async () => { ws.deliver(owner.pubkey, request(clientSk, owner.pubkey, 's1', 'sign_event', [JSON.stringify(template)])); });
    await waitFor(() => expect(result.current.pendingApprovals).toHaveLength(1));
    await act(async () => { await result.current.approveOnce(result.current.pendingApprovals[0].handle); });
    await waitFor(() => expect(ws.published).toHaveLength(1));
    expect(answer(clientSk, ws.published[0]).id).toBe('s1');
    expect(authPubkeys(ws)).toEqual([owner.pubkey]);
    expect(await getConnectedClient(getPublicKey(clientSk))).toBeUndefined();

    // A later answer to that client goes out on the same sign-in
    await act(async () => { ws.deliver(owner.pubkey, ping(clientSk, owner.pubkey, 'p1')); });
    await waitFor(() => expect(ws.published).toHaveLength(2));
    expect(authPubkeys(ws)).toEqual([owner.pubkey]);

    // Locking ends the session: the sign-in goes with it
    rerender({ unlocked: false });
    await waitFor(() => expect(AuthRelaySocket.instances).toHaveLength(2));
    await waitFor(() => expect(relaySocket().of('REQ')).toHaveLength(1));
    await settle();
    expect(ws.readyState).toBe(AuthRelaySocket.CLOSED);
    expect(relaySocket().of('AUTH')).toHaveLength(0);
    expect(otherSigns).not.toHaveBeenCalled();
  });
});

describe('a connect replayed on another relay', () => {
  beforeEach(() => {
    AuthRelaySocket.rules = {
      challengeOnOpen: true, readsNeedAuth: false, writesNeedAuth: true, oneKeyPerSubscription: false, alwaysRefuseReads: false,
    };
  });

  it("records nothing and signs nothing for a saved client's genuine connect replayed on a second relay", async () => {
    const owner = localRoute();
    // Paired through another relay. Its genuine connect, sent there, is replayed here.
    const { clientSk, clientPubkey } = await pairedClient(owner.pubkey, OTHER_RELAY);
    const connect = request(clientSk, owner.pubkey, 'c1', 'connect', [owner.pubkey, '']);
    const signs = vi.spyOn(owner.backend, 'signEvent');
    const { result } = renderServer([owner]);
    await waitFor(() => expect(relaySocket().lanes.get(owner.pubkey)).toBeTruthy());
    const ws = relaySocket();

    await act(async () => { ws.deliver(owner.pubkey, connect); });
    await waitFor(() => expect(result.current.serveStatus.lastNotice)
      .toBe('Reply not sent: the relay asks for sign-in and this key has no pairing on it'));
    await settle();
    expect((await getConnectedClient(clientPubkey))?.relayUrls).toEqual([OTHER_RELAY]);
    expect(ws.of('AUTH')).toHaveLength(0);
    expect(signs.mock.calls.map(c => (c[0] as UnsignedEvent).kind)).toEqual([24133]);
    expect(ws.published).toHaveLength(0);
  });

  it("records nothing and signs nothing for a paired app's connect replayed on a second relay", async () => {
    const endpoint = localRoute();
    const { dependantId, clientSk } = await appPairedOn(OTHER_RELAY);
    const signs = vi.spyOn(endpoint.backend, 'signEvent');
    const { result } = renderServer([{ ...endpoint, dependantId, routeKind: 'app' }], { appPairingsEncryptionKey: UNLOCK_KEY });
    await waitFor(() => expect(relaySocket().lanes.get(endpoint.pubkey)).toBeTruthy());
    const ws = relaySocket();

    await act(async () => { ws.deliver(endpoint.pubkey, request(clientSk, endpoint.pubkey, 'c2', 'connect', [endpoint.pubkey, ''])); });
    await waitFor(() => expect(result.current.serveStatus.lastNotice)
      .toBe('Reply not sent: the relay asks for sign-in and this key has no pairing on it'));
    await settle();
    // Dependant writes run in order: one queued now lands after anything the connect queued
    await db.touchAppBunkerPairing(dependantId, getPublicKey(clientSk), UNLOCK_KEY);
    expect((await db.listAppBunkerPairings(dependantId, UNLOCK_KEY))[0].relayUrls).toEqual([OTHER_RELAY]);
    expect(ws.of('AUTH')).toHaveLength(0);
    expect(signs.mock.calls.map(c => (c[0] as UnsignedEvent).kind)).toEqual([24133]);
    expect(ws.published).toHaveLength(0);
  });
});

describe('relays recorded by bunker-link pairing', () => {
  beforeEach(() => {
    AuthRelaySocket.rules = {
      challengeOnOpen: false, readsNeedAuth: false, writesNeedAuth: false, oneKeyPerSubscription: false, alwaysRefuseReads: false,
    };
  });

  it("records no relay when a saved client's connect arrives again", async () => {
    const owner = localRoute();
    const { clientSk, clientPubkey } = await oldPairedClient(owner.pubkey);
    renderServer([owner]);
    await waitFor(() => expect(relaySocket().lanes.get(owner.pubkey)).toBeTruthy());
    const ws = relaySocket();
    await act(async () => { ws.deliver(owner.pubkey, request(clientSk, owner.pubkey, 'c1', 'connect', [owner.pubkey, ''])); });
    await waitFor(() => expect(ws.published).toHaveLength(1));
    expect(answer(clientSk, ws.published[0])).toEqual({ id: 'c1', result: 'ack' });
    // Only a pairing the user approves, or a one-time secret it consumes, records a relay
    expect((await getConnectedClient(clientPubkey))?.relayUrls).toBeUndefined();
  });

  it('records nothing for a connect from a client paired with another persona', async () => {
    const owner = localRoute();
    const persona = localRoute();
    const { clientSk, clientPubkey } = await oldPairedClient(persona.pubkey);
    renderServer([owner, persona]);
    await waitFor(() => expect(relaySocket().lanes.get(owner.pubkey)).toBeTruthy());
    const ws = relaySocket();
    await act(async () => { ws.deliver(owner.pubkey, request(clientSk, owner.pubkey, 'c2', 'connect', [owner.pubkey, ''])); });
    await settle();
    expect(ws.published).toHaveLength(0);
    expect((await getConnectedClient(clientPubkey))?.relayUrls).toBeUndefined();
  });

  it('saves the relay a request arrived on when it is allowed always', async () => {
    const owner = localRoute();
    const { result } = renderServer([owner]);
    await waitFor(() => expect(relaySocket().lanes.get(owner.pubkey)).toBeTruthy());
    const ws = relaySocket();
    const clientSk = generateSecretKey();
    const template = { kind: 1, content: 'hello', tags: [], created_at: Math.floor(Date.now() / 1000) };
    await act(async () => { ws.deliver(owner.pubkey, request(clientSk, owner.pubkey, 's1', 'sign_event', [JSON.stringify(template)])); });
    await waitFor(() => expect(result.current.pendingApprovals).toHaveLength(1));
    await act(async () => { await result.current.approveAlways(result.current.pendingApprovals[0].handle); });
    await waitFor(async () => expect((await getConnectedClient(getPublicKey(clientSk)))?.relayUrls).toEqual([RELAY_URL]));
    expect((await getConnectedClient(getPublicKey(clientSk)))?.boundPubkey).toBe(owner.pubkey);
  });
});
