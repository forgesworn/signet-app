import { describe, expect, it } from 'vitest';
import { closeRoomMessage, hostGrantMessage, type HostAnswer, type HostRefusal, type HostSpec } from './keep-host-wire';
import {
  HOST_MAX_REV, addHost, applyHostAnswer, applyHostReport, changeHost, closeRoom, forgetHost, hostEnd, hostPhase, hostStuck, isOverHost, hostsDue, markHostsSent, openRooms, pendingText, retryHost, revokeHost, shownHosts,
} from './keep-hosts';
import { newPendingKeep, parseStoredKeeps, type StoredKeep } from './keep-store';
import { KEEP_HOST_GRACE_S, KEEP_MAX_HOSTS } from './keep-wire';

const K = 'aa'.repeat(32), OWNER = 'bb'.repeat(32), HOST = 'cc'.repeat(32), G = '11'.repeat(16);
const NOW = 1_800_000_000, DAY = 86400;
const limits = { rooms: 2, guests: 10 };
const signer = { activePublicKeyHex: OWNER };
const spec = (over: Partial<HostSpec> = {}): HostSpec => ({ keep: K, grant: G, host: HOST, rev: 1, revoked: false, limits, expiration: NOW + 30 * DAY, ...over });
const base = (): StoredKeep => {
  const { code: _code, ...k } = newPendingKeep({ keep: K, name: 'Keep', relays: [], claimedBy: OWNER, code: '22'.repeat(16), now: NOW - DAY });
  return { ...k, status: 'paired', direct: 'https://1.keep.example.org' };
};
const withHost = (): StoredKeep => addHost(base(), { grant: G, host: HOST, label: 'Dave', limits, expiration: NOW + 30 * DAY, now: NOW })!;
/** The Keep's answer about the grant at `rev`: applied, or refused for `reason`. */
const answer = (rev: number, reason?: HostRefusal): HostAnswer => ({ keep: K, about: { grant: G }, rev, ok: !reason, ...(reason ? { reason } : {}), at: NOW });
const roomAnswer = (reason?: HostRefusal): HostAnswer => ({ keep: K, about: { grant: G, room: 'a' }, rev: 0, ok: !reason, ...(reason ? { reason } : {}), at: NOW });
const apply = (keep: StoredKeep, a: HostAnswer) => applyHostAnswer([keep], a, NOW)[0];

describe('host messages', () => {
  it('a grant carries its limits and no space for files, and a withdrawal carries none', () => {
    expect(hostGrantMessage(signer, spec(), NOW)).toEqual({
      kind: 27670, pubkey: OWNER, created_at: NOW, content: '',
      tags: [['keep', K], ['grant', G], ['p', HOST], ['rev', '1'], ['state', 'active'], ['rooms', '2'], ['guests', '10'], ['storage', '0'], ['expiration', String(NOW + 30 * DAY)]],
    });
    expect(hostGrantMessage(signer, spec({ revoked: true, rev: 2, expiration: 1 }), NOW).tags).toEqual([['keep', K], ['grant', G], ['p', HOST], ['rev', '2'], ['state', 'revoked']]);
  });

  it('refuses to build a grant outside the bounds', () => {
    for (const bad of [{ rev: 0 }, { host: 'x' }, { limits: { ...limits, rooms: 0 } }, { limits: { ...limits, guests: 201 } }, { expiration: NOW + 400 * DAY }]) {
      expect(() => hostGrantMessage(signer, spec(bad), NOW)).toThrow();
    }
  });

});

