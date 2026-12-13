// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { getPublicKey } from 'nostr-tools/pure';
import { unwrapEvent } from 'nostr-tools/nip59';
import { hexToBytes } from '@noble/hashes/utils.js';
import { wrapEvent } from 'nostr-tools/nip59';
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
import { applyAckEvents, changeHosts } from '../lib/keep-service';
import { LocalSigningBackend } from '../lib/signing-backend';
import { type KeepHost } from './KeepManage';

const KEEP_SK = hexToBytes('0'.repeat(63) + '1');
const K = getPublicKey(KEEP_SK);
const OWNER_HEX = '0'.repeat(63) + '2';
const O = getPublicKey(hexToBytes(OWNER_HEX));
const FRIEND = getPublicKey(hexToBytes('0'.repeat(63) + '3'));
const CHILD = 'cc'.repeat(32);
const CHILD_OTHER = 'cd'.repeat(32);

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
      eligiblePersonas: () => [O], personaName: () => 'Anon', childKeys: () => [CHILD, CHILD_OTHER],
    },
    canSign: p => p === O,
    activePersona: { pubkey: O, name: 'Anon' },
    personaNames: { [O]: 'Anon' },
    personas: [{ pubkey: O, name: 'Anon', canSign: true }],
    contacts: [contact('1', 'Dave', 'kin', FRIEND), contact('2', 'Kenny', 'ken', 'ee'.repeat(32))],
    confirmClaim: vi.fn(async () => true),
    confirmOwnerChange: vi.fn(async () => true),
    hosting: { children: [{ name: 'Robin', keys: [CHILD, CHILD_OTHER] }], confirm: vi.fn(async () => true) },
    ...over,
  };
}

// A K1d-shaped record whose owner has Games off, so these tests are about the members' invites only.
const pairedKeep = (over: object = {}) => ({
  keep: K, name: 'Kitchen Keep', relays: ['wss://relay.example.com'], claimedBy: O, personas: [O],
  status: 'paired', claimedAt: 1, invites: [], links: { [O]: { sections: [], addedRev: 0, active: true } }, ...over,
});

const share = vi.fn();
beforeEach(() => {
  row = null; lookupsRow = null; published.length = 0; share.mockReset(); share.mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'share', { value: share, configurable: true });
  window.scrollTo = vi.fn() as never;
  localStorage.clear();
});
afterEach(cleanup);

const renderKeep = (h: KeepHost | undefined = host()) => render(<MyKeep scope="id1" onBack={vi.fn()} keepHost={h} />);

