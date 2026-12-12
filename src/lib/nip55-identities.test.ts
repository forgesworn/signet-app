import { describe, it, expect } from 'vitest';
import { nip55SignerNotice, splitNip55Identities } from './nip55-identities';

const A = 'a'.repeat(64);
const B = 'b'.repeat(64);

describe('splitNip55Identities', () => {
  it('keeps routed keys once each, in order, and reports the rest', () => {
    const all = [{ pubkey: A.toUpperCase(), label: 'Persona' }, { pubkey: A, label: 'Again' }, { pubkey: B, label: 'Extra' }];
    expect(splitNip55Identities(all, [A])).toEqual({ identities: [{ pubkey: A, label: 'Persona' }], missing: [B] });
    expect(splitNip55Identities(all, [B, A]).identities.map(i => i.label)).toEqual(['Persona', 'Extra']);
    expect(splitNip55Identities(all, [B, A]).missing).toEqual([]);
  });

  it('ignores a slot with no public key', () => {
    expect(splitNip55Identities([{ pubkey: '', label: 'Persona' }], [])).toEqual({ identities: [], missing: [] });
  });
});

describe('nip55SignerNotice', () => {
  const base = { remoteSigner: true, signerStatus: 'connected' as const, searching: false, routerReady: true, routerProbeState: 'ready' as const, identityCount: 0, someMissing: true };

  it('says nothing when every key can answer, whatever the link is doing', () => {
    expect(nip55SignerNotice({ ...base, signerStatus: 'unavailable', identityCount: 2, someMissing: false })).toBeNull();
  });

  it('is connecting while the link, the search or the persona routes are coming up', () => {
    expect(nip55SignerNotice({ ...base, signerStatus: 'connecting' })).toBe('connecting');
    expect(nip55SignerNotice({ ...base, signerStatus: 'unavailable', searching: true })).toBe('connecting');
    expect(nip55SignerNotice({ ...base, routerReady: false, routerProbeState: null })).toBe('connecting');
    expect(nip55SignerNotice({ ...base, routerReady: false, routerProbeState: 'retrying', identityCount: 1 })).toBe('connecting');
  });

  it('is unavailable when the link is down', () => {
    expect(nip55SignerNotice({ ...base, signerStatus: 'unavailable' })).toBe('unavailable');
    expect(nip55SignerNotice({ ...base, signerStatus: null })).toBe('unavailable');
  });

  it('does not nag about keys a connected signer simply does not serve', () => {
    expect(nip55SignerNotice({ ...base, identityCount: 1 })).toBeNull();
    expect(nip55SignerNotice({ ...base, routerReady: false, routerProbeState: 'unsupported', identityCount: 1 })).toBeNull();
  });

  it('an empty list is never silent', () => {
    expect(nip55SignerNotice(base)).toBe('no-keys');
    expect(nip55SignerNotice({ ...base, remoteSigner: false, signerStatus: null })).toBe('no-keys');
  });
});
