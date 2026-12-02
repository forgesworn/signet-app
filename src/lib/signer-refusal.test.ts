import { describe, expect, it } from 'vitest';
import { classifySignerRefusal, signerRefusalCopy, signerRefusalReason, SignerRefusedError } from './signer-refusal';

describe('classifySignerRefusal', () => {
  it('unauthorised, either spelling, trimmed and case-insensitive', () => {
    expect(classifySignerRefusal('unauthorised')).toBe('unpaired');
    expect(classifySignerRefusal('Unauthorized ')).toBe('unpaired');
    expect(classifySignerRefusal(' UNAUTHORISED\n')).toBe('unpaired');
    expect(classifySignerRefusal(new Error('unauthorised'))).toBe('unpaired');
  });

  it('does not match text that merely contains the word', () => {
    expect(classifySignerRefusal('unauthorised client for this slot')).toBeNull();
    expect(classifySignerRefusal('not unauthorised')).toBeNull();
  });

  it('the firmware storage errors on a connect bind', () => {
    expect(classifySignerRefusal('could not persist client policy; request was not applied')).toBe('storage-full');
    expect(classifySignerRefusal(
      'fatal storage error: could not restore prior client policy; take the device offline for USB recovery',
    )).toBe('storage-full');
  });

  it('the firmware client-capacity error', () => {
    expect(classifySignerRefusal('client_capacity: remove an unused device from this pairing first')).toBe('capacity');
  });

  it('unrelated errors and non-Error rejections are not refusals', () => {
    expect(classifySignerRefusal('Connection timed out')).toBeNull();
    expect(classifySignerRefusal(new Error('relay exploded'))).toBeNull();
    expect(classifySignerRefusal('')).toBeNull();
    expect(classifySignerRefusal(undefined)).toBeNull();
    expect(classifySignerRefusal(null)).toBeNull();
    expect(classifySignerRefusal(42)).toBeNull();
    expect(classifySignerRefusal({ error: 'unauthorised' })).toBeNull();
  });
});

describe('signerRefusalReason', () => {
  it('reads the reason off a SignerRefusedError only', () => {
    expect(signerRefusalReason(new SignerRefusedError('capacity', 'x'))).toBe('capacity');
    expect(signerRefusalReason(new Error('unauthorised'))).toBeNull();
    expect(signerRefusalReason('unauthorised')).toBeNull();
  });
});

describe('signerRefusalCopy', () => {
  it('has plain copy for each reason, with no protocol jargon', () => {
    for (const r of ['unpaired', 'storage-full', 'capacity'] as const) {
      const copy = signerRefusalCopy(r);
      expect(copy.length).toBeGreaterThan(20);
      expect(copy).not.toMatch(/NIP-46|bunker/i);
    }
    expect(signerRefusalCopy('unpaired')).toBe("Your Heartwood doesn't recognise this phone any more. Pair this phone with it again.");
  });
});
