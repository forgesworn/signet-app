import { describe, it, expect, vi, beforeEach } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import type { ChildRulesPayload } from './child-rules-wire';

beforeEach(() => {
  vi.stubGlobal('indexedDB', new IDBFactory());
  vi.resetModules();
});

const KEY = 'k'.repeat(64);
const DEP = 'ef'.repeat(32);
const PERSONA = 'ab'.repeat(32);

function payload(updatedAt: number): ChildRulesPayload {
  return { v: 1, dependantId: DEP, stage: 'request-approve', ceilingKinds: [1, 7], rules: [], disconnectedApps: [], updatedAt };
}

describe('child rules cache (encrypted identity-store row)', () => {
  it('round-trips encrypted, is null when absent or under the wrong key, and is not an identity', async () => {
    const db = await import('./db');
    expect(await db.loadChildRulesCache(DEP, KEY)).toBeNull();
    await db.saveChildRulesCache(DEP, payload(5), KEY);
    expect(await db.loadChildRulesCache(DEP, KEY)).toEqual(payload(5));
    expect(await db.loadChildRulesCache(DEP, 'x'.repeat(64))).toBeNull();
    expect(await db.getAllIdentities()).toEqual([]);
    expect(await db.cleanupUnencryptedIdentities()).toBe(0);
    await db.clearChildRulesCache(DEP);
    expect(await db.loadChildRulesCache(DEP, KEY)).toBeNull();
  });

  it('keeps a cached reading time with its reading; drops one that is malformed or without a reading', async () => {
    const db = await import('./db');
    const T = 1_800_000_000_000;
    await db.saveChildRulesCache(DEP, { ...payload(T), approved: [PERSONA], approvedAt: T - 9 }, KEY);
    expect((await db.loadChildRulesCache(DEP, KEY))?.approvedAt).toBe(T - 9);
    for (const bad of [{ approvedAt: T - 9 }, { approved: [PERSONA], approvedAt: T + 9 }, { approved: [PERSONA], approvedAt: 5 }]) {
      await db.saveChildRulesCache(DEP, { ...payload(T), ...bad }, KEY);
      const back = await db.loadChildRulesCache(DEP, KEY);
      expect(back?.updatedAt).toBe(T);
      expect(back).not.toHaveProperty('approvedAt');
    }
  });

  it('a cached payload for another dependant is not returned', async () => {
    const db = await import('./db');
    await db.saveChildRulesCache(DEP, payload(5), KEY);
    expect(await db.loadChildRulesCache('cd'.repeat(32), KEY)).toBeNull();
  });
});

describe('paired-child record, heartwood-direct fields', () => {
  it('persists mode, rail, persona, relays and approvals; legacy saves carry none of them', async () => {
    const db = await import('./db');
    await db.savePairedChild({
      bunkerUri: `bunker://${PERSONA}?relay=wss%3A%2F%2Fhw.example`,
      clientKeypair: { publicKey: 'a1'.repeat(32), privateKey: 'b2'.repeat(32) },
      dependantPubkey: DEP, dependantName: 'Alice', pairedAt: 1, guardianPubkey: 'cd'.repeat(32),
      hasPaired: true, mode: 'heartwood-direct', railPubkey: '12'.repeat(32), personaPubkey: PERSONA,
      hwRelays: ['wss://hw.example'], railRelay: 'wss://rail.example',
      personas: [{ pubkey: PERSONA, name: 'Ally', role: 'persona' }],
    }, KEY);
    const r = await db.loadPairedChild(DEP, KEY);
    expect(r).toMatchObject({ mode: 'heartwood-direct', railPubkey: '12'.repeat(32), personaPubkey: PERSONA,
      hwRelays: ['wss://hw.example'], railRelay: 'wss://rail.example', hasPaired: true });
    await db.setPairedChildIdentityApprovals(DEP, { ['34'.repeat(32)]: 'approved' });
    expect((await db.loadPairedChild(DEP, KEY))?.identityApprovals).toEqual({ ['34'.repeat(32)]: 'approved' });

    await db.savePairedChild({
      bunkerUri: 'bunker://' + 'cd'.repeat(32) + '?relay=wss%3A%2F%2Fr.example&secret=s',
      clientKeypair: { publicKey: 'a1'.repeat(32), privateKey: 'b2'.repeat(32) },
      dependantPubkey: '56'.repeat(32), dependantName: 'Bob', pairedAt: 1,
    }, KEY);
    const legacy = await db.loadPairedChild('56'.repeat(32), KEY);
    expect(legacy?.mode).toBeUndefined();
    expect(legacy?.personaPubkey).toBeUndefined();
  });

  it('keeps when each identity was last pressed with the approvals; a re-pair starts with none', async () => {
    const db = await import('./db');
    const direct = {
      bunkerUri: `bunker://${PERSONA}?relay=wss%3A%2F%2Fhw.example`,
      clientKeypair: { publicKey: 'a1'.repeat(32), privateKey: 'b2'.repeat(32) },
      dependantPubkey: DEP, dependantName: 'Alice', pairedAt: 1, hasPaired: true, mode: 'heartwood-direct' as const,
      railPubkey: '12'.repeat(32), personaPubkey: PERSONA, hwRelays: ['wss://hw.example'], railRelay: 'wss://rail.example',
    };
    await db.savePairedChild(direct, KEY);
    const T = 1_800_000_000_000;
    await db.setPairedChildIdentityApprovals(DEP, { [PERSONA]: 'approved' },
      { [PERSONA]: T, ['XY'.repeat(32)]: T, ['34'.repeat(32)]: Number.NaN, ['56'.repeat(32)]: -1 });
    const back = await db.loadPairedChild(DEP, KEY);
    expect(back?.identityApprovals).toEqual({ [PERSONA]: 'approved' });
    expect(back?.identityPressedAt).toEqual({ [PERSONA]: T });
    // A re-pair writes a fresh record: no press carries over.
    await db.savePairedChild({ ...direct, clientKeypair: { publicKey: 'c3'.repeat(32), privateKey: 'd4'.repeat(32) } }, KEY);
    expect((await db.loadPairedChild(DEP, KEY))?.identityPressedAt).toBeUndefined();
  });

  it('refuses a direct record with a malformed persona or relay', async () => {
    const db = await import('./db');
    const base = {
      bunkerUri: `bunker://${PERSONA}?relay=wss%3A%2F%2Fhw.example`,
      clientKeypair: { publicKey: 'a1'.repeat(32), privateKey: 'b2'.repeat(32) },
      dependantPubkey: DEP, dependantName: 'Alice', pairedAt: 1, mode: 'heartwood-direct' as const,
      railPubkey: '12'.repeat(32), hwRelays: ['wss://hw.example'], railRelay: 'wss://rail.example',
    };
    await expect(db.savePairedChild({ ...base, personaPubkey: 'AB'.repeat(32) }, KEY)).rejects.toThrow();
    await expect(db.savePairedChild({ ...base, personaPubkey: PERSONA, railRelay: 'ws://evil.example' }, KEY)).rejects.toThrow();
  });
});

