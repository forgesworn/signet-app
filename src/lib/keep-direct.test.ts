import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getPublicKey, verifyEvent } from 'nostr-tools/pure';
import { schnorr } from '@noble/curves/secp256k1.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, hexToBytes } from '@noble/hashes/utils.js';

let row: unknown = null;
vi.mock('./db', () => ({
  loadKeepsRow: async () => (row === null ? null : JSON.parse(JSON.stringify(row))),
  saveKeepsRow: async (value: unknown) => { row = JSON.parse(JSON.stringify(value)); },
  loadKeepLookupsRow: async () => null,
  saveKeepLookupsRow: async () => undefined,
}));
const relayRead = vi.fn(async () => ({ events: [], attempted: 1, reached: 1 }));
vi.mock('./relay-service', () => ({ fetchEventsWithReach: (...a: unknown[]) => relayRead(...(a as [])), subscribeEvents: vi.fn(() => () => undefined) }));
const published = vi.fn();
vi.mock('./relay-publish', async () => ({ ...await vi.importActual<object>('./relay-publish'), publishWrappedToRelays: (...a: unknown[]) => { published(...a); return []; } }));

import { parseKeepAddress, parseNodePairLink, readDirectReports, type DirectHttp, type DirectResponse } from './keep-direct';
import { KeepMoveError, PairedNotSavedError, changeHosts, loadStoredKeeps, openKeep, pairDirectKeep, type KeepDeps } from './keep-service';
import { LocalSigningBackend } from './signing-backend';

const OWNER_HEX = '0'.repeat(63) + '2';
const O = getPublicKey(hexToBytes(OWNER_HEX));
const NODE_SK = hexToBytes('0'.repeat(63) + '4');
const NODE = getPublicKey(NODE_SK);
const signedMove = (origin: string, nonce: string, key = NODE_SK) => {
  const digest = sha256(new TextEncoder().encode(JSON.stringify(['kithmoot-node-move-v1', origin, nonce])));
  return { status: 200, body: { v: 1, sig: bytesToHex(schnorr.sign(digest, key)) } };
};
const HOST = 'cd'.repeat(32);
const ORIGIN = 'https://1.keep.example.org';
const ROOM = '77'.repeat(16);

type Req = Parameters<DirectHttp>[0];
let requests: Req[] = [];
let answer: (path: string, body: Record<string, unknown>) => DirectResponse;
const nonces = new Set<string>();

/** A stand-in node that checks the proof the way the real one says it does. */
const http: DirectHttp = async req => {
  requests.push(req);
  const path = req.url.slice(ORIGIN.length);
  if (req.method === 'GET') return { status: 200, body: { origin: ORIGIN, serviceKey: NODE, hosts: true } };
  if (path === '/node/v1/move-proof') {
    expect(req.headers.Authorization).toBeUndefined();
    const challenge = JSON.parse(req.body!);
    expect(challenge).toEqual({ nonce: expect.stringMatching(/^[0-9a-f]{64}$/) });
    return signedMove(new URL(req.url).origin, challenge.nonce);
  }
  const proof = JSON.parse(atob(req.headers.Authorization.replace(/^Nostr /, '')));
  const tag = (n: string) => proof.tags.find((t: string[]) => t[0] === n)?.[1];
  expect(Object.keys(proof).sort()).toEqual(['content', 'created_at', 'id', 'kind', 'pubkey', 'sig', 'tags']);
  expect(verifyEvent(proof)).toBe(true);
  expect([proof.kind, proof.content, proof.pubkey, proof.tags.length]).toEqual([27235, '', O, 4]);
  expect([tag('u'), tag('method')]).toEqual([req.url, 'POST']);
  expect(tag('payload')).toBe(bytesToHex(sha256(new TextEncoder().encode(req.body!))));
  expect(tag('nonce')).toMatch(/^[A-Za-z0-9_-]{43}$/);
  expect(nonces.has(tag('nonce'))).toBe(false);
  nonces.add(tag('nonce'));
  expect(req.headers['Content-Type']).toBe('application/json');
  return answer(path, JSON.parse(req.body!));
};

