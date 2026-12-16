// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { getPublicKey, verifyEvent } from 'nostr-tools/pure';
import { schnorr } from '@noble/curves/secp256k1.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, hexToBytes } from '@noble/hashes/utils.js';
import type { NostrEvent } from 'signet-protocol';
import type { EffectiveContact } from '../types';

let row: unknown = null;
let lookupsRow: unknown = null;
vi.mock('../lib/db', () => ({
  loadKeepsRow: async () => (row === null ? null : JSON.parse(JSON.stringify(row))),
  saveKeepsRow: async (value: unknown) => { row = JSON.parse(JSON.stringify(value)); },
  loadKeepLookupsRow: async () => (lookupsRow === null ? null : JSON.parse(JSON.stringify(lookupsRow))),
  saveKeepLookupsRow: async (value: unknown) => { lookupsRow = JSON.parse(JSON.stringify(value)); },
}));
vi.mock('../lib/relay-service', () => ({
  fetchEventsWithReach: vi.fn(async () => ({ events: [], attempted: 1, reached: 1 })),
  subscribeEvents: vi.fn(() => () => undefined),
}));
const published: NostrEvent[] = [];
vi.mock('../lib/relay-publish', async () => {
  const actual = await vi.importActual<typeof import('../lib/relay-publish')>('../lib/relay-publish');
  return { ...actual, publishWrappedToRelays: async (wrap: NostrEvent, relays: readonly string[]) => { published.push(wrap); return relays.map(() => true); } };
});

import { MyKeep } from './MyKeep';
import { changeHosts } from '../lib/keep-service';
import type { DirectHttp } from '../lib/keep-direct';
import { LocalSigningBackend } from '../lib/signing-backend';
import { type KeepHost } from './KeepManage';

const NODE_SK = hexToBytes('0'.repeat(63) + '4');
const K = getPublicKey(NODE_SK);
const ORIGIN = 'https://1.keep.example.org';
const OWNER_HEX = '0'.repeat(63) + '2';
const O = getPublicKey(hexToBytes(OWNER_HEX));
const FRIEND = getPublicKey(hexToBytes('0'.repeat(63) + '3'));
const CHILD = 'cc'.repeat(32);
const CHILD_OTHER = 'cd'.repeat(32);
const CODE = 'c'.repeat(43);
/** Room ids, as the node makes them. */
const RA = 'a1'.repeat(16), RB = 'b2'.repeat(16);

/** A stand-in for the Keep's room node: it applies what its owner signs and reports the rooms it is told it has. */
type Sent = { kind: number; pubkey: string; tags: string[][] };
let sent: Sent[] = [];
let claims: Array<{ by: string; code: unknown }> = [];
let reachable = true;
let claimAnswer: { status: number; body: unknown } = { status: 200, body: { paired: true } };
let rooms: Array<{ id: string; guests: number }> = [];
const tagOf = (e: Sent, n: string) => e.tags.find(t => t[0] === n)?.[1];
const http: DirectHttp = async req => {
  if (!reachable) throw new Error('offline');
  const path = req.url.slice(ORIGIN.length);
  if (req.method === 'GET') return { status: 200, body: { origin: ORIGIN, serviceKey: K, hosts: true } };
  const proof = JSON.parse(atob(req.headers.Authorization.replace(/^Nostr /, '')));
  expect(verifyEvent(proof)).toBe(true);
  const body = JSON.parse(req.body!);
  if (path === '/node/v1/claim') { claims.push({ by: proof.pubkey, code: body.code }); return claimAnswer; }
  if (path === '/node/v1/hosts/report') {
    const grants = new Map<string, Sent>();
    for (const e of sent.filter(x => x.kind === 27670)) grants.set(tagOf(e, 'grant')!, e);
    return { status: 200, body: { v: 1, keep: K, blocks: [], grants: [...grants].map(([grant, e]) => ({
      grant, host: tagOf(e, 'p'), rev: Number(tagOf(e, 'rev')), state: tagOf(e, 'state'), open: tagOf(e, 'state') === 'active' ? rooms : [],
      ...(tagOf(e, 'state') === 'active' ? { expiration: Number(tagOf(e, 'expiration')) } : {}),
    })) } };
  }
  expect(verifyEvent(body)).toBe(true);
  sent.push(body);
  const room = tagOf(body, 'room');
  if (room) { rooms = rooms.filter(r => r.id !== room); return { status: 200, body: { v: 1, status: 'applied', grant: tagOf(body, 'grant'), room } }; }
  return { status: 200, body: { v: 1, status: 'applied', grant: tagOf(body, 'grant'), rev: Number(tagOf(body, 'rev')) } };
};

