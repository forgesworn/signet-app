// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import type { StoredCredential } from '../types';
import { useCredentials } from './useCredentials';
import * as db from '../lib/db';

const KEY = 'fake-encryption-key';
const lapsed: StoredCredential = {
  id: 'cred-1',
  documentId: 'doc-1',
  keypairType: 'natural-person',
  event: '{"kind":30470}',
  verifierPubkey: 'a'.repeat(64),
  verifiedAt: 1_700_000_000,
  verifierStatus: 'pending',
  pendingIssuedAt: 1,
};

afterEach(() => { vi.restoreAllMocks(); });

describe('useCredentials: load guard', () => {
  it('drops a read that finishes after a lock, and writes nothing with the old key', async () => {
    let resolve!: (v: StoredCredential[]) => void;
    const slow = new Promise<StoredCredential[]>(r => { resolve = r; });
    vi.spyOn(db, 'getAllCredentials').mockReturnValue(slow);
    const write = vi.spyOn(db, 'updateCredential').mockResolvedValue();
    const { result, rerender } = renderHook(
      ({ key }: { key: string | null }) => useCredentials(key),
      { initialProps: { key: KEY as string | null } },
    );

    rerender({ key: null });
    await act(async () => { resolve([lapsed]); await slow; });

    expect(result.current.credentials).toEqual([]);
    expect(result.current.loading).toBe(false);
    expect(write).not.toHaveBeenCalled();
  });

  it('reports a failed read instead of loading for ever', async () => {
    vi.spyOn(db, 'getAllCredentials').mockRejectedValue(new Error('no storage'));
    const { result } = renderHook(() => useCredentials(KEY));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.loadError).toBe(true);
  });
});