describe('host grants on a Keep', () => {
  it('are stored in a shape the saved list reads back, and a bad one is not silently dropped', () => {
    const keep = withHost();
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

  it('are sent until answered, at most every ten minutes unless the Keep’s page is opened', () => {
    let keep = withHost();
    expect(hostsDue(keep, NOW).hosts).toHaveLength(1);
    keep = markHostsSent(keep, hostsDue(keep, NOW), NOW);
    expect(hostsDue(keep, NOW + 600).hosts).toHaveLength(0);
    expect(hostsDue(keep, NOW + 601).hosts).toHaveLength(1);
    expect(hostsDue(keep, NOW + 1, true).hosts).toHaveLength(1);
    expect(pendingText(keep.hosts![0])).toContain('hasn’t confirmed');
    keep = apply(keep, answer(1));
    expect(keep.hosts![0].confirmed).toBe(true);
    expect(hostsDue(keep, NOW + 601, true).hosts).toHaveLength(0);
    expect(pendingText(keep.hosts![0])).toBeUndefined();
  });

  it('an answer to an earlier message does not confirm a later withdrawal', () => {
    const revoked = revokeHost(withHost(), G, NOW)!;
    expect(apply(revoked, answer(1)).hosts![0].confirmed).toBe(false);
    expect(shownHosts(revoked, NOW)).toHaveLength(1);
    const done = apply(revoked, answer(2));
    // It stays on the list, saying so, until the owner removes it.
    expect(shownHosts(done, NOW)).toHaveLength(1);
    expect(forgetHost(done, G, NOW).hosts).toHaveLength(0);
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
    const keep = apply(withHost(), answer(7, 'stale'));
    expect(keep.hosts![0]).toMatchObject({ rev: 8, sentAt: 0, retried: true });
    const again = apply(keep, answer(9, 'stale'));
    expect(again.hosts![0].refused).toBe('stale');
    expect(hostsDue(again, NOW + DAY, true).hosts).toHaveLength(0);
  });

  it('try again above the Keep’s number, and not at all when it is too far ahead to follow', () => {
    // Refused stale twice: the second number is kept, and Try again goes above it.
    const twice = apply(apply(withHost(), answer(7, 'stale')), answer(9, 'stale'));
    expect(twice.hosts![0]).toMatchObject({ rev: 8, refused: 'stale', keepRev: 9 });
    expect(hostStuck(twice.hosts![0])).toBe(false);
    expect(retryHost(twice, G, NOW).hosts![0]).toMatchObject({ rev: 10, sentAt: 0 });
    expect(retryHost(twice, G, NOW).hosts![0].keepRev).toBeUndefined();
    // Far ahead, or at the top: nothing more can be sent, so Try again does nothing.
    for (const keepRev of [5_000_000, HOST_MAX_REV]) {
      const far = apply(withHost(), answer(keepRev, 'stale'));
      expect(far.hosts![0]).toMatchObject({ rev: 1, refused: 'stale', keepRev });
      expect(hostStuck(far.hosts![0])).toBe(true);
      expect(retryHost(far, G, NOW)).toEqual(far);
    }
    // Any other refusal can be tried again.
    expect(hostStuck(apply(withHost(), answer(1, 'too_many')).hosts![0])).toBe(false);
  });

  it('hold a new grant for someone back until the stop of their old one is confirmed', () => {
    const G2 = '22'.repeat(16);
    let keep = revokeHost(apply(withHost(), answer(1)), G, NOW)!;
    keep = addHost(keep, { grant: G2, host: HOST, label: 'Dave', limits, expiration: NOW + 30 * DAY, now: NOW })!;
    expect(hostsDue(keep, NOW, true).hosts.map(h => h.grant)).toEqual([G]);
    // Confirmed, or refused (it will never be confirmed): the new grant goes.
    expect(hostsDue(apply(keep, answer(2)), NOW, true).hosts.map(h => h.grant)).toEqual([G2]);
    expect(hostsDue(apply(keep, answer(2, 'malformed')), NOW, true).hosts.map(h => h.grant)).toEqual([G2]);
  });

  it('are not given twice to one person, nor past the limit', () => {
    let keep = withHost();
    const add = (k: StoredKeep, n: number, host: string) => addHost(k, { grant: String(n).padStart(32, '0'), host, label: 'x', limits, expiration: NOW + DAY, now: NOW });
    expect(add(keep, 1, HOST)).toBeNull();
    for (let i = 1; i < KEEP_MAX_HOSTS; i++) keep = add(keep, i, String(i).padStart(64, '0'))!;
    expect(add(keep, 99, 'ee'.repeat(32))).toBeNull();
  });

  it('take the newest report, and only for the same host', () => {
    const report = { keep: K, grant: G, host: HOST, rev: 1, state: 'active' as const, rooms: [{ id: 'a', guests: 3 }], at: NOW };
    const [keep] = applyHostReport([withHost()], report, NOW);
    expect(keep.hosts![0].report!.rooms).toHaveLength(1);
    expect(applyHostReport([keep], { ...report, rooms: [], at: NOW - 1 }, NOW)[0]).toBe(keep);
    expect(applyHostReport([keep], { ...report, host: OWNER, at: NOW + 1 }, NOW)[0]).toBe(keep);
  });

  it('take in a grant in force at the Keep that this phone doesn’t hold, so it can be seen and stopped', () => {
    const report = { keep: K, grant: G, host: HOST, rev: 4, state: 'active' as const, rooms: [{ id: 'a', guests: 2 }], at: NOW };
    const [keep] = applyHostReport([base()], report, NOW);
    const h = keep.hosts![0];
    expect(h).toMatchObject({ grant: G, host: HOST, rev: 4, confirmed: true, fromKeep: true, label: '' });
    expect(hostPhase(h, NOW + 400 * DAY)).toBe('active');
    expect(openRooms(h).map(r => r.number)).toEqual([1]);
    expect(parseStoredKeeps(JSON.parse(JSON.stringify([keep])))).toEqual([keep]);
    // Nothing is sent for it until the owner acts, and a withdrawal goes above the Keep's number.
    expect(hostsDue(keep, NOW, true).hosts).toHaveLength(0);
    const stopped = revokeHost(keep, G, NOW)!;
    expect(hostsDue(stopped, NOW).hosts.map(x => [x.rev, x.revoked])).toEqual([[5, true]]);
    // New limits make it an ordinary grant.
    expect(changeHost(keep, G, { limits, expiration: NOW + DAY, now: NOW })!.hosts![0]).not.toHaveProperty('fromKeep');
    // One the Keep has ended or withdrawn is not taken in, and one taken in follows the Keep until it is over.
    for (const state of ['ended', 'revoked'] as const) expect(applyHostReport([base()], { ...report, state }, NOW)[0].hosts).toBeUndefined();
    const over = applyHostReport([keep], { ...report, state: 'ended', rooms: [], at: NOW + 1 }, NOW + 1)[0];
    expect(hostPhase(over.hosts![0], NOW + 1)).toBe('ended');
    expect(forgetHost(over, G, NOW + 1).hosts).toHaveLength(0);
  });

  it('send a withdrawal again when the Keep still has the grant in force, above the Keep’s number, and say so', () => {
    const stopped = apply(revokeHost(withHost(), G, NOW)!, answer(2));
    expect(stopped.hosts![0].confirmed).toBe(true);
    // A restore or rollback at the Keep: it reports the grant active again, at its own number.
    const report = { keep: K, grant: G, host: HOST, rev: 6, state: 'active' as const, rooms: [], at: NOW + 60 };
    const [keep] = applyHostReport([stopped], report, NOW + 60);
    expect(keep.hosts![0]).toMatchObject({ revoked: true, confirmed: false, sentAt: 0, rev: 7, disagreedAt: NOW + 60 });
    expect(hostsDue(keep, NOW + 60).hosts).toHaveLength(1);
    expect(parseStoredKeeps(JSON.parse(JSON.stringify([keep])))).toEqual([keep]);
    // Confirmed again: it stays withdrawn, and a report agreeing changes nothing more.
    const again = apply(keep, { ...answer(7), at: NOW + 61 });
    expect(again.hosts![0].confirmed).toBe(true);
    expect(applyHostReport([again], { ...report, rev: 7, state: 'revoked', at: NOW + 62 }, NOW + 62)[0].hosts![0]).toMatchObject({ confirmed: true, rev: 7 });
    // A report from before the withdrawal was made doesn't count.
    expect(applyHostReport([stopped], { ...report, at: NOW - 10 }, NOW)[0].hosts![0].confirmed).toBe(true);
  });

  it('go by the Keep when it has them in force for longer than this phone set, so they can still be stopped', () => {
    const later = NOW + 60 * DAY, after = NOW + 40 * DAY;
    const report = (over: object) => ({ keep: K, grant: G, host: HOST, rev: 2, state: 'active' as const, rooms: [], at: NOW, ...over });
    // Another phone extended it: the Keep holds a later end date.
    let h = applyHostReport([withHost()], report({ expiration: later }), NOW)[0].hosts![0];
    expect(hostPhase(h, after)).toBe('active');
    expect(hostEnd(h)).toBe(later);
    expect(isOverHost(h, after)).toBe(false);
    expect(hostPhase(h, later)).toBe('grace');
    expect(hostPhase(h, later + KEEP_HOST_GRACE_S)).toBe('ended');
    // An end date earlier than this phone's changes nothing.
    h = applyHostReport([withHost()], report({ expiration: NOW + DAY }), NOW)[0].hosts![0];
    expect([hostPhase(h, NOW + 2 * DAY), hostEnd(h)]).toEqual(['active', NOW + 30 * DAY]);
    // A Keep that gives no date counts only with a report made after this phone's date.
    h = applyHostReport([withHost()], report({}), NOW)[0].hosts![0];
    expect(hostPhase(h, after)).toBe('ended');
    h = applyHostReport([withHost()], report({ at: NOW + 31 * DAY }), NOW + 31 * DAY)[0].hosts![0];
    expect(hostPhase(h, after)).toBe('active');
    const keep = applyHostReport([withHost()], report({ expiration: later }), NOW)[0];
    expect(changeHost(keep, G, { limits, expiration: after + DAY, now: after })).not.toBeNull();
  });

  it('send this phone’s last change again when the Keep confirmed it and then went back to before it', () => {
    let keep = apply(withHost(), answer(1));
    keep = changeHost(keep, G, { limits: { rooms: 1, guests: 5 }, expiration: NOW + 20 * DAY, now: NOW })!;
    keep = applyHostAnswer([keep], answer(2), NOW + 5)[0];
    expect(keep.hosts![0]).toMatchObject({ rev: 2, confirmed: true });
    const report = (rev: number, at: number) => ({ keep: K, grant: G, host: HOST, rev, state: 'active' as const, rooms: [], at });
    // The Keep agrees, or the report is older than the confirmation: nothing to send.
    expect(applyHostReport([keep], report(2, NOW + 10), NOW + 10)[0].hosts![0]).toMatchObject({ rev: 2, confirmed: true });
    expect(applyHostReport([keep], report(1, NOW + 1), NOW + 10)[0].hosts![0]).toMatchObject({ rev: 2, confirmed: true });
    // Restored to before the change: the phone's limits go again, above both numbers.
    const h = applyHostReport([keep], report(1, NOW + 10), NOW + 10)[0].hosts![0];
    expect(h).toMatchObject({ rev: 3, confirmed: false, sentAt: 0, disagreedAt: NOW + 10, limits: { rooms: 1, guests: 5 }, expiration: NOW + 20 * DAY });
    expect(hostsDue({ ...keep, hosts: [h] }, NOW + 10).hosts).toHaveLength(1);
    // A new change ends the disagreement.
    expect(changeHost({ ...keep, hosts: [h] }, G, { limits, expiration: NOW + 20 * DAY, now: NOW + 11 })!.hosts![0].disagreedAt).toBeUndefined();
  });

  it('never number a grant past what can be stored or sent', () => {
    // A Keep claiming to be far ahead is not followed: the refusal stands, and nothing unstorable is made.
    const far = apply(withHost(), answer(Number.MAX_SAFE_INTEGER - 2, 'stale'));
    expect(far.hosts![0]).toMatchObject({ rev: 1, refused: 'stale' });
    expect(apply(withHost(), answer(1_000_002, 'stale')).hosts![0]).toMatchObject({ rev: 1, refused: 'stale' });
    expect(apply(withHost(), answer(1_000_001, 'stale')).hosts![0]).toMatchObject({ rev: 1_000_002, retried: true });
    // A grant at the last number can't be withdrawn, changed or retried from here, and the list still reads back.
    const last = { ...withHost(), hosts: [{ ...withHost().hosts![0], rev: HOST_MAX_REV, confirmed: true }] };
    expect(revokeHost(last, G, NOW)).toBeNull();
    expect(changeHost(last, G, { limits, expiration: NOW + DAY, now: NOW })).toBeNull();
    expect(retryHost({ ...last, hosts: [{ ...last.hosts[0], confirmed: false }] }, G, NOW).hosts![0].rev).toBe(HOST_MAX_REV);
    expect(parseStoredKeeps(JSON.parse(JSON.stringify([last])))).toEqual([last]);
    // One below it can be withdrawn once.
    const below = { ...last, hosts: [{ ...last.hosts[0], rev: HOST_MAX_REV - 1 }] };
    expect(revokeHost(below, G, NOW)!.hosts![0].rev).toBe(HOST_MAX_REV);
    // A report with the Keep at the top number: taken in and shown, and a withdrawal it disagrees with is not renumbered.
    const top = { keep: K, grant: G, host: HOST, rev: Number.MAX_SAFE_INTEGER, state: 'active' as const, rooms: [], at: NOW };
    const [taken] = applyHostReport([base()], top, NOW);
    expect(revokeHost(taken, G, NOW)).toBeNull();
    expect(parseStoredKeeps(JSON.parse(JSON.stringify([taken])))).toEqual([taken]);
    const stopped = apply(revokeHost(withHost(), G, NOW)!, answer(2));
    const [disagree] = applyHostReport([stopped], { ...top, at: NOW + 1 }, NOW + 1);
    expect(disagree.hosts![0]).toMatchObject({ rev: 2, confirmed: false, refused: 'stale', keepRev: Number.MAX_SAFE_INTEGER, disagreedAt: NOW + 1 });
    expect(hostStuck(disagree.hosts![0])).toBe(true);
    expect(retryHost(disagree, G, NOW + 2)).toEqual(disagree);
    expect(hostsDue(disagree, NOW + 1, true).hosts).toHaveLength(0);
    expect(parseStoredKeeps(JSON.parse(JSON.stringify([disagree])))).toEqual([disagree]);
  });

  describe('closing one room', () => {
    const report = { keep: K, grant: G, host: HOST, rev: 1, state: 'active' as const, rooms: [{ id: 'a', guests: 3 }, { id: 'b', guests: 1 }], at: NOW };
    const closed = () => closeRoom(applyHostReport([withHost()], report, NOW)[0], G, 'a', NOW)!;

    it('names the room by its id and has no revision', () => {
      const id = 'a1'.repeat(16);
      expect(closeRoomMessage(signer, K, G, id, NOW)).toMatchObject({ kind: 27675, content: '', tags: [['keep', K], ['grant', G], ['room', id]] });
      // The node makes room ids as 32 hex; nothing else is sent.
      for (const bad of ['a', 'A1'.repeat(16), 'a1'.repeat(17), '']) expect(() => closeRoomMessage(signer, K, G, bad, NOW)).toThrow();
      expect(() => closeRoomMessage(signer, K, G, '', NOW)).toThrow();
      expect(() => closeRoomMessage(signer, K, G, 'x'.repeat(65), NOW)).toThrow();
    });

    it('is for a reported room of a live host only, is stored, and is sent until answered', () => {
      expect(closeRoom(withHost(), G, 'a', NOW)).toBeNull();
      expect(closeRoom(closed(), G, 'zz', NOW)).toBeNull();
      const keep = closed();
      expect(parseStoredKeeps(JSON.parse(JSON.stringify([keep])))).toEqual([keep]);
      expect(hostsDue(keep, NOW).closes.map(c => [c.grant, c.close.room])).toEqual([[G, 'a']]);
      const sent = markHostsSent(keep, hostsDue(keep, NOW), NOW);
      expect(hostsDue(sent, NOW + 600).closes).toHaveLength(0);
      expect(hostsDue(sent, NOW + 601).closes).toHaveLength(1);
      expect(hostsDue(revokeHost(keep, G, NOW)!, NOW).closes).toHaveLength(0);
    });

    it('hides the room once the Keep says so, and an answer about it never confirms the grant', () => {
      const keep = apply(closed(), roomAnswer());
      expect(openRooms(keep.hosts![0]).map(r => r.id)).toEqual(['b']);
      expect(keep.hosts![0].confirmed).toBe(false);
      expect(hostsDue(keep, NOW + DAY).closes).toHaveLength(0);
      const [later] = applyHostReport([keep], { ...report, rooms: [report.rooms[1]], at: NOW + 1 }, NOW + 1);
      expect(later.hosts![0].closing).toBeUndefined();
    });

    it('shows a refusal, and can be asked again', () => {
      const keep = apply(closed(), roomAnswer('unknown_room'));
      expect(pendingText(openRooms(keep.hosts![0])[0].closing!)).toContain('doesn’t know that room');
      expect(hostsDue(closeRoom(keep, G, 'a', NOW + 5)!, NOW + 5).closes).toHaveLength(1);
    });
  });

  it('keeps each room under the number it was first given, however the Keep orders them', () => {
    const report = (rooms: string[], at: number) => ({ keep: K, grant: G, host: HOST, rev: 1, state: 'active' as const, rooms: rooms.map(id => ({ id, guests: 0 })), at });
    const numbers = (k: StoredKeep) => openRooms(k.hosts![0]).map(r => [r.id, r.number]);
    let [keep] = applyHostReport([withHost()], report(['a'], NOW), NOW);
    expect(numbers(keep)).toEqual([['a', 1]]);
    [keep] = applyHostReport([keep], report(['b', 'a'], NOW + 1), NOW + 1);
    expect(numbers(keep)).toEqual([['a', 1], ['b', 2]]);
    [keep] = applyHostReport([keep], report(['b'], NOW + 2), NOW + 2);
    [keep] = applyHostReport([keep], report(['c', 'b'], NOW + 3), NOW + 3);
    expect(numbers(keep)).toEqual([['b', 2], ['c', 3]]);
    expect(parseStoredKeeps(JSON.parse(JSON.stringify([keep])))).toEqual([keep]);
  });
});
