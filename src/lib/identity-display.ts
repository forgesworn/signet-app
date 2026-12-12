import type { SignetIdentity, AppPreferences } from '../types';

/**
 * Which keypair the carousel focuses on app load.
 *
 * Always the persona (spec §5, §11): the anonymous identity is the default
 * everywhere, and the real identity must never be the incidental active row.
 * The `identity` parameter is kept so callers do not churn and so a future
 * per-identity landing rule has somewhere to live. When there is no persona
 * slot, `findRowForGuardianKeypair` falls back to row 0, which is then the
 * natural-person row.
 */
export function resolveLandingKeypair(_identity: SignetIdentity): string {
  return 'persona';
}

/**
 * Is the real-name (Natural Person) slot activated?
 *
 * The single read point for `SignetIdentity.naturalPersonActive`. Records
 * written before the field existed have it `undefined`; for those, fall back to
 * the same derivation the decrypt-time lift uses — a non-empty NP display name
 * means the user was already using their real name, so they stay active.
 */
export function isNaturalPersonActive(identity: SignetIdentity): boolean {
  return identity.naturalPersonActive ?? identity.naturalPerson.displayName.trim() !== '';
}

/**
 * The name a guardian's status sends to each child's phone. A name left in a
 * dormant real-identity slot was never set up as theirs to show, so it is not
 * sent: the child sees the persona name.
 */
export function guardianNameForChildren(identity: SignetIdentity | null): string | undefined {
  if (!identity) return undefined;
  return (isNaturalPersonActive(identity) && identity.naturalPerson.displayName) || identity.persona.displayName || undefined;
}

/** Why the primary keypair can't move to a real identity that is still dormant. */
export const REAL_IDENTITY_DORMANT_PRIMARY_COPY = "Your real identity isn't set up yet, so it can't be your primary keypair. Set it up first.";

/**
 * Is a DEPENDANT's real-name slot activated? Same contract and same fallback
 * rule as `isNaturalPersonActive` for the owner (spec §3.2): a record written
 * before the field existed derives its answer from the NP display name, so
 * every existing dependant lifts to active and nothing about them moves.
 *
 * Takes only the two fields it reads (any `naturalPerson` with a `displayName`)
 * rather than the whole record so the approval screens, whose `dependants`
 * prop is already a projection, can call it without a cast.
 */
export function isDependantNaturalPersonActive<NP extends { displayName: string }>(
  dep: { naturalPerson: NP; naturalPersonActive?: boolean },
): boolean {
  return dep.naturalPersonActive ?? dep.naturalPerson.displayName.trim() !== '';
}

/** Default-off: only an explicit `true` enables the blur, so existing
 *  preference records (no field) are NOT blurred. */
export function shouldBlurIdentity(prefs: AppPreferences): boolean {
  return prefs.blurIdentityNames === true;
}

/**
 * True when the owner slot with this pubkey has a public Nostr profile —
 * published from Signet or matched on import (both set `publicProfile.enabled`).
 * A dormant real identity never counts.
 */
export function hasPublicNostrProfile(identity: SignetIdentity, pubkey: string): boolean {
  if (!pubkey) return false;
  if (pubkey === identity.naturalPerson.publicKey) {
    return isNaturalPersonActive(identity) && identity.naturalPerson.publicProfile?.enabled === true;
  }
  const slot = pubkey === identity.persona.publicKey ? identity.persona
    : pubkey === identity.professionalPersona?.publicKey ? identity.professionalPersona
    : identity.extraPersonas?.find(p => p.publicKey === pubkey);
  return slot?.publicProfile?.enabled === true;
}