describe('A52: child rules storage', () => {
  const rule = (id: string, over: Record<string, unknown> = {}) => ({ id, dependantId: DEP, persona: '*', scope: 'sign-in',
    target: 'site:https://a.example' as const, decision: 'allow' as const, createdAt: 1, updatedAt: 1, ...over });

  it('memoises decrypted rules per key: repeated reads cost no decryption; a write is seen at once', async () => {
    const decrypt = vi.fn();
    vi.doMock('./crypto-store', async (orig) => {
      const actual = await orig<typeof import('./crypto-store')>();
      return { ...actual, decryptSecret: (...a: Parameters<typeof actual.decryptSecret>) => { decrypt(); return actual.decryptSecret(...a); } };
    });
    const db = await import('./db');
    await db.saveChildRule(rule('r1'), KEY);
    await db.saveChildRule(rule('r2'), KEY);
    db.forgetChildRuleCache();
    expect((await db.listChildRules(DEP, KEY)).map(r => r.id).sort()).toEqual(['r1', 'r2']);
    const first = decrypt.mock.calls.length;
    expect(first).toBe(2);
    await db.listChildRules(DEP, KEY);
    await db.listAllChildRules(KEY);
    expect(decrypt.mock.calls.length).toBe(first);
    await db.saveChildRule(rule('r1', { decision: 'deny', updatedAt: 2 }), KEY);
    expect((await db.listChildRules(DEP, KEY)).find(r => r.id === 'r1')?.decision).toBe('deny');
    expect(decrypt.mock.calls.length).toBe(first);
    // Another key never sees the memo.
    expect(await db.listChildRules(DEP, 'x'.repeat(64))).toEqual([]);
    vi.doUnmock('./crypto-store');
  });
});

describe('a standing online-play rule in storage', () => {
  it('keeps its app-install binding, warm and cold, and drops one that is not valid', async () => {
    const db = await import('./db');
    const installKey = '79be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798';
    const rule = {
      id: 'online-play', dependantId: 'd'.repeat(64), persona: 'a'.repeat(64), scope: 'app-permission', target: 'site:https://twang.example' as const,
      decision: 'allow' as const, createdAt: 1, updatedAt: 1, expiresAt: 9_000_000_000_000, appPermission: { v: 1 as const, appId: 'twang', installKey },
    };
    const key = '7'.repeat(64);
    const read = async () => (await db.listChildRules('d'.repeat(64), key)).find(r => r.id === rule.id);
    await db.saveChildRule(rule, key);
    expect(await read()).toEqual(rule);
    db.forgetChildRuleCache();
    expect(await read()).toEqual(rule);
    await db.saveChildRule({ ...rule, appPermission: { v: 1, appId: 'twang', installKey: 'nope' } }, key);
    db.forgetChildRuleCache();
    const kept = await read();
    expect(kept?.decision).toBe('allow');
    expect(kept?.appPermission).toBeUndefined();
  });
});