const open = async (h: KeepHost = host()) => {
  if (row === null) row = [pairedKeep()];
  renderKeep(h);
  fireEvent.click(await screen.findByTestId('stored-keep-row'));
  await screen.findByText(/Linked personas/);
};
const rumors = () => published.map(p => unwrapEvent(p as never, KEEP_SK));
const ofKind = (kind: number) => rumors().filter(r => r.kind === kind);
const letDaveHost = async () => {
  fireEvent.click(screen.getByRole('button', { name: 'Let someone host' }));
  fireEvent.click(within(screen.getByTestId('host-picker')).getByRole('button', { name: /Dave/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Let them host' }));
};
const fromKeep = (kind: number, tags: string[][]) =>
  wrapEvent({ kind, created_at: Math.floor(Date.now() / 1000), tags: [['keep', K], ...tags], content: '' }, KEEP_SK, O) as unknown as NostrEvent;

describe('Rooms other people host', () => {
  it('is not there unless the app offers it', async () => {
    await open(host({ hosting: undefined }));
    expect(screen.queryByText('Rooms other people host')).toBeNull();
  });

  it('asks for the PIN, sends a sealed grant with the limits, and says it is not in force yet', async () => {
    const h = host();
    await open(h);
    fireEvent.click(screen.getByRole('button', { name: 'Let someone host' }));
    fireEvent.click(within(screen.getByTestId('host-picker')).getByRole('button', { name: /Dave/ }));
    fireEvent.change(screen.getByLabelText('Rooms open at once'), { target: { value: '3' } });
    fireEvent.click(screen.getByRole('button', { name: 'Let them host' }));
    const hostRow = await screen.findByTestId('host-row');
    expect(h.hosting!.confirm).toHaveBeenCalledWith('Kitchen Keep', 'Dave');
    expect(within(hostRow).getByTestId('host-waiting')).toHaveTextContent('not in force yet');
    expect(hostRow).toHaveTextContent('Up to 3 rooms, 10 guests in each, 1 GB of files');
    expect(hostRow).toHaveTextContent('hasn’t said yet');
    const [sent] = ofKind(27670);
    expect(sent.pubkey).toBe(O);
    expect(sent.tags).toEqual(expect.arrayContaining([['keep', K], ['p', FRIEND], ['rev', '1'], ['state', 'active'], ['rooms', '3'], ['guests', '10']]));
    expect(JSON.stringify(sent)).not.toContain('Dave');
  });

  it('sends and saves nothing when the PIN check is declined', async () => {
    await open(host({ hosting: { children: [], confirm: vi.fn(async () => false) } }));
    await letDaveHost();
    await screen.findByText(/Nothing was sent/);
    expect(ofKind(27670)).toHaveLength(0);
    expect((row as Array<{ hosts?: unknown }>)[0].hosts).toBeUndefined();
  });

  it('lists a child as not allowed, with the reason, even when an unrelated key comes first on the contact', async () => {
    const mixed = contact('3', 'Robin', 'kin', 'ab'.repeat(32));
    mixed.identities.push({ ...mixed.identities[0], itemId: 'x', pubkey: CHILD_OTHER });
    await open(host({ contacts: [contact('1', 'Dave', 'kin', FRIEND), mixed] }));
    fireEvent.click(screen.getByRole('button', { name: 'Let someone host' }));
    expect(screen.getAllByTestId('host-option').map(o => o.textContent)).toEqual(['DaveKin']);
    expect(screen.getAllByTestId('host-child')).toHaveLength(1);
    expect(screen.getByTestId('host-child')).toHaveTextContent('A child can’t host rooms.');
  });

  it('refuses a child below the screen too, and anyone while the family list is unknown', async () => {
    row = [pairedKeep()];
    const add = { kind: 'add' as const, host: CHILD_OTHER, label: 'Robin', limits: { rooms: 1, guests: 5, storage: 0 }, expiration: Math.floor(Date.now() / 1000) + 86400 };
    await expect(changeHosts(host().deps, K, O, add)).rejects.toThrow('A child can’t host');
    await expect(changeHosts({ ...host().deps, childKeys: () => null }, K, O, { ...add, host: FRIEND })).rejects.toThrow('isn’t ready');
    await expect(changeHosts(host().deps, K, O, { ...add, host: O })).rejects.toThrow('your own personas');
    expect(published).toHaveLength(0);
  });

  it('offers nobody until the children have been read', async () => {
    await open(host({ hosting: { children: null, confirm: vi.fn(async () => true) } }));
    fireEvent.click(screen.getByRole('button', { name: 'Let someone host' }));
    expect(screen.queryByTestId('host-option')).toBeNull();
  });

  it('stops a host after asking, without the PIN, and keeps saying so until the Keep confirms', async () => {
    const h = host();
    await open(h);
    await letDaveHost();
    const hostRow = await screen.findByTestId('host-row');
    fireEvent.click(within(hostRow).getByRole('button', { name: 'Stop hosting' }));
    expect(ofKind(27670)).toHaveLength(1);
    expect(hostRow).toHaveTextContent('remove every guest straight away');
    fireEvent.click(within(hostRow).getByRole('button', { name: 'Stop hosting' }));
    await waitFor(() => expect(ofKind(27670)).toHaveLength(2));
    const sent = ofKind(27670)[1];
    expect(sent.tags).toEqual(expect.arrayContaining([['rev', '2'], ['state', 'revoked']]));
    expect(h.hosting!.confirm).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.getByTestId('host-row')).toHaveTextContent('No longer allowed to host'));
    expect(screen.getByTestId('host-waiting')).toHaveTextContent('not in force yet');
  });

  it('shows what the Keep reports as counts, from its signed messages only', async () => {
    row = [pairedKeep()];
    const now = Math.floor(Date.now() / 1000);
    await changeHosts(host().deps, K, O, { kind: 'add', host: FRIEND, label: 'Dave', limits: { rooms: 2, guests: 10, storage: 1024 }, expiration: now + 5 * 86400 });
    const grant = (row as Array<{ hosts: Array<{ grant: string }> }>)[0].hosts[0].grant;
    const answered = [['grant', grant], ['rev', '1'], ['status', 'applied']];
    const report = [['grant', grant], ['p', FRIEND], ['rev', '1'], ['state', 'active'], ['room', 'a', '3', '1024'], ['room', 'b', '1', '0']];
    const forged = wrapEvent({ kind: 27674, created_at: now, tags: [['keep', K], ...answered], content: '' }, hexToBytes('0'.repeat(63) + '9'), O) as unknown as NostrEvent;
    const [unchanged] = await applyAckEvents(host().deps, [forged]);
    expect(unchanged.hosts![0].confirmed).toBe(false);
    await applyAckEvents(host().deps, [fromKeep(27674, answered), fromKeep(27673, report)]);
    await open();
    const hostRow = screen.getByTestId('host-row');
    expect(hostRow).toHaveTextContent('2 rooms, 4 guests, 1 KB');
    expect(hostRow).toHaveTextContent('Ends soon');
    expect(within(hostRow).queryByTestId('host-waiting')).toBeNull();
  });

  it('blocks and unblocks one key', async () => {
    await open();
    fireEvent.change(screen.getByLabelText('Public key to block'), { target: { value: 'nonsense' } });
    fireEvent.click(screen.getByRole('button', { name: 'Block' }));
    expect(screen.getByRole('alert')).toHaveTextContent('npub1');
    fireEvent.change(screen.getByLabelText('Public key to block'), { target: { value: 'ef'.repeat(32) } });
    fireEvent.click(screen.getByRole('button', { name: 'Block' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Unblock' }));
    await waitFor(() => expect(ofKind(27671).map(r => r.tags.slice(1))).toEqual([
      [['p', 'ef'.repeat(32)], ['rev', '1'], ['state', 'blocked']],
      [['p', 'ef'.repeat(32)], ['rev', '2'], ['state', 'clear']],
    ]));
  });
});
