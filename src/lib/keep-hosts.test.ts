import { describe, expect, it } from 'vitest';
import { blockRumor, hostRumor, hostsRequestRumor, parseHostRumor, type HostSpec } from './keep-host-wire';
import {
  addHost, applyHostAnswer, applyHostReport, changeHost, forgetHost, hostPhase, hostsDue, hostsRequestDue, markHostsSent, pendingText, restartHosts,
  revokeHost, setBlock, shownHosts, storageText,
} from './keep-hosts';
import { newPendingKeep, parseStoredKeeps, type StoredKeep } from './keep-store';
import { KEEP_HOST_GRACE_S, KEEP_MAX_HOSTS } from './keep-wire';

const K = 'aa'.repeat(32), OWNER = 'bb'.repeat(32), HOST = 'cc'.repeat(32), G = '11'.repeat(16);
const NOW = 1_800_000_000, DAY = 86400;
const limits = { rooms: 2, guests: 10, storage: 1024 };
const signer = { activePublicKeyHex: OWNER };
const spec = (over: Partial<HostSpec> = {}): HostSpec => ({ keep: K, grant: G, host: HOST, rev: 1, revoked: false, limits, expiration: NOW + 30 * DAY, ...over });
const base = (): StoredKeep => {
  const { code: _code, ...k } = newPendingKeep({ keep: K, name: 'Keep', relays: ['wss://r.example'], claimedBy: OWNER, code: '22'.repeat(16), now: NOW - DAY });
  return { ...k, status: 'paired' };
};
const withHost = (): StoredKeep => addHost(base(), { grant: G, host: HOST, label: 'Dave', limits, expiration: NOW + 30 * DAY, now: NOW })!;
const answer = (tags: string[][], at = NOW) => parseHostRumor({ kind: 27674, created_at: at, tags: [['keep', K], ...tags] }, K);
const apply = (keep: StoredKeep, tags: string[][], at = NOW) => {
  const m = answer(tags, at);
  if (m?.kind !== 'host-answer') throw new Error('not an answer');
  return applyHostAnswer([keep], m.answer, NOW)[0];
};

describe('host messages', () => {
  it('a grant carries its limits, and a withdrawal carries none', () => {
    expect(hostRumor(signer, spec(), NOW)).toEqual({
      kind: 27670, pubkey: OWNER, created_at: NOW, content: '',
      tags: [['keep', K], ['grant', G], ['p', HOST], ['rev', '1'], ['state', 'active'], ['rooms', '2'], ['guests', '10'], ['storage', '1024'], ['expiration', String(NOW + 30 * DAY)]],
    });
    expect(hostRumor(signer, spec({ revoked: true, rev: 2, expiration: 1 }), NOW).tags).toEqual([['keep', K], ['grant', G], ['p', HOST], ['rev', '2'], ['state', 'revoked']]);
    expect(blockRumor(signer, K, HOST, 1, true, NOW).tags).toEqual([['keep', K], ['p', HOST], ['rev', '1'], ['state', 'blocked']]);
    expect(hostsRequestRumor(signer, K, NOW).tags).toEqual([['keep', K]]);
  });

  it('refuses to build a grant outside the bounds', () => {
    for (const bad of [{ rev: 0 }, { host: 'x' }, { limits: { ...limits, rooms: 0 } }, { limits: { ...limits, guests: 201 } }, { limits: { ...limits, storage: -1 } }, { expiration: NOW + 400 * DAY }]) {
      expect(() => hostRumor(signer, spec(bad), NOW)).toThrow();
    }
  });

  it('reads a report and drops a malformed one', () => {
    const tags = [['keep', K], ['grant', G], ['p', HOST], ['rev', '1'], ['state', 'active'], ['room', 'a', '3', '100'], ['room', 'b', '0', '0']];
    const read = (t: string[][], keep = K) => parseHostRumor({ kind: 27673, created_at: NOW, tags: t }, keep);
    expect(read(tags)).toMatchObject({ kind: 'host-report', report: { grant: G, host: HOST, rooms: [{ id: 'a', guests: 3, storage: 100 }, { id: 'b', guests: 0, storage: 0 }] } });
    expect(read(tags, 'dd'.repeat(32))).toBeNull();
    expect(read([...tags, ['room', 'a', '1', '1']])).toBeNull();
    expect(read([...tags, ['room', 'c', '-1', '1']])).toBeNull();
    expect(read([...tags, ['grant', G]])).toBeNull();
    expect(read(tags.filter(t => t[0] !== 'state'))).toBeNull();
  });

  it('an answer is about a grant or a key, never both, and a refusal says why', () => {
    expect(answer([['grant', G], ['rev', '1'], ['status', 'applied']])).not.toBeNull();
    expect(answer([['grant', G], ['p', HOST], ['rev', '1'], ['status', 'applied']])).toBeNull();
    expect(answer([['rev', '1'], ['status', 'applied']])).toBeNull();
    expect(answer([['grant', G], ['rev', '1'], ['status', 'refused']])).toBeNull();
  });
});

