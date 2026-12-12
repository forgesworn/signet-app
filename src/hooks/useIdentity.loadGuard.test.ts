// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import type { SignetIdentity } from '../types';
import { useIdentity } from './useIdentity';
import * as db from '../lib/db';

const KEY = 'test-encryption-key-min-8';

const full: SignetIdentity = {
  id: 'a'.repeat(64),
  mnemonic: 'some secret words',
  naturalPerson: { publicKey: 'a'.repeat(64), privateKey: 'np-priv', displayName: 'Test User' },
  persona: { publicKey: 'b'.repeat(64), privateKey: 'persona-priv', displayName: 'Anonymous' },
  primaryKeypair: 'natural-person',
  isChild: false,
  createdAt: 1_700_000_000,
  backedUp: false,
  encrypted: true,
};
const stored: SignetIdentity = {
  ...full,
  mnemonic: '',
  naturalPerson: { ...full.naturalPerson, privateKey: '' },
  persona: { ...full.persona, privateKey: '' },
};

function deferred<T>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>(r => { resolve = r; });
  return { promise, resolve };
}

beforeEach(() => {
  vi.spyOn(db, 'getPreferences').mockResolvedValue({ id: 'current', theme: 'system', activeAccountId: full.id });
});
afterEach(() => { vi.restoreAllMocks(); });

const mount = (key: string | null) =>
  renderHook(({ key }: { key: string | null }) => useIdentity(key), { initialProps: { key } });

describe('useIdentity: only the newest load writes state', () => {
  it('drops a decrypt that finishes after a lock', async () => {
    const slow = deferred<SignetIdentity | undefined>();
    vi.spyOn(db, 'getAllIdentities').mockResolvedValue([stored]);
    const decrypt = vi.spyOn(db, 'loadIdentityDecrypted').mockReturnValue(slow.promise);
    const { result, rerender } = mount(KEY);
    await waitFor(() => expect(decrypt).toHaveBeenCalled());

    rerender({ key: null });
    await waitFor(() => expect(result.current.loading).toBe(false));
    await act(async () => { slow.resolve(full); await slow.promise; });

    expect(result.current.identity?.mnemonic).toBe('');
    expect(result.current.identities[0].naturalPerson.privateKey).toBe('');
  });

  it('drops a locked read that finishes after an unlock', async () => {
    const slow = deferred<SignetIdentity[]>();
    vi.spyOn(db, 'getAllIdentities').mockReturnValueOnce(slow.promise).mockResolvedValue([stored]);
    vi.spyOn(db, 'loadIdentityDecrypted').mockResolvedValue(full);
    const { result, rerender } = mount(null);

    rerender({ key: KEY });
    await waitFor(() => expect(result.current.identity?.mnemonic).toBe(full.mnemonic));
    await act(async () => { slow.resolve([stored]); await slow.promise; });

    expect(result.current.identity?.mnemonic).toBe(full.mnemonic);
  });
});

describe('useIdentity: storage that will not open', () => {
  it('reports the failure instead of loading for ever, and clears it once a read works', async () => {
    const read = vi.spyOn(db, 'getAllIdentities').mockRejectedValueOnce(new Error('no storage'));
    const { result } = mount(null);

    await waitFor(() => expect(result.current.loadError).toBe(true));
    expect(result.current.loading).toBe(false);
    expect(result.current.identity).toBeNull();

    read.mockResolvedValue([stored]);
    await act(async () => { await result.current.reload(); });
    expect(result.current.loadError).toBe(false);
    expect(result.current.identity?.id).toBe(full.id);
  });

  it('reports a read that fails after a lock cleared the state', async () => {
    const read = vi.spyOn(db, 'getAllIdentities').mockResolvedValue([stored]);
    vi.spyOn(db, 'loadIdentityDecrypted').mockResolvedValue(full);
    const { result, rerender } = mount(KEY);
    await waitFor(() => expect(result.current.identity?.mnemonic).toBe(full.mnemonic));

    read.mockRejectedValue(new Error('no storage'));
    rerender({ key: null });
    await waitFor(() => expect(result.current.loadError).toBe(true));
    expect(result.current.identity).toBeNull();
  });

  it('keeps a loaded identity on screen when a later reload fails, and tells the caller', async () => {
    const read = vi.spyOn(db, 'getAllIdentities').mockResolvedValue([stored]);
    const { result } = mount(null);
    await waitFor(() => expect(result.current.loading).toBe(false));

    read.mockRejectedValue(new Error('no storage'));
    await act(async () => { await expect(result.current.reload()).rejects.toThrow('no storage'); });
    expect(result.current.loadError).toBe(false);
    expect(result.current.identity?.id).toBe(full.id);
  });
});
