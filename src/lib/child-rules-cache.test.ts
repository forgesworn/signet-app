// The child's offline rules cache is written from every rules event the phone
// receives, without awaiting. Each save encrypts first (600k-iteration PBKDF2,
// so its length varies with load), which let an older payload's write land
// after a newer one, or after the cache was cleared on unpairing. These tests
// hold the first save's encryption back and check the writes still land in
// call order.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { ChildRulesPayload } from './child-rules-wire';

const gate = vi.hoisted(() => ({
  /** The next encryptSecret call waits for this, then it is cleared. */
  hold: null as Promise<void> | null,
  /** The next encryptSecret call throws, then it is cleared. */
  fail: false,
}));

// Cheap stand-ins for the PBKDF2 round trip: these tests are about the order
// writes land in, and the real cost would make that order depend on timing.
vi.mock('./crypto-store', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./crypto-store')>();
  return {
    ...actual,
    encryptSecret: async (plaintext: string) => {
      const hold = gate.hold;
      gate.hold = null;
      if (gate.fail) { gate.fail = false; throw new Error('encrypt failed'); }
      if (hold) await hold;
      return `test:${plaintext}`;
    },
    decryptSecret: async (encrypted: string) => encrypted.replace(/^test:/, ''),
  };
});

import { saveChildRulesCache, loadChildRulesCache, clearChildRulesCache, purgeAllUserData } from './db';

const DEP = 'ef'.repeat(32);
const KEY = 'k'.repeat(64);

function payload(updatedAt: number): ChildRulesPayload {
  return { v: 1, dependantId: DEP, stage: 'request-approve', ceilingKinds: [1], rules: [], disconnectedApps: [], updatedAt };
}

/** Holds the next save's encryption until `release` is called. */
function holdNextSave(): () => void {
  let release!: () => void;
  gate.hold = new Promise<void>((resolve) => { release = resolve; });
  return release;
}

/** Waits for `p`, or `ms`, whichever comes first. */
async function settleOrWait(p: Promise<unknown>, ms = 100): Promise<void> {
  await Promise.race([p.then(() => undefined, () => undefined), new Promise<void>((r) => setTimeout(r, ms))]);
}

beforeEach(async () => {
  gate.hold = null;
  gate.fail = false;
  await clearChildRulesCache(DEP);
});

describe('child rules cache: writes land in call order', () => {
  it('a slow earlier save does not overwrite a later one', async () => {
    const release = holdNextSave();
    const older = saveChildRulesCache(DEP, payload(1), KEY);
    const newer = saveChildRulesCache(DEP, payload(2), KEY);
    await settleOrWait(newer);
    release();
    await Promise.all([older, newer]);
    expect((await loadChildRulesCache(DEP, KEY))?.updatedAt).toBe(2);
  });

  it('a save still encrypting when the cache is cleared (unpairing) does not bring the row back', async () => {
    const release = holdNextSave();
    const save = saveChildRulesCache(DEP, payload(1), KEY);
    const clear = clearChildRulesCache(DEP);
    await settleOrWait(clear);
    release();
    await Promise.all([save, clear]);
    expect(await loadChildRulesCache(DEP, KEY)).toBeNull();
  });

  it('save, clear, save: the last save is what is cached', async () => {
    const release = holdNextSave();
    const first = saveChildRulesCache(DEP, payload(1), KEY);
    const clear = clearChildRulesCache(DEP);
    const second = saveChildRulesCache(DEP, payload(2), KEY);
    await settleOrWait(second);
    release();
    await Promise.all([first, clear, second]);
    expect((await loadChildRulesCache(DEP, KEY))?.updatedAt).toBe(2);
  });

  it('a save still encrypting when the account is deleted does not leave the row behind', async () => {
    const release = holdNextSave();
    const save = saveChildRulesCache(DEP, payload(1), KEY);
    const purge = purgeAllUserData();
    await settleOrWait(purge);
    release();
    await Promise.all([save, purge]);
    expect(await loadChildRulesCache(DEP, KEY)).toBeNull();
  });

  it('a save that fails does not stop the next one', async () => {
    gate.fail = true;
    await expect(saveChildRulesCache(DEP, payload(1), KEY)).rejects.toThrow('encrypt failed');
    await saveChildRulesCache(DEP, payload(2), KEY);
    expect((await loadChildRulesCache(DEP, KEY))?.updatedAt).toBe(2);
  });
});