const deps = (): KeepDeps => ({
  encryptionKey: 'key', backendFor: p => (p === O ? new LocalSigningBackend(OWNER_HEX) : null), eligiblePersonas: () => [O], childKeys: () => [], http,
});
const tagOf = (e: Record<string, unknown>, n: string) => (e.tags as string[][]).find(t => t[0] === n)?.[1];
const CODE = 'c'.repeat(43);
const applied = (path: string, e: Record<string, unknown>): DirectResponse => {
  if (path === '/node/v1/claim') return { status: 200, body: { paired: true } };
  if (path.endsWith('/report')) return { status: 200, body: { v: 1, keep: NODE, grants: [], blocks: [] } };
  expect(verifyEvent(e as never)).toBe(true);
  expect(tagOf(e, 'keep')).toBe(NODE);
  const room = tagOf(e, 'room');
  return { status: 200, body: { v: 1, status: 'applied', ...(room ? { grant: tagOf(e, 'grant'), room } : tagOf(e, 'grant') ? { grant: tagOf(e, 'grant'), rev: Number(tagOf(e, 'rev')) } : { p: tagOf(e, 'p'), rev: Number(tagOf(e, 'rev')) }) } };
};
const add = () => changeHosts(deps(), NODE, O, { kind: 'add', host: HOST, label: 'Dave', limits: { rooms: 2, guests: 3 }, expiration: Math.floor(Date.now() / 1000) + 30 * 86400 });
/** Pair as the real node would let its first owner, whatever `answer` is set to afterwards. */
const pair = async () => { const then = answer; answer = applied; const keep = await pairDirectKeep(deps(), ORIGIN, O, CODE); answer = then; return keep; };
const posts = (suffix: string) => requests.filter(r => r.method === 'POST' && r.url.endsWith(suffix));

beforeEach(() => { row = null; requests = []; nonces.clear(); answer = applied; relayRead.mockClear(); published.mockClear(); });

