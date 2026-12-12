import { describe, it, expect } from 'vitest';
import { missingLockAction } from './unfinished-setup';

const base = { identity: { id: 'a', encrypted: true }, authSetUp: false, hasKey: false, storedAtStart: 'a' };

describe('missingLockAction', () => {
  it('never asks for a new key for an identity that is already encrypted', () => {
    expect(missingLockAction(base)).toBe('unfinished');
    expect(missingLockAction({ ...base, storedAtStart: null })).toBe('none');
  });

  it('still gives an old unencrypted identity its first key', () => {
    expect(missingLockAction({ ...base, identity: { id: 'a' } })).toBe('new-key');
    expect(missingLockAction({ ...base, identity: { id: 'a', encrypted: false } })).toBe('new-key');
  });

  it('leaves an install alone that has a lock (the retired no-lock kind included), a key, or no identity', () => {
    expect(missingLockAction({ ...base, authSetUp: true })).toBe('none');
    expect(missingLockAction({ ...base, hasKey: true })).toBe('none');
    expect(missingLockAction({ ...base, identity: null })).toBe('none');
  });
});
