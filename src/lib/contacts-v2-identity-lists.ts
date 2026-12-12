import type { DependantIdentity, SignetIdentity } from '../types';
import { shortNpub } from './signet';
import { isNaturalPersonActive, isDependantNaturalPersonActive } from './identity-display';

export interface ContactIdentityList {
  ownerIdentityPubkey: string;
  /** The identity's own name. It also goes to other apps and devices, so never add to it here. */
  label: string;
  kind?: 'Persona' | 'Real identity' | 'Professional';
}

/** Only identities belonging to this vault. Hidden personas still own their lists. */
export function contactIdentityLists(identity: SignetIdentity | null, dependant: DependantIdentity | null = null): ContactIdentityList[] {
  if (!identity) return [];
  const holder = dependant ?? identity;
  const active = holder.naturalPerson ? (dependant ? isDependantNaturalPersonActive(dependant) : isNaturalPersonActive(identity)) : false;
  const slots = [holder.persona,
    ...(holder.extraPersonas ?? []),
    ...(active || !holder.persona?.publicKey ? [holder.naturalPerson] : []),
    ...(!dependant && identity.professionalPersona ? [identity.professionalPersona] : []),
  ];
  const seen = new Set<string>();
  return slots.flatMap((slot) => {
    const key = slot?.publicKey?.toLowerCase();
    if (!key || !/^[0-9a-f]{64}$/.test(key) || seen.has(key)) return [];
    seen.add(key);
    const kind = slot === holder.naturalPerson ? 'Real identity' : !dependant && slot === identity.professionalPersona ? 'Professional' : 'Persona';
    return [{ ownerIdentityPubkey: key, label: slot?.displayName || `Identity ${key.slice(0, 8)}`, kind }];
  });
}

/**
 * The same lists with names this person can tell apart, for this screen only:
 * where two share a name, the kind of identity is added, then a short address
 * if that is not enough. Never pass these labels to another app or device.
 */
export function identityListsForDisplay(lists: ContactIdentityList[]): ContactIdentityList[] {
  const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
  return lists.map(list => {
    const twins = lists.filter(other => same(other.label, list.label));
    if (twins.length < 2) return list;
    const address = twins.filter(other => other.kind === list.kind).length > 1 ? shortNpub(list.ownerIdentityPubkey) : null;
    return { ...list, label: `${list.label.trim()} (${[list.kind, address].filter(Boolean).join(', ')})` };
  });
}