const contact = (id: string, name: string, tier: 'kin' | 'kith' | 'ken', pubkey: string): EffectiveContact => ({
  directoryId: 'owner', contactId: id, type: 'person', displayName: name, tier, roles: [],
  identities: [{ itemId: 'i' + id, pubkey, provenance: 'direct', verification: 'proven', addedAt: 1 }],
  contactMethods: [], accessGrants: [], lifecycle: 'active', createdAt: 1, updatedAt: 1,
  createdByActorRole: 'owner', createdByOperationId: 'o', vouches: [], ceilings: [], blocks: [],
  listMemberships: [{ ownerIdentityPubkey: O, addedAt: 1 }], effectiveTier: tier, tierSource: 'direct', blocked: false, blockedBy: [],
});

function host(over: Partial<KeepHost> = {}): KeepHost {
  return {
    deps: {
      encryptionKey: 'key', backendFor: p => (p === O ? new LocalSigningBackend(OWNER_HEX) : null),
      eligiblePersonas: () => [O], personaName: () => 'Anon', childKeys: () => [CHILD, CHILD_OTHER], http,
    },
    canSign: p => p === O,
    activePersona: { pubkey: O, name: 'Anon' },
    personaNames: { [O]: 'Anon' },
    personas: [{ pubkey: O, name: 'Anon', canSign: true }],
    contacts: [contact('1', 'Dave', 'kin', FRIEND), contact('2', 'Kenny', 'ken', 'ee'.repeat(32))],
    confirmClaim: vi.fn(async () => true),
    confirmOwnerChange: vi.fn(async () => true),
    hosting: { children: [{ name: 'Robin', keys: [CHILD, CHILD_OTHER] }], confirm: vi.fn(async () => true), inApp: true },
    ...over,
  };
}

/** A Keep already paired with its room node. */
const pairedKeep = (over: object = {}) => ({
  keep: K, name: 'Kitchen Keep', relays: [], claimedBy: O, personas: [O], direct: ORIGIN,
  status: 'paired', claimedAt: 1, invites: [], links: { [O]: { sections: [], addedRev: 0, active: true } }, ...over,
});

beforeEach(() => {
  row = null; lookupsRow = null; published.length = 0; sent = []; claims = []; rooms = []; reachable = true;
  claimAnswer = { status: 200, body: { paired: true } };
  window.scrollTo = vi.fn() as never;
  localStorage.clear();
});
afterEach(cleanup);

const renderKeep = (h: KeepHost | undefined = host()) => render(<MyKeep scope="id1" onBack={vi.fn()} keepHost={h} />);