describe('host grants on a Keep', () => {
  it('are stored in a shape the saved list reads back, and a bad one is not silently dropped', () => {
    const keep = setBlock(withHost(), 'dd'.repeat(32), true, NOW)!;
    expect(parseStoredKeeps(JSON.parse(JSON.stringify([keep])))).toEqual([keep]);
    expect(parseStoredKeeps([{ ...keep, hosts: [{ ...keep.hosts![0], revoked: 'no' }] }])).toBeNull();
  });

  it('run out, then have seven days, then are over; a withdrawal has none', () => {
    const h = withHost().hosts![0];
    expect(hostPhase(h, h.expiration - 1)).toBe('active');
    expect(hostPhase(h, h.expiration)).toBe('grace');
    expect(hostPhase(h, h.expiration + KEEP_HOST_GRACE_S)).toBe('ended');
    expect(hostPhase(revokeHost(withHost(), G, NOW)!.hosts![0], NOW)).toBe('revoked');
  });

  it('are sent until answered, at most every ten minutes', () => {
    let keep = withHost();
    expect(hostsDue(keep, NOW).hosts).toHaveLength(1);
    keep = markHostsSent(keep, hostsDue(keep, NOW), NOW);
    expect(hostsDue(keep, NOW + 600).hosts).toHaveLength(0);
    expect(hostsDue(keep, NOW + 601).hosts).toHaveLength(1);
    keep = apply(keep, [['grant', G], ['rev', '1'], ['status', 'applied']]);
    expect(keep.hosts![0].confirmed).toBe(true);
    expect(hostsDue(keep, NOW + 601).hosts).toHaveLength(0);
    expect(pendingText(keep.hosts![0], NOW)).toBeUndefined();
  });

  it('an answer to an earlier message does not confirm a later withdrawal', () => {
    const revoked = revokeHost(withHost(), G, NOW)!;
    expect(apply(revoked, [['grant', G], ['rev', '1'], ['status', 'applied']]).hosts![0].confirmed).toBe(false);
    expect(shownHosts(revoked, NOW)).toHaveLength(1);
    const done = apply(revoked, [['grant', G], ['rev', '2'], ['status', 'applied']]);
    expect(shownHosts(done, NOW)).toHaveLength(0);
  });

  it('a withdrawal is sent even after the end date, and cannot be undone or forgotten before the Keep has it', () => {
    const revoked = revokeHost(withHost(), G, NOW)!;
    const late = NOW + 90 * DAY;
    expect(hostsDue(revoked, late).hosts).toHaveLength(1);
    expect(hostsDue(withHost(), late).hosts).toHaveLength(0);
    expect(changeHost(revoked, G, { limits, expiration: late + DAY, now: NOW })).toBeNull();
    expect(forgetHost(revoked, G, late).hosts).toHaveLength(1);
    expect(forgetHost(withHost(), G, late).hosts).toHaveLength(0);
    expect(addHost(revoked, { grant: '33'.repeat(16), host: HOST, label: 'Dave', limits, expiration: late, now: NOW })!.hosts).toHaveLength(2);
  });

  it('numbers itself above a Keep that is ahead, once', () => {
    const keep = apply(withHost(), [['grant', G], ['rev', '7'], ['status', 'refused'], ['reason', 'stale']]);
    expect(keep.hosts![0]).toMatchObject({ rev: 8, sentAt: 0, retried: true });
    const again = apply(keep, [['grant', G], ['rev', '9'], ['status', 'refused'], ['reason', 'stale']]);
    expect(again.hosts![0].refused).toBe('stale');
    expect(hostsDue(again, NOW + DAY).hosts).toHaveLength(0);
  });

  it('are not given twice to one person, nor past the limit', () => {
    let keep = withHost();
    const add = (k: StoredKeep, n: number, host: string) => addHost(k, { grant: String(n).padStart(32, '0'), host, label: 'x', limits, expiration: NOW + DAY, now: NOW });
    expect(add(keep, 1, HOST)).toBeNull();
    for (let i = 1; i < KEEP_MAX_HOSTS; i++) keep = add(keep, i, String(i).padStart(64, '0'))!;
    expect(add(keep, 99, 'ee'.repeat(32))).toBeNull();
  });

  it('go out again, withdrawals and blocks included, when a Keep is paired again', () => {
    let keep = setBlock(revokeHost(withHost(), G, NOW)!, 'dd'.repeat(32), true, NOW)!;
    keep = apply(apply(keep, [['grant', G], ['rev', '2'], ['status', 'applied']]), [['p', 'dd'.repeat(32)], ['rev', '1'], ['status', 'applied']]);
    expect(hostsDue(keep, NOW)).toEqual({ hosts: [], blocks: [] });
    const due = hostsDue(restartHosts(keep, NOW), NOW);
    expect(due.hosts[0]).toMatchObject({ rev: 3, revoked: true });
    expect(due.blocks[0]).toMatchObject({ rev: 2, blocked: true });
  });

  it('take the newest report, and only for the same host', () => {
    const report = { keep: K, grant: G, host: HOST, rev: 1, state: 'active' as const, rooms: [{ id: 'a', guests: 3, storage: 5 }], at: NOW };
    const [keep] = applyHostReport([withHost()], report, NOW);
    expect(keep.hosts![0].report!.rooms).toHaveLength(1);
    expect(applyHostReport([keep], { ...report, rooms: [], at: NOW - 1 }, NOW)[0]).toBe(keep);
    expect(applyHostReport([keep], { ...report, host: OWNER, at: NOW + 1 }, NOW)[0]).toBe(keep);
    expect(hostsRequestDue(keep, NOW, true)).toBe(true);
    expect(hostsRequestDue(keep, NOW, false)).toBe(false);
    expect(hostsRequestDue(base(), NOW, true)).toBe(false);
  });

  it('says sizes plainly', () => {
    expect([0, 512, 1024, 1536, 5 * 2 ** 30].map(storageText)).toEqual(['no files', '512 bytes', '1 KB', '1.5 KB', '5 GB']);
  });
});
