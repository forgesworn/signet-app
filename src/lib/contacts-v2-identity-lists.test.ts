import { describe, expect, it } from 'vitest';
import type { SignetIdentity } from '../types';
import { contactIdentityLists, identityListsForDisplay } from './contacts-v2-identity-lists';
import { personaNameMap } from './keep-personas';
import { shortNpub } from './signet';

const [NP, P, X, PRO] = ['1', '2', '3', '4'].map(d => d.repeat(64));
const slot = (publicKey: string, displayName: string) => ({ publicKey, privateKey: '', displayName });
const identity = (names: { np: string; p: string; x: string; pro: string }) => ({
  id: NP, mnemonic: '', primaryKeypair: 'persona', isChild: false, createdAt: 0, naturalPersonActive: true,
  naturalPerson: slot(NP, names.np), persona: slot(P, names.p), extraPersonas: [slot(X, names.x)], professionalPersona: slot(PRO, names.pro),
} as unknown as SignetIdentity);
const shown = (i: SignetIdentity) => Object.fromEntries(identityListsForDisplay(contactIdentityLists(i)).map(l => [l.ownerIdentityPubkey, l.label]));

describe('identityListsForDisplay', () => {
  it('leaves names that differ alone', () => {
    expect(shown(identity({ np: 'Sam Lee', p: 'Sam', x: 'Wolf', pro: 'Dr Lee' }))).toEqual({ [NP]: 'Sam Lee', [P]: 'Sam', [X]: 'Wolf', [PRO]: 'Dr Lee' });
  });

  it('adds the kind where two share a name, and the address where the kind is the same too', () => {
    expect(shown(identity({ np: 'Sam', p: 'Sam', x: 'Wolf', pro: 'sam ' }))).toEqual({
      [NP]: 'Sam (Real identity)', [P]: 'Sam (Persona)', [X]: 'Wolf', [PRO]: 'sam (Professional)',
    });
    const labels = shown(identity({ np: 'Sam Lee', p: 'Sam', x: 'Sam', pro: 'Dr Lee' }));
    expect(labels[P]).toBe(`Sam (Persona, ${shortNpub(P)})`);
    expect(labels[X]).toBe(`Sam (Persona, ${shortNpub(X)})`);
  });

  it('never changes the name other apps and devices are given', () => {
    const twins = identity({ np: 'Sam', p: 'Sam', x: 'Sam', pro: 'Sam' });
    expect(contactIdentityLists(twins).map(l => l.label)).toEqual(['Sam', 'Sam', 'Sam', 'Sam']);
    expect(personaNameMap(twins)).toEqual({ [NP]: 'Sam', [P]: 'Sam', [X]: 'Sam', [PRO]: 'Sam' });
  });
});
