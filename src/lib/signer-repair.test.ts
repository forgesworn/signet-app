import { describe, expect, it } from 'vitest';
import {
  bunkerUriSignerPubkey,
  checkRepairCode,
  refusalDeviceKind,
  repairCheckCopy,
  RepairCodeError,
  repairErrorCopy,
} from './signer-repair';
import { SignerRefusedError } from './signer-refusal';
import { BunkerPubkeyMismatchError } from './signing-backend';

const A = 'a'.repeat(64);
const B = 'b'.repeat(64);
const uri = (pk: string, extra = '&secret=s3cret') => `bunker://${pk}?relay=wss://relay.example${extra}`;

describe('bunkerUriSignerPubkey', () => {
  it('returns the lowercased host of a valid bunker URI', () => {
    expect(bunkerUriSignerPubkey(uri('A'.repeat(64)))).toBe(A);
    expect(bunkerUriSignerPubkey(`  ${uri(A)}  `)).toBe(A);
  });
  it('accepts a URL-encoded relay', () => {
    expect(bunkerUriSignerPubkey(`bunker://${A}?relay=wss%3A%2F%2Frelay.example`)).toBe(A);
  });
  it('is null for anything else', () => {
    expect(bunkerUriSignerPubkey('')).toBeNull();
    expect(bunkerUriSignerPubkey('hello')).toBeNull();
    expect(bunkerUriSignerPubkey(`bunker://${A.slice(1)}?relay=wss://r`)).toBeNull();
    expect(bunkerUriSignerPubkey(`nostrconnect://${A}?relay=wss://r`)).toBeNull();
    expect(bunkerUriSignerPubkey(`bunker://${A}`)).toBeNull();
    expect(bunkerUriSignerPubkey(`bunker://${A}?secret=x`)).toBeNull();
  });
});

describe('checkRepairCode', () => {
  const stored = uri(A, '&secret=old');
  it('rejects a code that is not a bunker URI', () => {
    expect(checkRepairCode('nonsense', stored)).toEqual({ ok: false, reason: 'invalid' });
    expect(checkRepairCode('', stored)).toEqual({ ok: false, reason: 'invalid' });
  });
  it('rejects a code with no secret', () => {
    expect(checkRepairCode(uri(A, ''), stored)).toEqual({ ok: false, reason: 'invalid' });
    expect(checkRepairCode(uri(A, '&secret='), stored)).toEqual({ ok: false, reason: 'invalid' });
  });
  it('rejects a code for a different signer', () => {
    expect(checkRepairCode(uri(B), stored)).toEqual({ ok: false, reason: 'different-signer' });
  });
  it('accepts a code for the same signer, case-insensitively', () => {
    expect(checkRepairCode(uri(A), stored)).toEqual({ ok: true, signerPubkey: A });
    expect(checkRepairCode(uri('A'.repeat(64)), stored)).toEqual({ ok: true, signerPubkey: A });
    expect(checkRepairCode(uri(A), uri('A'.repeat(64)))).toEqual({ ok: true, signerPubkey: A });
  });
  it('treats an unreadable stored URI as a different signer', () => {
    expect(checkRepairCode(uri(A), 'junk')).toEqual({ ok: false, reason: 'different-signer' });
  });
  it('has copy for both failures', () => {
    expect(repairCheckCopy('invalid')).toBe("That isn't a pairing code. Paste or scan the bunker:// code your signer shows.");
    expect(repairCheckCopy('different-signer')).toBe('That code is for a different signer or identity. Make the code on the Heartwood this phone was paired with, for the same identity.');
  });
});

describe('refusalDeviceKind', () => {
  it('is heartwood when an owner style is set', () => {
    expect(refusalDeviceKind({ bunkerUri: uri(A), naturalPersonPubkey: A, heartwoodOwnerStyle: 'everyday' })).toBe('heartwood');
  });
  it('is heartwood when the URI names a key other than the natural person', () => {
    expect(refusalDeviceKind({ bunkerUri: uri(A), naturalPersonPubkey: B })).toBe('heartwood');
    expect(refusalDeviceKind({ bunkerUri: uri('A'.repeat(64)), naturalPersonPubkey: B })).toBe('heartwood');
  });
  it('is signer when the URI is the natural person, or nothing is known', () => {
    expect(refusalDeviceKind({ bunkerUri: uri(A), naturalPersonPubkey: A })).toBe('signer');
    expect(refusalDeviceKind({ bunkerUri: uri(A), naturalPersonPubkey: 'A'.repeat(64) })).toBe('signer');
    expect(refusalDeviceKind({})).toBe('signer');
    expect(refusalDeviceKind({ bunkerUri: uri(A) })).toBe('signer');
  });
});

describe('repairErrorCopy', () => {
  it('passes a refusal through as its own message', () => {
    const err = new SignerRefusedError('capacity', 'client_capacity');
    expect(repairErrorCopy(err)).toBe(err.message);
  });
  it('passes a code check failure through as its own message', () => {
    expect(repairErrorCopy(new RepairCodeError('invalid'))).toBe(repairCheckCopy('invalid'));
    expect(repairErrorCopy(new RepairCodeError('different-signer'))).toBe(repairCheckCopy('different-signer'));
  });
  it('explains a different identity', () => {
    expect(repairErrorCopy(new BunkerPubkeyMismatchError(A, B))).toBe('That code answers as a different identity. Make the code on the Heartwood this phone was paired with, for the same identity.');
  });
  it('explains a timeout', () => {
    expect(repairErrorCopy(new Error('Connection timed out'))).toBe("Your signer didn't answer. Check it's online, then try again.");
  });
  it('falls back to plain copy', () => {
    expect(repairErrorCopy(new Error('boom'))).toBe("Couldn't pair this phone. Try again.");
    expect(repairErrorCopy(undefined)).toBe("Couldn't pair this phone. Try again.");
  });
});