describe('a Keep paired with its room node', () => {
  it('takes an https host only', () => {
    expect(parseKeepAddress(' 1.Keep.Example.org ')).toBe(ORIGIN);
    expect(parseKeepAddress('https://1.keep.example.org/')).toBe(ORIGIN);
    for (const bad of ['', 'http://1.keep.example.org', 'https://1.keep.example.org:8443', 'https://1.keep.example.org/x', 'https://u@1.keep.example.org', 'localhost', 'signet-keep:pair?k=1', 'a b.org']) {
      expect(parseKeepAddress(bad)).toBeNull();
    }
  });

  const NOW = () => Math.floor(Date.now() / 1000);
  const b64 = (o: unknown) => btoa(JSON.stringify(o)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const pairLink = (over: Record<string, unknown> = {}) => `https://kithmoot.app/j/#kithmoot-node=${b64({ v: 1, node: ORIGIN, code: CODE, expiresAt: NOW() + 300, ...over })}`;

  it('reads the node’s pairing link, whole or from the #, and nothing else', () => {
    const link = pairLink();
    expect(parseNodePairLink(` ${link}\n`, NOW())).toMatchObject({ origin: ORIGIN, code: CODE });
    expect(parseNodePairLink(link.slice(link.indexOf('#')), NOW())).toMatchObject({ origin: ORIGIN, code: CODE });
    // Wrapped by a terminal: broken across lines, or with spaces in the middle.
    expect(parseNodePairLink(`${link.slice(0, 30)}\n${link.slice(30, 80)}\r\n  ${link.slice(80)}`, NOW())).toMatchObject({ origin: ORIGIN, code: CODE });
    expect(parseNodePairLink(`${link.slice(0, 12)} ${link.slice(12, 60)}  ${link.slice(60)}`, NOW())).toMatchObject({ origin: ORIGIN, code: CODE });
    expect(parseNodePairLink(pairLink({ expiresAt: NOW() - 1 }), NOW())).toBe('expired');
    for (const bad of [pairLink({ expiresAt: NOW() + 4000 }), pairLink({ v: 2 }), pairLink({ code: 'short' }), pairLink({ node: 'http://1.keep.example.org' }),
      pairLink({ node: `${ORIGIN}/x` }), pairLink({ extra: 1 }), 'https://kithmoot.app/j/#kithmoot-node=%%%', 'http://kithmoot.app/j/' + link.slice(link.indexOf('#')), ORIGIN, '']) {
      expect(parseNodePairLink(bad, NOW())).toBeNull();
    }
  });

  it('pairs with the link: one signed claim carrying the code, then the Keep is saved under the node’s own key', async () => {
    answer = (path, body) => { expect(path).toBe('/node/v1/claim'); expect(body).toEqual({ code: CODE }); return { status: 200, body: { paired: true } }; };
    const keep = await pairDirectKeep(deps(), ORIGIN, O, CODE);
    expect(keep).toMatchObject({ keep: NODE, direct: ORIGIN, status: 'paired', relays: [], claimedBy: O, name: '1.keep.example.org' });
    expect(requests.map(r => [r.method, r.url])).toEqual([['GET', `${ORIGIN}/node/v1/info`], ['POST', `${ORIGIN}/node/v1/claim`]]);
    expect(JSON.stringify(row)).not.toContain(CODE);
  });

  it('pairs again with the same persona, keeping its hosts and clearing an old error', async () => {
    await pair();
    answer = () => ({ status: 403, body: { error: 'operator-required' } });
    expect((await add())[0].directError).toBe('operator-required');
    answer = applied;
    const keep = await pairDirectKeep(deps(), ORIGIN, O, CODE);
    expect(keep.hosts).toHaveLength(1);
    expect(keep.directError).toBeUndefined();
  });

  const MOVED = 'https://2.keep.example.org';
  const move = { from: ORIGIN, to: MOVED, serviceKey: NODE };
  /** The node's key answering at a new address; the old one answers as `old` says. */
  const movedTo = (old: 'same' | 'other' | 'none'): DirectHttp => async req => {
    if (req.method === 'GET' && req.url.startsWith(MOVED)) return { status: 200, body: { origin: MOVED, serviceKey: NODE, hosts: true } };
    if (req.method === 'GET') {
      if (old === 'none') throw new Error('offline');
      return { status: 200, body: { origin: ORIGIN, serviceKey: old === 'same' ? NODE : 'ef'.repeat(32), hosts: true } };
    }
    return http(req);
  };

  it('doesn’t move a Keep to a new address while it still answers at the old one, and sends nothing', async () => {
    await pair();
    await add();
    const before = JSON.stringify(row);
    const claimsBefore = posts('/claim').length;
    const err = await pairDirectKeep({ ...deps(), http: movedTo('same') }, MOVED, O, CODE).catch(e => e);
    expect(err).toBeInstanceOf(KeepMoveError);
    expect(err).toMatchObject({ kind: 'old-answers', from: ORIGIN, to: MOVED });
    expect(JSON.stringify(row)).toBe(before);
    expect(posts('/claim')).toHaveLength(claimsBefore);
    // Even when asked to move.
    await expect(pairDirectKeep({ ...deps(), http: movedTo('same') }, MOVED, O, CODE, { move })).rejects.toMatchObject({ kind: 'old-answers' });
    expect(JSON.stringify(row)).toBe(before);
    expect(posts('/claim')).toHaveLength(claimsBefore);
  });

  it('asks before moving a Keep whose old address doesn’t answer as it, and moves only when told to, keeping its hosts', async () => {
    await pair();
    await add();
    const before = JSON.stringify(row);
    const claimsBefore = posts('/claim').length;
    for (const old of ['none', 'other'] as const) {
      const err = await pairDirectKeep({ ...deps(), http: movedTo(old) }, MOVED, O, CODE).catch(e => e);
      expect(err).toMatchObject({ kind: 'ask', from: ORIGIN, to: MOVED });
      expect(JSON.stringify(row)).toBe(before);
      expect(posts('/claim')).toHaveLength(claimsBefore);
    }
    // A move chosen for some other address is not this one.
    await expect(pairDirectKeep({ ...deps(), http: movedTo('none') }, MOVED, O, CODE, { move: { ...move, to: 'https://3.keep.example.org' } })).rejects.toMatchObject({ code: 'move-changed' });
    const keep = await pairDirectKeep({ ...deps(), http: movedTo('none') }, MOVED, O, CODE, { move });
    expect(keep).toMatchObject({ keep: NODE, direct: MOVED, name: '2.keep.example.org' });
    expect(keep.hosts).toHaveLength(1);
    expect((row as Array<{ direct: string }>)[0].direct).toBe(MOVED);
    expect(posts('/claim').at(-1)!.url).toBe(MOVED + '/node/v1/claim');
    // A name the owner gave it stays when it moves back.
    (row as Array<{ name: string }>)[0].name = 'Kitchen Keep';
    const back: DirectHttp = async req => (req.method === 'GET' && req.url.startsWith(MOVED) ? Promise.reject(new Error('offline')) : http(req));
    expect(await pairDirectKeep({ ...deps(), http: back }, ORIGIN, O, CODE, { move: { ...move, from: MOVED, to: ORIGIN } })).toMatchObject({ direct: ORIGIN, name: 'Kitchen Keep' });
  });

  it('keeps the saved address and sends no claim without a fresh proof for this address and key', async () => {
    await pair();
    const before = JSON.stringify(row);
    const seen = new Set<string>();
    for (const mode of ['missing', 'malformed', 'wrong key', 'wrong origin', 'old nonce']) {
      const server: DirectHttp = async req => {
        if (!req.url.endsWith('/move-proof')) return movedTo('none')(req);
        const { nonce } = JSON.parse(req.body!);
        expect(seen.has(nonce)).toBe(false);
        seen.add(nonce);
        if (mode === 'missing') return { status: 404, body: {} };
        if (mode === 'malformed') return { status: 200, body: { v: 1, sig: 'x' } };
        if (mode === 'wrong key') return signedMove(MOVED, nonce, hexToBytes(OWNER_HEX));
        if (mode === 'wrong origin') return signedMove(ORIGIN, nonce);
        return signedMove(MOVED, [...seen][0]);
      };
      await expect(pairDirectKeep({ ...deps(), http: server }, MOVED, O, CODE, { move })).rejects.toMatchObject({ code: 'move-proof' });
      expect(posts('/claim')).toHaveLength(1);
      expect(JSON.stringify(row)).toBe(before);
    }
    expect(seen.size).toBe(5);
  });

  it('doesn’t treat a changed key or saved address as a confirmed move', async () => {
    await pair();
    const changed: DirectHttp = async req => req.method === 'GET'
      ? { status: 200, body: { origin: MOVED, hosts: true, serviceKey: HOST } } : http(req);
    await expect(pairDirectKeep({ ...deps(), http: changed }, MOVED, O, CODE, { move })).rejects.toMatchObject({ code: 'move-changed' });
    const old = { ...move, from: 'https://3.keep.example.org' };
    await expect(pairDirectKeep({ ...deps(), http: movedTo('none') }, MOVED, O, CODE, { move: old })).rejects.toMatchObject({ code: 'move-changed' });
    expect(posts('/move-proof')).toHaveLength(0);
    expect(posts('/claim')).toHaveLength(1);
  });

  it('says the node took the persona as owner when the claim went through but the Keep couldn’t be saved', async () => {
    // The app locks the moment the claim is answered.
    const locked = { ...deps(), isCurrent: () => posts('/claim').length === 0 };
    const err = await pairDirectKeep(locked, ORIGIN, O, CODE).catch(e => e);
    expect(err).toBeInstanceOf(PairedNotSavedError);
    expect(row).toBeNull();
    // Locked before the claim: nothing went to the node, so it is not that error.
    const early = await pairDirectKeep({ ...deps(), isCurrent: () => false }, ORIGIN, O, CODE).catch(e => e);
    expect(early).not.toBeInstanceOf(PairedNotSavedError);
    expect(posts('/claim')).toHaveLength(1);
  });

  it('refuses a node that answers for another address or cannot share rooms, before anything is claimed', async () => {
    const other: DirectHttp = async () => ({ status: 200, body: { origin: 'https://evil.example.org', serviceKey: NODE, hosts: true } });
    await expect(pairDirectKeep({ ...deps(), http: other }, ORIGIN, O, CODE)).rejects.toMatchObject({ code: 'bad-answer' });
    const off: DirectHttp = async () => ({ status: 200, body: { origin: ORIGIN, serviceKey: NODE } });
    await expect(pairDirectKeep({ ...deps(), http: off }, ORIGIN, O, CODE)).rejects.toMatchObject({ code: 'hosting-off' });
    expect(row).toBeNull();
  });

  it('saves the Keep when the code is spent but the node already counts this persona as its owner', async () => {
    // An earlier claim got through and its answer was lost: the node gives its report to its owner alone.
    answer = path => (path === '/node/v1/claim' ? { status: 403, body: { error: 'pairing-expired' } } : { status: 200, body: { v: 1, keep: NODE, grants: [], blocks: [] } });
    const keep = await pairDirectKeep(deps(), ORIGIN, O, CODE);
    expect(keep).toMatchObject({ keep: NODE, status: 'paired', claimedBy: O, direct: ORIGIN });
    expect(posts('/report')).toHaveLength(1);
    expect(row).not.toBeNull();
  });

  it('does not take a spent code as paired when the report is refused or names another key', async () => {
    for (const report of [{ status: 404, body: { error: 'not-found' } }, { status: 403, body: { error: 'operator-required' } },
      { status: 200, body: { v: 1, keep: 'ef'.repeat(32), grants: [], blocks: [] } }] as DirectResponse[]) {
      answer = path => (path === '/node/v1/claim' ? { status: 403, body: { error: 'pairing-expired' } } : report);
      await expect(pairDirectKeep(deps(), ORIGIN, O, CODE)).rejects.toMatchObject({ code: 'pairing-expired' });
    }
    // A different owner is never asked about: the report is read only after a spent code.
    answer = () => ({ status: 409, body: { error: 'node-already-paired' } });
    await expect(pairDirectKeep(deps(), ORIGIN, O, CODE)).rejects.toMatchObject({ code: 'node-already-paired' });
    expect(posts('/report')).toHaveLength(3);
    expect(row).toBeNull();
  });

  it('saves nothing when the node has a different owner or the code has run out', async () => {
    answer = () => ({ status: 409, body: { error: 'node-already-paired' } });
    await expect(pairDirectKeep(deps(), ORIGIN, O, CODE)).rejects.toMatchObject({ code: 'node-already-paired', status: 409 });
    answer = () => ({ status: 403, body: { error: 'pairing-expired' } });
    await expect(pairDirectKeep(deps(), ORIGIN, O, CODE)).rejects.toMatchObject({ code: 'pairing-expired' });
    answer = () => ({ status: 200, body: { paired: false } });
    await expect(pairDirectKeep(deps(), ORIGIN, O, CODE)).rejects.toMatchObject({ code: 'bad-answer' });
    expect(row).toBeNull();
  });

  it('refuses, saying why, a withdrawal past the last number it can count, and the saved Keeps still load', async () => {
    await pair();
    await add();
    const stored = (row as Array<{ hosts: Array<{ rev: number }> }>);
    stored[0].hosts[0].rev = Number.MAX_SAFE_INTEGER - 1;
    const grant = (row as Array<{ hosts: Array<{ grant: string }> }>)[0].hosts[0].grant;
    const before = posts('/events').length;
    await expect(changeHosts(deps(), NODE, O, { kind: 'revoke', grant })).rejects.toThrow('used up the numbers it can count');
    expect(posts('/events')).toHaveLength(before);
    const keeps = await loadStoredKeeps('key');
    expect(keeps[0].hosts![0]).toMatchObject({ rev: Number.MAX_SAFE_INTEGER - 1, revoked: false });
  });

  it('posts a signed grant with a one-use proof, takes the answer from the reply, and never uses relays', async () => {
    await pair();
    const [keep] = await add();
    expect(keep.hosts![0]).toMatchObject({ host: HOST, rev: 1, confirmed: true });
    const [sent] = posts('/hosts/events').map(r => JSON.parse(r.body!));
    expect([sent.kind, sent.pubkey, tagOf(sent, 'p'), tagOf(sent, 'rooms'), tagOf(sent, 'guests'), tagOf(sent, 'storage')]).toEqual([27670, O, HOST, '2', '3', '0']);
    expect(posts('/hosts/report')).toHaveLength(1);
    expect(published).not.toHaveBeenCalled();
    await openKeep(deps(), NODE);
    expect(relayRead).not.toHaveBeenCalled();
  });

  it('shows the rooms the node reports and closes one', async () => {
    await pair();
    let grant = '';
    let open = [{ id: ROOM, guests: 1 }];
    answer = (path, e) => {
      if (path.endsWith('/report')) return { status: 200, body: { v: 1, keep: NODE, blocks: [], grants: [{ grant, host: HOST, rev: 1, state: 'active', rooms: 2, guests: 3, storage: 0, expiration: 1, open }, { grant: 'zz' }] } };
      if (e.kind === 27675) open = [];
      else grant = tagOf(e, 'grant')!;
      return applied(path, e);
    };
    const [keep] = await add();
    expect(keep.hosts![0].report!.rooms).toEqual([{ id: ROOM, guests: 1 }]);
    // A room id that isn't 32 hex, as the node makes them, is not read.
    for (const id of ['room-1', 'AB'.repeat(16), ROOM + '77']) {
      expect(await readDirectReports(http, new LocalSigningBackend(OWNER_HEX), ORIGIN, NODE, NOW()).then(r => r.length)).toBe(1);
      const saved = open;
      open = [{ id, guests: 1 }];
      expect(await readDirectReports(http, new LocalSigningBackend(OWNER_HEX), ORIGIN, NODE, NOW())).toEqual([]);
      open = saved;
    }
    const [closed] = await changeHosts(deps(), NODE, O, { kind: 'close-room', grant, room: ROOM });
    expect(posts('/hosts/events').map(r => JSON.parse(r.body!).kind)).toEqual([27670, 27675]);
    // The node's next report no longer lists it.
    expect(closed.hosts![0].report!.rooms).toEqual([]);
    expect(closed.hosts![0].closing).toBeUndefined();
  });

  it('keeps a change unanswered and says why when the node does not count the key as its owner, then tries again when the page opens', async () => {
    await pair();
    answer = () => ({ status: 403, body: { error: 'operator-required' } });
    const [keep] = await add();
    expect(keep.hosts![0].confirmed).toBe(false);
    expect(keep.directError).toBe('operator-required');
    answer = applied;
    // Opening the Keep's page tries again at once.
    const [again] = await openKeep(deps(), NODE);
    expect(again.hosts![0]).toMatchObject({ rev: 1, confirmed: true });
    expect(again.directError).toBeUndefined();
  });

  it('sends the rest of a batch when the node answers one badly, and stops only when it can’t be reached', async () => {
    await pair();
    const HOST2 = 'ce'.repeat(32);
    const busyFor = (who: string): typeof answer => (path, e) => (path.endsWith('/events') && tagOf(e, 'p') === who ? { status: 503, body: { error: 'node-busy' } } : applied(path, e));
    // Both grants are left unanswered first.
    answer = (path, e) => (path.endsWith('/events') ? { status: 503, body: { error: 'node-busy' } } : applied(path, e));
    await add();
    await changeHosts(deps(), NODE, O, { kind: 'add', host: HOST2, label: 'Erin', limits: { rooms: 1, guests: 2 }, expiration: NOW() + 86400 });
    // Opening the page tries both again: the first is answered badly, the second still goes, and the report is read.
    answer = busyFor(HOST);
    const reportsBefore = posts('/report').length;
    const eventsBefore = posts('/events').length;
    const [keep] = await openKeep(deps(), NODE);
    expect(posts('/events').slice(eventsBefore).map(r => tagOf(JSON.parse(r.body!), 'p'))).toEqual([HOST, HOST2]);
    expect(keep.hosts!.map(h => [h.host, h.confirmed])).toEqual([[HOST, false], [HOST2, true]]);
    expect(keep.directError).toBe('node-busy');
    expect(posts('/report').length).toBe(reportsBefore + 1);
    // A node that can't be reached stops the batch at the first try.
    const offline: DirectHttp = async req => { requests.push(req); throw new Error('offline'); };
    const tried = requests.length;
    const [still] = await openKeep({ ...deps(), http: offline }, NODE);
    expect(requests.length - tried).toBe(1);
    expect(still.directError).toBe('unreachable');
  });

  it('refuses one of the account’s own personas as a host, also one whose key is held elsewhere', async () => {
    await pair();
    const REMOTE = 'ef'.repeat(32);
    const add = (d: KeepDeps) => changeHosts(d, NODE, O, { kind: 'add', host: REMOTE, label: 'Me', limits: { rooms: 1, guests: 2 }, expiration: NOW() + 86400 });
    await expect(add({ ...deps(), ownPersonas: () => [O, REMOTE] })).rejects.toThrow('one of your own personas');
    expect(posts('/events')).toHaveLength(0);
    // Without the list, a persona this phone can't sign for isn't known to be one's own.
    await expect(add(deps())).resolves.toBeDefined();
  });

  it('uses the revised limits and shorter date from another phone for a date-only edit', async () => {
    await pair();
    const [first] = await add();
    const grant = first.hosts![0].grant, expiration = NOW() + 86400;
    answer = (p, e) => p.endsWith('/report') ? { status: 200, body: { v: 1, keep: NODE, grants: [
      { grant, host: HOST, state: 'active', rev: 3, rooms: 1, guests: 2, expiration, open: [] },
    ] } } : applied(p, e);
    const [seen] = await openKeep(deps(), NODE);
    const h = seen.hosts![0];
    expect(h).toMatchObject({ rev: 3, limits: { rooms: 1, guests: 2 }, expiration, confirmed: true });
    answer = applied;
    await changeHosts(deps(), NODE, O, { kind: 'change', grant, limits: h.limits, expiration: NOW() + 180 * 86400 });
    const edit = JSON.parse(posts('/events').at(-1)!.body!);
    expect(['rev', 'rooms', 'guests'].map(k => tagOf(edit, k))).toEqual(['4', '1', '2']);
  });

  it('does not replay a stale edit over changes made while the form was open', async () => {
    await pair();
    const [k] = await add();
    const grant = k.hosts![0].grant, expiration = NOW() + 86400;
    answer = p => p.endsWith('/report') ? { status: 200, body: { v: 1, keep: NODE, grants: [
      { grant, host: HOST, state: 'active', rev: 2, rooms: 1, guests: 2, expiration, open: [] },
    ] } } : { status: 200, body: { v: 1, status: 'refused', reason: 'stale', grant, rev: 2 } };
    const before = posts('/events').length;
    const [after] = await changeHosts(deps(), NODE, O, { kind: 'change', grant, limits: k.hosts![0].limits, expiration: NOW() + 90 * 86400 });
    expect(posts('/events')).toHaveLength(before + 1);
    expect(after.hosts![0]).toMatchObject({ editSuperseded: true, confirmed: true, rev: 2, expiration, limits: { rooms: 1, guests: 2 } });
  });

  it('accepts a final stop from another phone and allows a fresh grant', async () => {
    await pair();
    const [first] = await add();
    const grant = first.hosts![0].grant;
    answer = (p, e) => p.endsWith('/report') ? { status: 200, body: { v: 1, keep: NODE, grants: [
      { grant, host: HOST, state: 'revoked', rev: 2, open: [] },
    ] } } : applied(p, e);
    const [seen] = await openKeep(deps(), NODE);
    expect(seen.hosts![0]).toMatchObject({ revoked: true, confirmed: true });
    expect((await add())[0].hosts![1]).toMatchObject({ confirmed: true, revoked: false });
  });

  it('holds a replacement when the node refuses a stop while the grant is active', async () => {
    await pair();
    const [k] = await add();
    const grant = k.hosts![0].grant;
    answer = (p, e) => p.endsWith('/report') ? { status: 200, body: { v: 1, keep: NODE, grants: [
      { grant, host: HOST, state: 'active', rev: 5_000_000, open: [] },
    ] } } : { status: 200, body: { v: 1, status: 'refused', grant: tagOf(e, 'grant'), reason: 'stale', rev: 5_000_000 } };
    await changeHosts(deps(), NODE, O, { kind: 'revoke', grant });
    const count = posts('/events').length;
    const [queued] = await add();
    expect(queued.hosts![1].sentAt).toBe(0);
    expect(posts('/events')).toHaveLength(count);
  });

  it.each([Number.MAX_SAFE_INTEGER - 1, Number.MAX_SAFE_INTEGER])('keeps a terminal stale answer at %s without sending again', async rev => {
    await pair();
    const [k] = await add();
    const grant = k.hosts![0].grant;
    answer = (p, e) => p.endsWith('/report') ? applied(p, e) : { status: 200, body: { v: 1, status: 'refused', grant, reason: 'stale', rev } };
    const [seen] = await changeHosts(deps(), NODE, O, { kind: 'change', grant, limits: { rooms: 1, guests: 2 }, expiration: NOW() + 86400 });
    expect(seen.directError).toBeUndefined();
    expect(seen.hosts![0]).toMatchObject({ refused: 'stale', keepRev: rev });
    const count = posts('/events').length;
    await openKeep(deps(), NODE);
    expect(posts('/events')).toHaveLength(count);
  });

  it('sends a stop the node answered stale again at once, above the node’s number', async () => {
    await pair();
    const [k] = await add();
    const grant = k.hosts![0].grant;
    // Another phone changed the grant: the node is at 6, so the stop at 2 is stale.
    answer = (p, e) => (p.endsWith('/report') || tagOf(e, 'rev') !== '2' ? applied(p, e) : { status: 200, body: { v: 1, status: 'refused', grant: tagOf(e, 'grant'), rev: 6, reason: 'stale' } });
    const before = posts('/events').length;
    const [after] = await changeHosts(deps(), NODE, O, { kind: 'revoke', grant });
    expect(after.hosts![0]).toMatchObject({ revoked: true, rev: 7, confirmed: true });
    const stops = posts('/events').slice(before).map(r => JSON.parse(r.body!));
    expect(stops.map(e => [tagOf(e, 'rev'), tagOf(e, 'state')])).toEqual([['2', 'revoked'], ['7', 'revoked']]);
  });

  it('sends a new grant for someone only after the stop of their old one, in order', async () => {
    await pair();
    const [k] = await add();
    const old = k.hosts![0].grant;
    // The node is busy for the stop.
    answer = (p, e) => (p.endsWith('/events') && tagOf(e, 'state') === 'revoked' ? { status: 503, body: { error: 'node-busy' } } : applied(p, e));
    await changeHosts(deps(), NODE, O, { kind: 'revoke', grant: old });
    const before = posts('/events').length;
    const [held] = await add();
    const fresh = held.hosts!.find(h => h.grant !== old)!;
    // Nothing about the new grant went while the stop is unconfirmed.
    expect(posts('/events').slice(before).map(r => tagOf(JSON.parse(r.body!), 'grant'))).not.toContain(fresh.grant);
    expect(fresh).toMatchObject({ confirmed: false, sentAt: 0 });
    // The node is back: the stop goes first, then the new grant, in the same pass.
    answer = applied;
    const sentBefore = posts('/events').length;
    const [after] = await openKeep(deps(), NODE);
    expect(posts('/events').slice(sentBefore).map(r => { const e = JSON.parse(r.body!); return [tagOf(e, 'grant'), tagOf(e, 'state')]; }))
      .toEqual([[old, 'revoked'], [fresh.grant, 'active']]);
    expect(after.hosts!.map(h => [h.grant, h.confirmed])).toEqual([[old, true], [fresh.grant, true]]);
  });

  it('sends nothing to a room node from the web, even for a Keep paired there before', async () => {
    await pair();
    await add();
    // A withdrawal saved here and not yet sent, as an older web build could leave it.
    const [k] = await loadStoredKeeps('key');
    row = [{ ...k, hosts: [{ ...k.hosts![0], confirmed: false, sentAt: 0 }] }];
    const before = JSON.stringify(row);
    const fetched = vi.spyOn(globalThis, 'fetch');
    const web = (): KeepDeps => { const { http: _http, ...d } = deps(); return d; };
    await expect(pairDirectKeep(web(), ORIGIN, O, CODE)).rejects.toMatchObject({ code: 'app-only' });
    await openKeep(web(), NODE);
    await expect(changeHosts(web(), NODE, O, { kind: 'refresh' })).rejects.toThrow('needs the My Signet app');
    await expect(changeHosts(web(), NODE, O, { kind: 'revoke', grant: k.hosts![0].grant })).rejects.toThrow('Nothing was changed.');
    expect(fetched).not.toHaveBeenCalled();
    expect(JSON.stringify(row)).toBe(before);
    fetched.mockRestore();
  });

  it('takes a refusal, and ignores an answer about something else', async () => {
    await pair();
    answer = (p, e) => (p.endsWith('/report') ? applied(p, e) : { status: 200, body: { v: 1, status: 'refused', grant: tagOf(e, 'grant'), rev: 0, reason: 'too_many' } });
    expect((await add())[0].hosts![0].refused).toBe('too_many');
    row = null;
    await pair();
    // A refusal may name neither the grant nor a number.
    answer = (p, e) => (p.endsWith('/report') ? applied(p, e) : { status: 200, body: { v: 1, status: 'refused', reason: 'malformed' } });
    expect((await add())[0].hosts![0].refused).toBe('malformed');
    row = null;
    await pair();
    // The node is ahead: go one above its number, once, in the same pass.
    answer = (p, e) => (p.endsWith('/report') || tagOf(e, 'rev') !== '1' ? applied(p, e) : { status: 200, body: { v: 1, status: 'refused', grant: tagOf(e, 'grant'), rev: 6, reason: 'stale' } });
    expect((await add())[0].hosts![0]).toMatchObject({ rev: 7, confirmed: true, retried: true });
    row = null;
    await pair();
    answer = () => ({ status: 200, body: { v: 1, status: 'applied', grant: '99'.repeat(16), rev: 1 } });
    const [keep] = await add();
    expect(keep.hosts![0].confirmed).toBe(false);
    expect(keep.directError).toBe('bad-answer');
  });
});
