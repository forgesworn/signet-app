import { describe, it, expect, vi } from 'vitest';
import { parseSignEventTemplate, describeEventTemplate, parseInboundRequest, MAX_NIP46_CONTENT, MAX_NIP46_PARAMS } from './nip46-server';
import type { InboundNIP46Request } from './nip46-server';
import type { NostrEvent } from 'signet-protocol';
import type { DecryptingSigningBackend } from './signing-backend';

describe('parseInboundRequest — input bounds (security audit 2026-06-15)', () => {
  const makeEvent = (content: string): NostrEvent => ({
    id: 'e'.repeat(64),
    pubkey: 'a'.repeat(64),
    kind: 24133,
    created_at: 1,
    tags: [],
    content,
    sig: 's'.repeat(128),
  } as NostrEvent);

  it('rejects oversized envelope content WITHOUT attempting to decrypt', async () => {
    const nip44Decrypt = vi.fn(async () => '{}');
    const backend = { nip44Decrypt } as unknown as DecryptingSigningBackend;
    const oversized = 'x'.repeat(MAX_NIP46_CONTENT + 1);
    const result = await parseInboundRequest(makeEvent(oversized), backend);
    expect(result).toBeNull();
    expect(nip44Decrypt).not.toHaveBeenCalled();
  });

  const parse = (plaintext: string) =>
    parseInboundRequest(makeEvent('cipher'), { nip44Decrypt: async () => plaintext } as unknown as DecryptingSigningBackend);
  const refusedAs = (id: string): InboundNIP46Request => ({ id, method: '', params: [], clientPubkey: 'a'.repeat(64), invalid: true });

  it('refuses a request with too many params, keeping its id for the reply', async () => {
    const tooMany = JSON.stringify({
      id: '1', method: 'sign_event',
      params: Array.from({ length: MAX_NIP46_PARAMS + 1 }, (_, i) => String(i)),
    });
    expect(await parse(tooMany)).toEqual(refusedAs('1'));
  });

  it('refuses "params": null (a go-nostr nil slice) rather than reading it as empty', async () => {
    expect(await parse('{"id":"go-1","method":"get_public_key","params":null}')).toEqual(refusedAs('go-1'));
  });

  it.each([
    ['missing params', '{"id":"r","method":"get_public_key"}'],
    ['params an object', '{"id":"r","method":"get_public_key","params":{}}'],
    ['a non-string param', '{"id":"r","method":"sign_event","params":[1]}'],
    ['missing method', '{"id":"r","params":[]}'],
    ['empty method', '{"id":"r","method":"","params":[]}'],
    ['over-long method', JSON.stringify({ id: 'r', method: 'm'.repeat(65), params: [] })],
  ])('refuses %s by id', async (_label, plaintext) => {
    expect(await parse(plaintext)).toEqual(refusedAs('r'));
  });

  it.each([
    ['no id', '{"method":"get_public_key","params":null}'],
    ['a numeric id', '{"id":7,"method":"get_public_key","params":[]}'],
    ['an empty id', '{"id":"","method":"get_public_key","params":[]}'],
    ['an over-long id', JSON.stringify({ id: 'i'.repeat(65), method: 'get_public_key', params: [] })],
    ['an array', '[1,2]'],
    ['not JSON', 'not json'],
  ])('drops a request with %s: there is nothing to answer', async (_label, plaintext) => {
    expect(await parse(plaintext)).toBeNull();
  });

  it('accepts a normal in-bounds request', async () => {
    const ok = JSON.stringify({ id: '1', method: 'sign_event', params: ['{}'] });
    const backend = { nip44Decrypt: async () => ok } as unknown as DecryptingSigningBackend;
    const result = await parseInboundRequest(makeEvent('cipher'), backend);
    expect(result).not.toBeNull();
    expect(result!.method).toBe('sign_event');
    expect(result!.invalid).toBeUndefined();
  });
});

