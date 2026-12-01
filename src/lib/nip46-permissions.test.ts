import { describe, expect, it } from 'vitest';
import { parseNip46Permissions, nip46PermissionAllows } from './nip46-permissions';
import { buildConnectedClientFromNostrConnect, parseNostrConnectURI } from './nip46';

const perms = ['sign_event:30420', 'sign_event:5'];
const uri = 'nostrconnect://' + 'a'.repeat(64) + '?relay=wss%3A%2F%2Frelay.example&secret=12345678&perms=';
describe('explicit NIP-46 permission ceilings', () => {
  it('parses, displays and persists exact requested kinds', () => {
    const req = parseNostrConnectURI(uri + encodeURIComponent(perms.join(',')))!;
    expect(req.permissions).toEqual(perms);
    expect(buildConnectedClientFromNostrConnect(req).permissions).toEqual(perms);
    expect(nip46PermissionAllows(perms, 'sign_event', 30420)).toBe(true);
    expect(nip46PermissionAllows(perms, 'sign_event', 5)).toBe(true);
    for (const kind of [0, 1, 13, 21236, 24133]) expect(nip46PermissionAllows(perms, 'sign_event', kind)).toBe(false);
    for (const method of ['nip44_encrypt', 'nip44_decrypt', 'nip04_encrypt', 'nip04_decrypt']) expect(nip46PermissionAllows(perms, method)).toBe(false);
  });
  it.each(['', 'sign_event:65536', 'sign_event:05', 'sign_event:-1', 'sign_event:5:1', 'nip44_encrypt:5', 'sign_event:5:1,foo', 'foo,sign_event:65536', 'unknown', 'foo:1', 'get_relays', ',', 'a'.repeat(1025)])('rejects malformed known rights, or a list with nothing known left: %s', raw => {
    expect(parseNip46Permissions(raw)).toBeNull();
    expect(parseNostrConnectURI(uri + encodeURIComponent(raw))).toBeNull();
  });
  const HIVETALK = 'sign_event,nip04_encrypt,nip04_decrypt,nip44_encrypt,nip44_decrypt,get_relays';
  const FIVE = ['sign_event', 'nip04_encrypt', 'nip04_decrypt', 'nip44_encrypt', 'nip44_decrypt'];
  it('ignores method names it does not serve, keeping the rest', () => {
    expect(parseNip46Permissions(HIVETALK)).toEqual(FIVE);
    expect(parseNip46Permissions('foo:1,sign_event:5')).toEqual(['sign_event:5']);
    expect(parseNip46Permissions('sign_event,')).toEqual(['sign_event']);
    expect(parseNip46Permissions('sign_event,,nip44_encrypt,sign_event')).toEqual(['sign_event', 'nip44_encrypt']);
    expect(parseNip46Permissions('get_relays:a:b,sign_event')).toEqual(['sign_event']);
  });
  it('a stored list that holds an unknown name is corrupt and allows nothing', () => {
    expect(nip46PermissionAllows(['sign_event', 'get_relays'], 'sign_event', 1)).toBe(false);
    expect(nip46PermissionAllows(['get_relays'], 'get_relays')).toBe(false);
    expect(nip46PermissionAllows(FIVE, 'nip44_encrypt')).toBe(true);
  });
  it('rejects duplicate permission params and corrupt persisted scopes', () => {
    expect(parseNostrConnectURI(uri + 'sign_event:5&perms=sign_event')).toBeNull();
    expect(nip46PermissionAllows([], 'sign_event', 5)).toBe(false);
    expect(nip46PermissionAllows(['unknown'], 'nip44_encrypt')).toBe(false);
    expect(nip46PermissionAllows(perms, 'sign_event')).toBe(false);
  });
  it('preserves legacy clients and supports exact crypto scopes', () => {
    expect(nip46PermissionAllows(undefined, 'sign_event', 1)).toBe(true);
    expect(nip46PermissionAllows(['nip44_encrypt'], 'nip44_encrypt')).toBe(true);
    expect(nip46PermissionAllows(['nip44_encrypt'], 'nip44_decrypt')).toBe(false);
  });
});
