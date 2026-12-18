import { expect, it } from 'vitest';
import type { ContactCheck } from '../lib/contact-checks';
import { handshakeEvidence } from '../lib/handshake-sigil';
import { contactStatus } from './contactStatus';

const check: ContactCheck = {
  id: '1'.repeat(32), identityPubkey: 'a'.repeat(64), ownerIdentityPubkey: 'b'.repeat(64),
  method: 'in-person', checkedAt: 1, evidence: handshakeEvidence('mutual', 'c'.repeat(64)),
};
const { identityPubkey: peer, ownerIdentityPubkey: me } = check;
it('never carries a Handshake across identities or a key change', () => {
  expect(contactStatus([check], me, me)).toBeUndefined();
  expect(contactStatus([check], peer, peer)).toBeUndefined();
  expect(contactStatus([check], peer)).toBeUndefined();
});
it('distinguishes address and QR checks from a Handshake, retaining stronger evidence', () => {
  const address = { ...check, method: 'nip05' as const, checkedAt: 2 };
  expect(contactStatus([address], peer, me)).toMatchObject({ handshake: false, confirmed: false });
  expect(contactStatus([{ ...check, evidence: '' }], peer, me)).toMatchObject({ handshake: false, confirmed: true });
  expect(contactStatus([address, check], peer, me)).toMatchObject({ handshake: true, label: 'Met in person' });
});