describe('parseSignEventTemplate', () => {
  const valid = {
    kind: 1,
    pubkey: 'a'.repeat(64),
    created_at: 123,
    tags: [['t', 'test']],
    content: 'hello',
  };

  it('accepts a well-formed template', () => {
    const parsed = parseSignEventTemplate(JSON.stringify(valid));
    expect(parsed).not.toBeNull();
    expect(parsed!.kind).toBe(1);
    expect(parsed!.content).toBe('hello');
  });

  it('rejects non-JSON', () => {
    expect(parseSignEventTemplate('not json')).toBeNull();
  });

  it('rejects non-object', () => {
    expect(parseSignEventTemplate('[]')).toBeNull();
    expect(parseSignEventTemplate('"string"')).toBeNull();
    expect(parseSignEventTemplate('42')).toBeNull();
    expect(parseSignEventTemplate('null')).toBeNull();
  });

  it('rejects missing kind', () => {
    const bad = { ...valid, kind: undefined as unknown as number };
    expect(parseSignEventTemplate(JSON.stringify(bad))).toBeNull();
  });

  it('rejects missing content', () => {
    const bad = { ...valid };
    delete (bad as { content?: string }).content;
    expect(parseSignEventTemplate(JSON.stringify(bad))).toBeNull();
  });

  it('rejects missing created_at', () => {
    const bad = { ...valid };
    delete (bad as { created_at?: number }).created_at;
    expect(parseSignEventTemplate(JSON.stringify(bad))).toBeNull();
  });

  it('rejects non-array tags', () => {
    const bad = { ...valid, tags: 'not-an-array' };
    expect(parseSignEventTemplate(JSON.stringify(bad))).toBeNull();
  });

  it('rejects tags with non-string members', () => {
    const bad = { ...valid, tags: [['t', 42]] };
    expect(parseSignEventTemplate(JSON.stringify(bad))).toBeNull();
  });

  it('rejects tags with non-array entries', () => {
    const bad = { ...valid, tags: ['oops'] };
    expect(parseSignEventTemplate(JSON.stringify(bad))).toBeNull();
  });

  it('tolerates missing pubkey (client might leave it to the signer to fill)', () => {
    const bad = { ...valid };
    delete (bad as { pubkey?: string }).pubkey;
    const parsed = parseSignEventTemplate(JSON.stringify(bad));
    expect(parsed).not.toBeNull();
    expect(parsed!.pubkey).toBe('');
  });

  it('rejects non-integer or out-of-range kinds', () => {
    expect(parseSignEventTemplate(JSON.stringify({ ...valid, kind: 1.5 }))).toBeNull();
    expect(parseSignEventTemplate(JSON.stringify({ ...valid, kind: -1 }))).toBeNull();
    expect(parseSignEventTemplate(JSON.stringify({ ...valid, kind: 65536 }))).toBeNull();
    expect(parseSignEventTemplate(JSON.stringify({ ...valid, kind: 999_999 }))).toBeNull();
  });

  it('rejects non-finite or non-positive created_at', () => {
    expect(parseSignEventTemplate(JSON.stringify({ ...valid, created_at: Number.NaN }))).toBeNull();
    expect(parseSignEventTemplate(JSON.stringify({ ...valid, created_at: Number.POSITIVE_INFINITY }))).toBeNull();
    expect(parseSignEventTemplate(JSON.stringify({ ...valid, created_at: 0 }))).toBeNull();
    expect(parseSignEventTemplate(JSON.stringify({ ...valid, created_at: -1 }))).toBeNull();
  });
});

describe('describeEventTemplate', () => {
  function tpl(kind: number): import('signet-protocol').UnsignedEvent {
    return { kind, pubkey: 'a'.repeat(64), created_at: 0, tags: [], content: '' };
  }

  it('labels well-known kinds with friendly names', () => {
    expect(describeEventTemplate(tpl(1))).toContain('note');
    expect(describeEventTemplate(tpl(7))).toContain('reaction');
    expect(describeEventTemplate(tpl(21236))).toContain('sign-in challenge');
    expect(describeEventTemplate(tpl(30078))).toContain('app state');
  });

  it('labels kind 0 correctly (not falsy-rejected by the lookup)', () => {
    expect(describeEventTemplate(tpl(0))).toContain('profile update');
  });

  it('falls back to "kind N event" for unknown kinds', () => {
    expect(describeEventTemplate(tpl(99999))).toBe('kind 99999 event');
  });
});