const open = async (h: KeepHost = host()) => {
  if (row === null) row = [pairedKeep()];
  renderKeep(h);
  fireEvent.click(await screen.findByTestId('stored-keep-row'));
  await screen.findByTestId('direct-keep');
};
const ofKind = (kind: number) => sent.filter(e => e.kind === kind);
const letDaveHost = async () => {
  fireEvent.click(screen.getByRole('button', { name: 'Let someone host' }));
  fireEvent.click(within(screen.getByTestId('host-picker')).getByRole('button', { name: /Dave/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Let them host' }));
};
const limits = { rooms: 2, guests: 10 };
const b64 = (o: unknown) => btoa(JSON.stringify(o)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const pairLink = () => `https://kithmoot.app/j/#kithmoot-node=${b64({ v: 1, node: ORIGIN, code: CODE, expiresAt: Math.floor(Date.now() / 1000) + 300 })}`;
const paste = async (h: KeepHost, text: string) => {
  renderKeep(h);
  fireEvent.click(await screen.findByRole('button', { name: 'Add a Keep' }));
  fireEvent.change(screen.getByLabelText('Keep link'), { target: { value: text } });
  fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
};

describe('Pairing with a Keep’s room node', () => {
  it('asks before following a Keep to a new address its old one doesn’t answer at, keeping the old by default', async () => {
    const MOVED = 'https://2.keep.example.org';
    let oldAnswers = false;
    const moved: DirectHttp = async req => {
      if (req.method === 'GET' && req.url.startsWith(MOVED)) return { status: 200, body: { origin: MOVED, serviceKey: K, hosts: true } };
      if (req.url === MOVED + '/node/v1/move-proof') {
        const { nonce } = JSON.parse(req.body!);
        const message = JSON.stringify(['kithmoot-node-move-v1', MOVED, nonce]);
        return { status: 200, body: { v: 1, sig: bytesToHex(schnorr.sign(sha256(new TextEncoder().encode(message)), NODE_SK)) } };
      }
      if (req.method === 'GET' && !oldAnswers) throw new Error('offline');
      return http(req.url.startsWith(MOVED) ? { ...req, url: ORIGIN + req.url.slice(MOVED.length) } : req);
    };
    row = [pairedKeep()];
    const movedLink = `https://kithmoot.app/j/#kithmoot-node=${b64({ v: 1, node: MOVED, code: CODE, expiresAt: Math.floor(Date.now() / 1000) + 300 })}`;
    const h = host({ deps: { ...host().deps, http: moved } });
    await paste(h, movedLink);
    const question = await screen.findByTestId('keep-move');
    expect(question).toHaveTextContent('Your Keep is at 1.keep.example.org. This link says it is now at 2.keep.example.org.');
    expect(question).toHaveTextContent('check that the new address holds your Keep’s key');
    expect(claims).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: 'Keep 1.keep.example.org' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Nothing was changed. Your Keep stays at 1.keep.example.org.');
    expect((row as Array<{ direct: string }>)[0].direct).toBe(ORIGIN);
    expect(claims).toHaveLength(0);
    // Asked again, the owner moves it.
    fireEvent.change(screen.getByLabelText('Keep link'), { target: { value: movedLink } });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Move it to 2.keep.example.org' }));
    await screen.findByTestId('direct-keep');
    expect((row as Array<{ direct: string }>)[0].direct).toBe(MOVED);
    expect(claims).toEqual([{ by: O, code: CODE }]);
    cleanup();
    // While the old address still answers as the Keep, it hasn't moved, and nothing is asked or sent.
    row = [pairedKeep()];
    claims = [];
    oldAnswers = true;
    await paste(h, movedLink);
    expect(await screen.findByRole('alert')).toHaveTextContent('but it still answers at 1.keep.example.org, so it hasn’t moved. Nothing was sent.');
    expect(screen.queryByTestId('keep-move')).toBeNull();
    expect(claims).toHaveLength(0);
  });

  it('takes the node’s own link, asks first, claims it as this persona and opens the Keep', async () => {
    const h = host();
    await paste(h, pairLink());
    await screen.findByTestId('direct-keep');
    expect(h.confirmClaim).toHaveBeenCalledWith('1.keep.example.org', 'Anon');
    expect(claims).toEqual([{ by: O, code: CODE }]);
    expect(screen.getByTestId('direct-paired')).toHaveTextContent('Anon is this Keep’s owner');
    expect(screen.getByTestId('direct-sees')).toHaveTextContent('never shows who the guests are');
    expect(JSON.stringify(row)).not.toContain(CODE);
    expect(published).toHaveLength(0);
  });

  it('says so and saves nothing when the Keep was paired with a different key', async () => {
    claimAnswer = { status: 409, body: { error: 'node-already-paired' } };
    await paste(host(), pairLink());
    expect(await screen.findByRole('alert')).toHaveTextContent('already paired with a different key');
    expect(row).toBeNull();
  });

  it('doesn’t say nothing was changed when the Keep took the persona as owner but this phone couldn’t save it', async () => {
    const h = host();
    h.deps = { ...h.deps, isCurrent: () => claims.length === 0 };
    await paste(h, pairLink());
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('The Keep now counts Anon as its owner, but this phone couldn’t save it. Run pair on the Keep again');
    expect(alert).not.toHaveTextContent('Nothing was changed');
    expect(row).toBeNull();
  });

  it('claims nothing when the check is declined, and does not take the link where sharing is not offered', async () => {
    await paste(host({ confirmClaim: vi.fn(async () => false) }), pairLink());
    expect(await screen.findByRole('alert')).toHaveTextContent('Nothing was sent');
    cleanup();
    await paste(host({ hosting: undefined }), pairLink());
    expect(await screen.findByRole('alert')).toHaveTextContent('not a Keep link');
    expect(claims).toHaveLength(0);
  });
});

describe('Keep sharing on the web', () => {
  const web = () => host({ hosting: { children: [], confirm: vi.fn(async () => true), inApp: false } });

  it('says it needs the app, and doesn’t ask for the PIN or send anything for a node’s link', async () => {
    const h = web();
    await paste(h, pairLink());
    expect(await screen.findByRole('alert')).toHaveTextContent('needs the My Signet app. It can’t be done from the web. Nothing was sent.');
    expect(screen.getByTestId('add-keep-sharing')).toHaveTextContent('needs the My Signet app');
    expect(h.confirmClaim).not.toHaveBeenCalled();
    expect(claims).toHaveLength(0);
    expect(row).toBeNull();
  });

  it('shows a Keep already paired for sharing with the note and no controls', async () => {
    await open(web());
    expect(screen.getByTestId('keep-sharing-app-only')).toHaveTextContent('needs the My Signet app');
    expect(screen.queryByRole('button', { name: 'Let someone host' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Check the Keep now' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Forget this Keep' })).toBeInTheDocument();
  });
});

describe('Keep sharing', () => {
  it('is not there unless the app offers it', async () => {
    await open(host({ hosting: undefined }));
    expect(screen.queryByText('Keep sharing')).toBeNull();
  });

  it('asks for the PIN, sends the Keep a signed grant with the limits, and says when the Keep has it', async () => {
    const h = host();
    await open(h);
    fireEvent.click(screen.getByRole('button', { name: 'Let someone host' }));
    fireEvent.click(within(screen.getByTestId('host-picker')).getByRole('button', { name: /Dave/ }));
    expect(screen.queryByLabelText(/files/i)).toBeNull();
    fireEvent.change(screen.getByLabelText('Rooms open at once'), { target: { value: '3' } });
    fireEvent.click(screen.getByRole('button', { name: 'Let them host' }));
    const hostRow = await screen.findByTestId('host-row');
    expect(h.hosting!.confirm).toHaveBeenCalledWith('Kitchen Keep', 'Dave');
    await waitFor(() => expect(within(hostRow).getByTestId('host-confirmed')).toHaveTextContent('The Keep has this. It said so just now.'));
    expect(hostRow).toHaveTextContent('Up to 3 rooms, 10 guests in each');
    expect(hostRow).toHaveTextContent('No rooms open');
    const [grant] = ofKind(27670);
    expect(grant.pubkey).toBe(O);
    expect(grant.tags).toEqual(expect.arrayContaining([['keep', K], ['p', FRIEND], ['rev', '1'], ['state', 'active'], ['rooms', '3'], ['guests', '10'], ['storage', '0']]));
    expect(JSON.stringify(grant)).not.toContain('Dave');
    expect(published).toHaveLength(0);
  });

  it('says a change is not in force when the Keep can’t be reached, and tries again from the page', async () => {
    await open();
    reachable = false;
    await letDaveHost();
    expect(await screen.findByTestId('host-waiting')).toHaveTextContent('may not be in force');
    expect(screen.getByRole('alert')).toHaveTextContent('Couldn’t reach the Keep');
    reachable = true;
    fireEvent.click(screen.getByRole('button', { name: 'Check the Keep now' }));
    expect(await screen.findByTestId('host-confirmed')).toHaveTextContent('The Keep has this');
    expect(ofKind(27670)).toHaveLength(1);
  });

  it('sends and saves nothing when the PIN check is declined', async () => {
    await open(host({ hosting: { children: [], confirm: vi.fn(async () => false), inApp: true } }));
    await letDaveHost();
    await screen.findByText(/Nothing was sent/);
    expect(sent).toHaveLength(0);
    expect((row as Array<{ hosts?: unknown }>)[0].hosts).toBeUndefined();
  });

  it('lists a child as not allowed, with the reason, even when an unrelated key comes first on the contact', async () => {
    const mixed = contact('3', 'Robin', 'kin', 'ab'.repeat(31) + 'ac');
    mixed.identities.push({ ...mixed.identities[0], itemId: 'x', pubkey: CHILD_OTHER });
    await open(host({ contacts: [contact('1', 'Dave', 'kin', FRIEND), mixed] }));
    fireEvent.click(screen.getByRole('button', { name: 'Let someone host' }));
    expect(screen.getAllByTestId('host-option').map(o => o.textContent)).toEqual(['DaveKin']);
    expect(screen.getAllByTestId('host-child')).toHaveLength(1);
    expect(screen.getByTestId('host-child')).toHaveTextContent('A child can’t host rooms.');
  });

  it('refuses a child below the screen too, anyone while the family list is unknown, and a Keep not paired with its room node', async () => {
    row = [pairedKeep()];
    const add = { kind: 'add' as const, host: CHILD_OTHER, label: 'Robin', limits: { rooms: 1, guests: 5 }, expiration: Math.floor(Date.now() / 1000) + 86400 };
    await expect(changeHosts(host().deps, K, O, add)).rejects.toThrow('A child can’t host');
    await expect(changeHosts({ ...host().deps, childKeys: () => null }, K, O, { ...add, host: FRIEND })).rejects.toThrow('isn’t ready');
    await expect(changeHosts(host().deps, K, O, { ...add, host: O })).rejects.toThrow('your own personas');
    row = [pairedKeep({ direct: undefined, relays: ['wss://relay.example.com'] })];
    await expect(changeHosts(host().deps, K, O, { ...add, host: FRIEND })).rejects.toThrow('not paired with its room node');
    expect(sent).toHaveLength(0);
    expect(published).toHaveLength(0);
  });

  it('offers nobody until the children have been read', async () => {
    await open(host({ hosting: { children: null, confirm: vi.fn(async () => true), inApp: true } }));
    fireEvent.click(screen.getByRole('button', { name: 'Let someone host' }));
    expect(screen.queryByTestId('host-option')).toBeNull();
  });

  it('stops a host after asking, without the PIN, and keeps the row until it is removed', async () => {
    const h = host();
    await open(h);
    await letDaveHost();
    const hostRow = await screen.findByTestId('host-row');
    await within(hostRow).findByTestId('host-confirmed');
    fireEvent.click(within(hostRow).getByRole('button', { name: 'Stop hosting' }));
    expect(ofKind(27670)).toHaveLength(1);
    expect(hostRow).toHaveTextContent('shut every guest out straight away');
    fireEvent.click(within(hostRow).getByRole('button', { name: 'Stop hosting' }));
    await waitFor(() => expect(ofKind(27670)).toHaveLength(2));
    expect(ofKind(27670)[1].tags).toEqual([['keep', K], ['grant', tagOf(ofKind(27670)[0], 'grant')], ['p', FRIEND], ['rev', '2'], ['state', 'revoked']]);
    expect(h.hosting!.confirm).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.getByTestId('host-row')).toHaveTextContent('Stopped hosting'));
    await waitFor(() => expect(screen.getByTestId('host-confirmed')).toHaveTextContent('The Keep has this'));
    fireEvent.click(screen.getByRole('button', { name: 'Remove from list' }));
    await waitFor(() => expect(screen.queryByTestId('host-row')).toBeNull());
  });

  it('shows what the Keep reports as counts, naming nobody', async () => {
    row = [pairedKeep()];
    rooms = [{ id: RA, guests: 3 }, { id: RB, guests: 1 }];
    const now = Math.floor(Date.now() / 1000);
    await changeHosts(host().deps, K, O, { kind: 'add', host: FRIEND, label: 'Dave', limits, expiration: now + 5 * 86400 });
    await open();
    const hostRow = screen.getByTestId('host-row');
    expect(hostRow).toHaveTextContent('2 rooms, 4 guests. The Keep said so');
    expect(hostRow).toHaveTextContent('Room 1: 3 guests');
    expect(hostRow).toHaveTextContent('Ends soon');
    expect(within(hostRow).queryByTestId('host-waiting')).toBeNull();
  });

  it('closes one room after asking, without the PIN, and takes it off the list when the Keep confirms', async () => {
    const h = host();
    row = [pairedKeep()];
    rooms = [{ id: RA, guests: 3 }, { id: RB, guests: 1 }];
    const now = Math.floor(Date.now() / 1000);
    await changeHosts(h.deps, K, O, { kind: 'add', host: FRIEND, label: 'Dave', limits, expiration: now + 30 * 86400 });
    const grant = (row as Array<{ hosts: Array<{ grant: string }> }>)[0].hosts[0].grant;
    await open(h);
    fireEvent.click(screen.getByRole('button', { name: 'Close this room: Room 1' }));
    expect(ofKind(27675)).toHaveLength(0);
    // A room on a Keep never keeps its messages on a phone, so the dialog must not say they stay there.
    expect(screen.getByText(/Close Room 1\?/)).toHaveTextContent('Its messages are not kept on people’s phones.');
    expect(screen.queryByText(/stay there/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Close Room 1' }));
    await waitFor(() => expect(ofKind(27675).map(r => r.tags)).toEqual([[['keep', K], ['grant', grant], ['room', RA]]]));
    expect(h.hosting!.confirm).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.getAllByTestId('host-room')).toHaveLength(1));
    expect(screen.getByTestId('host-room')).toHaveTextContent('Room 2: 1 guest');
  });

  it('brings the form’s buttons into view when it opens, for a new host and for a change', async () => {
    const before = Element.prototype.scrollIntoView;
    const shown: string[] = [];
    Element.prototype.scrollIntoView = function (this: Element) { shown.push(this.textContent ?? ''); };
    try {
      await open();
      fireEvent.click(screen.getByRole('button', { name: 'Let someone host' }));
      shown.length = 0;
      fireEvent.click(within(screen.getByTestId('host-picker')).getByRole('button', { name: /Dave/ }));
      expect(shown).toEqual(['Let them hostCancel']);
      fireEvent.click(screen.getByRole('button', { name: 'Let them host' }));
      const hostRow = await screen.findByTestId('host-row');
      await within(hostRow).findByTestId('host-confirmed');
      fireEvent.click(within(hostRow).getByRole('button', { name: 'Change limits' }));
      expect(shown).toEqual(['Let them hostCancel', 'SaveCancel']);
      // Only on opening: choosing a limit doesn't move the page.
      fireEvent.change(screen.getByLabelText('Rooms open at once'), { target: { value: '3' } });
      expect(shown).toHaveLength(2);
    } finally {
      Element.prototype.scrollIntoView = before;
    }
  });

  it('brings the question’s buttons into view before stopping a host or closing a room', async () => {
    const before = Element.prototype.scrollIntoView;
    const shown: string[] = [];
    Element.prototype.scrollIntoView = function (this: Element) { shown.push(this.textContent ?? ''); };
    try {
      row = [pairedKeep()];
      rooms = [{ id: RA, guests: 3 }];
      await changeHosts(host().deps, K, O, { kind: 'add', host: FRIEND, label: 'Dave', limits, expiration: Math.floor(Date.now() / 1000) + 30 * 86400 });
      await open();
      expect(shown).toEqual([]);
      fireEvent.click(screen.getByRole('button', { name: 'Close this room: Room 1' }));
      expect(shown).toEqual(['Close Room 1Cancel']);
      fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
      fireEvent.click(screen.getByRole('button', { name: 'Stop hosting' }));
      expect(shown).toEqual(['Close Room 1Cancel', 'Stop hostingCancel']);
    } finally {
      Element.prototype.scrollIntoView = before;
    }
  });

  it('brings the list of people into view when it opens, and not while a key is typed', async () => {
    const before = Element.prototype.scrollIntoView;
    const shown: Array<[string | null, unknown]> = [];
    Element.prototype.scrollIntoView = function (this: Element, how?: unknown) { shown.push([this.getAttribute('data-testid'), how]); };
    try {
      await open();
      expect(shown).toEqual([]);
      fireEvent.click(screen.getByRole('button', { name: 'Let someone host' }));
      // The whole list, whose last control is the key entry: `nearest` shows its end, or its top if it is too long to fit.
      expect(shown).toEqual([['host-picker', { behavior: 'smooth', block: 'nearest' }]]);
      expect(within(screen.getByTestId('host-picker')).getAllByRole('button').at(-1)).toHaveTextContent('Use this key');
      fireEvent.change(screen.getByLabelText(/public key/), { target: { value: 'npub1' } });
      expect(shown).toHaveLength(1);
      fireEvent.click(screen.getByRole('button', { name: 'Let someone host' }));
      expect(screen.queryByTestId('host-picker')).toBeNull();
      expect(shown).toHaveLength(1);
    } finally {
      Element.prototype.scrollIntoView = before;
    }
  });

  it('shows a host the Keep has but this phone doesn’t, and stops them', async () => {
    // Granted from another phone, or before this one was reinstalled: the Keep has it, this phone has nothing.
    const grant = '5a'.repeat(16);
    sent = [{ kind: 27670, pubkey: O, tags: [['keep', K], ['grant', grant], ['p', FRIEND], ['rev', '3'], ['state', 'active']] }];
    rooms = [{ id: RA, guests: 2 }];
    await open();
    const hostRow = await screen.findByTestId('host-row');
    expect(hostRow).toHaveTextContent('Dave');
    expect(hostRow).toHaveTextContent('aren’t known here');
    expect(hostRow).toHaveTextContent('Room 1: 2 guests');
    expect(hostRow).not.toHaveTextContent('Up to');
    expect(screen.queryByText('Nobody else hosts here.')).toBeNull();
    fireEvent.click(within(hostRow).getByRole('button', { name: 'Stop hosting' }));
    fireEvent.click(within(hostRow).getByRole('button', { name: 'Stop hosting' }));
    await waitFor(() => expect(sent.at(-1)!.tags).toEqual([['keep', K], ['grant', grant], ['p', FRIEND], ['rev', '4'], ['state', 'revoked']]));
    await waitFor(() => expect(screen.getByTestId('host-row')).toHaveTextContent('Stopped hosting'));
  });

  it('says so and stops the host again when the Keep has them hosting after this phone stopped them', async () => {
    await open();
    await letDaveHost();
    let hostRow = await screen.findByTestId('host-row');
    await within(hostRow).findByTestId('host-confirmed');
    fireEvent.click(within(hostRow).getByRole('button', { name: 'Stop hosting' }));
    fireEvent.click(within(hostRow).getByRole('button', { name: 'Stop hosting' }));
    await waitFor(() => expect(screen.getByTestId('host-row')).toHaveTextContent('Stopped hosting'));
    await waitFor(() => expect(screen.getByTestId('host-confirmed')).toHaveTextContent('The Keep has this'));
    // The Keep is restored from an old copy: the grant is active there again.
    const grant = tagOf(ofKind(27670)[0], 'grant')!;
    sent.push({ kind: 27670, pubkey: O, tags: [['keep', K], ['grant', grant], ['p', FRIEND], ['rev', '5'], ['state', 'active']] });
    cleanup();
    await open();
    hostRow = await screen.findByTestId('host-row');
    await waitFor(() => expect(sent.at(-1)!.tags).toEqual([['keep', K], ['grant', grant], ['p', FRIEND], ['rev', '6'], ['state', 'revoked']]));
    await waitFor(() => expect(screen.getByTestId('host-disagreed')).toHaveTextContent('still had them hosting after you stopped them'));
    expect(screen.getByTestId('host-row')).toHaveTextContent('Stopped hosting');
  });

  it('lets a host be stopped whose end date passed here when the Keep has a later one from another phone', async () => {
    await open();
    await letDaveHost();
    await within(await screen.findByTestId('host-row')).findByTestId('host-confirmed');
    const DAY = 86400, NOW = Math.floor(Date.now() / 1000);
    // This phone's date passed long ago; another phone extended the grant at the Keep.
    const stored = row as Array<{ hosts: Array<{ expiration: number; composedAt: number; createdAt: number; confirmedAt: number }> }>;
    Object.assign(stored[0].hosts[0], { expiration: NOW - 10 * DAY, composedAt: NOW - 40 * DAY, createdAt: NOW - 40 * DAY, confirmedAt: NOW - 40 * DAY });
    const grant = tagOf(ofKind(27670)[0], 'grant')!;
    sent.push({ kind: 27670, pubkey: O, tags: [['keep', K], ['grant', grant], ['p', FRIEND], ['rev', '2'], ['state', 'active'], ['rooms', '2'], ['guests', '10'], ['storage', '0'], ['expiration', String(NOW + 20 * DAY)]] });
    cleanup();
    await open();
    const hostRow = await screen.findByTestId('host-row');
    await waitFor(() => expect(hostRow).toHaveTextContent('The Keep has this later date from another phone.'));
    expect(hostRow).not.toHaveTextContent('Ended');
    fireEvent.click(screen.getByRole('button', { name: 'Forget this Keep' }));
    expect(screen.getByTestId('forget-hosting')).toHaveTextContent('1 person can still host rooms here');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    fireEvent.click(within(hostRow).getByRole('button', { name: 'Stop hosting' }));
    fireEvent.click(within(hostRow).getByRole('button', { name: 'Stop hosting' }));
    // This stand-in takes any higher number; the real node answers stale and the stop goes again above its number.
    await waitFor(() => expect(sent.at(-1)!.tags).toEqual([['keep', K], ['grant', grant], ['p', FRIEND], ['rev', '2'], ['state', 'revoked']]));
    await waitFor(() => expect(screen.getByTestId('host-row')).toHaveTextContent('Stopped hosting'));
  });

  it('sends new limits again when the Keep went back to before them, and says so', async () => {
    await open();
    await letDaveHost();
    let hostRow = await screen.findByTestId('host-row');
    await within(hostRow).findByTestId('host-confirmed');
    fireEvent.click(within(hostRow).getByRole('button', { name: 'Change limits' }));
    fireEvent.change(within(hostRow).getByLabelText('Rooms open at once'), { target: { value: '1' } });
    fireEvent.click(within(hostRow).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(tagOf(sent.at(-1)!, 'rev')).toBe('2'));
    await waitFor(() => expect(screen.getByTestId('host-confirmed')).toHaveTextContent('The Keep has this'));
    // The Keep is restored from a copy made before the change.
    sent = sent.filter(e => tagOf(e, 'rev') !== '2');
    cleanup();
    await open();
    hostRow = await screen.findByTestId('host-row');
    await waitFor(() => expect(sent.at(-1)!.tags).toEqual(expect.arrayContaining([['rev', '3'], ['state', 'active'], ['rooms', '1']])));
    await waitFor(() => expect(screen.getByTestId('host-disagreed')).toHaveTextContent('The Keep had gone back to older limits or an older end date than you set. It now has yours again.'));
    expect(hostRow).toHaveTextContent('Up to 1 room, 10 guests in each');
  });

  it('says plainly when the Keep is too far ahead for a change to be sent, and offers no Try again', async () => {
    // A faulty node: it says it already has this grant at a number far above this phone's.
    const faulty: DirectHttp = async req => {
      const body = req.body ? JSON.parse(req.body) : null;
      if (req.url.endsWith('/hosts/events') && body?.kind === 27670) {
        return { status: 200, body: { v: 1, status: 'refused', reason: 'stale', grant: tagOf(body, 'grant'), rev: 5_000_000 } };
      }
      return http(req);
    };
    const h = host({ deps: { ...host().deps, http: faulty } });
    await open(h);
    await letDaveHost();
    const hostRow = await screen.findByTestId('host-row');
    await waitFor(() => expect(within(hostRow).getByTestId('host-waiting')).toHaveTextContent('far newer change to this permission than this phone can follow'));
    expect(within(hostRow).getByTestId('host-waiting')).toHaveAttribute('role', 'alert');
    expect(within(hostRow).queryByRole('button', { name: 'Try again' })).toBeNull();
    expect(screen.getByTestId('host-row')).not.toHaveTextContent('being asked again');
  });

  it('asks before forgetting a Keep someone can still host on, and not otherwise', async () => {
    await open();
    await letDaveHost();
    await within(await screen.findByTestId('host-row')).findByTestId('host-confirmed');
    fireEvent.click(screen.getByRole('button', { name: 'Forget this Keep' }));
    expect(screen.getByTestId('forget-hosting')).toHaveTextContent('1 person can still host rooms here');
    expect((row as unknown[]).length).toBe(1);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByTestId('forget-hosting')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Forget this Keep' }));
    fireEvent.click(screen.getByRole('button', { name: 'Forget it anyway' }));
    await waitFor(() => expect((row as unknown[]).length).toBe(0));
    cleanup();
    row = null;
    sent = [];
    await open();
    fireEvent.click(screen.getByRole('button', { name: 'Forget this Keep' }));
    await waitFor(() => expect((row as unknown[]).length).toBe(0));
  });

  it('asks before forgetting a Keep whose stop it hasn’t confirmed, as the stop would never be sent', async () => {
    await open();
    await letDaveHost();
    const hostRow = await screen.findByTestId('host-row');
    await within(hostRow).findByTestId('host-confirmed');
    // The Keep is away when Stop is pressed.
    reachable = false;
    fireEvent.click(within(hostRow).getByRole('button', { name: 'Stop hosting' }));
    fireEvent.click(within(hostRow).getByRole('button', { name: 'Stop hosting' }));
    await waitFor(() => expect(screen.getByTestId('host-row')).toHaveTextContent('Stopped hosting'));
    expect(screen.getByTestId('host-waiting')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Forget this Keep' }));
    expect(screen.getByTestId('forget-hosting')).toHaveTextContent('1 person can still host rooms here');
    expect(screen.getByTestId('forget-hosting')).toHaveTextContent('forgetting it now means the stop is never sent');
    expect((row as unknown[]).length).toBe(1);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    // Once the Keep confirms the stop, forgetting needs no question.
    reachable = true;
    fireEvent.click(screen.getByRole('button', { name: 'Check the Keep now' }));
    await waitFor(() => expect(screen.getByTestId('host-confirmed')).toHaveTextContent('The Keep has this'));
    fireEvent.click(screen.getByRole('button', { name: 'Forget this Keep' }));
    await waitFor(() => expect((row as unknown[]).length).toBe(0));
  });

  it('offers no way to block a key or set space for files yet', async () => {
    await open();
    expect(screen.queryByText(/Blocked keys/)).toBeNull();
    expect(screen.queryByText(/Space for files/)).toBeNull();
  });
});
