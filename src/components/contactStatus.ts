import type { ContactCheck } from '../lib/contact-checks';
import { HANDSHAKE_COPY } from '../lib/contacts-v2-copy';
import { readHandshakeEvidence } from '../lib/handshake-sigil';

const labels = { 'in-person': 'Key compared', words: 'Words matched', nip05: 'Address matched', 'app-attested': 'App attested' };
const priority = { 'in-person': 4, words: 3, nip05: 2, 'app-attested': 1 };

/** Relationship, global verification and this persona's own checks are distinct. */
export function contactStatus(checks: ContactCheck[] = [], key?: string | null, owner?: string) {
  const scoped = checks.filter(c => key && owner && c.identityPubkey === key && c.ownerIdentityPubkey === owner);
  const ranked = scoped.map(check => {
    const strength = check.method === 'in-person' && readHandshakeEvidence(check.evidence)?.strength;
    const rank = strength ? { mutual: 7, tapped: 6, proven: 5 }[strength] : priority[check.method];
    const label = strength ? HANDSHAKE_COPY[({ mutual: 'met', tapped: 'tapped', proven: 'checked' } as const)[strength]] : labels[check.method];
    return { check, rank, label, handshake: !!strength, confirmed: rank >= 3 };
  });
  return ranked.sort((a, b) => b.rank - a.rank || b.check.checkedAt - a.check.checkedAt)[0];
}
